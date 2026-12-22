using Starlights.Modules.Characters.Domain.Abilities;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Domain.Classes;
using Starlights.Modules.Characters.Domain.Registrations;
using Starlights.Modules.Characters.Services.Statistics;
using Starlights.Modules.Elements.Integration;

namespace Starlights.Modules.Characters.Services.Magic;

/// <summary>
/// The inputs of <see cref="SpellcastingFacts.Build"/> from a character, its registrations and the statistics just
/// calculated for it (the spellcasting endpoint and the calculation trace use the same).
/// </summary>
public static class MagicCharacterFactory
{
    public static MagicCharacter Create(Character character, IReadOnlyCollection<Registration> registrations, StatisticValuesGroupCollection statistics)
    {
        int? Statistic(string name) => statistics.TryGetGroup(name, out var group) && group.IsCompleted ? group.Sum() : null;
        var abilities = character.GetRequiredComponent<AbilitiesComponent>().AbilityScores;
        var classes = character.GetRequiredComponent<ClassComponent>();

        return new MagicCharacter(
            registrations.Select(r => new MagicRegistration(
                r.Id.Value,
                r.ParentRegistrationId?.Value,
                r.AssociatedElementId.Value,
                r.AssociatedElementType,
                r.AssociatedElementName,
                r.SelectionRules.Where(s => s.SelectedOption is not null).Select(s => new MagicSelection(s.Name, s.SelectedOption!.Value)).ToList())).ToList(),
            classes.Classes.Select(c => new MagicClass(c.Registration.Value, c.Name, c.Level)).ToList(),
            Math.Max(1, classes.CalculateCharacterLevel()),
            Statistic("proficiency") ?? 2,
            ability => abilities.FirstOrDefault(a => string.Equals(a.Name, ability, StringComparison.OrdinalIgnoreCase))?.CalculatedModifier ?? 0,
            Statistic,
            character.RestrictedSources.ToList());
    }

    /// <summary>The same character with which of its classes are from the 2024 rules (see <see cref="MagicClass.Revised"/>).</summary>
    public static async Task<MagicCharacter> WithClassRulesAsync(MagicCharacter input, IElementsModuleQueries elements)
    {
        var elementOf = input.Registrations.ToDictionary(r => r.Id, r => r.ElementId);
        var ids = input.Classes.Select(c => elementOf.GetValueOrDefault(c.RegistrationId)).Where(id => id != Guid.Empty).Distinct().ToList();
        if (ids.Count == 0)
        {
            return input;
        }
        var revisedBooks = await elements.GetRevisedBooks();
        var revised = (await elements.GetElementsWithRules(ids)).Where(e => BookRules.Of(e.Source, revisedBooks) == BookRules.Revised).Select(e => e.Id).ToHashSet();
        return input with
        {
            Classes = [.. input.Classes.Select(c => c with { Revised = revised.Contains(elementOf.GetValueOrDefault(c.RegistrationId)) })],
        };
    }
}
