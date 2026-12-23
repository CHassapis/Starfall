using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Domain.Registrations;

namespace Starlights.Modules.Characters.Services.Processing;

public interface IRegistrationProcessor
{
    /// <summary>
    /// Processes a registration by its unique identifier.
    /// </summary>
    Task<ProcessRegistrationResult> ProcessRegistration(RegistrationId registrationId);

    /// <summary>
    /// Reprocesses all registrations associated with the specified character asynchronously.
    /// </summary>
    Task<ProcessRegistrationResult> ReproccessRegistrations(CharacterId characterId);

    /// <summary>
    /// As <see cref="ReproccessRegistrations"/>, but does nothing when the character is exactly as it was when a run of
    /// its rules last found nothing to change. For background work: one pick can bring in a hundred elements that each
    /// ask for the rules to be run again, and after the first few runs there is nothing left to do.
    /// </summary>
    Task<ProcessRegistrationResult> ReprocessIfChanged(CharacterId characterId);

    /// <summary>
    /// Waits until nothing here is working on the character and lets nothing start before the hold is disposed: for
    /// taking the character's rows away or putting others in their place, which must not happen halfway through a run
    /// that has read them. The other methods wait for the hold as well, so none of them may be called under it.
    /// </summary>
    Task<IDisposable> HoldAsync(CharacterId characterId);
}

