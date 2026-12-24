using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace Starlights.Modules.Elements.Services.FiveETools;

/// <summary>
/// What a 5etools {@tag a|b|c} reads as, with any tags inside it still to be read: the server's half of the web app's
/// lib/lore/tags.ts. Most kinds show their third part when they have one, else the first; the others are named here.
/// Both halves are checked against lib/lore/tag-cases.json.
/// </summary>
internal static partial class FiveEToolsTags
{
    public static string Words(string tag, string content)
    {
        var parts = Split(content);
        string Part(int at) => at < parts.Count ? parts[at] : string.Empty;
        var (a, b, c) = (Part(0), Part(1), Part(2));
        switch (tag)
        {
            case "atk":
                return AttackWords(content, "Attack:");
            case "atkr":
                return AttackWords(content, "Attack Roll:");
            case "h":
                return "Hit: ";
            case "m":
                return "Miss: ";
            case "hom":
                return "Hit or Miss: ";
            case "hit" or "d20" or "initiative":
                return AskedNumbers(Or(b, Bonus(a)));
            // "str 18" is "18 (+4)"; "con 3" and "animal_handling 5" are "+3" and "+5"
            case "ability":
                return Or(b, int.TryParse(a.Split(' ').ElementAtOrDefault(1), NumberStyles.Integer, CultureInfo.InvariantCulture, out var score)
                    ? $"{score} ({Bonus(((int)Math.Floor((score - 10) / 2.0)).ToString(CultureInfo.InvariantCulture))})" : a);
            case "savingThrow" or "skillCheck":
                return Or(b, Bonus(string.Join(' ', a.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Skip(1))));
            case "dc":
                return $"DC {Or(b, a)}";
            case "dcYourSpellSave":
                return Or(a, "your spell save DC");
            case "hitYourSpellAttack":
                return Or(a, "your spell attack modifier");
            case "recharge":
                return a.Length == 0 || a == "6" ? "(Recharge 6)" : $"(Recharge {a}–6)";
            case "chance":
                return Or(b, $"{a} percent");
            case "dice" or "damage" or "autodice":
                return AskedNumbers(Or(b, a.Replace(';', '/')));
            // the dice of the levels in between are the fifth part's when it says so ("extra damage")
            case "scaledice" or "scaledamage":
                return Or(Part(4), Or(c, a));
            case "actSave":
                return $"{FiveEToolsText.AbilityName(a)} Saving Throw:";
            case "actSaveFail":
                return a.Length == 0 ? "Failure:" : $"{(int.TryParse(a, out var nth) && nth is > 0 and < 7 ? Ordinals[nth] : a)} Failure:";
            case "actSaveFailBy":
                return $"Failure by {a} or More:";
            case "actSaveSuccess":
                return "Success:";
            case "actSaveSuccessOrFail":
                return "Failure or Success:";
            case "actTrigger":
                return "Trigger:";
            case "actResponse":
                return a == "d" ? "Response—" : "Response:";
            case "coinflip":
                return Or(a, "flip a coin");
            case "note" or "b" or "bold" or "i" or "italic" or "u" or "underline" or "u2" or "underlineDouble" or "s" or "strike" or "s2" or "strikeDouble"
                or "sup" or "sub" or "kbd" or "code" or "comic" or "comicH1" or "comicH2" or "comicH3" or "comicH4" or "comicNote":
                return content;
            // what follows the words is where they lead, or how they look: a filter's settings, a colour, a chapter
            case "color" or "highlight" or "style" or "font" or "help" or "tip" or "footnote" or "link" or "5etools" or "5etoolsImg" or "5etoolsAudio"
                or "filter" or "book" or "adventure" or "loader":
                return a;
            case "homebrew":
                return Or(a, "[…]");
            // "{@area B13|04d}" is "area B13", with "u" "Area B13", with "x" just "B13"
            case "area":
                return c.Contains('x') ? a : $"{(c.Contains('u') ? "Area" : "area")} {a}";
            // the word that goes with an amount: "{@unit 2|egg|eggs}" is "eggs"
            case "unit":
                return double.TryParse(a, NumberStyles.Float, CultureInfo.InvariantCulture, out var amount) && amount > 1 ? Or(c, $"{b}s") : b;
            default:
                var shown = Part(ShownAt.GetValueOrDefault(tag, 2));
                return string.IsNullOrWhiteSpace(shown) ? a : shown;
        }
    }

