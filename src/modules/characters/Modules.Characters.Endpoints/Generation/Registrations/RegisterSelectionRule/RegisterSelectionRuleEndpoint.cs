using FastEndpoints;
using Microsoft.Extensions.Logging;
using Starlights.Modules.Characters.Data;
using Starlights.Modules.Characters.Domain;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Domain.Registrations;
using Starlights.Modules.Characters.Services.Processing;
using Starlights.Modules.Characters.Services.Statistics;
using Starlights.Modules.Elements.Integration;
using Starlights.Platform.Data;

namespace Starlights.Modules.Characters.Endpoints.Generation.Registrations.RegisterSelectionRule;

public class RegisterSelectionRuleEndpoint : Endpoint<RegisterSelectionRuleRequest, RegisterSelectionRuleResponse>
{
    private readonly IPersistence _persistence;
    private readonly IElementsModuleQueries _elements;
    private readonly IRegistrationManager _registrationManager;
    private readonly ISpellIndex _spells;
    private readonly StatisticsCalculator _statistics;

    public RegisterSelectionRuleEndpoint(IPersistence persistence, IElementsModuleQueries elements, IRegistrationManager registrationManager, ISpellIndex spells, StatisticsCalculator statistics)
    {
        _persistence = persistence;
        _elements = elements;
        _registrationManager = registrationManager;
        _spells = spells;
        _statistics = statistics;
    }

    public override void Configure()
    {
        Post("{characterId:guid}/builder/selection-rules/{ruleId:guid}/register");
        Group<CharactersGroup>();
        AllowAnonymous();
    }

    public override async Task HandleAsync(RegisterSelectionRuleRequest req, CancellationToken ct)
    {
        using var registrationActivity = CharactersInstrumentation.StartActivity(nameof(RegisterSelectionRuleEndpoint));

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
        var parentRegistration = await registrations.GetRegistrationAsync(new(req.ParentRegistration));
        if (parentRegistration is null)
        {
            AddError($"The parent registration '{req.ParentRegistration}' does not exist.");
            await Send.NotFoundAsync(cancellation: ct);
            return;
        }

        var selectionRule = parentRegistration.SelectionRules.FirstOrDefault(r => r.Id == ruleId);
        if (selectionRule is null)
        {
            AddError($"The selection rule '{ruleId}' does not exist on the parent registration '{req.ParentRegistration}'.");
            await Send.NotFoundAsync(cancellation: ct);
            return;
        }

        var element = await _elements.GetElementWithRules(req.ElementId);
        if (element is null)
        {
            AddError($"The element '{req.ElementId}' does not exist.");
            await Send.NotFoundAsync(cancellation: ct);
            return;
        }

        // the pick must be one the choice offers (its type, its supports, the character's books, no duplicate), and
        // one the character meets the requirements of (SelectionOptions, as the options list works them out):
        // the server decides, so a direct request or a page left open on an older build cannot slip one in
        var characterRegistrations = await registrations.GetRegistrationsAsync(character.Id);
        var offered = (await new SelectionOptions(_elements, _spells, _statistics).ForAsync(character, characterRegistrations, selectionRule, ct))
            .FirstOrDefault(o => o.Element.Id == element.Id);
        if (offered is null)
        {
            AddError(r => r.ElementId, $"{element.Name} is not one of the options of {selectionRule.Name}.");
            await Send.ErrorsAsync(cancellation: ct);
            return;
        }
        if (!offered.Eligible && !req.DmAgreed && !req.AllowIneligible)
        {
            AddError(r => r.ElementId, offered.Requirements.Unknown
                ? $"{element.Name} asks for something Starfall cannot check ({PickNote.InWords(offered.Requirements)}): take it when your DM agrees."
                : $"{element.Name} needs {PickNote.Needs(element, "a requirement this character does not meet yet")}.");
            await Send.ErrorsAsync(cancellation: ct);
            return;
        }
        if (!offered.Eligible)
        {
            Logger.LogInformation("registering {Element} for {Choice} without its requirements known to be met ({Reason})", element.Name, selectionRule.Name, req.DmAgreed ? "the DM agreed" : "allowIneligible");
        }

        // the DM agreed to the pick the choice already has: only that is written down, what the pick brought stays
        if (req.DmAgreed && selectionRule.SelectedOption?.Value == element.Id
            && characterRegistrations.FirstOrDefault(r => r.Id == selectionRule.SelectionRegistrationId) is { } currentPick)
        {
            if (!offered.Eligible)
            {
                currentPick.AllowException(DateTimeOffset.UtcNow);
                await _persistence.SaveChangesAsync();
            }
            await Send.OkAsync(new RegisterSelectionRuleResponse { RegistrationId = currentPick.Id }, ct);
            return;
        }

        // picking another option replaces the current pick, and everything that pick brought with it
        if (selectionRule.HasCurrentSelection())
        {
            var currentRegistration = await registrations.GetRegistrationAsync(selectionRule.SelectionRegistrationId!.Value);
            if (currentRegistration is not null)
            {
                await _registrationManager.Unregister(currentRegistration);
            }
            selectionRule.ClearCurrentSelection();
        }

        // create a new registration for the selected element
        var newRegistration = Registration.Create(character.Id, new(element.Id), element.Name, element.Type);
        newRegistration.SetParentRegistration(parentRegistration);
        newRegistration.SetProgressionOrigin(parentRegistration);
        newRegistration.SetOriginatingRule(selectionRule.Id);
        if (!offered.Eligible && req.DmAgreed)
        {
            newRegistration.AllowException(DateTimeOffset.UtcNow);
        }

        // register the new registration (this will also trigger any registration behaviors)
        await _registrationManager.Register(newRegistration);

        // update the selection rule to point to the new registration
        selectionRule.UpdateCurrentSelection(newRegistration);

        // save changes after all is handled, registration manager itself does not call save changes, nor to the behaviors
        // save changes triggers the processing of the new registration
        await _persistence.SaveChangesAsync();

        registrationActivity?.AddTag("registration.id", newRegistration.Id.ToString());
        registrationActivity?.AddTag("registration.name", newRegistration.AssociatedElementName);

        var response = new RegisterSelectionRuleResponse
        {
            RegistrationId = newRegistration.Id
        };

        await Send.OkAsync(response, ct);
    }
}
