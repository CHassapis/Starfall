using Starlights.Modules.Elements.Data;
using Starlights.Modules.Elements.Domain;
using Starlights.Modules.Elements.Domain.Components;
using Starlights.Modules.Elements.Integration;
using Starlights.Modules.Elements.Integration.Models;
using Starlights.Modules.Elements.Integration.Models.Rules;
using Starlights.Modules.Elements.Services.Items;
using Starlights.Platform.Data;

namespace Starlights.Modules.Elements.Services;

internal class ElementsModuleQueries : IElementsModuleQueries
{
    private readonly IPersistence _persistence;

    public ElementsModuleQueries(IPersistence persistence)
    {
        _persistence = persistence;
    }

    public async Task<CharacterCreationDataModel?> GetCharacterCreationElement(Guid uiid)
    {
        var repository = _persistence.GetRepository<IElementsRepository>();
        var element = await repository.GetElementAsync(uiid);
        return element?.AsCharacterCreationDataModel();
    }

    public async Task<List<CharacterCreationDataModel>> GetCharacterCreationElements()
    {
        var repository = _persistence.GetRepository<IElementsRepository>();
        var elements = await repository.GetElementsByTypeAsync(ElementTypeConstants.CharacterCreation);
        return elements.ConvertAll(element => element.AsCharacterCreationDataModel());
    }

    public async Task<ElementDataModel?> GetElementWithRules(Guid elementId)
    {
        var repository = _persistence.GetRepository<IElementsRepository>();
        var element = await repository.GetElementAsync(elementId);
        return element?.AsElementDataModel();
    }

    public async Task<List<IncludeRuleDataModel>> GetElementIncludeRules(Guid elementId)
    {
        var repository = _persistence.GetRepository<IElementsRepository>();
        var element = await repository.GetElementAsync(elementId);
        return element?.AsElementDataModel().IncludeRules ?? [];
    }

    public async Task<AbilityDataModel?> GetAbilityModel(Guid elementId)
    {
        var repository = _persistence.GetRepository<IElementsRepository>();
        var element = await repository.GetElementAsync(elementId);
        return element?.AsAbilityDataModel();
    }

    public async Task<SkillDataModel?> GetSkillModel(Guid elementId)
    {
        var repository = _persistence.GetRepository<IElementsRepository>();
        var element = await repository.GetElementAsync(elementId);
        return element?.AsSkillDataModel();
    }

    public async Task<SavingThrowDataModel?> GetSavingThrowModel(Guid elementId)
    {
        var repository = _persistence.GetRepository<IElementsRepository>();
        var element = await repository.GetElementAsync(elementId);
        return element?.AsSavingThrowDataModel();
    }

    public async Task<List<ElementDataModel>> GetElementsByType(string elementType)
    {
        var repository = _persistence.GetRepository<IElementsRepository>();
        var elements = await repository.GetElementsByTypeAsync(elementType);
        return elements.ConvertAll(e => e.AsElementDataModel());
    }

    public async Task<List<ElementDataModel>> GetSelectionOptions(string elementType, string? supports)
    {
        var repository = _persistence.GetRepository<IElementsRepository>();
        var elements = await repository.GetElementsByTypeAsync(elementType);

        if (!string.IsNullOrWhiteSpace(supports))
        {
            var matches = SupportsExpression.Compile(supports);
            elements = elements.FindAll(e => matches(
                e.GetComponent<SupportsComponent>()?.Supports ?? [],
                e.GetComponent<AuroraSourceComponent>()?.AuroraId));
        }

        return elements.ConvertAll(e => e.AsElementDataModel());
    }

    // rebuilt every few minutes: it only changes when content is imported
    // the requirement caches below are kept per database and content version (bumped by every import, update or
    // removal, as the item catalog and spell index are) and for at most 5 minutes: content imported a moment ago (the
    // nightly import before its reprocess) or another database in the same process (tests run side by side, each with
    // its own) is never judged by requirements read before or elsewhere. An in-memory database isn't cached.
    private static (string Scope, long Version, DateTime Loaded, IReadOnlySet<Guid> Ids)? s_referenced;

    public long ContentVersion => ElementsContentVersion.Current;

    private string? CacheScope => _persistence.GetRepository<IElementsRepository>().CacheScope;

    private static bool Fresh(string? scope, string cachedScope, long version, DateTime loaded) =>
        scope is not null && scope == cachedScope && version == ElementsContentVersion.Current && DateTime.UtcNow - loaded < TimeSpan.FromMinutes(5);

    public async Task<IReadOnlySet<Guid>> GetElementsReferencedByRequirements()
    {
        var scope = CacheScope;
        if (s_referenced is { } cached && Fresh(scope, cached.Scope, cached.Version, cached.Loaded))
        {
            return cached.Ids;
        }

        var version = ElementsContentVersion.Current;
        var repository = _persistence.GetRepository<IElementsRepository>();
        var requirements = await repository.GetRuleRequirementsAsync();
        // an element's own requirements too: gaining a subclass's "… Feature Replacement" switches off the class
        // feature that requires its absence. Only those of what a rule grants: what a player picks is judged when it is
        // picked, and stays (a damaging cantrip opens Agonizing Blast, and changes nothing the character has)
        var granted = await repository.GetIncludedElementsAsync();
        var own = (await GetElementRequirements()).Where(r => granted.Contains(r.Key)).Select(r => r.Value);
        var ids = requirements.Concat(own)
            .SelectMany(r => r.Split([',', '|', '!', '(', ')', ' '], StringSplitOptions.RemoveEmptyEntries))
            .Select(term => Guid.TryParse(term, out var id) ? id : Guid.Empty)
            .Where(id => id != Guid.Empty)
            .ToHashSet();

        if (scope is not null)
        {
            s_referenced = (scope, version, DateTime.UtcNow, ids);
        }
        return ids;
    }

