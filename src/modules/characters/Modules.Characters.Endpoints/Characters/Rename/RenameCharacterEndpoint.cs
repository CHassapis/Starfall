using FastEndpoints;
using Starlights.Modules.Characters.Data;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Platform.Data;

namespace Starlights.Modules.Characters.Endpoints.Characters.Rename;

public sealed record RenameCharacterRequest
{
    public string? Name { get; init; }
}

public sealed record RenameCharacterResponse(string Name);

/// <summary>
/// Gives a character a new name. Like the story, it is part of the builder's snapshot: with the builder open, Save
/// keeps it and Discard puts the old name back. A locked player's character needs their unlock, as every change does.
/// </summary>
public sealed class RenameCharacterEndpoint : Endpoint<RenameCharacterRequest, RenameCharacterResponse>
{
    private readonly IPersistence _persistence;

    public RenameCharacterEndpoint(IPersistence persistence)
    {
        _persistence = persistence;
    }

    public override void Configure()
    {
        Put("{characterId:guid}/name");
        Group<CharactersGroup>();
        AllowAnonymous();
    }

    public override async Task HandleAsync(RenameCharacterRequest req, CancellationToken ct)
    {
        var name = (req.Name ?? string.Empty).Trim();
        if (name.Length == 0 || name.Length > Character.MaxNameLength)
        {
            AddError($"A character's name must be 1 to {Character.MaxNameLength} characters.");
            await Send.ErrorsAsync(cancellation: ct);
            return;
        }

        var character = await _persistence.GetRepository<ICharactersRepository>().GetCharacterAsync(new CharacterId(Route<Guid>("characterId")));
        if (character is null)
        {
            await Send.NotFoundAsync(ct);
            return;
        }

        character.Rename(name);
        await _persistence.SaveChangesAsync();
        await Send.OkAsync(new RenameCharacterResponse(character.Name), ct);
    }
}
