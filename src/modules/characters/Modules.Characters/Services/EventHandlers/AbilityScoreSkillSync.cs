using System.Diagnostics;
using Microsoft.Extensions.Logging;
using Starlights.Modules.Characters.Data;
using Starlights.Modules.Characters.Domain;
using Starlights.Modules.Characters.Domain.Abilities;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Domain.Skills;
using Starlights.Modules.Elements.Integration;
using Starlights.Platform.Data;

namespace Starlights.Modules.Characters.Services.EventHandlers;

/// <summary>
/// What a created or changed ability score means for the character's skills: a skill without an ability takes this
/// one when it is the skill's primary ability; a skill already on this ability gets the new modifier. One method for
/// both events (they were two copies of the same code).
/// </summary>
internal static class AbilityScoreSkillSync
{
    /// <returns>The ability score's name once the skills are updated and saved; null when nothing could be done.</returns>
    public static async Task<string?> ApplyAsync(ILogger logger, IPersistence persistence, IElementsModuleQueries elements,
        CharacterId characterId, AbilityScoreId abilityScoreId, string eventName, Activity? handlerActivity)
    {
        // get character
        var characters = persistence.GetRepository<ICharactersRepository>();
        var character = await characters.GetCharacterAsync(characterId);
        if (character is null)
        {
            logger.LogWarning("The character was not found, unable to react to {Event}. [character='{CharacterId}']", eventName, characterId.Value);
            return null;
        }

        // get the ability score
        var abilities = character.GetRequiredComponent<AbilitiesComponent>();
        var abilityScore = abilities.AbilityScores.SingleOrDefault(x => x.Id == abilityScoreId);
        if (abilityScore is null)
        {
            logger.LogWarning("The ability score was not found, unable to react to {Event}. [abilityScore='{AbilityScoreId}']", eventName, abilityScoreId.Value);
            return null;
        }

        var registrations = persistence.GetRepository<IRegistrationRepository>();

        var abilityRegistration = await registrations.GetRegistrationAsync(new(abilityScore.AssociatedRegistrationId));
        if (abilityRegistration is null)
        {
            logger.LogWarning("The ability score registration was not found, unable to react to {Event}. [abilityScore='{AbilityScoreId}']", eventName, abilityScoreId.Value);
            return null;
        }

        var skillsComponent = character.GetRequiredComponent<SkillsComponent>();

        foreach (var existingSkill in skillsComponent.Skills)
        {
            if (!existingSkill.HasAssociatedAbilityScore)
            {
                // this skill does not have an ability score assigned, so we can skip it


                // get the registration for the skill
                var skillRegistration = await registrations.GetRegistrationAsync(new(existingSkill.AssociatedRegistrationId));
                if (skillRegistration is null)
                {
                    logger.LogWarning("The skill registration was not found, unable to react to {Event}. [skill='{SkillId}']", eventName, existingSkill.AssociatedRegistrationId);
                    continue;
                }

                // get the associated element for the skill
                var skillElement = await elements.GetSkillModel(skillRegistration.AssociatedElementId);
                if (skillElement is null)
                {
                    logger.LogWarning("The skill element was not found, unable to react to {Event}. [skill='{SkillId}']", eventName, existingSkill.AssociatedRegistrationId);
                    continue;
                }

                if (skillElement.PrimaryAbilityElementId == abilityRegistration.AssociatedElementId)
                {
                    logger.LogInformation("Assigning ability score '{AbilityScoreId}' to skill '{SkillId}' for character '{CharacterId}'", abilityScore.Id.Value, existingSkill.Id.Value, characterId.Value);
                    // this ability score is the primary ability score for the skill
                    existingSkill.WithAbilityScore(abilityScore.Id, abilityScore.Abbreviation);
                    existingSkill.UpdateAbilityScoreModifier(abilityScore.CalculatedModifier);
                }

                continue;
            }

            // this skill has an ability score assigned, so we need to check if it matches the one we are updating
            if (existingSkill.AbilityScoreId == abilityScoreId.Value)
            {
                // the skill is affected by the update, so we need to update it
                logger.LogInformation("Updating skill '{SkillId}' for character '{CharacterId}' with new ability score '{AbilityScoreId}'", existingSkill.Id.Value, characterId.Value, abilityScoreId.Value);
                existingSkill.UpdateAbilityScoreModifier(abilityScore.CalculatedModifier);
            }
        }

        var affectedRows = await persistence.SaveChangesAsync();
        handlerActivity?.AddTag("affectedRows", affectedRows);
        return abilityScore.Name;
    }
}
