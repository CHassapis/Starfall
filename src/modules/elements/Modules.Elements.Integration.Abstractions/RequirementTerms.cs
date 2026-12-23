using System.Text.RegularExpressions;

namespace Starlights.Modules.Elements.Integration;

/// <summary>
/// The grammar of a rule's requirements as imported (element ids in place of Aurora ids): <c>,</c> is AND, <c>|</c>
/// or <c>||</c> is OR, <c>!</c> is NOT, parentheses group, and the terms between them. The characters module
/// evaluates them (RequirementsExpression) and the importer reports the terms nothing can check, both with this.
/// </summary>
public static partial class RequirementTerms
{
    /// <summary>The expression's tokens: its terms, and the operators , | ! ( ) ("||" is one "|").</summary>
    public static List<string> Tokenize(string expression)
    {
        var tokens = new List<string>();
        var term = new System.Text.StringBuilder();

        void Flush()
        {
            var value = term.ToString().Trim();
            if (value.Length > 0)
            {
                tokens.Add(value);
            }
            term.Clear();
        }

        for (var i = 0; i < expression.Length; i++)
        {
            var c = expression[i];

            // [stat:value] is a single term (it may contain spaces)
            if (c == '[')
            {
                Flush();
                var end = expression.IndexOf(']', i);
                end = end < 0 ? expression.Length - 1 : end;
                tokens.Add(expression[i..(end + 1)]);
                i = end;
                continue;
            }

            switch (c)
            {
                case ',' or '!' or '(' or ')':
                    Flush();
                    tokens.Add(c.ToString());
                    break;
                case '|':
                    Flush();
                    if (tokens.Count == 0 || tokens[^1] != "|")
                    {
                        tokens.Add("|");
                    }
                    break;
                default:
                    term.Append(c);
                    break;
            }
        }

        Flush();
        return tokens;
    }

    public static bool IsOperator(string token) => token is "," or "|" or "!" or "(" or ")";

    /// <summary>
    /// What a term is: an element id (held when the character has that element), <c>[name:N]</c> (a value of at
    /// least N), <c>[type:x]</c> (an element of that type), <c>[equipped:…]</c> (the character's equipment),
    /// <c>[dm:…]</c> (something only the table can tell, in words: see <see cref="AskDm"/>), an Aurora id left as it was
    /// because the element is not in the content, or a term of no known kind.
    /// </summary>
    public static RequirementTermKind Classify(string term)
    {
        if (Guid.TryParse(term, out _))
        {
            return RequirementTermKind.Element;
        }
        if (term.StartsWith('[') && term.EndsWith(']'))
        {
            var inner = term[1..^1];
            if (inner.StartsWith(DmPrefix, StringComparison.OrdinalIgnoreCase))
            {
                return RequirementTermKind.Dm;
            }
            if (inner.StartsWith("equipped:", StringComparison.OrdinalIgnoreCase))
            {
                return RequirementTermKind.Equipped;
            }
            var cut = inner.LastIndexOf(':');
            if (cut > 0 && int.TryParse(inner[(cut + 1)..].Trim(), out _))
            {
                return RequirementTermKind.Value;
            }
            if (inner.StartsWith("type:", StringComparison.OrdinalIgnoreCase))
            {
                return RequirementTermKind.Type;
            }
        }
        return term.StartsWith("ID_", StringComparison.OrdinalIgnoreCase) ? RequirementTermKind.Missing : RequirementTermKind.Unknown;
    }

    private const string DmPrefix = "dm:";

    /// <summary>
    /// The term for a condition only the table can tell ("Planescape Campaign", "Renown 25+"): Starfall neither takes it
    /// as met nor as failed, the DM decides (RequirementsExpression.Judge).
    /// </summary>
    public static string AskDm(string words) => $"[{DmPrefix}{words.Trim().Replace('[', '(').Replace(']', ')')}]";

