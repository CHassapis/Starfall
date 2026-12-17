using System.Globalization;
using System.Numerics;
using System.Text.RegularExpressions;

namespace Starlights.Modules.Characters.Domain.Characters;

/// <summary>
/// The character's state in a fight, kept between visits to the Battle Action Simulator: hit points lost and
/// temporary hit points, hit dice and limited-use features spent, concentration, conditions and death saves.
/// What the character can do comes from the rules; this only holds what has happened to it. Spent spell slots stay
/// in <see cref="CharacterMagic"/>, shared with the Magic tab.
/// </summary>
public sealed record CharacterCombat
{
    public int Version { get; init; } = 1;

    /// <summary>Hit points lost from the maximum (kept as a wound, so a new maximum after a level-up still applies).</summary>
    public int Damage { get; init; }

    public int TemporaryHitPoints { get; init; }

    /// <summary>
    /// The maximum hit points the simulator worked out last time (with what changes them now, Aid or exhaustion),
    /// kept so a DM's fight board can show current and maximum hit points. Null until the simulator has been opened.
    /// </summary>
    public int? MaxHitPoints { get; init; }

    /// <summary>The armor class the simulator shows now (worn armor, magic items, Shield or Mage Armor), for the DM's fight board.</summary>
    public int? ArmorClass { get; init; }

    /// <summary>Passive Wisdom (Perception), for the DM's fight board.</summary>
    public int? PassivePerception { get; init; }

    /// <summary>Hit dice spent on short rests.</summary>
    public int HitDiceSpent { get; init; }

    /// <summary>Uses spent of each limited-use feature, by its name on the sheet.</summary>
    public Dictionary<string, int> Uses { get; init; } = [];

    /// <summary>The spell being concentrated on, if any.</summary>
    public string? Concentration { get; init; }

    public List<string> Conditions { get; init; } = [];

    public int Exhaustion { get; init; }

    public int DeathSaveSuccesses { get; init; }

    public int DeathSaveFailures { get; init; }

    public bool HeroicInspiration { get; init; }

    /// <summary>Item powers switched on ("&lt;inventory entry id&gt;:extra", a Flame Tongue set ablaze).</summary>
    public List<string> Active { get; init; } = [];

    /// <summary>Spells, features and situations affecting the character ("Shield", "Bladesong", "Aid@3").</summary>
    public List<string> Effects { get; init; } = [];

    /// <summary>Familiars, companions, steeds and summons in the fight, each with its own hit points.</summary>
    public List<CharacterCompanion> Companions { get; init; } = [];

    /// <summary>
    /// Resources the player added by hand: a homebrew feature's uses, a pool of points, a switch with an effect. What
    /// was spent of one is kept in <see cref="Uses"/> under "custom:&lt;id&gt;", its effect in <see cref="Effects"/> the
    /// same way. Null in a save from an app that does not know them: the stored ones are kept.
    /// </summary>
    public List<CharacterResource>? Resources { get; init; }

    /// <summary>
    /// Rolls the player keeps at hand, by name ("Smite": "2d8+3"), rolled with the web app's dice. Null in a save from an
    /// app that does not know them: the stored ones are kept.
    /// </summary>
    public List<CharacterFavoriteRoll>? FavoriteRolls { get; init; }

    /// <summary>
    /// How many times someone else changed this state (a party member's potion or charm healing the character).
    /// Kept by the server alone: a simulator that loaded an older count is refused when it saves, reloads and
    /// makes its change again, so it never undoes what the other character did.
    /// </summary>
    public int Received { get; init; }

    /// <summary>
    /// How many times this state was written, by anyone (the player's own saves in any tab, a party member's potion,
    /// the DM). Kept by the server alone. A save that names the revision it was made from is refused with 409 when
    /// the state changed since (another tab, a second save still on its way), and the app makes its change again on
    /// top of what is there. A save without one (an API client that does not know revisions) is checked against
    /// <see cref="Received"/> only, as before. Null in states written before revisions existed: 0.
    /// </summary>
    public int? Revision { get; init; }

    /// <summary>
    /// The request ids of the latest changes made from outside (a potion given, the DM's damage), newest last, so
    /// a request sent twice (a retry, a double tap) changes the state once. Kept by the server alone.
    /// </summary>
    public List<string>? Applied { get; init; }

    /// <summary>
    /// Concentration saves still to make, oldest first: each hit while concentrating asks for one (the DM's damage,
    /// the player's own). The player makes them in the Battle view or the play sheet. Null in a save from an app that
    /// does not know them: the stored ones are kept.
    /// </summary>
    public List<PendingSave>? PendingSaves { get; init; }

