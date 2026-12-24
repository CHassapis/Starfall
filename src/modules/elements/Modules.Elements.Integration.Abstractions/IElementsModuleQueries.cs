using Starlights.Modules.Elements.Integration.Models;
using Starlights.Modules.Elements.Integration.Models.Rules;

namespace Starlights.Modules.Elements.Integration;

/// <summary>
/// Represents the (read-only) queries available from the Elements module, usually for character creation.
/// </summary>
public interface IElementsModuleQueries
{
    /// <summary>
    /// Retrieves a character creation element by its unique identifier.
    /// </summary>
    Task<CharacterCreationDataModel?> GetCharacterCreationElement(Guid elementId);

    /// <summary>
    /// Retrieves a list of all character creation elements available in the system.
    /// </summary>
    Task<List<CharacterCreationDataModel>> GetCharacterCreationElements();

    /// <summary>
    /// Retrieves an element header with rules by its unique identifier.
    /// </summary>
    Task<ElementDataModel?> GetElementWithRules(Guid elementId);

    /// <summary>
    /// Retrieves a list of include rules for a specific element by its unique identifier.
    /// </summary>
    Task<List<IncludeRuleDataModel>> GetElementIncludeRules(Guid elementId);

    /// <summary>
    /// Retrieves an ability model by its unique identifier.
    /// </summary>
    Task<AbilityDataModel?> GetAbilityModel(Guid elementId);

    /// <summary>
    /// Retrieves a skill model by its unique identifier.
    /// </summary>
    Task<SkillDataModel?> GetSkillModel(Guid elementId);

    /// <summary>
    /// Retrieves a savnng throw model by its unique identifier.
    /// </summary>
    Task<SavingThrowDataModel?> GetSavingThrowModel(Guid elementId);

    /// <summary>
    /// Retrieves a list of elements by their type.
    /// </summary>
    Task<List<ElementDataModel>> GetElementsByType(string elementType);

    /// <summary>
    /// The elements of a type that satisfy a selection rule's supports expression (all of them when it is empty).
    /// </summary>
    Task<List<ElementDataModel>> GetSelectionOptions(string elementType, string? supports);

    /// <summary>
    /// Retrieves several elements with their rules in one go (e.g. everything a character has registered).
    /// </summary>
    Task<List<ElementDataModel>> GetElementsWithRules(IReadOnlyCollection<Guid> elementIds);

    /// <summary>
    /// Goes up whenever content is imported, updated or removed while the server runs: what was worked out from the
    /// content under another number may no longer hold.
    /// </summary>
    long ContentVersion { get; }

    /// <summary>
    /// The official books released since the 2024 rules whose names don't say so (Eberron: Forge of the Artificer),
    /// by name in any capitals; the "(2024)" books are not in it.
    /// </summary>
    Task<IReadOnlySet<string>> GetRevisedBooks();

    /// <summary>
    /// The elements some rule's requirements, or the own requirements of an element that some rule grants, refer to: when
    /// a character gains or loses one of these, its other rules and the elements granted to it have to be looked at again.
    /// </summary>
    Task<IReadOnlySet<Guid>> GetElementsReferencedByRequirements();

    /// <summary>
    /// Each element's own requirements (Aurora's &lt;requirements&gt; on the element), by element id, for the elements
    /// that have one. They decide whether a grant of the element applies: a 2024 class feature that a subclass
    /// replaces requires that the character does not have the subclass's "… Feature Replacement" grant.
    /// </summary>
    Task<IReadOnlyDictionary<Guid, string>> GetElementRequirements();

    /// <summary>
    /// The statistics that rules' requirements test ("[innate speed:1]" → "innate-speed", "[str:13]" → "strength"):
    /// a character gaining a rule for one of them must be worked out again.
    /// </summary>
    Task<IReadOnlySet<string>> GetStatisticsReferencedByRequirements();

    /// <summary>
    /// Each source book's group, the content repository's top folder most of its elements come from (core,
    /// supplements, unearthed-arcana, homebrew, …), as the sources list shows them.
    /// </summary>
    Task<IReadOnlyDictionary<string, string>> GetSourceGroups();
}
