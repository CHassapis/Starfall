using FastEndpoints;
using Microsoft.AspNetCore.Http;
using Starlights.Modules.Characters.Data;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Platform.Data;

namespace Starlights.Modules.Characters.Endpoints.Characters.Combat;

/// <summary>The character's state in a fight, for the Battle Action Simulator.</summary>
public sealed class GetCharacterCombatEndpoint : EndpointWithoutRequest<CharacterCombat>
{
    private readonly IPersistence _persistence;

    public GetCharacterCombatEndpoint(IPersistence persistence)
    {
        _persistence = persistence;
    }

    public override void Configure()
    {
        Get("{characterId:guid}/combat");
        Group<CharactersGroup>();
        AllowAnonymous();
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        var character = await _persistence.GetRepository<ICharactersRepository>().GetCharacterAsync(new CharacterId(Route<Guid>("characterId")));
        if (character is null)
        {
            await Send.NotFoundAsync(ct);
            return;
        }

        await Send.OkAsync(character.Combat, ct);
    }
}

/// <summary>
/// Replaces the character's state in a fight (the rules do not depend on it, so nothing is reprocessed). A state
/// made from an older one (its Revision is not the current one, or Received is behind) is refused with 409 and the
/// current state, so a tab left open or a save overtaken by another doesn't undo what happened since; Received,
/// Revision and Applied are never taken from the request.
/// </summary>
public sealed class UpdateCharacterCombatEndpoint : Endpoint<CharacterCombat>
{
    private readonly IPersistence _persistence;

    public UpdateCharacterCombatEndpoint(IPersistence persistence)
    {
        _persistence = persistence;
    }

    public override void Configure()
    {
        Put("{characterId:guid}/combat");
        Group<CharactersGroup>();
        AllowAnonymous();
        // it answers with the saved state, or the current one when something was given to the character meanwhile
        // (for the API description)
        Description(b => b.ClearDefaultProduces().Produces<CharacterCombat>(StatusCodes.Status200OK, "application/json")
            .Produces<CharacterCombat>(StatusCodes.Status409Conflict, "application/json").ProducesProblem(StatusCodes.Status400BadRequest));
    }

    public override async Task HandleAsync(CharacterCombat req, CancellationToken ct)
    {
        if (req.Validate() is { } problem)
        {
            AddError(problem);
            await Send.ErrorsAsync(cancellation: ct);
            return;
        }

        // the Received check and the write happen while no other request (a party member's potion) can change the character
        var characters = _persistence.GetRepository<ICharactersRepository>();
        await using var locked = await characters.LockAsync(Route<Guid>("characterId"));
        var character = await characters.GetCharacterAsync(new CharacterId(Route<Guid>("characterId")));
        if (character is null)
        {
            await Send.NotFoundAsync(ct);
            return;
        }

        // a save made from an older state: another tab, a save still on its way, a party member's potion. A save that
        // names no revision (an API client that does not know them) is checked against Received only, as before.
        var current = character.Combat;
        if (req.Received < current.Received || (req.Revision is int revision && revision != (current.Revision ?? 0)))
        {
            HttpContext.Response.StatusCode = StatusCodes.Status409Conflict;
            await HttpContext.Response.WriteAsJsonAsync(character.Combat, ct);
            return;
        }

        // a save from an app that does not know the player's own resources or favorite rolls sends none: the stored ones are kept
        character.UpdateCombat(req with
        {
            Version = 1,
            Received = current.Received,
            Revision = (current.Revision ?? 0) + 1,
            Applied = current.Applied,
            Resources = req.Resources ?? current.Resources,
            FavoriteRolls = req.FavoriteRolls ?? current.FavoriteRolls,
            PendingSaves = req.PendingSaves ?? current.PendingSaves,
        });
        await _persistence.SaveChangesAsync();
        await locked.CommitAsync();
        await Send.OkAsync(character.Combat, ct);
    }
}
