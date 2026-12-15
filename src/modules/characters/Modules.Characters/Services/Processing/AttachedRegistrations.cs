using Microsoft.Extensions.Logging;
using Starlights.Modules.Characters.Data;
using Starlights.Modules.Characters.Domain;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Domain.Registrations;
using Starlights.Modules.Elements.Integration;
using Starlights.Platform.Data;

namespace Starlights.Modules.Characters.Services.Processing;

/// <summary>
/// Registrations for things attached to a character outside the build: active magic items and extras (an
/// additional feat, an optional class feature). They are parentless registrations, like the character creation
/// root, so the rules engine applies their rules (a Cloak of Protection's +1 to saves, a granted spell) the same
/// way as a class feature's. The caller keeps the returned registration id and saves the changes.
/// </summary>
public sealed class AttachedRegistrations
{
    private readonly IPersistence _persistence;
    private readonly IRegistrationManager _manager;
    private readonly IElementsModuleQueries _elements;
    private readonly ILogger<AttachedRegistrations> _logger;

    public AttachedRegistrations(IPersistence persistence, IRegistrationManager manager, IElementsModuleQueries elements, ILogger<AttachedRegistrations> logger)
    {
        _persistence = persistence;
        _manager = manager;
        _elements = elements;
        _logger = logger;
    }

    /// <summary>
    /// Makes the character have (or not have) a registration of the element; returns the id to keep, or null.
    /// A registration of another element, or one that should not exist, is removed with everything it brought.
    /// </summary>
    public async Task<Guid?> SyncAsync(CharacterId characterId, Guid? currentRegistrationId, Guid? elementId, bool shouldExist)
    {
        var registrations = _persistence.GetRepository<IRegistrationRepository>();
        var current = currentRegistrationId is { } id ? await registrations.GetRegistrationAsync(new RegistrationId(id)) : null;
        if (current is not null && (current.CharacterId != characterId || current.ParentRegistrationId is not null))
        {
            // not one of ours: never touch registrations of the build
            _logger.LogWarning("registration {RegistrationId} is not an attached registration of character {CharacterId}; ignoring it", currentRegistrationId, characterId);
            current = null;
        }

        if (current is not null && (!shouldExist || current.AssociatedElementId.Value != elementId))
        {
            await _manager.Unregister(current);
            current = null;
        }

        if (current is null && shouldExist && elementId is { } element)
        {
            var definition = await _elements.GetElementWithRules(element);
            if (definition is null)
            {
                _logger.LogWarning("element {ElementId} for an attached registration does not exist", element);
                return null;
            }

            var registration = Registration.Create(characterId, new(definition.Id), definition.Name, definition.Type);
            await _manager.Register(registration);
            return registration.Id.Value;
        }

        return current?.Id.Value;
    }

    /// <summary>
    /// Whether an inventory entry's element is registered (its rules apply): an item whose element has rules, while
    /// it is active, i.e. equipped, and attuned too when it needs attunement (as Aurora applies them: an attuned
    /// cloak in the pack protects nobody). Mundane weapons and armor are not: the sheet works them out from the catalog.
    /// </summary>
    public static bool ShouldRegister(InventoryItem entry, ItemInfo? info) =>
        info is { HasRules: true, BuildOption: false } && !entry.Stored && entry.Equipped is not null
        && (info.Magic?.Attunement != true || entry.Attuned);

    /// <summary>
    /// Brings every entry's registration in line with the catalog as it is now: an item whose content gained rules
    /// since it was saved (a correction, an edited homebrew item) gets them, one that lost them gives them back.
    /// Returns the inventory with the registrations to keep, or null when nothing changed. The caller holds the
    /// character's lock and saves.
    /// </summary>
    public async Task<CharacterInventory?> SyncInventoryAsync(Character character, ItemCatalogSnapshot catalog)
    {
        var changed = false;
        var items = new List<InventoryItem>(character.Inventory.Items.Count);
        foreach (var entry in character.Inventory.Items)
        {
            var info = entry.ElementId is { } elementId ? catalog.Find(elementId) : null;
            var registration = await SyncAsync(character.Id, entry.RegistrationId, entry.ElementId, ShouldRegister(entry, info));
            changed |= registration != entry.RegistrationId;
            items.Add(entry with { RegistrationId = registration });
        }
        return changed ? character.Inventory with { Items = items } : null;
    }

    /// <summary>Removes an attached registration (and everything it brought), if it still exists.</summary>
    public async Task RemoveAsync(CharacterId characterId, Guid registrationId)
    {
        var registration = await _persistence.GetRepository<IRegistrationRepository>().GetRegistrationAsync(new RegistrationId(registrationId));
        if (registration is not null && registration.CharacterId == characterId && registration.ParentRegistrationId is null)
        {
            await _manager.Unregister(registration);
        }
    }
}