    /// <summary>
    /// A prerequisite given only in words, as requirements: ability scores and levels, written the way the books write them
    /// ("Strength 13", "4th level", "Level 4+, Strength or Dexterity 13+"), are checked, and the DM is asked the rest. Null
    /// when the words ask for nothing: none, or a label ("Origin Feat", "—").
    /// </summary>
    /// <param name="known">The term of one condition somebody else can read; asked first.</param>
    public static string? FromWords(string? words, Func<string, string?>? known = null)
    {
        words = words?.Trim() ?? string.Empty;
        var conditions = words.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (conditions.Length == 0 || Label().IsMatch(words))
        {
            return null;
        }
        // "Strength 13, Dexterity 13 or a shield": whether such a comma means "and" or "or" is for a reader to say
        var single = conditions.Length == 1;
        var terms = conditions.Select(c => known?.Invoke(c) ?? Score(c) ?? Level(c) ?? (single || !Or().IsMatch(c) ? Scores(c) : null)).ToList();
        var left = conditions.Where((_, i) => terms[i] is null).ToList();
        return single && left.Count == 1 || left.Exists(c => Or().IsMatch(c))
            ? AskDm(words)
            : string.Join(",", terms.OfType<string>().Concat(left.Count == 0 ? [] : [AskDm(string.Join(", ", left))]).Distinct());
    }

    // "Strength 13", "Dexterity 13 or higher", "Strength or Dexterity 13+"
    private static string? Score(string condition) =>
        AbilityScore().Match(condition) is { Success: true } match
            ? AnyOf([.. match.Groups["ability"].Captures.Select(a => $"[{a.Value[..3].ToLowerInvariant()}:{match.Groups["score"].Value}]")])
            : null;

    // "Strength 13 or Dexterity 13", "Dexterity 13 and Wisdom 13"
    private static string? Scores(string condition)
    {
        var all = condition.Contains(" and ", StringComparison.OrdinalIgnoreCase);
        var scores = (all ? And() : EitherOf()).Split(condition).Select(Score).OfType<string>().ToList();
        return scores.Count != (all ? And() : EitherOf()).Count(condition) + 1 ? null : all ? string.Join(",", scores) : AnyOf(scores);
    }

    // "4th level", "Level 4+": of a class's own options the level in it, else the character's
    private static string? Level(string condition) =>
        AnyLevel().Match(condition) is { Success: true } match ? $"[level:{match.Groups["level"].Value}]" : null;

    private static string AnyOf(List<string> terms) => terms.Count == 1 ? terms[0] : $"({string.Join("||", terms)})";

    // words in a prerequisite's place that ask for nothing: the kind of feat, the market an item is sold at, "none"
    [GeneratedRegex("^((Origin|General|Fighting Style|Epic Boon|Dragonmark|Dark Gift) Feat|.* Wares|None|n/a|[-–—])$", RegexOptions.IgnoreCase)]
    private static partial Regex Label();

    private const string Ability = "(?<ability>Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)", OrMore = @"(\+| or (higher|more))?";

    [GeneratedRegex($"^{Ability}( or {Ability})*( score of)? (?<score>[0-9][0-9]?){OrMore}$", RegexOptions.IgnoreCase)]
    private static partial Regex AbilityScore();

    [GeneratedRegex($"^(level (?<level>[0-9][0-9]?){OrMore}|(?<level>[0-9][0-9]?)(st|nd|rd|th)[- ]level( or (higher|more))?)$", RegexOptions.IgnoreCase)]
    private static partial Regex AnyLevel();

    [GeneratedRegex(@"\bor\b", RegexOptions.IgnoreCase)]
    private static partial Regex Or();

    [GeneratedRegex(" or (?!higher|more)", RegexOptions.IgnoreCase)]
    private static partial Regex EitherOf();

    [GeneratedRegex(" and ", RegexOptions.IgnoreCase)]
    private static partial Regex And();

    /// <summary>What a term nothing can check asks for, in words: a <c>[dm:…]</c> term's, or the term as it stands.</summary>
    public static string Words(string term)
    {
        var inner = term.StartsWith('[') && term.EndsWith(']') ? term[1..^1] : term;
        return inner.StartsWith(DmPrefix, StringComparison.OrdinalIgnoreCase) ? inner[DmPrefix.Length..].Trim() : inner;
    }

    /// <summary>The terms of an expression that nothing here can check (missing elements, terms of no known kind, the DM's), each once, in order.</summary>
    public static IEnumerable<string> Unchecked(string? expression) =>
        string.IsNullOrEmpty(expression)
            ? []
            : Tokenize(expression).Where(t => !IsOperator(t) && Classify(t) is RequirementTermKind.Missing or RequirementTermKind.Unknown or RequirementTermKind.Dm).Distinct(StringComparer.Ordinal);
}

public enum RequirementTermKind
{
    /// <summary>A term of no known kind: Starfall cannot tell whether it holds.</summary>
    Unknown,

    /// <summary>An element that is not in the content: no character has it.</summary>
    Missing,

    /// <summary>Something only the table can tell, in words: the DM decides.</summary>
    Dm,
    Element,
    Value,
    Type,
    Equipped,
}