    /// <summary>The conditions that leave a creature incapacitated (Player's Handbook): they end concentration.</summary>
    public static readonly IReadOnlyList<string> Incapacitating = ["Incapacitated", "Paralyzed", "Petrified", "Stunned", "Unconscious"];

    /// <summary>Concentration ends: the spell, what it does, and the saves still asked for it.</summary>
    public CharacterCombat ConcentrationEnded() =>
        Concentration is null
            ? PendingSaves is { Count: > 0 } ? this with { PendingSaves = [] } : this
            : this with
            {
                Concentration = null,
                Effects = [.. Effects.Where(e => !string.Equals(e.Split('@')[0], Concentration, StringComparison.OrdinalIgnoreCase))],
                PendingSaves = [],
            };

    /// <summary>
    /// A condition put on or taken off; an incapacitating one ends concentration (the web app's withCondition, the
    /// cases in lib/rules/fixtures/damage-cases.json).
    /// </summary>
    public CharacterCombat WithCondition(string name, bool on)
    {
        var has = Conditions.Contains(name, StringComparer.OrdinalIgnoreCase);
        if (on == has)
        {
            return this;
        }
        var next = this with { Conditions = on ? [.. Conditions, name] : [.. Conditions.Where(c => !string.Equals(c, name, StringComparison.OrdinalIgnoreCase))] };
        return on && Incapacitating.Contains(name, StringComparer.OrdinalIgnoreCase) ? next.ConcentrationEnded() : next;
    }

    /// <summary>How many request ids <see cref="Applied"/> remembers.</summary>
    public const int AppliedKept = 50;

    /// <summary>Whether a change with this request id was made already.</summary>
    public bool HasApplied(string? requestId) => requestId is not null && Applied?.Contains(requestId, StringComparer.Ordinal) == true;

    /// <summary>
    /// This state after a change from outside: counted as received and as a write, with its request id remembered.
    /// </summary>
    public CharacterCombat ChangedFromOutside(string? requestId) => this with
    {
        Received = Received + 1,
        Revision = (Revision ?? 0) + 1,
        Applied = requestId is null ? Applied : [.. (Applied ?? []).Append(requestId).TakeLast(AppliedKept)],
    };

    /// <summary>
    /// Healing up to the maximum; any healing ends the death saves, and healing at 0 hit points wakes the character
    /// (Unconscious goes) when the maximum is known (the web app's heal, lib/rules/battle.ts).
    /// </summary>
    public CharacterCombat Healed(int amount, int? maxHitPoints = null) =>
        amount <= 0
            ? this
            : this with
            {
                Damage = Math.Max(0, Damage - amount),
                DeathSaveSuccesses = 0,
                DeathSaveFailures = 0,
                Conditions = maxHitPoints is int max && Damage >= max ? [.. Conditions.Where(c => c != "Unconscious")] : Conditions,
            };

    /// <summary>The concentration save a hit asks for: DC 10 or half the damage, whichever is higher, at most 30.</summary>
    public static int ConcentrationDc(int damage) => Math.Min(30, Math.Max(10, damage / 2));

    /// <summary>
    /// Damage (Player's Handbook, both editions), the same rule as the web app's takeDamageWithOutcome
    /// (lib/rules/battle.ts; the cases in lib/rules/fixtures/damage-cases.json are checked on both sides): temporary hit
    /// points take it first. Dropping to 0 hit points makes the character unconscious, starts the death saves afresh
    /// and ends concentration (and what the spell does); damage left over of at least the maximum kills outright.
    /// Damage at 0 hit points is a failed death save (two for a critical hit), or death when it is at least the maximum.
    /// </summary>
    public (CharacterCombat State, DamageOutcome Outcome) Damaged(int amount, int maxHitPoints, bool critical = false)
    {
        if (amount <= 0)
        {
            return (this, new DamageOutcome(0, false, 0, false, null, null));
        }
        var absorbed = Math.Min(TemporaryHitPoints, amount);
        var rest = amount - absorbed;
        var hp = Math.Max(0, maxHitPoints - Damage);
        var next = this with { TemporaryHitPoints = TemporaryHitPoints - absorbed };
        bool dropped = false, died = false;
        var failures = 0;
        string? ended = null;
        if (rest > 0 && hp == 0)
        {
            // already down: a failed death save, or two for a critical hit; death when the damage is at least the maximum
            var total = rest >= maxHitPoints ? 3 : Math.Min(3, DeathSaveFailures + (critical ? 2 : 1));
            failures = total - DeathSaveFailures;
            died = total >= 3;
            next = next with { DeathSaveFailures = total };
        }
        else if (rest > 0)
        {
            var damage = Math.Min(maxHitPoints, Damage + rest);
            next = next with { Damage = damage };
            if (damage >= maxHitPoints)
            {
                dropped = true;
                died = rest - hp >= maxHitPoints;
                ended = Concentration;
                next = next with
                {
                    DeathSaveSuccesses = 0,
                    DeathSaveFailures = died ? 3 : 0,
                    Concentration = null,
                    Effects = Concentration is null
                        ? Effects
                        : [.. Effects.Where(e => !string.Equals(e.Split('@')[0], Concentration, StringComparison.OrdinalIgnoreCase))],
                    Conditions = Conditions.Contains("Unconscious") ? Conditions : [.. Conditions, "Unconscious"],
                    PendingSaves = [],
                };
            }
        }
        int? dc = null;
        if (next.Concentration is { } spell)
        {
            // the save is asked for; the player makes it
            dc = ConcentrationDc(amount);
            next = next with { PendingSaves = [.. next.PendingSaves ?? [], new PendingSave(dc.Value, spell)] };
        }
        return (next, new DamageOutcome(absorbed, dropped, failures, died, ended, dc));
    }

