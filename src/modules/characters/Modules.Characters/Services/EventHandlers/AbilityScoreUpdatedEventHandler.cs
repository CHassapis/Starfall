using Microsoft.Extensions.Logging;
using Starlights.Modules.Characters.Data;
using Starlights.Modules.Characters.Domain;
using Starlights.Modules.Characters.Domain.Abilities;
using Starlights.Modules.Characters.Domain.Abilities.Eventing;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Domain.Skills;
using Starlights.Modules.Elements.Integration;
using Starlights.Platform.Data;
using Starlights.Platform.Eventing;

namespace Starlights.Modules.Characters.Services.EventHandlers;

public sealed class AbilityScoreUpdatedEventHandler : IDomainEventHandler<AbilityScoreUpdatedEvent>
{
    private readonly ILogger<AbilityScoreUpdatedEventHandler> _logger;
    private readonly IPersistence _persistence;
    private readonly IElementsModuleQueries _elements;

    public AbilityScoreUpdatedEventHandler(ILogger<AbilityScoreUpdatedEventHandler> logger, IPersistence persistence, IElementsModuleQueries elements)
    {
        _logger = logger;
        _persistence = persistence;
        _elements = elements;
    }

    public async Task HandleAsync(AbilityScoreUpdatedEvent domainEvent)
    {
        var characterId = new CharacterId(domainEvent.CharacterId);
        var abilityScoreId = new AbilityScoreId(domainEvent.AbilityScoreId);

        using var handlerActivity = CharactersInstrumentation.StartActivity($"{nameof(AbilityScoreUpdatedEventHandler)} | {abilityScoreId.Value}");
        handlerActivity?.AddTag("characterId", characterId.Value);

        var name = await AbilityScoreSkillSync.ApplyAsync(_logger, _persistence, _elements, characterId, abilityScoreId, nameof(AbilityScoreUpdatedEvent), handlerActivity);
        if (name is null)
        {
            return;
        }
        handlerActivity?.DisplayName = $"{nameof(AbilityScoreUpdatedEventHandler)} | {name} ({characterId.Value})";
    }
}


