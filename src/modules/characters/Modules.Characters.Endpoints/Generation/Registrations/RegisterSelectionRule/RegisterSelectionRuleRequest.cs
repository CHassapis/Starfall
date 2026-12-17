using FastEndpoints;

namespace Starlights.Modules.Characters.Endpoints.Generation.Registrations.RegisterSelectionRule;

public class RegisterSelectionRuleRequest
{
    [BindFrom("parentRegistration")]
    public required Guid ParentRegistration { get; set; }

    [BindFrom("elementId")]
    public required Guid ElementId { get; set; }

    /// <summary>
    /// Take an option the character does not meet the requirements of yet: only for replaying a character built
    /// elsewhere (an Aurora file's picks, made in an order Starfall can't follow). The pick is never hidden: the
    /// choices list marks it as not legal, with what it needs. Picks that are not options of the choice at all are
    /// refused either way.
    /// </summary>
    [BindFrom("allowIneligible")]
    public bool AllowIneligible { get; set; }
}