    private static (string Scope, long Version, DateTime Loaded, IReadOnlyDictionary<Guid, string> Requirements)? s_elementRequirements;

    private const string OptionType = "Option";

    public async Task<IReadOnlyDictionary<Guid, string>> GetElementRequirements()
    {
        var scope = CacheScope;
        if (s_elementRequirements is { } cached && Fresh(scope, cached.Scope, cached.Version, cached.Loaded))
        {
            return cached.Requirements;
        }

        var version = ElementsContentVersion.Current;
        var repository = _persistence.GetRepository<IElementsRepository>();
        // Aurora's Options (the DMG's Firearms, Tasha's customized origin) are settings a player switches on in Aurora.
        // Starfall has no such switch, so a requirement naming one is left out and its element keeps applying as it
        // did before (the Artificer's firearm proficiencies need the Firearms option)
        var options = (await repository.GetElementsByTypeAsync(OptionType) ?? []).Select(e => e.Id.Value).ToHashSet();
        IReadOnlyDictionary<Guid, string> requirements = (await repository.GetElementRequirementsAsync() ?? [])
            .Where(r => options.Count == 0 || !RequirementTerms.Tokenize(r.Value).Any(t => Guid.TryParse(t, out var id) && options.Contains(id)))
            .ToDictionary(r => r.Key, r => r.Value);
        if (scope is not null)
        {
            s_elementRequirements = (scope, version, DateTime.UtcNow, requirements);
        }
        return requirements;
    }

    private static (string Scope, long Version, DateTime Loaded, IReadOnlySet<string> Names)? s_referencedStatistics;

    private static readonly Dictionary<string, string> AbilityAbbreviations = new()
    {
        ["str"] = "strength", ["dex"] = "dexterity", ["con"] = "constitution",
        ["int"] = "intelligence", ["wis"] = "wisdom", ["cha"] = "charisma",
    };

    public async Task<IReadOnlySet<string>> GetStatisticsReferencedByRequirements()
    {
        var scope = CacheScope;
        if (s_referencedStatistics is { } cached && Fresh(scope, cached.Scope, cached.Version, cached.Loaded))
        {
            return cached.Names;
        }

        var version = ElementsContentVersion.Current;
        var requirements = await _persistence.GetRepository<IElementsRepository>().GetRuleRequirementsAsync();
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (System.Text.RegularExpressions.Match m in System.Text.RegularExpressions.Regex.Matches(string.Join(" ", requirements), @"\[([^\]:]+(?::[^\]:]+)*):\d+\]"))
        {
            var name = m.Groups[1].Value.Trim().ToLowerInvariant();
            if (name.StartsWith("equipped", StringComparison.Ordinal) || name is "level" or "character" || name.StartsWith("level:", StringComparison.Ordinal))
            {
                continue;
            }
            names.Add(AbilityAbbreviations.GetValueOrDefault(name, name).Replace(' ', '-'));
        }

        if (scope is not null)
        {
            s_referencedStatistics = (scope, version, DateTime.UtcNow, names);
        }
        return names;
    }

    private static (string Scope, long Version, DateTime Loaded, IReadOnlySet<string> Names)? s_revisedBooks;

    public async Task<IReadOnlySet<string>> GetRevisedBooks()
    {
        var scope = CacheScope;
        if (s_revisedBooks is { } cached && Fresh(scope, cached.Scope, cached.Version, cached.Loaded))
        {
            return cached.Names;
        }
        var version = ElementsContentVersion.Current;
        var names = await RevisedBooks.NamesAsync(_persistence.GetRepository<IElementsRepository>());
        if (scope is not null)
        {
            s_revisedBooks = (scope, version, DateTime.UtcNow, names);
        }
        return names;
    }

    public async Task<List<ElementDataModel>> GetElementsWithRules(IReadOnlyCollection<Guid> elementIds)
    {
        if (elementIds.Count == 0)
        {
            return [];
        }

        var repository = _persistence.GetRepository<IElementsRepository>();
        var elements = await repository.GetElementsByIdsAsync(elementIds);
        return elements.ConvertAll(e => e.AsElementDataModel());
    }

    public async Task<IReadOnlyDictionary<string, string>> GetSourceGroups()
    {
        var rows = await _persistence.GetRepository<IElementsRepository>().GetAuroraSourcesAsync();
        // as the sources list (GetSourcesEndpoint): a book belongs to the folder most of its elements come from
        return rows
            .Where(r => !string.IsNullOrWhiteSpace(r.Source))
            // the same book can be spelled with different capitals in different files
            .GroupBy(r => r.Source!, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.GroupBy(r => r.File.Split('/')[0]).OrderByDescending(f => f.Count()).First().Key, StringComparer.OrdinalIgnoreCase);
    }
}
