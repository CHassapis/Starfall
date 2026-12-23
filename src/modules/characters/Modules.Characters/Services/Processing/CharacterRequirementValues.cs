using System.Text.RegularExpressions;
using Starlights.Modules.Characters.Domain.Abilities;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Domain.Classes;
using Starlights.Modules.Characters.Domain.Progression;
using Starlights.Modules.Characters.Domain.Registrations;
using Starlights.Modules.Characters.Services.Statistics;

namespace Starlights.Modules.Characters.Services.Processing;

/// <summary>
/// A character's values for the bracket terms of a requirements expression (see <see cref="RequirementsExpression"/>):
/// <c>character</c> the character level, <c>level</c> the same or, of a class's own options, the level in that class
/// (<see cref="LevelFor"/>), <c>level:warlock</c> a class level (0 for a class it does not have), <c>str</c> or
/// <c>strength</c> an ability score, <c>type:spell</c> how many elements of that type it has, anything else a statistic.
/// </summary>
public static class CharacterRequirementValues
{
    /// <param name="registrations">The character's registrations, asked for only when a type term needs them.</param>
    /// <param name="statistics">The character's statistics, asked for only when a term needs one.</param>
    /// <param name="level">What a level that names no class counts, when not the character's level (<see cref="LevelFor"/>).</param>
    /// <param name="givenBack">Registrations that go before the pick is made (the choice's current pick and all it brought): an ability score counts without what they raise it by.</param>
    public static Func<string, int?> For(
        Character character,
        Func<IEnumerable<Registration>> registrations,
        Func<StatisticValuesGroupCollection> statistics,
        int? level = null,
        IReadOnlyCollection<Registration>? givenBack = null)
    {
        return name =>
        {
            if (name is "level" or "character")
            {
                return name == "level" && level is not null ? level : character.GetRequiredComponent<ProgressionComponent>().CharacterLevel;
            }
            if (name.StartsWith("level:", StringComparison.Ordinal))
            {
                return LevelIn(character, name[6..].Replace('-', ' '));
            }
            if (name.StartsWith("type:", StringComparison.Ordinal))
            {
                var type = name[5..];
                return registrations().Count(r => string.Equals(r.AssociatedElementType, type, StringComparison.OrdinalIgnoreCase));
            }
            if (AbilityNames.TryGetValue(name, out var ability))
            {
                var score = character.GetRequiredComponent<AbilitiesComponent>().AbilityScores
                    .FirstOrDefault(a => string.Equals(a.Name, ability, StringComparison.OrdinalIgnoreCase));
                var raised = givenBack?.SelectMany(r => r.StatisticRules).Where(r => string.Equals(r.Name, ability, StringComparison.OrdinalIgnoreCase))
                    .Sum(r => int.TryParse(r.Value, out var by) ? by : 0) ?? 0;
                return score is null ? null : raised > 0 ? Math.Max(score.BaseScore, score.CalculatedScore - raised) : score.CalculatedScore;
            }

            var statisticName = AuroraSave.Replace(name, "$1-saving-throw").Replace(' ', '-');
            return statistics().TryGetGroup(statisticName, out var group) ? group.Sum() : null;
        };
    }

    /// <summary>
    /// What a level in an option's requirements counts when it names no class ("7th level"): of an option one of the
    /// character's classes gives (an infusion, a rune, an elemental discipline), the level in that class, so a Monk 3
    /// of character level 11 has no 11th-level discipline; of a feat, and of anything not from a class, the
    /// character's level (null).
    /// </summary>
    /// <param name="giver">The registration whose choice offers the option.</param>
    /// <param name="supports">What the choice offers, as its rule says it.</param>
    public static int? LevelFor(Character character, Registration giver, string? supports, string optionType)
    {
        if (optionType is "Feat" or "Feat Feature")
        {
            return null;
        }
        if (giver.AssociatedElementType is not ("Feat" or "Feat Feature"))
        {
            return ClassLevel(character, giver);
        }
        // a feat can offer a class's own options to anybody (Eldritch Adept): their levels are still levels in that
        // class ("only if you're a warlock who meets the prerequisite")
        return supports?.Contains("Eldritch Invocation", StringComparison.OrdinalIgnoreCase) == true ? LevelIn(character, "Warlock") : null;
    }

    /// <summary>The character's level in a class by its name; 0 for a class it does not have.</summary>
    private static int LevelIn(Character character, string className) =>
        character.GetRequiredComponent<ClassComponent>().Classes
            .FirstOrDefault(c => string.Equals(c.Name, className, StringComparison.OrdinalIgnoreCase))?.Level ?? 0;

    /// <summary>The level in the class a registration comes from; null when it comes from none.</summary>
    public static int? ClassLevel(Character character, Registration registration)
    {
        var origin = registration.ProgressionOriginRegistrationId
            ?? (string.Equals(registration.AssociatedElementType, "Class", StringComparison.OrdinalIgnoreCase) ? registration.Id : (RegistrationId?)null);
        return origin is { } id ? character.GetRequiredComponent<ClassComponent>().GetClassByRegistration(id)?.Level : null;
    }

    private static readonly Dictionary<string, string> AbilityNames = new()
    {
        ["str"] = "Strength", ["strength"] = "Strength",
        ["dex"] = "Dexterity", ["dexterity"] = "Dexterity",
        ["con"] = "Constitution", ["constitution"] = "Constitution",
        ["int"] = "Intelligence", ["intelligence"] = "Intelligence",
        ["wis"] = "Wisdom", ["wisdom"] = "Wisdom",
        ["cha"] = "Charisma", ["charisma"] = "Charisma",
    };

    private static readonly Regex AuroraSave = new(@"^(strength|dexterity|constitution|intelligence|wisdom|charisma):save\b");
}
