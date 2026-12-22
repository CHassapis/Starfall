using Starlights.Modules.Characters.Domain.Campaigns;
using Starlights.Modules.Characters.Domain.Characters;

namespace Starlights.Modules.Characters.Services.Campaigns;

/// <summary>
/// One change the DM makes to a party member's fight state from the encounter page: damage (already after the
/// character's resistance, immunity or vulnerability, which the DM confirms on the page), healing, temporary hit
/// points, or a condition put on or taken off.
/// </summary>
public sealed record PartyEffectTarget(Guid CharacterId, string? Kind, int Amount = 0, bool Critical = false, string? Condition = null, bool On = true);

/// <summary>
/// What one party member's state is after the DM's changes; Repeated when the request had been applied already. Before
/// and Revision let the DM undo it (see <see cref="PartyCombat.Undo"/>) while nothing else changed the character.
/// </summary>
public sealed record PartyEffectResult(Guid CharacterId, string Name, int? HitPoints, int? MaxHitPoints, int TemporaryHitPoints, DamageOutcome? Damage, bool Repeated,
    PartySnapshot? Before = null, int? Revision = null);

/// <summary>The part of a fight state the DM's party effects change: what an undo puts back.</summary>
public sealed record PartySnapshot(int Damage, int TemporaryHitPoints, int DeathSaveSuccesses, int DeathSaveFailures, List<string> Conditions, string? Concentration,
    List<string> Effects, List<PendingSave>? PendingSaves);

/// <summary>
/// The DM's changes to party members' fight states (see <see cref="PartyEffectTarget"/>): checked all together before
/// anything is written, then applied in order, each character's changes counted as one change from outside with the
/// request's id (so the same request sent twice changes nothing the second time).
/// </summary>
public static class PartyCombat
{
    public const string Damage = "damage";
    public const string Heal = "heal";
    public const string TemporaryHitPoints = "tempHp";
    public const string Condition = "condition";
    public const int MaxTargets = 24;
    public const int MaxAmount = 10_000;

    /// <summary>What is wrong with the request as a whole, or null when it is fine (the characters are checked on loading).</summary>
    public static string? Validate(Campaign campaign, string? requestId, IReadOnlyList<PartyEffectTarget>? targets)
    {
        if (requestId is null || !PartyItemEffect.ValidRequestId(requestId))
        {
            return "A request id is needed: letters, digits, - and _ (up to 64).";
        }
        if (targets is null || targets.Count is 0 or > MaxTargets)
        {
            return $"Choose 1 to {MaxTargets} changes.";
        }
        foreach (var t in targets)
        {
            if (t is null || !campaign.Party.Contains(t.CharacterId))
            {
                return "Each change must be for a character of this campaign's party.";
            }
            switch (t.Kind)
            {
                case Damage or Heal or TemporaryHitPoints when t.Amount is < 0 or > MaxAmount:
                    return $"An amount is 0 to {MaxAmount}.";
                case Damage or Heal or TemporaryHitPoints:
                    break;
                case Condition when t.Condition is null || !FightView.Markable.Contains(t.Condition):
                    return "That is not a condition the encounter page knows.";
                case Condition:
                    break;
                default:
                    return "A change is damage, heal, tempHp or condition.";
            }
        }
        return null;
    }

    /// <summary>What stops a change to this character (damage needs the hit point maximum its simulator worked out), or null.</summary>
    public static string? Problem(string name, CharacterCombat combat, IEnumerable<PartyEffectTarget> targets) =>
        targets.Any(t => t.Kind is Damage && t.Amount > 0) && combat.MaxHitPoints is not > 0
            ? $"{name}'s hit point maximum isn't known yet: they open their Battle view or play sheet once, then try again."
            : null;

    /// <summary>One character's state after its changes, in order, as one change from outside; the last damage's outcome.</summary>
    public static (CharacterCombat State, DamageOutcome? Damage) Apply(CharacterCombat combat, IEnumerable<PartyEffectTarget> targets, string requestId)
    {
        var state = combat;
        DamageOutcome? outcome = null;
        foreach (var t in targets)
        {
            switch (t.Kind)
            {
                case Damage:
                    var max = state.MaxHitPoints ?? 0;
                    (state, var hit) = state.Damaged(t.Amount, max, t.Critical);
                    outcome = outcome is null ? hit : Combine(outcome, hit);
                    break;
                case Heal:
                    state = state.Healed(t.Amount, state.MaxHitPoints);
                    break;
                case TemporaryHitPoints:
                    state = state.WithTemporaryHitPoints(t.Amount);
                    break;
                case Condition:
                    var name = FightView.Markable.First(m => string.Equals(m, t.Condition, StringComparison.OrdinalIgnoreCase));
                    state = state.WithCondition(name, t.On);
                    break;
            }
        }
        return (state.ChangedFromOutside(requestId), outcome);
    }

    // two hits on one character in one request: what either did
    private static DamageOutcome Combine(DamageOutcome a, DamageOutcome b) =>
        new(a.Absorbed + b.Absorbed, a.Dropped || b.Dropped, a.Failures + b.Failures, a.Died || b.Died, a.ConcentrationEnded ?? b.ConcentrationEnded, b.ConcentrationDc ?? a.ConcentrationDc);

    /// <summary>The character's figures after the change, for the DM's page; with what it was before, for an undo.</summary>
    public static PartyEffectResult Result(Guid characterId, string name, CharacterCombat state, DamageOutcome? damage, bool repeated, CharacterCombat? before = null) =>
        new(characterId, name, state.MaxHitPoints is int max ? Math.Max(0, max - state.Damage) : null, state.MaxHitPoints, state.TemporaryHitPoints, damage, repeated,
            before is null ? null : Snapshot(before), before is null ? null : state.Revision ?? 0);

    public static PartySnapshot Snapshot(CharacterCombat c) =>
        new(c.Damage, c.TemporaryHitPoints, c.DeathSaveSuccesses, c.DeathSaveFailures, [.. c.Conditions], c.Concentration, [.. c.Effects], [.. c.PendingSaves ?? []]);

    /// <summary>
    /// The DM's undo of a party effect: the state as it was before, but only when nothing changed the character since
    /// (its revision is still the one the effect left), so an undo never takes back what the player or anyone else did
    /// after it. Null when it changed since (the caller refuses with 409). Counted as a change from outside.
    /// </summary>
    public static CharacterCombat? Undo(CharacterCombat current, int revision, PartySnapshot before, string requestId) =>
        (current.Revision ?? 0) != revision
            ? null
            : (current with
            {
                Damage = before.Damage,
                TemporaryHitPoints = before.TemporaryHitPoints,
                DeathSaveSuccesses = before.DeathSaveSuccesses,
                DeathSaveFailures = before.DeathSaveFailures,
                Conditions = [.. before.Conditions],
                Concentration = before.Concentration,
                Effects = [.. before.Effects],
                // none before means none: the snapshot and the undo came in together (90a24c41), so a missing list
                // was never "unknown", and keeping the current ones would leave the effect's concentration save behind
                PendingSaves = [.. before.PendingSaves ?? []],
            }).ChangedFromOutside(requestId);
}
