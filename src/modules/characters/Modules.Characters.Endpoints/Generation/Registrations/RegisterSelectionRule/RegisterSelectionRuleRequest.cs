using FastEndpoints;

namespace Starlights.Modules.Characters.Endpoints.Generation.Registrations.RegisterSelectionRule;

public class RegisterSelectionRuleRequest
{
    [BindFrom("parentRegistration")]
    public required Guid ParentRegistration { get; set; }

    [BindFrom("elementId")]
    public required Guid ElementId { get; set; }

    /// <summary>
    /// The player's DM agreed to this pick, although the character does not meet what it asks for or Starfall cannot
    /// check it (a campaign, an optional rule). The pick is kept on record as an exception. Of the pick the choice
    /// already has, only the record is made: what it brought stays.
    /// </summary>
    [BindFrom("dmAgreed")]
    public bool DmAgreed { get; set; }

    /// <summary>
    /// Take an option the character does not meet the requirements of yet: only for replaying a character built
    /// elsewhere (an Aurora file's picks, made in an order Starfall can't follow). The pick is never hidden: the
    /// choices list marks it as not legal, with what it needs, until it is met or the DM agrees. Picks that are not
    /// options of the choice at all are refused either way.
    /// </summary>
    [BindFrom("allowIneligible")]
    public bool AllowIneligible { get; set; }
}