    /// <summary>Temporary hit points do not add up: the new amount replaces the old if it is higher.</summary>
    public CharacterCombat WithTemporaryHitPoints(int amount) => this with { TemporaryHitPoints = Math.Max(TemporaryHitPoints, Math.Max(0, amount)) };

    /// <summary>What is wrong with the state, or null when it is fine.</summary>
    public string? Validate()
    {
        if (Damage is < 0 or > 100_000 || TemporaryHitPoints is < 0 or > 100_000 || HitDiceSpent is < 0 or > 100 || MaxHitPoints is < 0 or > 100_000
            || ArmorClass is < 0 or > 100 || PassivePerception is < 0 or > 100 || Received < 0 || Revision < 0)
        {
            return "Damage, temporary hit points and hit dice spent must be zero or more (and not absurdly large).";
        }
        if (Uses.Count > 300 || Uses.Any(u => u.Key.Length is 0 or > 200 || u.Value is < 0 or > 999))
        {
            return "At most 300 features, each with 0 to 999 uses spent.";
        }
        if (Concentration is { Length: > 200 } || Conditions.Count > 30 || Conditions.Any(c => c.Length is 0 or > 60))
        {
            return "At most 30 conditions, each a short name.";
        }
        if (Effects.Count > 50 || Effects.Any(e => e.Length is 0 or > 100))
        {
            return "At most 50 effects, each a short name.";
        }
        if (Active.Count > 50 || Active.Any(a => a.Length is 0 or > 200))
        {
            return "At most 50 item powers switched on.";
        }
        if (Companions.Count > 12 || Companions.Any(c => c.Validate() is not null))
        {
            return Companions.Select(c => c.Validate()).FirstOrDefault(p => p is not null) ?? "At most 12 companions.";
        }
        // a list sent with an empty entry (null) is refused, not read
        if (Resources is { } resources
            && (resources.Count > 30 || resources.Any(r => r is null) || resources.Select(r => r.Id).Distinct(StringComparer.Ordinal).Count() != resources.Count
                || resources.Any(r => r.Validate() is not null)))
        {
            return resources.Select(r => r?.Validate()).FirstOrDefault(p => p is not null) ?? "At most 30 resources of your own, each with an id of its own.";
        }
        if (FavoriteRolls is { } rolls
            && (rolls.Count > 40 || rolls.Any(r => r is null) || rolls.Select(r => r.Id).Distinct(StringComparer.Ordinal).Count() != rolls.Count
                || rolls.Any(r => r.Validate() is not null)))
        {
            return rolls.Select(r => r?.Validate()).FirstOrDefault(p => p is not null) ?? "At most 40 favorite rolls, each with an id of its own.";
        }
        if (PendingSaves is { } pending && (pending.Count > 20 || pending.Any(p => p is null || p.Dc is < 0 or > 100 || p.Spell is not { Length: > 0 and <= 200 })))
        {
            return "At most 20 concentration saves waiting, each with a DC and its spell.";
        }
        if (Exhaustion is < 0 or > 10 || DeathSaveSuccesses is < 0 or > 3 || DeathSaveFailures is < 0 or > 3)
        {
            return "Exhaustion is 0 to 10; death saves 0 to 3 each.";
        }
        return null;
    }
}

