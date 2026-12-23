using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Starlights.Modules.Elements.Integration;

namespace Starlights.Modules.Elements.Services.FiveETools;

/// <summary>What 5etools records that a character must have for a feat or a class option, in words and as Aurora requirements.</summary>
internal sealed partial class FiveEToolsContent
{
    /// <summary>
    /// A 5etools prerequisite as words and as an Aurora requirements expression. The data is a list of alternatives, and
    /// every condition of one is needed; within a condition a list means "or", and the keys of one object "and".
    /// A condition the builder cannot check (a campaign, a renown, something that is not in the content) becomes a term
    /// that asks the DM (<see cref="RequirementTerms.AskDm"/>): it counts neither as met nor as failed.
    /// </summary>
    /// <param name="id">The feat or option itself, which "no other Dragonmark feat" does not mean.</param>
    private (string? Text, string? Requirements) Prerequisite(JsonNode? prerequisites, bool modern, string id, string name, string? unlocker = null)
    {
        if (prerequisites is not JsonArray alternatives || alternatives.Count == 0)
        {
            return (null, null);
        }

        var texts = new List<string>();
        var expressions = new List<string>();
        foreach (var alternative in alternatives.OfType<JsonObject>())
        {
            var conditions = alternative.Where(c => c.Key != "note").Select(c => Condition(c.Key, c.Value, modern, id, name)).Where(c => c.Words.Length > 0).ToList();
            var words = string.Join(", ", conditions.Select(c => c.Words));
            texts.Add(FiveEToolsJson.Str(alternative, "note") is { Length: > 0 } note ? $"{words}. {FiveEToolsRenderer.PlainText(note)}" : words);
            expressions.Add(AllOf(conditions).Term ?? AsksNothing);
        }

        var text = string.Join("; or ", texts.Where(t => t.Length > 0));
        // an alternative that asks nothing of the character is always met, and so is the whole prerequisite
        string? requirements = expressions.Count > 0 && expressions.All(e => e.Length > 0) ? string.Join("||", expressions) : null;
        if (requirements is not null && unlocker is not null && _aurora.Exists(unlocker))
        {
            requirements = $"({requirements})||{unlocker}";
        }
        return (text.Length > 0 ? text : null, requirements);
    }

