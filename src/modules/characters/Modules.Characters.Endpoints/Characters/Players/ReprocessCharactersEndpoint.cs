using FastEndpoints;
using Starlights.Modules.Characters.Data;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Services.Processing;
using Starlights.Modules.Elements.Integration;
using Starlights.Platform.Data;

namespace Starlights.Modules.Characters.Endpoints.Characters.Players;

public sealed record ReprocessCharactersResponse(int Characters, List<string> Failed);

/// <summary>
/// Runs every character through the builder rules again, so content added or changed since (a new choice such as
/// Deity, an updated book) reaches characters that already exist. Carried items are registered again first, so an
/// item whose content gained (or lost) rules since it was saved applies them. Admin only (checked with the admin paths).
/// </summary>
public sealed class ReprocessCharactersEndpoint : EndpointWithoutRequest<ReprocessCharactersResponse>
{
    private readonly IPersistence _persistence;
    private readonly IRegistrationProcessor _processor;
    private readonly IItemCatalog _catalog;
    private readonly AttachedRegistrations _attached;

    public ReprocessCharactersEndpoint(IPersistence persistence, IRegistrationProcessor processor, IItemCatalog catalog, AttachedRegistrations attached)
    {
        _persistence = persistence;
        _processor = processor;
        _catalog = catalog;
        _attached = attached;
    }

    public override void Configure()
    {
        Post("admin/reprocess-characters");
        AllowAnonymous();
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        var repository = _persistence.GetRepository<ICharactersRepository>();
        var characters = await repository.GetCharactersAsync();
        var catalog = await _catalog.GetAsync(ct);
        var failed = new List<string>();
        var count = 0;
        foreach (var character in characters.ToList())
        {
            await SyncItemsAsync(repository, character.Id, catalog);
            var result = await _processor.ReproccessRegistrations(character.Id);
            if (!result.HasError)
            {
                count++;
            }
            else
            {
                failed.Add(character.Name);
            }
        }

        await Send.OkAsync(new ReprocessCharactersResponse(count, failed), ct);
    }

    /// <summary>The character's item registrations as the catalog now has them, saved under the character's lock.</summary>
    private async Task SyncItemsAsync(ICharactersRepository repository, CharacterId characterId, ItemCatalogSnapshot catalog)
    {
        await using var locked = await repository.LockAsync(characterId.Value);
        var character = await repository.GetCharacterAsync(characterId);
        if (character is null || await _attached.SyncInventoryAsync(character, catalog) is not { } inventory)
        {
            return;
        }
        // the revision stays: registrations belong to the server, and an app with the inventory open may still save
        character.UpdateInventory(inventory);
        await _persistence.SaveChangesAsync();
        await locked.CommitAsync();
    }
}