/// <summary>
/// What a hit did beyond the numbers (see <see cref="CharacterCombat.Damaged"/>): temporary hit points it took, whether
/// it brought the character to 0, death save failures it added, death, the concentration it ended, and the DC of the
/// concentration save when the character still concentrates.
/// </summary>
public sealed record DamageOutcome(int Absorbed, bool Dropped, int Failures, bool Died, string? ConcentrationEnded, int? ConcentrationDc);

/// <summary>A concentration save a hit asked for, still to be made: its DC and the spell concentrated on then.</summary>
public sealed record PendingSave(int Dc, string Spell);

/// <summary>A familiar, companion or summoned creature: a creature from the Compendium of Lore (or one named by hand).</summary>
public sealed record CharacterCompanion
{
    public string Id { get; init; } = string.Empty;

    public string Name { get; init; } = string.Empty;

    /// <summary>The creature's entry in the Compendium of Lore's bestiary, when it has one.</summary>
    public string? Key { get; init; }

    public int MaxHitPoints { get; init; }

    public int Damage { get; init; }

    public int TemporaryHitPoints { get; init; }

    public string? Notes { get; init; }

    public string? Validate()
    {
        if (Id.Length is 0 or > 64 || Name.Length is 0 or > 100 || Key is { Length: > 200 } || Notes is { Length: > 2000 })
        {
            return "A companion needs an id and a name (up to 100 characters); notes up to 2000.";
        }
        return MaxHitPoints is < 0 or > 10_000 || Damage is < 0 or > 10_000 || TemporaryHitPoints is < 0 or > 10_000
            ? "A companion's hit points must be between 0 and 10000."
            : null;
    }
}


/// <summary>
/// A resource the player added by hand (see <see cref="CharacterCombat.Resources"/>): uses of its own with a maximum and
/// a recharge, or spent from another resource (a shared pool), and what it changes while switched on.
/// </summary>
public sealed partial record CharacterResource
{
    private static readonly string[] Recharges = ["turn", "short", "long", "dawn", "never"];

    /// <summary>Stable for the resource's life, so renaming it keeps what was spent.</summary>
    public string Id { get; init; } = string.Empty;

    public string Name { get; init; } = string.Empty;

    public CharacterResourceMax Max { get; init; } = new();

    /// <summary>"turn", "short" (a short or long rest), "long", "dawn" (a new day, which no rest is) or "never" (undone by hand).</summary>
    public string Recharge { get; init; } = "long";

    /// <summary>Spends from another resource instead: a feature's or another resource's name.</summary>
    public string? Pool { get; init; }

    /// <summary>What one use costs from the pool.</summary>
    public int Cost { get; init; } = 1;

    public CharacterResourceEffect? Effect { get; init; }

    public string? Notes { get; init; }

    [GeneratedRegex("^[A-Za-z0-9_-]{1,64}$")]
    private static partial Regex IdPattern();

    public string? Validate()
    {
        if (Id is null || !IdPattern().IsMatch(Id) || string.IsNullOrWhiteSpace(Name) || Name.Length > 60 || !Recharges.Contains(Recharge)
            || Pool is { Length: 0 or > 100 } || Cost is < 1 or > 99 || Notes is { Length: > 500 } || Max is null)
        {
            return "A resource needs an id (letters, digits, - or _), a name of up to 60 characters and a known recharge; a pool's name up to 100 characters, a cost of 1 to 99, notes up to 500.";
        }
        return Max.Validate() ?? Effect?.Validate();
    }
}

/// <summary>How many uses a resource holds: a number, or what follows the character, times, plus, at least.</summary>
public sealed record CharacterResourceMax
{
    private static readonly string[] Froms = ["number", "proficiency", "level", "class-level", "ability"];
    private static readonly string[] Abilities = ["STR", "DEX", "CON", "INT", "WIS", "CHA"];

    /// <summary>"number", "proficiency" (the proficiency bonus), "level", "class-level" or "ability" (its modifier).</summary>
    public string From { get; init; } = "number";

    /// <summary>"number": the uses.</summary>
    public int Value { get; init; }

    /// <summary>"ability": its abbreviation, "CHA".</summary>
    public string? Ability { get; init; }

    /// <summary>"class-level": the class.</summary>
    public string? ClassName { get; init; }

    public int Times { get; init; } = 1;

    public int Plus { get; init; }

    public int? AtLeast { get; init; }