    /// <summary>
    /// One condition in words, and the term that checks it: null for one nothing here can (<see cref="TermOf"/> asks the
    /// DM then), <see cref="AsksNothing"/> for one that is no condition on the character.
    /// </summary>
    private (string Words, string? Term) Condition(string kind, JsonNode? value, bool modern, string id, string name)
    {
        switch (kind)
        {
            case "level":
                return Level(value, modern);
            case "ability":
                // each object is an alternative; the scores within one are all needed
                return AnyOf(Each(value).OfType<JsonObject>().Select(scores => AllOf(scores.Select(s => ($"{FiveEToolsText.AbilityName(s.Key)} {s.Value}+", (string?)$"[{s.Key}:{s.Value}]")))));
            case "spellcasting":
                // the 2014 books' "the ability to cast at least one spell": any spell, a species' cantrip too
                return ("The Ability to Cast at Least One Spell", "[type:spell]");
            case "spellcasting2020" or "spellcastingFeature" or "spellcastingPrepared":
                return ("Spellcasting or Pact Magic Feature", AnyFeature(["Spellcasting", "Pact Magic"]));
            case "feature":
                var features = Each(value).Select(f => f?.ToString()).OfType<string>().ToList();
                return ($"{JoinWords(features, "or")} Feature", AnyFeature(features));
            case "race":
                return AnyOf(Each(value).OfType<JsonObject>().Select(r => SpeciesCondition(r, modern)));
            case "background":
                var backgrounds = Each(value).OfType<JsonObject>().Select(b => FiveEToolsJson.Str(b, "name") ?? "").Where(b => b.Length > 0).ToList();
                return ($"{JoinWords(backgrounds.Select(Title), "or")} Background", AnyOf(backgrounds.Select(b => ($"{Title(b)} Background", IdsOf("Background", b)))).Term);
            case "feat":
                // "initiate of high sorcery|dsotdq|initiate of high sorcery (nuitari)": the feat, and the words for it
                return AnyOf(Each(value).Select(f => f?.ToString().Split('|') ?? []).Where(f => f.Length > 0).Select(f =>
                    ($"{FeatName(f.ElementAtOrDefault(2) is { Length: > 0 } shown ? shown : f[0])} Feat", Find("Feat", FeatName(f[0]), f.ElementAtOrDefault(1)?.ToUpperInvariant(), modern))));
            case "featCategory":
                var needed = Each(value).Select(c => c is JsonObject o ? FiveEToolsJson.Str(o, "category") : c?.ToString()).OfType<string>().ToList();
                return ($"Any {JoinWords(needed.Select(CategoryName), "or")} Feat", needed.SelectMany(FeatsOf).Where(f => f != id).Distinct().ToList() is { Count: > 0 } ofCategory ? Group(ofCategory, "||") : null);
            case "exclusiveFeatCategory":
                var excluded = Each(value).Select(c => c?.ToString()).OfType<string>().ToList();
                return ($"No Other {JoinWords(excluded.Select(CategoryName), "or")} Feat", excluded.SelectMany(FeatsOf).Where(f => f != id).Distinct().Select(f => $"!{f}").ToList() is { Count: > 0 } others ? Group(others, ",") : AsksNothing);
            case "optionalfeature":
                return AnyOf(Each(value).Select(o => o?.ToString().Split('|') ?? []).Where(o => o.Length > 0).Select(o =>
                    (Title(o.ElementAtOrDefault(2) is { Length: > 0 } shown ? shown : o[0]), OptionTypes.Select(t => Find(t, o[0], o.ElementAtOrDefault(1)?.ToUpperInvariant(), modern)).OfType<string>().FirstOrDefault())));
            case "proficiency":
                return Trainings(Each(value).OfType<JsonObject>().Select(p => AllOf(p.Select(t => Training(t.Key, t.Value)))).ToList());
            case "pact":
                return AnyOf(Each(value).Select(p => $"Pact of the {p}").Select(p => (p, Find("Class Feature", p, modern: modern))));
            case "patron":
                return ($"{JoinWords(Each(value).Select(p => p?.ToString() ?? ""), "or")} Patron", null);
            case "spell":
                return AnyOf(Each(value).Select(SpellCondition));
            case "campaign":
                return ($"{JoinWords(Each(value).Select(c => c?.ToString() ?? ""), "or")} Campaign", null);
            // what an infusion is put on, not something the character has: "A suit of armor (requires attunement)"
            case "item":
                return (JoinWords(Each(value).Select(i => FiveEToolsRenderer.PlainText(i?.ToString() ?? "")), "or"), AsksNothing);
            case "otherSummary":
                return (Summary(value), null);
            case "other":
                return (FiveEToolsRenderer.PlainText(value?.ToString() ?? ""), null);
            default:
                // a kind added to the data since: nobody sees a requirement that is left out, so it is written as it stands
                var unknown = $"{Title(CamelCase().Replace(kind, " $1").ToLowerInvariant())}: {JoinWords(Each(value).Select(PlainWords), "or")}".TrimEnd(' ', ':');
                Report(ImportDiagnosticCode.RequirementUnsupported, $"{name} has a kind of prerequisite Starfall does not know (\"{unknown}\"): the builder offers it when the DM agrees.", id, name, kind);
                return (unknown, null);
        }
    }

