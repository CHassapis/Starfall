using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Domain.Registrations;
using Starlights.Modules.Characters.Services.Calculation;

namespace Starlights.Modules.Characters.Services.Statistics;

/// <summary>
/// Provides context for statistics processors.
/// </summary>
public sealed class StatisticsProcessorContext
{
    private readonly List<string> _errors = [];

    public StatisticsProcessorContext(Character character, List<Registration> registrations)
    {
        Character = character;
        Registrations = registrations;
        RegistrationLookup = registrations.ToDictionary(r => r.Id, r => r.AssociatedElementName);
        ItemStacking = registrations
            .Where(r => r.ParentRegistrationId is null && ItemTypes.Contains(r.AssociatedElementType))
            .ToDictionary(r => r.Id, r => $"{ItemFamily(r.AssociatedElementName)} (the same item)");
    }

    /// <summary>
    /// Gets the character for whom statistics are being processed.
    /// </summary>
    public Character Character { get; }

    /// <summary>
    /// Gets all registrations relevant to the character from which statistics can be derived.
    /// </summary>
    public IReadOnlyCollection<Registration> Registrations { get; }

    /// <summary>
    /// The statistics collection being built, modified, and processed.
    /// </summary>
    public StatisticValuesGroupCollection Statistics { get; } = [];

    /// <summary>Where the calculation writes down how it worked each value out; null when nobody asked.</summary>
    public StatisticsTraceRecorder? Trace { get; init; }

    /// <summary>
    /// A lookup dictionary mapping registration IDs to their associated element names use for display purpose.
    /// </summary>
    public IReadOnlyDictionary<RegistrationId, string> RegistrationLookup { get; }

    /// <summary>
    /// The stacking group of a carried item's own rules that name none: the item, whatever its +N ("Ring of
    /// Protection", "Wand of the War Mage" for its +1 and +2). Two copies of one magic item, or two of one kind, do
    /// not add up (Dungeon Master's Guide: the effects of the same magic item don't stack); different items still do.
    /// </summary>
    public IReadOnlyDictionary<RegistrationId, string> ItemStacking { get; }

    /// <summary>A rule's stacking group: its own bonus name, or, for a carried item's rule without one, the item's.</summary>
    public string? StackingOf(RegistrationStatisticRule rule) =>
        rule.HasStackingBonus() ? rule.StackingBonus : ItemStacking.GetValueOrDefault(rule.ParentRegistrationId);

    private static readonly HashSet<string> ItemTypes = new(["Magic Item", "Item", "Weapon", "Armor"], StringComparer.OrdinalIgnoreCase);

    /// <summary>"Wand of the War Mage, +2" → "Wand of the War Mage"; "Shield (+2)" → "Shield".</summary>
    internal static string ItemFamily(string name) =>
        System.Text.RegularExpressions.Regex.Replace(name, @"\s*(,\s*)?\(?\+\d+\)?\s*$", string.Empty).Trim();

    /// <summary>
    /// Gets a read-only list of error messages.
    /// </summary>
    public IReadOnlyList<string> Errors => _errors;

    /// <summary>
    /// Adds an error message to the collection of errors.
    /// </summary>
    public void AddError(string errorMessage)
    {
        ArgumentNullException.ThrowIfNull(errorMessage);
        _errors.Add(errorMessage);
    }

    /// <summary>
    /// Gets a value indicating whether any errors are present.
    /// </summary>
    public bool HasErrors => _errors.Count > 0;
}
