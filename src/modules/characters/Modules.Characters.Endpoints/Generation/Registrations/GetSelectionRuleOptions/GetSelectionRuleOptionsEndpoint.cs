using FastEndpoints;
using Starlights.Modules.Characters.Data;
using Starlights.Modules.Characters.Domain;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Domain.Registrations;
using Starlights.Modules.Characters.Endpoints.Models;
using Starlights.Modules.Elements.Integration;
using Starlights.Modules.Elements.Integration.Models;
using Starlights.Modules.Characters.Services.Processing;
using Starlights.Modules.Characters.Services.Statistics;
using Starlights.Platform.Data;

namespace Starlights.Modules.Characters.Endpoints.Generation.Registrations.GetSelectionRuleOptions;

public sealed class GetSelectionRuleOptionsEndpoint : EndpointWithoutRequest<GetSelectionRuleOptionsResponse>
{
    private readonly IPersistence _persistence;
    private readonly IElementsModuleQueries _elements;
    private readonly ISpellIndex _spells;
    private readonly StatisticsCalculator _statistics;

    public GetSelectionRuleOptionsEndpoint(IPersistence persistence, IElementsModuleQueries elements, ISpellIndex spells, StatisticsCalculator statistics)
    {
        _persistence = persistence;
        _elements = elements;
        _spells = spells;
        _statistics = statistics;
    }

    public override void Configure()
    {
        Get("{characterId:guid}/builder/selection-rules/{ruleId:guid}/options");
        Group<CharactersGroup>();
        AllowAnonymous();
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        using var _ = CharactersInstrumentation.StartActivity(nameof(GetSelectionRuleOptionsEndpoint));

        var characterId = new CharacterId(Route<Guid>("characterId"));
        var ruleId = new RegistrationSelectionRuleId(Route<Guid>("ruleId"));

        var characters = _persistence.GetRepository<ICharactersRepository>();
        var character = await characters.GetCharacterAsync(characterId);
        if (character is null)
        {
            AddError($"The character '{characterId}' does not exist.");
            await Send.NotFoundAsync(cancellation: ct);
            return;
        }

        var registrations = _persistence.GetRepository<IRegistrationRepository>();
        var characterRegistrations = await registrations.GetRegistrationsAsync(character.Id);

        var selectionRule = characterRegistrations.SelectMany(x => x.SelectionRules)
            .SingleOrDefault(x => x.Id == ruleId);

        if (selectionRule is null)
        {
            AddError($"The selection rule '{ruleId}' does not exist for character '{characterId}'.");
            await Send.NotFoundAsync(cancellation: ct);
            return;
        }

        var options = await new SelectionOptions(_elements, _spells, _statistics).ForAsync(character, characterRegistrations, selectionRule, ct);

        // a spell's level, school and casting figures, so the player can read and filter the list before picking
        var spells = string.Equals(selectionRule.ElementType, "Spell", StringComparison.OrdinalIgnoreCase) ? await _spells.GetAsync(ct) : null;

        var response = new GetSelectionRuleOptionsResponse
        {
            Options = options.ConvertAll(o => new SelectionRuleOptionModel
            {
                ElementId = o.Element.Id,
                Name = o.Element.Name,
                Source = o.Element.Source == "Internal" ? null : o.Element.Source,
                Prerequisite = string.IsNullOrWhiteSpace(o.Element.Prerequisite) ? null : o.Element.Prerequisite,
                Eligible = o.Eligible,
                AskDm = o.Requirements.Unknown ? PickNote.InWords(o.Requirements) : null,
                Spell = spells?.Find(o.Element.Id) is { } spell
                    ? new SpellOptionModel
                    {
                        Level = spell.Level,
                        School = spell.School,
                        CastingTime = spell.CastingTime,
                        Range = spell.Range,
                        Duration = spell.Duration,
                        Components = spell.Components,
                        Concentration = spell.Concentration,
                        Ritual = spell.Ritual,
                        Lists = spell.Lists,
                    }
                    : null,
            })
        };

        await Send.OkAsync(response, ct);
    }
}
