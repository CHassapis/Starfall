using FastEndpoints;
using Starlights.Modules.Elements.Data;
using Starlights.Modules.Elements.Integration;
using Starlights.Platform.Data;

namespace Starlights.Modules.Elements.Endpoints.Compendium;

/// <param name="Rules">"2024" or "2014": which rules the book follows (<see cref="BookRules"/>).</param>
public sealed record SourceModel(string Name, string Group, int Elements, string Rules);

public sealed record GetSourcesResponse(List<SourceModel> Sources);

/// <summary>
/// The source books of the imported content, grouped by the content repository's top folder (core,
/// supplements, unearthed-arcana, …) — what a character's Sources section lets you tick. A book marked as playtest
/// material in its Aurora Source element is filed under unearthed-arcana wherever it lives (<see cref="SourceBookGroups"/>).
/// </summary>
public sealed class GetSourcesEndpoint : EndpointWithoutRequest<GetSourcesResponse>
{
    private static readonly string[] GroupOrder = ["core", "supplements", "collaborations", "5etools", "unearthed-arcana", "pull-requests"];

    private readonly IPersistence _persistence;

    public GetSourcesEndpoint(IPersistence persistence)
    {
        _persistence = persistence;
    }

    public override void Configure()
    {
        Get("/sources");
        AllowAnonymous();
        Group<ElementsGroup>();
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        var repository = _persistence.GetRepository<IElementsRepository>();
        var rows = await repository.GetAuroraSourcesAsync();
        // a book belongs to the folder most of its elements come from; a playtest book to "unearthed-arcana"
        var groups = SourceBookGroups.Of(rows, await SourceBookGroups.PlaytestBooksAsync(repository));

        var revised = await RevisedBooks.NamesAsync(repository);

        static int Rank(string group) => Array.IndexOf(GroupOrder, group) is var i && i >= 0 ? i : GroupOrder.Length;

        var sources = rows
            .Where(r => !string.IsNullOrWhiteSpace(r.Source) && r.Source is not ("Internal" or "Starlights"))
            .GroupBy(r => r.Source!)
            .Select(g => new SourceModel(g.Key, groups[g.Key], g.Count(), BookRules.Of(g.Key, revised)))
            .OrderBy(s => Rank(s.Group))
            .ThenBy(s => s.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();

        await Send.OkAsync(new GetSourcesResponse(sources), ct);
    }
}