    // what a class gives and a prerequisite names ("Fighting Style feature"), by the mark Aurora's classes grant for it
    private static readonly Dictionary<string, string> FeatureMarks = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Spellcasting"] = "ID_INTERNAL_GRANTS_SPELLCASTING_FEATURE",
        ["Pact Magic"] = "ID_INTERNAL_GRANTS_PACT_MAGIC_FEATURE",
        ["Fighting Style"] = "ID_INTERNAL_GRANTS_FIGHTING_STYLE_FEATURE",
    };

    private string? AnyFeature(IReadOnlyCollection<string> features) =>
        features.Where(FeatureMarks.ContainsKey).Select(f => FeatureMarks[f]).Where(_aurora.Exists)
            .Concat(features.Where(f => !FeatureMarks.ContainsKey(f)).Select(f => RequirementTerms.AskDm($"{f} Feature"))).ToList() is { Count: > 0 } marks ? Group(marks, "||") : null;

    private (string Words, string? Term) Level(JsonNode? value, bool modern)
    {
        if (value is not JsonObject level)
        {
            return ($"Level {value}+", $"[character:{value}]");
        }
        var number = FiveEToolsJson.Int(level, "level") ?? 1;
        if (FiveEToolsJson.Str(level["class"], "name") is not { } className)
        {
            return ($"Level {number}+", $"[character:{number}]");
        }
        var subclass = FiveEToolsJson.Str(level["subclass"], "name");
        var levels = $"[level:{className.ToLowerInvariant().Replace(' ', '-')}:{number}]";
        // "Level 1+ Warlock" says no more than "Warlock"
        return ($"{(number > 1 ? $"Level {number}+ " : string.Empty)}{className}{(subclass is null ? string.Empty : $" ({subclass})")}",
            subclass is null ? levels : Group([levels, Find("Archetype", subclass, modern: modern) ?? RequirementTerms.AskDm(subclass)], ","));
    }

    /// <summary>A species, or one kind of it ("elf (drow)"): that kind where Aurora has it, else the species.</summary>
    private (string Words, string? Term) SpeciesCondition(JsonObject species, bool modern)
    {
        var (name, subrace) = (FiveEToolsJson.Str(species, "name") ?? "", FiveEToolsJson.Str(species, "subrace"));
        var words = FiveEToolsJson.Str(species, "displayEntry") is { } shown ? FiveEToolsRenderer.PlainText(shown) : $"{Title(name)}{(subrace is null ? string.Empty : $" ({Title(subrace)})")}";
        var kind = subrace is null ? null : new[] { $"{name} ({subrace})", subrace, $"{subrace} {name}" }.Select(n => Find("Sub Race", n)).OfType<string>().FirstOrDefault();
        return (words, kind ?? Find("Race", name, modern: modern));
    }

    // "hex/curse#x" is the spell or anything of the warlock's that curses, which nothing says of itself
    private (string Words, string? Term) SpellCondition(JsonNode? spell)
    {
        if (spell is JsonObject described)
        {
            return (Summary(described), null);
        }
        var parts = (spell?.ToString() ?? "").Split('#');
        var name = parts[0].Split('|')[0];
        return parts.ElementAtOrDefault(1) switch
        {
            "x" => AnyOf([("Hex Spell", IdsOf("Spell", "Hex")), ("a Warlock Feature That Curses", null)]),
            "c" => ($"{Title(name)} Cantrip", IdsOf("Spell", name)),
            _ => ($"{Title(name)} Spell", IdsOf("Spell", name)),
        };
    }

    // a condition the data writes out, by its short form unless that says nothing ("Special")
    private static string Summary(JsonNode? described)
    {
        var shorter = FiveEToolsJson.Str(described, "entrySummary");
        return FiveEToolsRenderer.PlainText((shorter is null or "Special" ? FiveEToolsJson.Str(described, "entry") : null) ?? shorter ?? string.Empty);
    }

    /// <summary>Proficiency with one kind of thing: armor, weapons, a skill or a tool (several: all of them), or any skill or tool.</summary>
    private (string Words, string? Term) Training(string kind, JsonNode? value)
    {
        var any = value is JsonValue v && v.TryGetValue<bool>(out _);
        var names = any ? [] : Each(value).Select(n => n?.ToString() ?? "").ToList();
        switch (kind)
        {
            case "armor":
                return AllOf(names.Select(n => (n is "shield" or "shields" ? "Shield Training" : $"{Title(n)} Armor Training", _aurora.Armor(n))));
            case "weapon" or "weaponGroup":
                return AllOf(names.Select(n => ($"{Title(n)} Weapon Training", _aurora.AnyWeaponOf(n) is { Count: > 0 } ids ? Group(ids, "||") : null)));
            case "skill":
                return any ? ("Proficiency in a Skill", null) : Prefixed("Proficiency in", names.Select(n => (Title(n), _aurora.Skill(n))));
            case "tool":
                return any ? ("Proficiency with a Tool", null) : Prefixed("Proficiency with", names.Select(n => (Title(n), _aurora.Tool(n) ?? _aurora.Tool(Title(n)))));
            default:
                return ($"Proficiency with {JoinWords(names.Select(Title), "and")} ({CamelCase().Replace(kind, " $1").ToLowerInvariant()})", null);
        }
    }

    // "Proficiency with Cook's Utensils or Painter's Supplies" rather than the words twice
    private static (string Words, string? Term) Trainings(List<(string Words, string? Term)> options)
    {
        var any = AnyOf(options);
        foreach (var start in new[] { "Proficiency with ", "Proficiency in " })
        {
            if (options.Count > 1 && options.All(o => o.Words.StartsWith(start, StringComparison.Ordinal)))
            {
                return (start + JoinWords(options.Select(o => o.Words[start.Length..]), "or"), any.Term);
            }
        }
        return any;
    }

    /// <summary>Every Aurora element of the type and name, whatever its book: having any of them will do.</summary>
    private string? IdsOf(string type, string name) =>
        _aurora.Find(type, name).Select(e => e.Id).Distinct().Order(StringComparer.Ordinal).ToList() is { Count: > 0 } ids ? Group(ids, "||") : Find(type, name);

    private static string CategoryName(string category) => FeatCategories.GetValueOrDefault(category, category);

    /// <summary>The feats of a 5etools category ("D", the Dragonmarks), as ids of Aurora's or of those generated here.</summary>
    private List<string> FeatsOf(string category) =>
        _featsByCategory.TryGetValue(category, out var known) ? known : _featsByCategory[category] = _json.Load("feats.json", "feat")
            .Where(f => FiveEToolsJson.Str(f, "category") == category)
            .Select(f => Find("Feat", Name(f), SourceOf(f), IsModern(f))).OfType<string>().Distinct().Order(StringComparer.Ordinal).ToList();

    private readonly Dictionary<string, List<string>> _featsByCategory = new(StringComparer.Ordinal);

    // ---- words and terms put together ----

    /// <summary>The entries of a list, or the one value written without a list.</summary>
    private static IEnumerable<JsonNode?> Each(JsonNode? value)
    {
        if (value is JsonArray list)
        {
            return list;
        }
        // (an array, as a JsonArray would want the node for itself)
        return value is null ? [] : new[] { value };
    }

    // the term of a condition that asks nothing of the character
    private const string AsksNothing = "";

    /// <summary>The term of a condition: its own, or one that asks the DM where nothing here can check it.</summary>
    private static string TermOf((string Words, string? Term) condition) => condition.Term ?? RequirementTerms.AskDm(condition.Words);

    /// <summary>One of several.</summary>
    private static (string Words, string? Term) AnyOf(IEnumerable<(string Words, string? Term)> options)
    {
        var list = options.Where(o => o.Words.Length > 0).ToList();
        var terms = list.Select(TermOf).Distinct().ToList();
        return (JoinWords(list.Select(o => o.Words), "or"), terms.Count == 0 ? null : Group(terms, "||"));
    }

    /// <summary>All of several.</summary>
    private static (string Words, string? Term) AllOf(IEnumerable<(string Words, string? Term)> parts)
    {
        var list = parts.Where(p => p.Words.Length > 0).ToList();
        var terms = list.Select(TermOf).Where(t => t != AsksNothing).Distinct().ToList();
        return (JoinWords(list.Select(p => p.Words), "and"), list.Count == 0 ? null : terms.Count == 0 ? AsksNothing : Group(terms, ","));
    }

    /// <summary>All of several things the same words come before: "Proficiency in Arcana and History".</summary>
    private static (string Words, string? Term) Prefixed(string before, IEnumerable<(string Words, string? Term)> parts)
    {
        var list = parts.ToList();
        return ($"{before} {JoinWords(list.Select(p => p.Words), "and")}", AllOf(list.Select(p => ($"{before} {p.Words}", p.Term))).Term);
    }

    private static string Group(IReadOnlyList<string> terms, string by) => terms.Count == 1 ? terms[0] : $"({string.Join(by, terms)})";

    /// <summary>"a", "a or b", "a, b, or c".</summary>
    private static string JoinWords(IEnumerable<string> words, string last)
    {
        var list = words.Where(w => w.Length > 0).ToList();
        return list.Count < 3 ? string.Join($" {last} ", list) : $"{string.Join(", ", list.SkipLast(1))}, {last} {list[^1]}";
    }

    /// <summary>The words of a value nothing here has a sentence for.</summary>
    private static string PlainWords(JsonNode? value) => value switch
    {
        JsonArray list => JoinWords(list.Select(PlainWords), "or"),
        JsonObject entry => FiveEToolsRenderer.PlainText(FiveEToolsJson.Str(entry, "entry") ?? FiveEToolsJson.Str(entry, "displayEntry") ?? FiveEToolsJson.Str(entry, "name")
            ?? JoinWords(entry.Select(p => $"{p.Key} {PlainWords(p.Value)}".Trim()), "and")),
        JsonValue flag when flag.TryGetValue<bool>(out _) => string.Empty,
        _ => FiveEToolsRenderer.PlainText(value?.ToString() ?? string.Empty),
    };

    [GeneratedRegex("([A-Z])")]
    private static partial Regex CamelCase();
}
