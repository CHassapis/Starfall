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

    /// <summary>The same character with its classes' books filled in (see <see cref="MagicClass.Source"/>).</summary>
    public static async Task<MagicCharacter> WithClassSourcesAsync(MagicCharacter input, IElementsModuleQueries elements)
    {
        var elementOf = input.Registrations.ToDictionary(r => r.Id, r => r.ElementId);
        var ids = input.Classes.Select(c => elementOf.GetValueOrDefault(c.RegistrationId)).Where(id => id != Guid.Empty).Distinct().ToList();
        if (ids.Count == 0)
        {
            return input;
        }
        var sources = (await elements.GetElementsWithRules(ids)).ToDictionary(e => e.Id, e => e.Source);
        return input with
        {
            Classes = [.. input.Classes.Select(c => c with { Source = sources.GetValueOrDefault(elementOf.GetValueOrDefault(c.RegistrationId)) })],
        };
    }
}
