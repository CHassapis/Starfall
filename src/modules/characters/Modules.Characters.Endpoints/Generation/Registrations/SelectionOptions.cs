using Starlights.Modules.Characters.Data;
using Starlights.Modules.Characters.Domain;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Domain.Registrations;
using Starlights.Modules.Characters.Endpoints.Models;
using Starlights.Modules.Elements.Integration;
using Starlights.Modules.Elements.Integration.Models;
using Starlights.Modules.Characters.Services.Processing;
using Starlights.Modules.Characters.Services.Statistics;
using Starlights.Platform.Data;

namespace Starlights.Modules.Characters.Endpoints.Generation.Registrations;

/// <summary>An option of a choice: the element, and whether the character may take it now (its own requirements).</summary>
public sealed record SelectionOption(ElementDataModel Element, bool Eligible);

/// <summary>
/// The options of one choice slot, worked out once for the options list and for registering a pick, so a pick the
/// list would not offer (another choice's element, a book left out, a duplicate) or would mark as not yet available
/// is refused the same way the list leaves it out.
/// </summary>
public sealed class SelectionOptions
{
    private readonly IElementsModuleQueries _elements;
    private readonly ISpellIndex _spells;
    private readonly StatisticsCalculator _statistics;

    public SelectionOptions(IElementsModuleQueries elements, ISpellIndex spells, StatisticsCalculator statistics)
    {
        _elements = elements;
        _spells = spells;
        _statistics = statistics;
    }

    /// <summary>The slot's options in the list's order (the current pick first, then the eligible ones).</summary>
    public async Task<List<SelectionOption>> ForAsync(Character character, IReadOnlyCollection<Registration> characterRegistrations, RegistrationSelectionRule selectionRule, CancellationToken ct)
    {
        // narrow the options by the rule's supports expression, which lives on the rule definition of the owning element
        var owner = characterRegistrations.Single(x => x.Id == selectionRule.ParentRegistrationId);
        var ownerElement = await _elements.GetElementWithRules(owner.AssociatedElementId);
        var supports = ownerElement?.SelectionRules.SingleOrDefault(x => x.RuleId == selectionRule.AssociatedSelectionRuleId.Value)?.Supports;

        var elements = await SpellOptionsAsync(character, characterRegistrations, owner, selectionRule, supports, ct)
            ?? await _elements.GetSelectionOptions(selectionRule.ElementType, supports);

        // like Aurora: leave out what the character already has (a skill it is proficient in, a feat it took),
        // except this slot's own pick and what may be taken again (Aurora's "allow duplicate"), and list repeatable copies of an element (the nine "Skilled") once
        var owned = characterRegistrations.Select(r => r.AssociatedElementId.Value).ToHashSet();
        var current = selectionRule.SelectedOption?.Value;
        // a choice only one edition's books fill stays open for the other edition: when none of the ticked books
        // offer anything, every book counts. Gods are setting lore, not rules (the 2024 Player's Handbook has no
        // pantheons), so a deity can come from any book.
        // a spell or language the character has from one edition's book rules out the other edition's copy (Acid Splash twice)
        var ownedNames = characterRegistrations.Where(r => r.AssociatedElementType is "Spell" or "Language" && r.AssociatedElementId.Value != current)
            .Select(r => (r.AssociatedElementType, r.AssociatedElementName)).ToHashSet();
        var allowed = elements.Where(e => e.Id == current || e.AllowDuplicate || !owned.Contains(e.Id) && !ownedNames.Contains((selectionRule.ElementType, e.Name))).ToList();
        if (selectionRule.ElementType != "Deity" && allowed.Any(e => !character.RestrictedSources.Contains(e.Source)))
        {
            allowed = allowed.Where(e => e.Id == current || !character.RestrictedSources.Contains(e.Source)).ToList();
        }

        // like Aurora: an option's own requirements ("[level:artificer:6]" on a magic item plan, a feat's Strength 13)
        // decide whether the character can take it now; the others are listed after it, marked, so the player sees
        // what a later level brings. An option never counts against itself ("not if you have Quickened Spell" is
        // about taking it twice), and of the repeatable copies the one the character can take now is offered.
        // Taking another option gives the current pick back first, with all it brought: "no other Dragonmark feat"
        // does not stand in the way of changing one Dragonmark feat for another
        StatisticValuesGroupCollection? statistics = null;
        var values = CharacterRequirementValues.For(character, () => characterRegistrations, () => statistics ??= _statistics.Calculate(character, [.. characterRegistrations]).Statistics);
        var pick = characterRegistrations.FirstOrDefault(r => r.Id == selectionRule.SelectionRegistrationId);
        var kept = pick is null ? owned : characterRegistrations.Except(RegistrationManager.Subtree(pick, characterRegistrations)).Select(r => r.AssociatedElementId.Value).ToHashSet();
        bool Eligible(ElementDataModel e) =>
            string.IsNullOrWhiteSpace(e.PrerequisiteRequirements)
            || RequirementsExpression.Evaluate(e.PrerequisiteRequirements, id => id != e.Id && (e.Id == current ? owned : kept).Contains(id), values);

        var seen = new HashSet<(string, string?)>();
        var options = allowed
            .Select(e => (Element: e, Eligible: Eligible(e)))
            .OrderByDescending(o => o.Element.Id == current)
            .ThenByDescending(o => o.Eligible)
            .Where(o => seen.Add((o.Element.Name, o.Element.Source)))
            .OrderByDescending(o => o.Eligible)
            .ThenBy(o => o.Element.Name, StringComparer.OrdinalIgnoreCase)
            .ThenBy(o => o.Element.Source)
            .ToList();


        return options.ConvertAll(o => new SelectionOption(o.Element, o.Eligible));
    }

