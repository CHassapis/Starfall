using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Domain.Registrations;
using Starlights.Modules.Characters.Services.Processing;
using Starlights.Modules.Characters.Services.Statistics;
using Starlights.Modules.Elements.Integration.Models;

namespace Starlights.Modules.Characters.Endpoints.Generation.Registrations;

/// <summary>
/// Whether a character meets what an element it picks asks for: one judge for the options list, for registering a pick
/// and for marking the picks it has.
/// </summary>
internal sealed class PickRequirements(Character character, IReadOnlyCollection<Registration> registrations, StatisticsCalculator calculator)
{
    private readonly Lazy<StatisticValuesGroupCollection> _statistics = new(() => calculator.Calculate(character, [.. registrations]).Statistics);

    /// <summary>The judge of one choice's options.</summary>
    /// <param name="giver">The registration whose choice it is.</param>
    /// <param name="supports">What the choice offers, as its rule says it.</param>
    /// <param name="pick">
    /// The choice's current pick. It is given back first, with all it brought, so it counts for nothing here: "no other
    /// Dragonmark feat" does not stand in the way of changing one Dragonmark feat for another, and a Dexterity of 13 a feat
    /// raised does not qualify for the feat that replaces it. The pick itself is judged the same way, as when it was made.
    /// </param>
    public Func<ElementDataModel, RequirementJudgement> For(Registration giver, string? supports, Registration? pick)
    {
        var givenBack = pick is null ? [] : RegistrationManager.Subtree(pick, registrations);
        var kept = givenBack.Count == 0 ? registrations : registrations.Except(givenBack).ToList();
        var owned = kept.Select(r => r.AssociatedElementId.Value).ToHashSet();

        // an option never counts against itself ("not if you have Quickened Spell" is about taking it twice)
        return element => RequirementsExpression.Judge(
            element.PrerequisiteRequirements,
            id => id != element.Id && owned.Contains(id),
            CharacterRequirementValues.For(character, () => kept, () => _statistics.Value, CharacterRequirementValues.LevelFor(character, giver, supports, element.Type), givenBack));
    }
}

/// <summary>
/// What the builder says about a pick the character does not plainly meet the requirements of: one of the three, or none.
/// Shown with the pick, which is never removed or changed for it.
/// </summary>
/// <param name="Warning">They are not met now: an older pick after a change, a character built elsewhere.</param>
/// <param name="AskDm">Starfall cannot tell whether they are met (a campaign, an optional rule): the DM decides.</param>
/// <param name="Allowed">Either of the two, and the DM agreed to it, as the player said when taking it.</param>
public sealed record PickNote(string? Warning, string? AskDm, string? Allowed)
{
    public static readonly PickNote None = new(null, null, null);

    /// <param name="needs">What the pick asks for, in words.</param>
    public static PickNote For(RequirementJudgement judgement, string needs, bool allowed) => (judgement, allowed) switch
    {
        ({ Met: true }, _) => None,
        (_, true) => new(null, null, $"Your DM allowed it: it needs {needs}."),
        ({ Unknown: true }, _) => new(null, $"Ask your DM: Starfall cannot check what it needs ({InWords(judgement)}).", null),
        _ => new($"Not legal now: it needs {needs}.", null, null),
    };

    /// <summary>The conditions only the DM can answer, in words ("Planescape Campaign", "Renown 25+").</summary>
    public static string InWords(RequirementJudgement judgement) => string.Join("; ", judgement.AskDm);

    /// <summary>What an element asks for, in words; <paramref name="otherwise"/> when its book gives none.</summary>
    public static string Needs(ElementDataModel element, string otherwise = "a requirement this character does not meet") =>
        string.IsNullOrWhiteSpace(element.Prerequisite) ? otherwise : element.Prerequisite;
}
