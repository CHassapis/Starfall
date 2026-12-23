using Starlights.Modules.Characters.Data;
using Starlights.Modules.Characters.Domain;
using Starlights.Modules.Characters.Domain.Abilities;
using Starlights.Modules.Characters.Domain.Abilities.Eventing;
using Starlights.Modules.Characters.Domain.SavingThrows;
using Starlights.Platform.Data;
using Starlights.Platform.Eventing;

namespace Starlights.Modules.Characters.Services.EventHandlers;

/// <summary>
/// Event handler that updates saving throws when an ability score is updated.
/// </summary>
public sealed class UpdateSavingThrowsEventHandler : IDomainEventHandler<AbilityScoreUpdatedEvent>
{
    private readonly IPersistence _persistence;

    public UpdateSavingThrowsEventHandler(IPersistence persistence) => _persistence = persistence;

    public async Task HandleAsync(AbilityScoreUpdatedEvent domainEvent)
    {
        using var _ = CharactersInstrumentation.StartActivity($"{nameof(UpdateSavingThrowsEventHandler)} | score={domainEvent.NewAbilityScoreValue} mod={domainEvent.NewAbilityModifier}");

        var characters = _persistence.GetRepository<ICharactersRepository>();

        var character = await characters.GetCharacterAsync(domainEvent.CharacterId);
        if (character is null)
        {
            return;
        }

        // the score the character has now, not the one it had when this was written down: the change may have been
        // discarded since (the skills follow the same way, see AbilityScoreSkillSync)
        var score = character.GetRequiredComponent<AbilitiesComponent>().AbilityScores.SingleOrDefault(a => a.Id == domainEvent.AbilityScoreId);
        if (score is null)
        {
            return;
        }

        character.UpdateComponent<SavingThrowsComponent>((component, _) => component.UpdateAbilityScoreModifier(score.Id, score.CalculatedModifier));

        await _persistence.SaveChangesAsync();
    }
}