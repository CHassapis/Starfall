using System.Text.RegularExpressions;
using System.Xml.Linq;
using Starlights.Modules.Elements.Integration;

namespace Starlights.Modules.Elements.Services.BuiltIn;

/// <summary>
/// What an entry asks for only in the words of its prerequisite, as terms of its requirements, so the builder neither
/// takes it as met nor leaves it out unseen. Upstream's expressions leave some conditions to the reader: a campaign, "a
/// Warlock cantrip that deals damage", "hex spell or a warlock feature that curses", an alignment. What the content can
/// answer is checked; for the rest the DM is asked (<see cref="RequirementTerms.AskDm"/>).
/// </summary>
internal sealed partial class RequirementWords
{
    private readonly IReadOnlyCollection<XElement> _elements;
    private readonly HashSet<string> _ids;
    private readonly Dictionary<string, string> _terms = new(StringComparer.OrdinalIgnoreCase);

    /// <param name="elements">Every element of the content, to find the cantrips, spells and alignments that are meant.</param>
    public RequirementWords(IReadOnlyCollection<XElement> elements)
    {
        _elements = elements;
        _ids = elements.Select(Id).ToHashSet(StringComparer.Ordinal);
    }

    /// <summary>
    /// Adds to each element's requirements what only its words say; an element with words alone gets them as requirements
    /// (<see cref="RequirementTerms.FromWords"/>).
    /// </summary>
    public void Complete(IEnumerable<XElement> elements)
    {
        foreach (var element in elements)
        {
            var words = (string?)(element.Element("prerequisite") ?? element.Element("prerequisites"));
            if (string.IsNullOrWhiteSpace(words))
            {
                continue;
            }

            var requirements = element.Element("requirements");
            var written = requirements?.Value.Trim() ?? string.Empty;
            if (written.Length == 0)
            {
                if (RequirementTerms.FromWords(words, Term) is { } asked)
                {
                    (requirements ?? Added(element)).Value = asked;
                }
                continue;
            }

            var terms = words.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Select(Term).OfType<string>()
                .Where(t => !written.Contains(t, StringComparison.Ordinal)).Distinct().ToList();
            if (terms.Count > 0)
            {
                // the option that lets a character take any feat (Aurora's "feat unlocker") still does
                var unlockers = Unlocker().Matches(written).Select(m => $"||{m.Value}").Distinct();
                requirements!.Value = $"({written}),{string.Join(",", terms)}{string.Concat(unlockers)}";
            }
        }
    }

    private static XElement Added(XElement element)
    {
        var requirements = new XElement("requirements");
        (element.Element("prerequisite") ?? element.Element("prerequisites"))!.AddAfterSelf(requirements);
        return requirements;
    }

    /// <summary>The term for one condition upstream leaves to the reader; null for any other (its expression has it, or nothing does).</summary>
    private string? Term(string condition)
    {
        if (_terms.TryGetValue(condition, out var known))
        {
            return known.Length > 0 ? known : null;
        }
        var term = Campaign().IsMatch(condition) ? RequirementTerms.AskDm(condition)
            : AnyAlignmentBut().Match(condition) is { Success: true } alignment ? AlignmentsWithout(alignment.Groups[1].Value)
            : condition.Equals("hex spell or a warlock feature that curses", StringComparison.OrdinalIgnoreCase) ? Curses()
            : WarlockCantripThat().Match(condition) is { Success: true } cantrip ? WarlockCantrip(condition, cantrip.Groups[1].Value)
            : null;
        _terms[condition] = term ?? string.Empty;
        return term;
    }

    private string? AlignmentsWithout(string kind) =>
        AnyOf(OfType("Alignment").Where(a => !Name(a).Contains(kind, StringComparison.OrdinalIgnoreCase)).Select(Id));

    // Maddening Hex and Relentless Hex (Xanathar's Guide) name Hexblade's Curse and Sign of Ill Omen; another patron's
    // feature, a homebrew one's, may curse too, which nothing says of itself
    private string Curses() =>
        AnyOf(Cursing.Where(_ids.Contains).Append(RequirementTerms.AskDm("a warlock feature that curses")))!;

    private static readonly string[] Cursing =
    [
        "ID_PHB_SPELL_HEX", "ID_WOTC_PHB24_SPELL_HEX",
        "ID_WOTC_XGTE_ARCHETYPE_FEATURE_HEXBLADE_HEXBLADES_CURSE", "ID_WOTC_PHB_CLASS_FEATURE_ELDRITCH_INVOCATION_SIGN_OF_ILL_OMEN",
    ];

