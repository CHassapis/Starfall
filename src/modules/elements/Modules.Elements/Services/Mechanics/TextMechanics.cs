using System.Text.RegularExpressions;
using System.Xml.Linq;

namespace Starlights.Modules.Elements.Services.Mechanics;

/// <summary>How an element's mechanics reach the rules engine (docs/ai/DEVELOPMENT_PLAN.md, P2-C1).</summary>
public enum MechanicsSupport
{
    /// <summary>Its text states no mechanic this recogniser knows.</summary>
    None,
    /// <summary>Every always-on effect its text states is already a rule (Aurora's, or a Starfall correction's).</summary>
    Structured,
    /// <summary>A rule was added from its text: an always-on effect no rule covered.</summary>
    Recognised,
    /// <summary>Some effects are rules (structured or recognised); others are conditional and stay manual.</summary>
    Partial,
    /// <summary>Its text states effects that depend on a condition, a choice, an activation or chance: played by hand.</summary>
    Manual,
    /// <summary>A rule and the text disagree about the same thing (another value): reported, nothing added.</summary>
    Conflict,
}

/// <summary>An effect a sentence of an element's text states.</summary>
public sealed record RecognisedEffect(string Kind, string Target, int? Value, string Sentence, bool Conditional);

/// <summary>
/// Deterministic recognition of common, unambiguous mechanics in magic item texts ("you gain a +1 bonus to saving
/// throws", "you have resistance to fire damage", "you gain a swimming speed equal to your walking speed"), so content
/// that states a familiar effect only in words works without a hand-written correction. Precision first:
/// <list type="bullet">
/// <item>only sentences whose subject is the owner ("You…", "While holding this staff, you…") count;</item>
/// <item>a sentence with a condition other than the item being worn or held (against undead, for 1 minute, as long
/// as, when you…), with a negation or a hypothetical, or after the text describes an activation ("as a bonus action")
/// is conditional: never applied, the element is manual;</item>
/// <item>items of chance (decks, tables) and consumables (potions, scrolls) are manual as a whole;</item>
/// <item>an effect is added only when no rule of the element already covers that statistic (no double counting
/// with Aurora's rules or Starfall's corrections); a rule that covers it with another value is a conflict.</item>
/// </list>
/// Measured against Aurora's own hand-written rules on every installed item (2026-12-22; the test
/// <c>RealContent_AgreesWithAurorasOwnRules</c> repeats it): see docs/content-compatibility.md for the figures.
/// </summary>
public static partial class TextMechanics
{
    private const string Abilities = "Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma";
    private const string Skills = "Acrobatics|Animal Handling|Arcana|Athletics|Deception|History|Insight|Intimidation|Investigation|Medicine|Nature|Perception|Performance|Persuasion|Religion|Sleight of Hand|Stealth|Survival";
    private const string Damage = "acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder";
    private const string Languages = "Abyssal|Celestial|Common|Deep Speech|Draconic|Druidic|Dwarvish|Elvish|Giant|Gnomish|Goblin|Halfling|Infernal|Orc|Primordial|Sylvan|Undercommon";
    private const string Tools = "alchemist's supplies|brewer's supplies|calligrapher's supplies|carpenter's tools|cartographer's tools|cobbler's tools|cook's utensils|disguise kit|forgery kit|glassblower's tools|herbalism kit|jeweler's tools|leatherworker's tools|mason's tools|navigator's tools|painter's supplies|poisoner's kit|potter's tools|smith's tools|thieves' tools|tinker's tools|weaver's tools|woodcarver's tools";
    private const string Weapons = "simple weapons|martial weapons|battleaxes?|blowguns?|clubs?|daggers?|darts?|flails?|glaives?|greataxes?|greatclubs?|greatswords?|halberds?|handaxes?|javelins?|lances?|light hammers?|longbows?|longswords?|maces?|mauls?|morningstars?|nets?|pikes?|quarterstaffs?|rapiers?|scimitars?|shortbows?|shortswords?|sickles?|slings?|spears?|tridents?|war picks?|warhammers?|whips?";
    private const string Armors = "light armor|medium armor|heavy armor|shields";

