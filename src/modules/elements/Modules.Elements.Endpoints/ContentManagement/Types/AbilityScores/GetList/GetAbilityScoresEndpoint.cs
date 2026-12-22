using FastEndpoints;
using Microsoft.Extensions.Logging;
using Starlights.Modules.Elements.Data;
using Starlights.Modules.Elements.Domain;
using Starlights.Modules.Elements.Domain.Components;
using Starlights.Platform.Data;

namespace Starlights.Modules.Elements.Endpoints.Content.Attributes.AbilityScores.GetList;

public sealed class GetAbilityScoresEndpoint(IPersistence persistence) : EndpointWithoutRequest<GetAbilityScoresResponse>
{
    public override void Configure()
    {
        Get("/ability-scores");
        AllowAnonymous();
        Group<ElementsGroup>();
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        Logger.LogInformation("getting ability scores");

        var repository = persistence.GetRepository<IElementsRepository>();
        var elements = await repository.GetElementsByTypeAsync(ElementTypeConstants.Ability);

        // only elements made in the content manager have these parts; imported ones (Aurora, 5etools) are left out
        // rather than failing the whole list
        var items = elements
            .Where(e => e.GetComponent<AbbreviationComponent>() is not null)
            .Select(e => new AbilityScoreDataModel(
                e.Id,
                e.Name,
                e.GetRequiredComponent<AbbreviationComponent>().Abbreviation.Value,
                e.GetComponent<DescriptionComponent>()?.Content ?? string.Empty))
            .ToList();

        await Send.OkAsync(new GetAbilityScoresResponse(items), ct);
    }
}