    /// <summary>The parts of a tag, split at each "|" outside the tags inside it.</summary>
    public static List<string> Split(string content)
    {
        var parts = new List<string>();
        var depth = 0;
        var current = new StringBuilder();
        foreach (var c in content)
        {
            depth += c switch { '{' => 1, '}' => -1, _ => 0 };
            if (c == '|' && depth == 0)
            {
                parts.Add(current.ToString());
                current.Clear();
                continue;
            }
            current.Append(c);
        }
        parts.Add(current.ToString());
        return parts;
    }

    /// <summary>Which part is the text a reference shows, for the kinds that do not keep it third ("{@card Fool|Deck|DMG|the Fool}").</summary>
    private static readonly Dictionary<string, int> ShownAt = new(StringComparer.Ordinal)
    {
        ["card"] = 3, ["deity"] = 3, ["quickref"] = 4, ["subclass"] = 4, ["subclassFluff"] = 4, ["classFeature"] = 5, ["subclassFeature"] = 7,
    };

    private static readonly string[] Ordinals = ["", "First", "Second", "Third", "Fourth", "Fifth", "Sixth"];

    private static string Or(string own, string otherwise) => own.Length > 0 ? own : otherwise;

    // "5" is "+5"; a formula that is no number ("PB") gets its plus sign too
    private static string Bonus(string number) => number.TrimStart() is ['-' or '+', ..] ? number.Trim() : $"+{number.Trim()}";

    /// <summary>"mw,rw" is "Melee or Ranged Weapon Attack:"; "m,r" is "Melee or Ranged Attack Roll:".</summary>
    private static string AttackWords(string kinds, string end)
    {
        var groups = kinds.ToLowerInvariant().Split(',').Select(g => g.Trim()).Where(g => g.Length > 0).ToList();
        var words = groups.Select((group, at) =>
        {
            // what a later group repeats is said once, at the end
            var later = string.Concat(groups.Skip(at + 1));
            string? Word(Dictionary<char, string> names) => group.Where(k => names.ContainsKey(k) && !later.Contains(k)).Select(k => names[k]).FirstOrDefault();
            return string.Join(' ', new[] { Word(AttackKind), Word(AttackWith) }.OfType<string>());
        }).Where(w => w.Length > 0).ToList();
        return words.Count == 0 ? end : $"{string.Join(" or ", words)} {end}";
    }

    private static readonly Dictionary<char, string> AttackKind = new() { ['m'] = "Melee", ['r'] = "Ranged", ['g'] = "Magical", ['a'] = "Area" };

    private static readonly Dictionary<char, string> AttackWith = new() { ['w'] = "Weapon", ['s'] = "Spell", ['p'] = "Power" };

    /// <summary>A roll with a number the reader has to know, by that number's name: "1d8 + summonSpellLevel" is "1d8 + the spell's level".</summary>
    private static string AskedNumbers(string roll) =>
        Prompt().Replace(roll.Replace("summonSpellLevel", "the spell's level", StringComparison.Ordinal).Replace("summonClassLevel", "your class level", StringComparison.Ordinal),
            prompt => PromptTitle().Match(prompt.Value) is { Success: true } title ? title.Groups[1].Value : "modifier");

    [GeneratedRegex(@"#\$prompt_number[^$]*\$#")]
    private static partial Regex Prompt();

    [GeneratedRegex(@"title=Enter (?:an? |your )?([a-z][^,$]*)", RegexOptions.IgnoreCase)]
    private static partial Regex PromptTitle();
}