    public string? Validate() =>
        !Froms.Contains(From) || Value is < 0 or > 999 || Times is < 1 or > 100 || Plus is < -99 or > 999 || AtLeast is < 0 or > 999
        || (From == "ability" && !Abilities.Contains(Ability)) || (From == "class-level" && ClassName is null or { Length: 0 or > 60 })
            ? "A resource's maximum follows a number (0 to 999), the proficiency bonus, the level, a class's level or an ability modifier, times 1 to 100, plus -99 to 999, at least 0 to 999."
            : null;
}

/// <summary>What a resource changes while it is switched on.</summary>
public sealed partial record CharacterResourceEffect
{
    public int ArmorClass { get; init; }

    /// <summary>Feet.</summary>
    public int Speed { get; init; }

    public int AttackRolls { get; init; }

    /// <summary>Extra damage on weapon hits: "1d6 fire", "1d4+1", "2".</summary>
    public string? Damage { get; init; }

    [GeneratedRegex(@"^(?:[1-9]\d?d(?:4|6|8|10|12)(?:\s*\+\s*\d{1,2})?|[1-9]\d?)(?: [a-z]{3,12})?$")]
    private static partial Regex DamagePattern();

    public string? Validate() =>
        ArmorClass is < -20 or > 20 || Speed is < -120 or > 120 || AttackRolls is < -20 or > 20 || (Damage is not null && !DamagePattern().IsMatch(Damage))
            ? "A resource's effect changes armor class and attack rolls by -20 to 20, speed by -120 to 120 feet, and adds damage like \"1d6 fire\"."
            : null;
}

/// <summary>A roll the player keeps at hand: a name and dice the web app rolls (lib/lore/dice.ts).</summary>
public sealed partial record CharacterFavoriteRoll
{
    /// <summary>Stable for the roll's life.</summary>
    public string Id { get; init; } = string.Empty;

    public string Name { get; init; } = string.Empty;

    /// <summary>Dice as the books write them: "2d6+3", "1d8 + 1d4 - 1", "d20".</summary>
    public string Formula { get; init; } = string.Empty;

    [GeneratedRegex("^[A-Za-z0-9_-]{1,64}$")]
    private static partial Regex IdPattern();

    [GeneratedRegex("^[+-]?([0-9]*d[0-9]+|[0-9]+)([+-]([0-9]*d[0-9]+|[0-9]+))*$")]
    private static partial Regex Expression();

    [GeneratedRegex("([+-]?)([0-9]*d[0-9]+|[0-9]+)")]
    private static partial Regex Term();

    // JavaScript's \s, which is not .NET's (JavaScript's has U+FEFF, .NET's has U+0085)
    [GeneratedRegex("[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+")]
    private static partial Regex Spaces();

    /// <summary>
    /// Whether the web app reads the formula as dice, by the same rules as its parseDice: terms of dice and numbers
    /// joined by + and −, at most 100 dice of 1 to 1000 sides a term, and not nothing at all.
    /// </summary>
    public static bool IsDice(string formula)
    {
        var s = Spaces().Replace(formula, string.Empty).Replace('\u2212', '-').Replace('\u2013', '-').ToLowerInvariant();
        if (s.Length == 0 || !Expression().IsMatch(s))
        {
            return false;
        }
        // whole numbers of any length, so "000000001d6" and "99999999999" are read as the web app reads them
        static BigInteger Number(string digits) => BigInteger.Parse(digits, NumberStyles.None, CultureInfo.InvariantCulture);
        var anyDice = false;
        // JavaScript accumulates flat terms as IEEE-754 numbers, including rounding after each addition.
        // Exact integer arithmetic disagrees for cancellation beyond 2^53, even within the 100-character limit.
        var bonus = 0d;
        foreach (Match m in Term().Matches(s))
        {
            var term = m.Groups[2].Value;
            var d = term.IndexOf('d');
            if (d < 0)
            {
                var value = double.Parse(term, NumberStyles.None, CultureInfo.InvariantCulture);
                bonus += m.Groups[1].Value == "-" ? -value : value;
                continue;
            }
            var count = d == 0 ? BigInteger.One : Number(term[..d]);
            var sides = Number(term[(d + 1)..]);
            if (count > 100 || sides > 1000 || sides < 1)
            {
                return false;
            }
            anyDice = true;
        }
        return anyDice || bonus != 0;
    }

    public string? Validate() =>
        Id is null || !IdPattern().IsMatch(Id) || string.IsNullOrWhiteSpace(Name) || Name.Length > 60 || Formula is not { Length: > 0 and <= 100 } || !IsDice(Formula)
            ? "A favorite roll needs an id (letters, digits, - or _), a name of up to 60 characters and dice like \"2d6+3\" (at most 100 dice of up to 1000 sides a term)."
            : null;
}