    /// <summary>
    /// "A Warlock cantrip that deals damage" (Agonizing Blast, Player's Handbook 2024): one of the Warlock's list, one a
    /// feature gives as a Warlock's (the Celestial's Sacred Flame), or, with a feature that gives them any class's (Pact of
    /// the Tome), any that deals damage. Aurora marks such grants and choices with <c>spellcasting="Warlock"</c>.
    /// </summary>
    private string WarlockCantrip(string condition, string more)
    {
        var fitting = OfType("Spell").Where(s => Setter(s, "level") == "0" && DealsDamage(s)
            && (!more.Contains("Attack Roll", StringComparison.OrdinalIgnoreCase) || MakesAnAttack(s))
            && (!more.Contains("10+ Feet", StringComparison.OrdinalIgnoreCase) || Feet().Match(Setter(s, "range")) is { Success: true } range && int.Parse(range.Groups[1].Value) >= 10)).ToList();
        var listed = fitting.Where(s => Supports(s).Contains("Warlock", StringComparer.OrdinalIgnoreCase)).Select(Id).ToHashSet(StringComparer.Ordinal);
        var others = fitting.Select(Id).Where(id => !listed.Contains(id)).Distinct().Order(StringComparer.Ordinal).ToList();

        var terms = listed.Order(StringComparer.Ordinal).ToList();
        foreach (var feature in _elements.Where(e => e.Element("rules") is not null).OrderBy(Id, StringComparer.Ordinal))
        {
            var warlocks = feature.Element("rules")!.Elements().Where(r => (string?)r.Attribute("type") == "Spell" && (string?)r.Attribute("spellcasting") == "Warlock").ToList();
            var given = warlocks.Exists(r => r.Name.LocalName == "select" && ((string?)r.Attribute("supports"))?.Trim() == "0")
                ? others
                : warlocks.Where(r => r.Name.LocalName == "grant").Select(r => (string?)r.Attribute("id")).OfType<string>().Where(others.Contains).Distinct().Order(StringComparer.Ordinal).ToList();
            if (AnyOf(given) is { } spells)
            {
                terms.Add($"({Id(feature)},{spells})");
            }
        }
        return AnyOf(terms) ?? RequirementTerms.AskDm(condition);
    }

    // a sentence that has someone take, or something deal, dice of damage (not Resistance's, which takes 1d4 off it)
    private static bool DealsDamage(XElement spell) =>
        Sentences().Split(Text(spell)).Any(s => Dice().IsMatch(s) && TakesDamage().IsMatch(s) && !s.Contains("reduce", StringComparison.OrdinalIgnoreCase));

    // the caster's attack, a spell's or with a weapon (Booming Blade), not one the spell hinders (Frostbite)
    private static bool MakesAnAttack(XElement spell) => Attack().IsMatch(Text(spell));

    private IEnumerable<XElement> OfType(string type) => _elements.Where(e => (string?)e.Attribute("type") == type);

    private static string Id(XElement element) => (string?)element.Attribute("id") ?? string.Empty;

    private static string Name(XElement element) => (string?)element.Attribute("name") ?? string.Empty;

    private static string Text(XElement element) =>
        Regex.Replace(string.Join(" ", (element.Element("description")?.DescendantNodes().OfType<XText>() ?? []).Select(t => t.Value)), @"\s+", " ");

    private static string Setter(XElement element, string name) =>
        (element.Element("setters")?.Elements("set").FirstOrDefault(s => (string?)s.Attribute("name") == name)?.Value ?? string.Empty).Trim();

    private static string[] Supports(XElement element) =>
        ((string?)element.Element("supports") ?? string.Empty).Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    private static string? AnyOf(IEnumerable<string> terms) =>
        terms.Distinct().ToList() is { Count: > 0 } all ? all.Count == 1 ? all[0] : $"({string.Join("||", all)})" : null;

    [GeneratedRegex(@"^\S.* Campaign$", RegexOptions.IgnoreCase)]
    private static partial Regex Campaign();

    [GeneratedRegex("^Any Non-(Good|Evil|Lawful|Chaotic) Alignment$", RegexOptions.IgnoreCase)]
    private static partial Regex AnyAlignmentBut();

    [GeneratedRegex("^a Warlock Cantrip That Deals Damage( via an Attack Roll| and has a Range of 10\\+ Feet)?$", RegexOptions.IgnoreCase)]
    private static partial Regex WarlockCantripThat();

    [GeneratedRegex("ID_[A-Za-z0-9_]*GRANTS_FEAT_UNLOCKER")]
    private static partial Regex Unlocker();

    [GeneratedRegex(@"(?<=[.!?])\s")]
    private static partial Regex Sentences();

    [GeneratedRegex(@"\d+d\d+")]
    private static partial Regex Dice();

    [GeneratedRegex(@"\b(takes?|taking|deals?|dealing|suffers?)\b.*\bdamage\b", RegexOptions.IgnoreCase)]
    private static partial Regex TakesDamage();

    [GeneratedRegex(@"\bspell attack\b|\bmakes? (a|one) (\w+ )*attack\b", RegexOptions.IgnoreCase)]
    private static partial Regex Attack();

    [GeneratedRegex(@"^(\d+) (feet|foot|ft)", RegexOptions.IgnoreCase)]
    private static partial Regex Feet();
}
