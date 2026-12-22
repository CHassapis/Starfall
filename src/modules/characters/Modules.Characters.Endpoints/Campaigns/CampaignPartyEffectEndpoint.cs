using FastEndpoints;
using Microsoft.AspNetCore.Http;
using Starlights.Modules.Characters.Data;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Endpoints.Characters.Magic;
using Starlights.Modules.Characters.Services.Campaigns;
using Starlights.Modules.Characters.Services.Players;
using Starlights.Modules.Elements.Integration;
using Starlights.Platform.Data;

namespace Starlights.Modules.Characters.Endpoints.Campaigns;

/// <summary>The DM's changes to party members (see <see cref="PartyCombat"/>); RequestId (a UUID) makes a repeated request change nothing.</summary>
public sealed record PartyEffectRequest(string? RequestId, List<PartyEffectTarget>? Targets);

public sealed record PartyEffectResponse(List<PartyEffectResult> Results);

/// <summary>A party member's damage resistances, immunities and vulnerabilities, for the DM's damage on the encounter page.</summary>
public sealed record PartyDefenses(Guid CharacterId, List<string> Resistances, List<string> Immunities, List<string> Vulnerabilities);

public sealed record PartyDefensesResponse(List<PartyDefenses> Party);

/// <summary>
/// The DM damages, heals, gives temporary hit points to, or puts a condition on party members from the encounter
/// page: in their own fight states, which their simulators and sheets show. Every character changed is held for the
/// request (one transaction: all of it is written or none), checked first (damage needs the hit point maximum the
/// character's simulator worked out), and counted as a change from outside, so a player's open tab remakes its own
/// change on top. The answer gives each character's hit points and what the damage did (0 hit points, death saves,
/// the concentration save's DC).
/// </summary>
public sealed class PartyEffectEndpoint : Endpoint<PartyEffectRequest, PartyEffectResponse>
{
    private readonly IPersistence _persistence;
    private readonly PlayerAccess _access;

    public PartyEffectEndpoint(IPersistence persistence, PlayerAccess access)
    {
        _persistence = persistence;
        _access = access;
    }

    public override void Configure()
    {
        Post("{campaignId:guid}/party-effect");
        Group<CampaignsGroup>();
        AllowAnonymous();
    }

    public override async Task HandleAsync(PartyEffectRequest req, CancellationToken ct)
    {
        if (!await CampaignAccess.IsDmAsync(HttpContext, _access, Route<Guid>("campaignId")))
        {
            await Send.ForbiddenAsync(ct);
            return;
        }
        var campaign = await _persistence.GetRepository<ICampaignsRepository>().GetCampaignAsync(Route<Guid>("campaignId"));
        if (campaign is null)
        {
            await Send.NotFoundAsync(ct);
            return;
        }
        if (PartyCombat.Validate(campaign, req.RequestId, req.Targets) is { } invalid)
        {
            AddError(invalid);
            await Send.ErrorsAsync(cancellation: ct);
            return;
        }

        var byCharacter = req.Targets!.GroupBy(t => t.CharacterId).ToList();
        var characters = _persistence.GetRepository<ICharactersRepository>();
        await using var locked = await characters.LockAsync([.. byCharacter.Select(g => g.Key)]);
        var loaded = new List<(Character Character, List<PartyEffectTarget> Targets)>();
        foreach (var group in byCharacter)
        {
            var character = await characters.GetCharacterAsync(new CharacterId(group.Key));
            var problem = character is null ? "A character of the party was removed from Starfall." : PartyCombat.Problem(character.Name, character.Combat, group);
            if (problem is not null)
            {
                // nothing is written: the lock rolls back
                AddError(problem);
                await Send.ErrorsAsync(cancellation: ct);
                return;
            }
            loaded.Add((character!, [.. group]));
        }

        var results = new List<PartyEffectResult>();
        foreach (var (character, targets) in loaded)
        {
            if (character.Combat.HasApplied(req.RequestId))
            {
                results.Add(PartyCombat.Result(character.Id.Value, character.Name, character.Combat, null, repeated: true));
                continue;
            }
            var before = character.Combat;
            var (state, damage) = PartyCombat.Apply(before, targets, req.RequestId!);
            character.UpdateCombat(state);
            results.Add(PartyCombat.Result(character.Id.Value, character.Name, state, damage, repeated: false, before));
        }
        await _persistence.SaveChangesAsync();
        await locked.CommitAsync();
        await Send.OkAsync(new PartyEffectResponse(results), ct);
    }
}

