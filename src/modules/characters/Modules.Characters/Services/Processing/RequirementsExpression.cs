using Starlights.Modules.Elements.Integration;

namespace Starlights.Modules.Characters.Services.Processing;

/// <summary>
/// Evaluates a rule's requirements, as imported from Aurora with element ids in place of Aurora ids:
/// <c>,</c> is AND, <c>|</c> or <c>||</c> is OR, <c>!</c> is NOT, parentheses group. An element id term holds when
/// the character has that element registered; a bracket term <c>[name:N]</c> when that value is at least N:
/// <c>[level:5]</c> and <c>[character:5]</c> the character level, <c>[level:warlock:3]</c> a class level,
/// <c>[str:13]</c> an ability score, anything else a statistic (<c>[innate speed:fly:1]</c>); a type term <c>[type:spell]</c>
/// when the character has an element of that type (a feat's "the ability to cast at least one spell"); an equipment term
/// <c>[equipped:armor:none]</c> (Aurora's equipped conditions) when the character's equipment matches it.
/// Anything unknown (a value the character does not have, ids of elements that were not imported) does not hold,
/// so "!ID_SOMETHING_UNKNOWN" is met. Whether a character may take something is asked with <see cref="Judge"/>, which
/// tells "not met" from "Starfall cannot tell".
/// </summary>
public static class RequirementsExpression
{
    public static bool Evaluate(string expression, Func<Guid, bool> hasElement, int characterLevel) =>
        Evaluate(expression, hasElement, name => name is "level" or "character" ? characterLevel : null);

    /// <param name="value">A bracket term's value by its lowercase Aurora name ("str", "level:warlock"); null when unknown.</param>
    /// <param name="uncheckable">What a term nothing can check counts as (<see cref="RequirementTerms.Unchecked"/>): not held unless given.</param>
    public static bool Evaluate(string expression, Func<Guid, bool> hasElement, Func<string, int?> value, Func<string, bool>? equipped = null, Func<string, bool>? uncheckable = null)
    {
        var tokens = RequirementTerms.Tokenize(expression);
        var position = 0;

        string? Peek() => position < tokens.Count ? tokens[position] : null;

        bool Term(string term)
        {
            // one grammar with the importer, which reports the terms nothing can meet (RequirementTerms)
            var inner = term.Length > 1 ? term[1..^1] : term;
            switch (RequirementTerms.Classify(term))
            {
                case RequirementTermKind.Element:
                    return hasElement(Guid.Parse(term));
                case RequirementTermKind.Equipped:
                    return equipped?.Invoke(inner["equipped:".Length..].Trim().ToLowerInvariant()) ?? false;
                case RequirementTermKind.Value:
                    var cut = inner.LastIndexOf(':');
                    return value(inner[..cut].Trim().ToLowerInvariant()) is { } actual && actual >= int.Parse(inner[(cut + 1)..].Trim());
                case RequirementTermKind.Type:
                    return value(inner.Trim().ToLowerInvariant()) is > 0;
                default:
                    return uncheckable?.Invoke(term) ?? false;
            }
        }

        bool Or()
        {
            var result = And();
            while (Peek() == "|")
            {
                position++;
                result |= And();
            }
            return result;
        }

        bool And()
        {
            var result = Not();
            while (Peek() == ",")
            {
                position++;
                result &= Not();
            }
            return result;
        }

        bool Not()
        {
            if (Peek() == "!")
            {
                position++;
                return !Not();
            }

            if (Peek() == "(")
            {
                position++;
                var result = Or();
                if (Peek() == ")")
                {
                    position++;
                }
                return result;
            }

            var term = position < tokens.Count ? tokens[position++] : string.Empty;
            return term.Length > 0 && Term(term);
        }

        return Or();
    }

    /// <summary>
    /// Whether a character meets what something asks for, told apart from what Starfall cannot tell: an expression whose
    /// outcome hangs on a term only the table can answer (<c>[dm:Planescape Campaign]</c>) or one of no known kind is
    /// neither met nor failed. An element that is not in the content is no such term: nobody has it.
    /// </summary>
    public static RequirementJudgement Judge(string? expression, Func<Guid, bool> hasElement, Func<string, int?> value, Func<string, bool>? equipped = null)
    {
        if (string.IsNullOrWhiteSpace(expression))
        {
            return RequirementJudgement.IsMet;
        }

        var open = RequirementTerms.Unchecked(expression).Where(t => RequirementTerms.Classify(t) != RequirementTermKind.Missing).ToList();
        bool With(Func<string, bool> held) => Evaluate(expression, hasElement, value, equipped, term => open.Contains(term) && held(term));

        var (least, most) = (With(_ => false), With(_ => true));
        if (least == most)
        {
            return least ? RequirementJudgement.IsMet : RequirementJudgement.NotMet;
        }
        // the terms it hangs on: those that change the outcome by themselves (in "a Planescape campaign, or a Dragonlance
        // campaign and level 4" the second does not below level 4); where none does so alone, all of them
        var hinges = open.Where(t => With(other => other == t) != least || With(other => other != t) != most).ToList();
        return new(false, (hinges.Count > 0 ? hinges : open).ConvertAll(RequirementTerms.Words));
    }
}

/// <summary>
/// Whether a character meets a requirement. <see cref="AskDm"/>: what it hangs on that Starfall cannot check (a campaign,
/// an optional rule), in words: then it is not known to be met, and the DM decides. Empty when Starfall can tell.
/// </summary>
public sealed record RequirementJudgement(bool Met, IReadOnlyList<string> AskDm)
{
    public static readonly RequirementJudgement IsMet = new(true, []);
    public static readonly RequirementJudgement NotMet = new(false, []);

    /// <summary>Neither met nor failed: the DM decides.</summary>
    public bool Unknown => AskDm.Count > 0;
}