    /// <summary>The skills an ability's checks are, for a bonus to "Intelligence checks" (a Constitution check is no skill).</summary>
    private static readonly Dictionary<string, string[]> SkillsOf = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Strength"] = ["Athletics"],
        ["Dexterity"] = ["Acrobatics", "Sleight of Hand", "Stealth"],
        ["Intelligence"] = ["Arcana", "History", "Investigation", "Nature", "Religion"],
        ["Wisdom"] = ["Animal Handling", "Insight", "Medicine", "Perception", "Survival"],
        ["Charisma"] = ["Deception", "Intimidation", "Performance", "Persuasion"],
    };

    // "Draconic", "Abyssal and Infernal", "Arcana, History, and Religion"
    private static string ListOf(string names) => $"((?:(?:{names})\\b(?:, and |, | and )?)+)";

    /// <summary>"While wearing this cloak": the item being worn, held or attuned, which Starfall already requires.</summary>
    [GeneratedRegex(@"while (?:you(?:'re|’re| are) )?(?:wearing|holding|wielding|carrying|attuned to)(?: and attuned to)? (?:this|it|them|the [a-z ]+)|while you (?:wear|hold) (?:this|it|them)|while (?:this|the) [a-z ]+ is on your person|while you(?:'re|’re| are) attuned to (?:this|it)", RegexOptions.IgnoreCase)]
    private static partial Regex ItemActive();

    [GeneratedRegex(@"\b(for the duration|as long as|checks? made to|from nonmagical|nonmagical|in (?:your|the) other hand|off ?hand|against|whenever|when you|when a|when the|if you|if the|if a|if it|for (?:\d+|one|a|ten) (?:minute|hour|round|day|turn)s?|until|centered on|the spell(?:'s|’s)?|as a reaction|as a bonus action|as an action|you can use|you can expend|expend|charges?|once per|on a hit|choose|chosen|in dim light|in darkness|bright light|underwater|within \d+ feet|undead|fiends?|dragons?|aberrations?|creatures?|allies|ally|the target|each creature|per day|once|twice|can't|can’t|cannot|while (?!(?:you(?:'re|’re| are) )?(?:wearing|holding|wielding|carrying|attuned)|you wear|you hold|this|the [a-z]+ is on))", RegexOptions.IgnoreCase)]
    private static partial Regex Condition();

    [GeneratedRegex(@"\b(?:not|no longer|instead of|lose|loses|lost|would|might|reduced by)\b|n['’]t\b", RegexOptions.IgnoreCase)]
    private static partial Regex Negation();

    [GeneratedRegex(@"^(?:in addition,|additionally,|also,)?\s*(?:you\b|your\b|while (?:wearing|holding|wielding|carrying|attuned|you|this|the)\b|this (?:magic )?(?:weapon|armor|shield|item|ammunition)\b)", RegexOptions.IgnoreCase)]
    private static partial Regex OwnerSubject();

    [GeneratedRegex(@"\b(cards?|deck|d100|table)\b", RegexOptions.IgnoreCase)]
    private static partial Regex Chance();

    [GeneratedRegex(@"\b(as an action|as a bonus action|as a reaction|you can use an action|you can use a bonus action|(?:take|taking) (?:a|the) (?:magic|bonus|utilize) action|as a magic action|activate|command word|speak its command)\b", RegexOptions.IgnoreCase)]
    private static partial Regex Activation();

    [GeneratedRegex(@"(?<=[.!?])\s+")]
    private static partial Regex SentenceBreak();

    private static readonly (string Kind, Regex Pattern)[] Patterns =
    [
        ("enhancement", new(@"\+(\d) bonus to attack (?:rolls )?and damage rolls (?:you )?(?:make |made )?with this (?:magic )?(?:weapon|ammunition)", RegexOptions.IgnoreCase)),
        ("armor-enhancement", new(@"\+(\d) bonus to (?:AC|Armor Class) while (?:you(?:'re|’re| are) )?(?:wearing|wielding|you wear|you wield) (?:this|it)", RegexOptions.IgnoreCase)),
        ("ac", new(@"\+(\d) bonus to (?:your )?(?:AC|Armor Class)\b", RegexOptions.IgnoreCase)),
        ("saves", new(@"\+(\d) bonus to (?:all )?(?:of your )?saving throws", RegexOptions.IgnoreCase)),
        ("save", new($@"\+(\d) bonus to ({Abilities}) saving throws", RegexOptions.IgnoreCase)),
        ("spell-attack", new(@"\+(\d) bonus to (?:your )?spell attack rolls", RegexOptions.IgnoreCase)),
        ("spell-dc", new(@"\+(\d) bonus to (?:your |the )?(?:spell save DCs?|saving throw DCs? of your spells)", RegexOptions.IgnoreCase)),
        ("skill", new($@"\+(\d) bonus to (?:(?:{Abilities}) \()?({Skills})\)? checks", RegexOptions.IgnoreCase)),
        // "ability checks and saving throws" (Stone of Good Luck): every check is a skill or initiative
        ("checks", new(@"\+(\d) bonus to (?:all |your )?ability checks", RegexOptions.IgnoreCase)),
        ("saves", new(@"\+(\d) bonus to (?:all |your )?ability checks and (?:all |your )?saving throws", RegexOptions.IgnoreCase)),
        ("ability-checks", new(@"\+(\d) bonus to (Strength|Dexterity|Intelligence|Wisdom|Charisma) checks", RegexOptions.IgnoreCase)),
        ("passive-perception", new(@"\+(\d) bonus to (?:your )?passive (?:Wisdom \()?Perception", RegexOptions.IgnoreCase)),
        // a number of hit points, or one for each level ("level"): "by 1 for each level", "by 1, and it increases by 1 every
        // time you gain a level". A number that grows any other way, or with the levels of one class, is neither
        ("hp", new(@"your hit point maximum (?:increases|is increased) by (\d+)(?=[.,;]|$| and\b| while\b)(?!,? and (?:it )?increases)", RegexOptions.IgnoreCase)),
        ("hp-level", new(@"your hit point maximum (?:increases|is increased) by (?:1 for (?:each|every) level\b|1,? and (?:it )?increases by 1 (?:again )?(?:every time|each time|whenever) you gain a level\b|(?:an amount equal to |a number equal to )?your (?:character )?level\b)(?! in\b)", RegexOptions.IgnoreCase)),
        // an increase to more than 20 needs the item's own maximum: left to a rule
        ("ability-up", new($@"your ({Abilities}) score increases by (\d)(?!\d)(?!.*maximum of (?!20\b)\d)", RegexOptions.IgnoreCase)),
        ("initiative", new(@"\+(\d) bonus to (?:your )?initiative", RegexOptions.IgnoreCase)),
        ("ability-set", new($@"your ({Abilities}) score (?:is|becomes|changes to) (\d{{2}})", RegexOptions.IgnoreCase)),
        ("resistance", new($@"you (?:have|gain) resistance to ((?:(?:{Damage})(?:, | and | or |, and |, or )?)+) damage", RegexOptions.IgnoreCase)),
        ("immunity", new($@"you (?:have immunity to|gain immunity to|are immune to) ((?:(?:{Damage})(?:, | and |, and )?)+) damage", RegexOptions.IgnoreCase)),
        ("vulnerability", new($@"you (?:have|gain) vulnerability to ((?:(?:{Damage})(?:, | and |, and )?)+) damage", RegexOptions.IgnoreCase)),
        ("walk", new(@"your (?:walking )?speed (?:increases|is increased) by (\d+) feet", RegexOptions.IgnoreCase)),
        ("fly", new(@"you (?:have|gain) a fly(?:ing)? speed (?:equal to your walking speed|of (\d+) feet)", RegexOptions.IgnoreCase)),
        ("climb", new(@"you (?:have|gain) a climb(?:ing)? speed (?:equal to your walking speed|of (\d+) feet)", RegexOptions.IgnoreCase)),
        ("swim", new(@"you (?:have|gain) a swim(?:ming)? speed (?:equal to your walking speed|of (\d+) feet)", RegexOptions.IgnoreCase)),
        ("darkvision", new(@"you (?:have|gain) darkvision (?:out to (?:a range of )?|with a range of |to a range of )(\d+) feet", RegexOptions.IgnoreCase)),
        ("blindsight", new(@"you (?:have|gain) blindsight (?:out to (?:a range of )?|with a range of |to a range of )(\d+) feet", RegexOptions.IgnoreCase)),
        ("tremorsense", new(@"you (?:have|gain) tremorsense (?:out to (?:a range of )?|with a range of |to a range of )(\d+) feet", RegexOptions.IgnoreCase)),
        ("truesight", new(@"you (?:have|gain) truesight (?:out to (?:a range of )?|with a range of |to a range of )(\d+) feet", RegexOptions.IgnoreCase)),
        // speaking it is knowing it; "you can understand Draconic" alone is not
        ("language", new($@"you (?:can (?=[a-z, ]*\bspeak\b)(?:(?:speak|read|write|understand)(?:, and |, | and )?)+ |know ){ListOf(Languages)}", RegexOptions.IgnoreCase)),
        ("skill-proficiency", new($@"you (?:(?:have|gain) proficiency|are proficient) (?:in|with) (?:the )?{ListOf(Skills)}(?! checks)", RegexOptions.IgnoreCase)),
        ("save-proficiency", new($@"you (?:(?:have|gain) proficiency|are proficient) (?:in|with) {ListOf(Abilities)} ?saving throws", RegexOptions.IgnoreCase)),
        ("tool-proficiency", new($@"you (?:(?:have|gain) proficiency|are proficient) (?:in|with) (?:the )?{ListOf(Tools)}", RegexOptions.IgnoreCase)),
        ("weapon-proficiency", new($@"you (?:(?:have|gain) proficiency|are proficient) with (?:the )?{ListOf(Weapons)}", RegexOptions.IgnoreCase)),
        ("armor-proficiency", new($@"you (?:(?:have|gain) (?:proficiency|training)|are proficient) with {ListOf(Armors)}", RegexOptions.IgnoreCase)),
    ];

    /// <summary>The effects a text states, each marked conditional or not. Items of chance and consumables: one conditional marker.</summary>
    public static IReadOnlyList<RecognisedEffect> Recognise(string text, string? kindHint = null)
    {
        var plain = Regex.Replace(text ?? string.Empty, @"\s+", " ").Trim().Replace('’', '\'');
        if (plain.Length == 0)
        {
            return [];
        }
        if (Chance().IsMatch(plain) || Regex.IsMatch(kindHint ?? string.Empty, @"potion|scroll", RegexOptions.IgnoreCase))
        {
            return [new RecognisedEffect("chance-or-consumable", string.Empty, null, string.Empty, true)];
        }
        var found = new List<RecognisedEffect>();
        var activated = false;
        foreach (var sentence in SentenceBreak().Split(plain).Select(s => s.Trim()).Where(s => s.Length > 0))
        {
            if (Activation().IsMatch(sentence))
            {
                activated = true;
            }
            if (!OwnerSubject().IsMatch(sentence))
            {
                continue;
            }
            var rest = ItemActive().Replace(sentence, string.Empty);
            var conditional = activated || Condition().IsMatch(rest) || Negation().IsMatch(sentence);
            var inSentence = new List<RecognisedEffect>();
            foreach (var (kind, pattern) in Patterns)
            {
                var m = pattern.Match(sentence);
                if (!m.Success)
                {
                    continue;
                }
                var groups = m.Groups.Cast<Group>().Skip(1).Where(g => g.Success && g.Value.Length > 0).Select(g => g.Value).ToList();
                var number = groups.Select(g => int.TryParse(g, out var n) ? n : (int?)null).FirstOrDefault(n => n is not null);
                var target = groups.FirstOrDefault(g => !int.TryParse(g, out _)) ?? string.Empty;
                inSentence.Add(new RecognisedEffect(kind, target, number, sentence, conditional));
            }
            // a shield's or armor's own "+N to AC while wearing it" is its enhancement, not a second AC bonus
            if (inSentence.Any(e => e.Kind == "armor-enhancement"))
            {
                inSentence.RemoveAll(e => e.Kind == "ac");
            }
            found.AddRange(inSentence);
        }
        // an item that grows ("the weapon's bonus to attack and damage rolls increases to +2" when awakened): the first
        // number is one stage of several, so its numeric bonuses are manual
        if (Regex.IsMatch(plain, @"\bincreases? to \+\d", RegexOptions.IgnoreCase))
        {
            found = [.. found.Select(e => e.Value is not null && e.Kind is not ("walk" or "fly" or "climb" or "swim" or "darkvision") ? e with { Conditional = true } : e)];
        }
        return found;
    }

    /// <summary>The rules an effect becomes, the content's way (Cloak of Protection's saves, Ring of Swimming's speed).</summary>
    public static IEnumerable<XElement> RulesFor(RecognisedEffect e)
    {
        XElement Stat(string name, object value, string? bonus = null) =>
            new("stat", new XAttribute("name", name), new XAttribute("value", value), bonus is null ? null : new XAttribute("bonus", bonus), new XAttribute("starfall", "recognised"));
        XElement Grant(string type, string id) => new("grant", new XAttribute("type", type), new XAttribute("id", id), new XAttribute("starfall", "recognised"));
        var ability = e.Target.ToLowerInvariant();
        switch (e.Kind)
        {
            case "ac": yield return Stat("ac:misc", e.Value!.Value); break;
            case "saves":
                foreach (var a in Abilities.Split('|')) yield return Stat($"{a.ToLowerInvariant()}:save:misc", e.Value!.Value);
                break;
            case "save": yield return Stat($"{ability}:save:misc", e.Value!.Value); break;
            case "spell-attack": yield return Stat("spellcasting:attack", e.Value!.Value); break;
            case "spell-dc": yield return Stat("spellcasting:dc", e.Value!.Value); break;
            case "skill": yield return Stat($"{ability}:misc", e.Value!.Value); break;
            case "checks" or "ability-checks":
                foreach (var skill in e.Kind == "checks" ? Skills.Split('|') : SkillsOf[e.Target]) yield return Stat($"{skill.ToLowerInvariant()}:misc", e.Value!.Value);
                // initiative is a Dexterity check
                if (e.Kind == "checks" || ability == "dexterity") yield return Stat("initiative", e.Value!.Value);
                break;
            case "passive-perception": yield return Stat("perception:passive", e.Value!.Value); break;
            case "hp": yield return Stat("hp", e.Value!.Value); break;
            case "hp-level": yield return Stat("hp", "level"); break;
            case "ability-up": yield return Stat(ability, e.Value!.Value); break;
            case "initiative": yield return Stat("initiative", e.Value!.Value); break;
            case "ability-set": yield return Stat($"{ability}:score:set", e.Value!.Value, "base"); break;
            case "walk": yield return Stat("speed:misc", e.Value!.Value); break;
            case "fly" or "climb" or "swim": yield return Stat($"speed:{e.Kind}", e.Value is { } feet ? feet : "innate speed", "base"); break;
            case "darkvision":
                yield return Grant("Vision", "ID_VISION_DARKVISION");
                yield return Stat("darkvision:range", e.Value!.Value, "base");
                break;
            case "blindsight" or "tremorsense" or "truesight":
                yield return Grant("Vision", $"ID_VISION_{e.Kind.ToUpperInvariant()}");
                yield return Stat($"{e.Kind}:range", e.Value!.Value, "base");
                break;
            case "resistance" or "immunity" or "vulnerability" or "language" or "skill-proficiency" or "save-proficiency" or "tool-proficiency" or "weapon-proficiency" or "armor-proficiency":
                foreach (var id in GrantIds(e))
                    yield return Grant(e.Kind is "resistance" or "immunity" or "vulnerability" ? "Condition" : e.Kind == "language" ? "Language" : "Proficiency", id);
                break;
        }
    }

    /// <summary>The ids of what an effect grants, one for each thing its list names ("Arcana and History"), as Aurora writes them.</summary>
    private static IEnumerable<string> GrantIds(RecognisedEffect e)
    {
        static string Id(string name) => Regex.Replace(name.Replace("'", string.Empty).ToUpperInvariant(), "[^A-Z]+", "_");
        var (_, prefix) = Listed(e.Kind);
        foreach (var name in NamesIn(e))
        {
            // skills are one word in their ids (SLEIGHTOFHAND); a weapon named in the plural is its one weapon
            var id = e.Kind == "skill-proficiency" ? Id(name).Replace("_", string.Empty)
                : e.Kind == "weapon-proficiency" && !name.EndsWith("weapons", StringComparison.OrdinalIgnoreCase) ? Id(name.TrimEnd('s', 'S'))
                : Id(name);
            yield return prefix + id;
        }
    }

    /// <summary>The names in an effect's list, each once: "Arcana, History, and Religion" is three.</summary>
    private static IReadOnlyList<string> NamesIn(RecognisedEffect e) =>
        Listed(e.Kind).Names is { Length: > 0 } names
            ? [.. Regex.Matches(e.Target, $@"\b(?:{names})\b", RegexOptions.IgnoreCase).Select(m => m.Value).Distinct(StringComparer.OrdinalIgnoreCase)]
            : [];

    // what a kind's list can name, and how Aurora begins the ids of those things
    private static (string Names, string Prefix) Listed(string kind) => kind switch
    {
        "resistance" => (Damage, "ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_"),
        "immunity" => (Damage, "ID_INTERNAL_CONDITION_DAMAGE_IMMUNITY_"),
        "vulnerability" => (Damage, "ID_INTERNAL_CONDITION_DAMAGE_VULNERABILITY_"),
        "language" => (Languages, "ID_LANGUAGE_"),
        "skill-proficiency" => (Skills, "ID_PROFICIENCY_SKILL_"),
        "save-proficiency" => (Abilities, "ID_PROFICIENCY_SAVINGTHROW_"),
        "tool-proficiency" => (Tools, "ID_PROFICIENCY_TOOL_PROFICIENCY_"),
        "weapon-proficiency" => (Weapons, "ID_PROFICIENCY_WEAPON_PROFICIENCY_"),
        "armor-proficiency" => (Armors, "ID_PROFICIENCY_ARMOR_PROFICIENCY_"),
        _ => (string.Empty, string.Empty),
    };

    /// <summary>
    /// The value a rule of the element already gives the statistic the effect raises: null when none covers it
    /// (the effect may be added), the value when one does (equal: structured; different: a conflict).
    /// </summary>
    private static (bool Covered, bool SameValue) Covered(XElement element, RecognisedEffect e)
    {
        var stats = element.Descendants("stat").Select(s => (Name: ((string?)s.Attribute("name") ?? string.Empty).ToLowerInvariant(), Value: (string?)s.Attribute("value"))).ToList();
        var grants = element.Descendants("grant").Select(g => ((string?)g.Attribute("id") ?? string.Empty).ToUpperInvariant()).ToList();
        var enhancement = element.Element("setters")?.Elements("set").FirstOrDefault(s => (string?)s.Attribute("name") == "enhancement")?.Value.Trim();
        (bool, bool) ByStat(Func<string, bool> match)
        {
            var hit = stats.Where(s => match(s.Name)).ToList();
            // "equal to your walking speed" has no number: any rule for that speed is the same thing
            // "+1" and "1" are the same value
            return hit.Count == 0 ? (false, false) : (true, e.Value is null || hit.Any(s => Number(s.Value) == e.Value));
        }
        var target = e.Target.ToLowerInvariant();
        // a grant for each thing the text names: all there already, or (some missing) not covered
        (bool, bool) ByGrants() => GrantIds(e).All(id => grants.Contains(id) || grants.Any(g => g.EndsWith(id[3..], StringComparison.Ordinal))) ? (true, true) : (false, false);
        return e.Kind switch
        {
            "enhancement" or "armor-enhancement" => enhancement is not null ? (true, Number(enhancement) == e.Value)
                : e.Kind == "armor-enhancement" ? ByStat(n => n.StartsWith("ac", StringComparison.Ordinal)) : ByStat(n => n.EndsWith(":attack", StringComparison.Ordinal)),
            "ac" => enhancement is not null ? (true, true) : ByStat(n => n.StartsWith("ac", StringComparison.Ordinal)),
            "saves" => ByStat(n => n.Contains(":save", StringComparison.Ordinal) || n.Contains("saving", StringComparison.Ordinal)),
            "save" => ByStat(n => n.StartsWith(target, StringComparison.Ordinal) && (n.Contains(":save", StringComparison.Ordinal) || n.Contains("saving", StringComparison.Ordinal))),
            "spell-attack" => ByStat(n => n.EndsWith("spellcasting:attack", StringComparison.Ordinal)),
            "spell-dc" => ByStat(n => n.EndsWith("spellcasting:dc", StringComparison.Ordinal)),
            "skill" => ByStat(n => n.StartsWith(target, StringComparison.Ordinal)),
            "initiative" => ByStat(n => n == "initiative"),
            "ability-set" => ByStat(n => n.StartsWith(target, StringComparison.Ordinal)),
            "walk" => ByStat(n => n.StartsWith("speed", StringComparison.Ordinal) || n.StartsWith("innate speed", StringComparison.Ordinal)),
            "fly" or "climb" or "swim" => ByStat(n => n.StartsWith($"speed:{e.Kind}", StringComparison.Ordinal) || n.StartsWith($"innate speed:{e.Kind}", StringComparison.Ordinal)),
            "darkvision" => grants.Any(g => g.Contains("VISION", StringComparison.Ordinal)) || stats.Any(s => s.Name.StartsWith("darkvision", StringComparison.Ordinal)) ? (true, true) : (false, false),
            "blindsight" or "tremorsense" or "truesight" => grants.Any(g => g.Contains(e.Kind.ToUpperInvariant(), StringComparison.Ordinal)) || stats.Any(s => s.Name.StartsWith(e.Kind, StringComparison.Ordinal)) ? (true, true) : (false, false),
            "checks" or "ability-checks" => ByStat(n => n.EndsWith(":misc", StringComparison.Ordinal) && !n.Contains("save", StringComparison.Ordinal) && !n.StartsWith("ac", StringComparison.Ordinal)),
            "passive-perception" => ByStat(n => n.Contains("passive", StringComparison.Ordinal)),
            "hp" => ByStat(n => n == "hp" || n.StartsWith("hp:", StringComparison.Ordinal)),
            "hp-level" => ByStat(n => n == "hp" || n.StartsWith("hp:", StringComparison.Ordinal)),
            "ability-up" => ByStat(n => n == target || n.StartsWith($"{target}:score", StringComparison.Ordinal)),
            "vulnerability" => grants.Any(g => g.Contains("DAMAGE_VULNER", StringComparison.Ordinal)) || stats.Any(s => s.Name.Contains("vulner", StringComparison.Ordinal)) ? (true, true) : (false, false),
            "language" or "skill-proficiency" or "save-proficiency" or "tool-proficiency" or "weapon-proficiency" or "armor-proficiency" => ByGrants(),
            "resistance" => grants.Any(g => g.Contains("DAMAGE_RESISTANCE", StringComparison.Ordinal)) || stats.Any(s => s.Name.Contains("resist", StringComparison.Ordinal)) ? (true, true) : (false, false),
            "immunity" => grants.Any(g => g.Contains("DAMAGE_IMMUNITY", StringComparison.Ordinal)) || stats.Any(s => s.Name.Contains("immun", StringComparison.Ordinal)) ? (true, true) : (false, false),
            _ => (true, true),
        };
    }

    private static int? Number(string? value) =>
        int.TryParse(value?.Trim(), System.Globalization.NumberStyles.AllowLeadingSign, System.Globalization.CultureInfo.InvariantCulture, out var n) ? n : null;

    /// <summary>An effect in words, for reports: "+1 to saves", "resistance to fire", "swim speed".</summary>
    public static string Describe(RecognisedEffect e) => e.Kind switch
    {
        "resistance" or "immunity" or "vulnerability" => $"{e.Kind} to {e.Target.ToLowerInvariant()} damage",
        "language" => $"speaks {string.Join(" and ", NamesIn(e))}",
        "skill-proficiency" or "tool-proficiency" or "weapon-proficiency" or "armor-proficiency" => $"proficiency with {string.Join(" and ", NamesIn(e))}",
        "save-proficiency" => $"proficiency in {string.Join(" and ", NamesIn(e))} saves",
        "blindsight" or "tremorsense" or "truesight" or "darkvision" => $"{e.Kind} {e.Value} ft",
        "hp" => $"+{e.Value} hit points",
        "hp-level" => "+1 hit point per level",
        "ability-up" => $"+{e.Value} {e.Target}",
        "checks" => $"+{e.Value} to ability checks",
        "ability-checks" => $"+{e.Value} to {e.Target} checks",
        "fly" or "climb" or "swim" => $"{e.Kind}ing speed {(e.Value is { } v ? $"{v} ft" : "equal to the walking speed")}".Replace("flying", "flying").Replace("swiming", "swimming").Replace("climbing", "climbing"),
        "ability-set" => $"{e.Target} {e.Value}",
        _ => $"+{e.Value} {e.Kind.Replace('-', ' ')}{(e.Target.Length > 0 ? $" ({e.Target})" : string.Empty)}",
    };

    /// <summary>Plain text of an element's description (and its sheet description when there is no other).</summary>
    public static string DescriptionOf(XElement element) =>
        string.Join(" ", (element.Element("description") ?? element.Element("sheet")?.Element("description"))?.DescendantNodes().OfType<XText>().Select(t => t.Value) ?? []);

    /// <summary>What the element's text and rules say together, and the effects that may be added (none for a conflict).</summary>
    public static (MechanicsSupport Support, IReadOnlyList<RecognisedEffect> ToAdd, IReadOnlyList<RecognisedEffect> Effects) Classify(XElement element)
    {
        var hint = $"{(string?)element.Attribute("name")} {element.Element("setters")?.Elements("set").FirstOrDefault(s => (string?)s.Attribute("name") == "type")?.Value}";
        var effects = Recognise(DescriptionOf(element), hint);
        if (effects.Count == 0)
        {
            return (MechanicsSupport.None, [], effects);
        }
        // a text that gives one effect several values (an item that grows: "+1 … when awakened, +2 … when exalted")
        // states no single value: those effects are manual, never a conflict with the rules
        var ambiguous = effects.Where(e => !e.Conditional).GroupBy(e => (e.Kind, e.Target.ToLowerInvariant()))
            .Where(g => g.Select(e => e.Value).Distinct().Count() > 1).SelectMany(g => g).ToHashSet();
        effects = [.. effects.Select(e => ambiguous.Contains(e) ? e with { Conditional = true } : e)];
        var firm = effects.Where(e => !e.Conditional).ToList();
        var conditional = effects.Count - firm.Count;
        var toAdd = new List<RecognisedEffect>();
        var conflict = false;
        var recognisedBefore = element.Descendants().Any(x => (string?)x.Attribute("starfall") == "recognised");
        foreach (var e in firm)
        {
            var (covered, same) = Covered(element, e);
            if (!covered) toAdd.Add(e);
            else if (!same) conflict = true;
        }
        var support = conflict ? MechanicsSupport.Conflict
            : firm.Count == 0 ? MechanicsSupport.Manual
            : conditional > 0 ? MechanicsSupport.Partial
            : toAdd.Count > 0 || recognisedBefore ? MechanicsSupport.Recognised
            : MechanicsSupport.Structured;
        return (support, conflict ? [] : toAdd, effects);
    }

    /// <summary>
    /// Adds the recognised always-on effects to the magic items of the given documents (not homebrew: the owner's own
    /// content is deliberate). Returns the support of every magic item seen, by id.
    /// </summary>
    public static Dictionary<string, MechanicsSupport> Apply(IEnumerable<XDocument> documents) => Apply(documents, []);

    /// <summary>As <see cref="Apply(IEnumerable{XDocument})"/>, listing each element given effects in <paramref name="added"/>.</summary>
    public static Dictionary<string, MechanicsSupport> Apply(IEnumerable<XDocument> documents, List<(string Id, string Name, IReadOnlyList<RecognisedEffect> Effects)> added)
    {
        var result = new Dictionary<string, MechanicsSupport>(StringComparer.Ordinal);
        foreach (var element in documents.SelectMany(d => d.Descendants("element")).Where(e => (string?)e.Attribute("type") == "Magic Item"))
        {
            var support = ApplyTo(element, added);
            if ((string?)element.Attribute("id") is { } id)
            {
                result[id] = support;
            }
        }
        return result;
    }

    /// <summary>Adds the recognised always-on effects to one element and returns its support (see <see cref="Apply(IEnumerable{XDocument})"/>).</summary>
    public static MechanicsSupport ApplyTo(XElement element, List<(string Id, string Name, IReadOnlyList<RecognisedEffect> Effects)>? added = null)
    {
        var (support, toAdd, _) = Classify(element);
        // a weapon's or armor's "+N" is its enhancement, a setter like Aurora's "Weapon, +1"
        foreach (var e in toAdd.Where(e => e.Kind is "enhancement" or "armor-enhancement" && e.Value is not null).Take(1))
        {
            var setters = element.Element("setters");
            if (setters is null)
            {
                setters = new XElement("setters");
                element.AddFirst(setters);
            }
            setters.Add(new XElement("set", new XAttribute("name", "enhancement"), new XAttribute("starfall", "recognised"), e.Value));
        }
        var rules = toAdd.SelectMany(RulesFor).ToList();
        if (rules.Count > 0)
        {
            var ruleElement = element.Element("rules");
            if (ruleElement is null)
            {
                ruleElement = new XElement("rules");
                element.Add(ruleElement);
            }
            ruleElement.Add(rules);
        }
        if (toAdd.Count > 0)
        {
            added?.Add(((string?)element.Attribute("id") ?? string.Empty, (string?)element.Attribute("name") ?? string.Empty, toAdd));
        }
        return support;
    }
}