/// <summary>The DM's undo of one party effect (see <see cref="PartyCombat.Undo"/>): Revision is the one the effect left.</summary>
public sealed record PartyUndoRequest(string? RequestId, Guid CharacterId, int Revision, PartySnapshot? Before);

/// <summary>
/// The DM takes back a party effect from the encounter's history: the character's state as it was before, only while
/// nothing changed it since (409 and the current figures otherwise). Held and checked like the effect itself.
/// </summary>
public sealed class PartyUndoEndpoint : Endpoint<PartyUndoRequest, PartyEffectResult>
{
    private readonly IPersistence _persistence;
    private readonly PlayerAccess _access;

    public PartyUndoEndpoint(IPersistence persistence, PlayerAccess access)
    {
        _persistence = persistence;
        _access = access;
    }

    public override void Configure()
    {
        Post("{campaignId:guid}/party-effect/undo");
        Group<CampaignsGroup>();
        AllowAnonymous();
    }

    public override async Task HandleAsync(PartyUndoRequest req, CancellationToken ct)
    {
        if (!await CampaignAccess.IsDmAsync(HttpContext, _access, Route<Guid>("campaignId")))
        {
            await Send.ForbiddenAsync(ct);
            return;
        }
        var campaign = await _persistence.GetRepository<ICampaignsRepository>().GetCampaignAsync(Route<Guid>("campaignId"));
        if (campaign is null)
        {
            await Send.NotFoundAsync(ct);
            return;
        }
        if (req.RequestId is null || !PartyItemEffect.ValidRequestId(req.RequestId) || req.Before is null || !campaign.Party.Contains(req.CharacterId))
        {
            AddError("An undo needs a request id, a party member and what it was before.");
            await Send.ErrorsAsync(cancellation: ct);
            return;
        }
        var characters = _persistence.GetRepository<ICharactersRepository>();
        await using var locked = await characters.LockAsync(req.CharacterId);
        var character = await characters.GetCharacterAsync(new CharacterId(req.CharacterId));
        if (character is null)
        {
            await Send.NotFoundAsync(ct);
            return;
        }
        if (character.Combat.HasApplied(req.RequestId))
        {
            await Send.OkAsync(PartyCombat.Result(character.Id.Value, character.Name, character.Combat, null, repeated: true), ct);
            return;
        }
        var undone = PartyCombat.Undo(character.Combat, req.Revision, req.Before, req.RequestId);
        if (undone is null)
        {
            HttpContext.Response.StatusCode = StatusCodes.Status409Conflict;
            await HttpContext.Response.WriteAsJsonAsync(PartyCombat.Result(character.Id.Value, character.Name, character.Combat, null, repeated: false), ct);
            return;
        }
        if (undone.Validate() is { } problem)
        {
            AddError(problem);
            await Send.ErrorsAsync(cancellation: ct);
            return;
        }
        character.UpdateCombat(undone);
        await _persistence.SaveChangesAsync();
        await locked.CommitAsync();
        await Send.OkAsync(PartyCombat.Result(character.Id.Value, character.Name, undone, null, repeated: false), ct);
    }
}

/// <summary>The party's damage resistances, immunities and vulnerabilities, for the DM (to suggest how damage applies).</summary>
public sealed class PartyDefensesEndpoint : EndpointWithoutRequest<PartyDefensesResponse>
{
    private readonly IPersistence _persistence;
    private readonly PlayerAccess _access;
    private readonly ISpellIndex _spells;

    public PartyDefensesEndpoint(IPersistence persistence, PlayerAccess access, ISpellIndex spells)
    {
        _persistence = persistence;
        _access = access;
        _spells = spells;
    }

    public override void Configure()
    {
        Get("{campaignId:guid}/party-defenses");
        Group<CampaignsGroup>();
        AllowAnonymous();
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        if (!await CampaignAccess.IsDmAsync(HttpContext, _access, Route<Guid>("campaignId")))
        {
            await Send.ForbiddenAsync(ct);
            return;
        }
        var campaign = await _persistence.GetRepository<ICampaignsRepository>().GetCampaignAsync(Route<Guid>("campaignId"));
        if (campaign is null)
        {
            await Send.NotFoundAsync(ct);
            return;
        }
        var party = new List<PartyDefenses>();
        foreach (var id in campaign.Party)
        {
            var d = await CharacterDefenses.ReadAsync(_persistence, _spells, new CharacterId(id), ct);
            party.Add(new PartyDefenses(id, d.Resistances, d.Immunities, d.Vulnerabilities));
        }
        await Send.OkAsync(new PartyDefensesResponse(party), ct);
    }
}
