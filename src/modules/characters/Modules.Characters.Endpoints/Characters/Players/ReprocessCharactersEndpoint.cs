using FastEndpoints;
using Starlights.Modules.Characters.Services.Processing;

namespace Starlights.Modules.Characters.Endpoints.Characters.Players;

public sealed record ReprocessCharactersResponse(int Characters, List<string> Failed);

/// <summary>
/// Runs every character through the builder rules again (<see cref="CharacterReprocessing"/>), after content was imported
/// or changed. Carried items are registered again first, so an item whose content gained (or lost) rules since it was
/// saved applies them. Admin only (checked with the admin paths).
/// </summary>
public sealed class ReprocessCharactersEndpoint : EndpointWithoutRequest<ReprocessCharactersResponse>
{
    private readonly CharacterReprocessing _reprocessing;

    public ReprocessCharactersEndpoint(CharacterReprocessing reprocessing) => _reprocessing = reprocessing;

    public override void Configure()
    {
        Post("admin/reprocess-characters");
        AllowAnonymous();
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        var result = await _reprocessing.RunAsync(ct);
        await Send.OkAsync(new ReprocessCharactersResponse(result.Characters, [.. result.Failed]), ct);
    }
}