    /// <summary>
    /// A spell selection like Aurora's "$(spellcasting:list), $(spellcasting:slots)": the spells on this character's
    /// lists for that spellcasting (with lists added by features such as Magical Secrets) of the levels it has slots
    /// for; a number is a spell level ("…, 0" is cantrips). Null when it is not such a selection or cannot be worked
    /// out, so the plain supports filter applies instead.
    /// </summary>
    private async Task<List<ElementDataModel>?> SpellOptionsAsync(
        Character character,
        IReadOnlyCollection<Registration> registrations,
        Registration owner,
        RegistrationSelectionRule selectionRule,
        string? supports,
        CancellationToken ct)
    {
        if (!string.Equals(selectionRule.ElementType, "Spell", StringComparison.OrdinalIgnoreCase) || string.IsNullOrWhiteSpace(supports))
        {
            return null;
        }

        // without placeholders only the numbers need reading as spell levels ("0,Cleric": a cleric cantrip)
        if (!supports.Contains("$(spellcasting:", StringComparison.OrdinalIgnoreCase))
        {
            return await Keep(await _spells.GetSpellOptionsAsync(supports, [], [], ct));
        }

        var definitions = await _spells.GetSpellcastingAsync(registrations.Select(r => r.AssociatedElementId.Value).Distinct().ToList(), ct);
        var spellcasting = await _spells.GetSelectSpellcastingAsync(owner.AssociatedElementId.Value, selectionRule.Name, ct);
        var own = definitions.Where(d => spellcasting is null ? !d.Extend : string.Equals(d.Name, spellcasting, StringComparison.OrdinalIgnoreCase)).ToList();
        var lists = own.Where(d => !d.Extend).SelectMany(d => d.Lists).Concat(own.Where(d => d.Extend).SelectMany(d => d.Extends)).Distinct().ToList();
        if (lists.Count == 0 && supports.Contains("$(spellcasting:list)", StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        // the spell levels this spellcasting has slots for (its own table; pact magic: up to the pact slot level)
        var statistics = _statistics.Calculate(character, [.. registrations]).Statistics;
        var names = (spellcasting is null ? own.Select(d => d.Name) : [spellcasting]).Select(n => n.ToLowerInvariant().Replace(' ', '-')).Distinct().ToList();
        var levels = new SortedSet<int>();
        foreach (var name in names)
        {
            for (var level = 1; level <= 9; level++)
            {
                if (statistics.TryGetGroup($"{name}:spellcasting:slots:{level}", out var group) && group.IsCompleted && group.Sum() > 0)
                {
                    levels.Add(level);
                }
            }
            if (statistics.TryGetGroup($"{name}:spellcasting:slot", out var pact) && pact.IsCompleted)
            {
                for (var level = 1; level <= pact.Sum(); level++)
                {
                    levels.Add(level);
                }
            }
        }

        return await Keep(await _spells.GetSpellOptionsAsync(supports, lists, levels, ct));

        async Task<List<ElementDataModel>> Keep(List<SpellInfo> spells)
        {
            var ids = spells.Select(s => s.Id).ToHashSet();
            if (selectionRule.SelectedOption?.Value is { } picked)
            {
                // an earlier pick stays offered even if it no longer fits (a changed level, an updated book)
                ids.Add(picked);
            }
            return (await _elements.GetSelectionOptions(selectionRule.ElementType, null)).Where(e => ids.Contains(e.Id)).ToList();
        }
    }
}
