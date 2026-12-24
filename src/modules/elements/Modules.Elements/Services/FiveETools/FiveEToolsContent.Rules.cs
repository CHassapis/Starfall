using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using Starlights.Modules.Elements.Integration;

namespace Starlights.Modules.Elements.Services.FiveETools;

/// <summary>
/// The rules 5etools records as data, as Aurora rules: proficiencies, languages, ability scores, resistances, feats and
/// spells. What cannot be written as a rule is never guessed at: the entry's text still says it, and the import reports it.
/// </summary>
internal sealed partial class FiveEToolsContent
{
    // words a title writes small, unless they come first (the same as the web app's titleCase)
    private static readonly HashSet<string> SmallWords = new(StringComparer.OrdinalIgnoreCase)
    {
        "a", "an", "and", "as", "at", "but", "by", "for", "from", "in", "into", "near", "nor", "of", "on", "onto", "or", "over", "than", "the", "to", "with", "without",
    };

    /// <summary>"pact of the legion" is "Pact of the Legion", "half-elf (drow)" is "Half-Elf (Drow)"; capitals already there stay.</summary>
    private static string Title(string text) => TitleWord().Replace(text.Trim(), word => word.Index > 0 && SmallWords.Contains(word.Value)
        ? word.Value.ToLowerInvariant() : char.ToUpperInvariant(word.Value[0]) + word.Value[1..]);

    [GeneratedRegex(@"[\p{L}\d][\p{L}\d'’]*")]
    private static partial Regex TitleWord();

    /// <summary>"magic initiate; cleric" (5etools) is Aurora's "Magic Initiate (Cleric)".</summary>
    private static string FeatName(string reference)
    {
        var parts = reference.Split(';', 2, StringSplitOptions.TrimEntries);
        return parts.Length == 2 ? $"{Title(parts[0])} ({Title(parts[1])})" : Title(parts[0]);
    }

    /// <summary>A support of our own making: the supports parser reads , | ! ( ) as operators, so a name's own go.</summary>
    private static string Token(string text) => string.Join(' ', Operators().Replace(text, " ").Split(' ', StringSplitOptions.RemoveEmptyEntries));

    [GeneratedRegex(@"[,|!()]")]
    private static partial Regex Operators();

    // ---- what is left out ----

    /// <summary>A rule of the data that has no counterpart here: it stays in the entry's text, and the import says so.</summary>
    private void NotMade(XElement rules, string owner, string what, JsonNode? data) =>
        Report(ImportDiagnosticCode.RuleUnsupported, $"{owner}: {what}. It is in its text only.", OwnerId(rules), owner, Shorten(data?.ToJsonString(AsWritten) ?? string.Empty));

    // "+3", not "\u002B3"
    private static readonly JsonSerializerOptions AsWritten = new() { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    /// <summary>Something the data gives that is in neither the Aurora content nor 5etools.</summary>
    private void NotFound(XElement rules, string owner, string kind, string name) =>
        Report(ImportDiagnosticCode.GrantUnresolved, $"{owner} gives {name} ({kind}), which is not in the content; it was left out.", OwnerId(rules), owner, name);

    private static string? OwnerId(XElement rules) => (string?)rules.AncestorsAndSelf("element").FirstOrDefault()?.Attribute("id");

    private static string Shorten(string text) => text.Length > 200 ? text[..200] + "…" : text;

    // ---- grants and choices ----

    /// <summary>One thing a rule gives: the element with this id, or a number of picks among what the supports name (null: anything of the type).</summary>
    private sealed record Pick(string? Id, string? Supports = null, int Count = 1);

    /// <summary>
    /// What an entry gives, as rules: each named thing granted, each choice offered. With several alternatives of one pick
    /// each ("Gathered Whispers or a Dark Gift feat of your choice") it is one choice among them all; anything else with
    /// alternatives cannot be written as one, so none of them is given.
    /// </summary>
    private void Give(XElement rules, JsonArray data, List<List<Pick>> alternatives, string type, string label, string owner, string? requirements = null)
    {
        if (alternatives.Count == 1)
        {
            foreach (var pick in alternatives[0])
            {
                rules.Add(pick.Id is { } id ? Grant(type, id, requirements: requirements) : Select(type, $"{label} ({owner})", pick.Supports, pick.Count, requirements: requirements));
            }
        }
        else if (alternatives.Count > 1 && alternatives.All(a => a is [{ Count: 1 }]))
        {
            var any = alternatives.Any(a => a[0].Id is null && a[0].Supports is null);
            rules.Add(Select(type, $"{label} ({owner})", any ? null : string.Join("||", alternatives.Select(a => a[0].Id ?? a[0].Supports).Distinct()), requirements: requirements));
        }
        else if (alternatives.Count > 1)
        {
            NotMade(rules, owner, $"a choice between several sets ({label.ToLowerInvariant()}) that Starfall cannot offer as one", data);
        }
    }

    /// <summary>Skill, tool, language, armor, weapon and saving throw proficiencies and expertise, as grants and choices.</summary>
    private void Proficiencies(XElement rules, JsonObject entry, string owner, bool modern, string? requirements = null)
    {
        Choices(rules, entry["skillProficiencies"], "Skill Proficiency", owner, requirements,
            _aurora.Skill, any => any is "any" or "anySkill" ? "Skill" : null);
        Choices(rules, entry["toolProficiencies"], "Tool Proficiency", owner, requirements,
            name => _aurora.Tool(name) ?? _aurora.Tool(Title(name)), ToolGroup);
        Choices(rules, entry["languageProficiencies"], "Language", owner, requirements,
            name => _aurora.Language(Title(name), modern), LanguageGroup, type: "Language");
        Choices(rules, entry["skillToolLanguageProficiencies"], "Skill or Tool Proficiency", owner, requirements,
            name => _aurora.Skill(name) ?? _aurora.Tool(name), any => any switch
            {
                "anySkill" => "Skill",
                "anyTool" => "Tool",
                _ => ToolGroup(any),
            });
        Choices(rules, entry["armorProficiencies"], "Armor Training", owner, requirements, _aurora.Armor, _ => null);
        Choices(rules, entry["weaponProficiencies"], "Weapon Proficiency", owner, requirements, name => _aurora.Weapon(name.Split('|')[0]), _ => null);
        Choices(rules, entry["savingThrowProficiencies"], "Saving Throw Proficiency", owner, requirements, _aurora.SavingThrow, _ => null);

        // expertise is in a skill the character is proficient in: which one is the player's to know
        var skills = _aurora.Elements.Where(e => e.Id.StartsWith(Expertise, StringComparison.Ordinal)).Select(e => e.Id).Order(StringComparer.Ordinal).ToList();
        Choices(rules, entry["expertise"], "Skill Expertise", owner, requirements,
            name => $"{Expertise}{new string([.. name.Where(char.IsAsciiLetter)]).ToUpperInvariant()}" is var id && _aurora.Exists(id) ? id : null,
            any => any == "anyProficientSkill" && skills.Count > 0 ? string.Join("|", skills) : null);
    }

    private const string Expertise = "ID_INTERNAL_PROFICIENCY_SKILL_EXPERTISE_";

    private string? ToolGroup(string any) => any switch
    {
        "any" or "anyTool" => "Tool",
        "anyArtisansTool" => "Artisan tools",
        "anyMusicalInstrument" => "Musical Instrument",
        "anyGamingSet" => "Gaming Set",
        _ => null,
    };

    private static string? LanguageGroup(string any) => any switch
    {
        "anyStandard" => "Standard",
        "anyExotic" => "Exotic",
        "anyRare" => "Exotic",
        "any" => "Standard||Exotic",
        _ => null,
    };

    /// <summary>One 5etools proficiency list: named ones granted, "choose from" as a choice of those, "any N" as a choice from a group.</summary>
    private void Choices(XElement rules, JsonNode? node, string label, string owner, string? requirements,
        Func<string, string?> idOf, Func<string, string?> groupOf, string type = "Proficiency")
    {
        if (node is not JsonArray list)
        {
            return;
        }
        var alternatives = new List<List<Pick>>();
        foreach (var set in list.OfType<JsonObject>())
        {
            var picks = new List<Pick>();
            alternatives.Add(picks);
            foreach (var (key, value) in set)
            {
                if (key == "choose")
                {
                    foreach (var choose in Each(value))
                    {
                        var from = Each(FiveEToolsJson.Child(choose, "from")).Select(x => x?.ToString() ?? string.Empty).ToList();
                        var groups = from.Select(groupOf).OfType<string>().ToList();
                        var ids = from.Where(n => groupOf(n) is null).Select(idOf).OfType<string>().ToList();
                        if (groups.Count + ids.Count < Math.Max(1, from.Count))
                        {
                            NotMade(rules, owner, $"a choice ({label.ToLowerInvariant()}) that names something Starfall does not have", choose);
                        }
                        if (groups.Count + ids.Count > 0)
                        {
                            picks.Add(new Pick(null, string.Join("||", groups.Concat(ids.Count > 0 ? [string.Join("|", ids)] : [])), FiveEToolsJson.Int(choose, "count") ?? 1));
                        }
                    }
                    continue;
                }
                var count = value is JsonValue number && number.TryGetValue<int>(out var n) ? n : 1;
                if (value is JsonValue flag && flag.TryGetValue<bool>(out var given) && !given)
                {
                    continue;
                }
                if (groupOf(key) is { } group)
                {
                    picks.Add(new Pick(null, group, count));
                }
                else if (idOf(key) is { } id)
                {
                    picks.Add(new Pick(id));
                }
                else
                {
                    NotFound(rules, owner, label.ToLowerInvariant(), key);
                }
            }
        }
        Give(rules, list, alternatives, type, label, owner, requirements);
    }

    /// <summary>Ability score increases: fixed ones as stats, "choose" as a choice of +1s (Aurora's generic ones).</summary>
    private void AbilityScores(XElement rules, JsonNode? node, string owner)
    {
        if (node is not JsonArray { Count: > 0 } alternatives)
        {
            return;
        }
        if (alternatives.Count > 1 || alternatives[0] is not JsonObject set)
        {
            NotMade(rules, owner, "a choice between several kinds of ability score increase that Starfall cannot offer as one", node);
            return;
        }
        foreach (var (key, value) in set)
        {
            if (key == "choose" && FiveEToolsJson.Child(value, "from") is JsonArray from)
            {
                var count = (FiveEToolsJson.Int(value, "count") ?? 1) * (FiveEToolsJson.Int(value, "amount") ?? 1);
                var ids = from.Select(a => $"ID_INTERNAL_ABILITY_SCORE_IMPROVEMENT_FEAT_{FiveEToolsText.AbilityName(a?.ToString() ?? "").ToUpperInvariant()}")
                    .Where(_aurora.Exists).ToList();
                if (ids.Count > 0)
                {
                    rules.Add(Select("Ability Score Improvement", $"Ability Score Increase ({owner})", string.Join("|", ids), count));
                }
            }
            else if (FiveEToolsText.Abilities.Contains(key) && value is JsonValue v && v.TryGetValue<int>(out var amount))
            {
                rules.Add(Stat(FiveEToolsText.AbilityName(key).ToLowerInvariant(), amount.ToString(CultureInfo.InvariantCulture)));
            }
            // "hidden" only says that the text has it too
            else if (key != "hidden")
            {
                NotMade(rules, owner, $"a part of its ability score increase ({key})", node);
            }
        }
    }

    /// <summary>Feats given outright ("magic initiate; cleric|xphb") or chosen ("any Origin feat").</summary>
    private void Feats(XElement rules, JsonNode? node, string owner, bool modern)
    {
        if (node is not JsonArray list)
        {
            return;
        }
        var alternatives = new List<List<Pick>>();
        foreach (var set in list.OfType<JsonObject>())
        {
            var picks = new List<Pick>();
            alternatives.Add(picks);
            foreach (var (key, value) in set)
            {
                if (key == "any" && value is JsonValue any && any.TryGetValue<int>(out var count))
                {
                    picks.Add(new Pick(null, null, count));
                }
                else if (key == "anyFromCategory" && value is JsonObject category)
                {
                    var categories = Each(category["category"]).Select(c => FeatCategories.GetValueOrDefault(c?.ToString() ?? string.Empty)).ToList();
                    if (categories.Count == 0 || categories.Contains(null))
                    {
                        NotMade(rules, owner, "a choice of a kind of feat Starfall does not know", value);
                        continue;
                    }
                    picks.Add(new Pick(null, string.Join("||", categories), FiveEToolsJson.Int(category, "count") ?? 1));
                }
                else if (value is JsonValue granted && granted.TryGetValue<bool>(out var yes) && yes)
                {
                    var reference = key.Split('|');
                    if (Find("Feat", FeatName(reference[0]), reference.ElementAtOrDefault(1)?.ToUpperInvariant(), modern) is { } id)
                    {
                        picks.Add(new Pick(id));
                    }
                    else
                    {
                        NotFound(rules, owner, "feat", FeatName(reference[0]));
                    }
                }
                else
                {
                    NotMade(rules, owner, $"a feat ({key})", value);
                }
            }
        }
        Give(rules, list, alternatives, "Feat", "Feat", owner);
    }

    /// <summary>
    /// The damage it resists, is immune or vulnerable to, as Aurora's conditions. One that holds only sometimes
    /// ("from nonmagical attacks") and an immunity to a condition (Aurora has no element for those) stay in the text.
    /// </summary>
    private void DamageConditions(XElement rules, JsonObject entry, string owner)
    {
        foreach (var (field, condition, label) in new[] { ("resist", "RESISTANCE", "Damage Resistance"), ("immune", "IMMUNITY", "Damage Immunity"), ("vulnerable", "VULNERABILITY", "Damage Vulnerability") })
        {
            foreach (var damage in Each(entry[field]))
            {
                if (IdOf(damage) is { } id)
                {
                    rules.Add(Grant("Condition", id));
                }
                else if (FiveEToolsJson.Child(damage, "choose") is { } choose && Each(FiveEToolsJson.Child(choose, "from")).Select(IdOf).ToList() is { Count: > 0 } ids && !ids.Contains(null))
                {
                    rules.Add(Select("Condition", $"{label} ({owner})", string.Join("|", ids), FiveEToolsJson.Int(choose, "count") ?? 1));
                }
                else
                {
                    NotMade(rules, owner, $"a {label.ToLowerInvariant()} that depends on something", damage);
                }
            }
            string? IdOf(JsonNode? damage) => damage is JsonValue v && v.TryGetValue<string>(out var type) && DamageNames.Contains(type) ? $"ID_INTERNAL_CONDITION_DAMAGE_{condition}_{type.ToUpperInvariant()}" : null;
        }
        if (entry["conditionImmune"] is { } conditions)
        {
            NotMade(rules, owner, "its immunity to a condition", conditions);
        }
    }

    // ---- spells ----

    /// <summary>
    /// Spells a feat, species or background gives (5etools' additionalSpells): named spells granted at their level, and
    /// "a level 1 Cleric spell" kinds of choices as spell choices.
    /// </summary>
    private void AdditionalSpells(XElement rules, JsonNode? node, string owner, bool modern)
    {
        if (node is not JsonArray { Count: > 0 } alternatives)
        {
            return;
        }
        if (alternatives.Count > 1 || alternatives[0] is not JsonObject set)
        {
            NotMade(rules, owner, "a choice between several sets of spells that Starfall cannot offer as one", node);
            return;
        }
        KnownSpells(rules, set, ["known", "innate", "prepared"], owner, modern);
        if (set["expanded"] is { } expanded)
        {
            NotMade(rules, owner, "spells it adds to a class's spell list", expanded);
        }
    }

    /// <summary>The spells of these parts of one additionalSpells set, granted (each grant marked as given) or chosen.</summary>
    private void KnownSpells(XElement rules, JsonObject set, string[] parts, string owner, bool modern, params XAttribute[] marks)
    {
        foreach (var (level, spells) in parts.SelectMany(part => Levels(set[part])))
        {
            foreach (var spell in spells)
            {
                if (spell is JsonValue v && v.TryGetValue<string>(out var reference))
                {
                    if (SpellId(reference, modern) is { } id)
                    {
                        var grant = Grant("Spell", id, level);
                        grant.Add(marks);
                        rules.Add(grant);
                    }
                    else
                    {
                        NotFound(rules, owner, "spell", Title(reference.Split('|', '#')[0]));
                    }
                }
                else if (FiveEToolsJson.Child(spell, "choose") is { } choose && SpellSupports(choose, modern) is { Supports: { } supports } choice)
                {
                    rules.Add(Select("Spell", $"Spell ({owner})", supports, FiveEToolsJson.Int(spell, "count") ?? FiveEToolsJson.Int(choose, "count") ?? 1, level));
                    if (choice.Missing.Count > 0)
                    {
                        NotMade(rules, owner, $"a limit of its spell choice ({string.Join(", ", choice.Missing)}), so more spells are offered than it allows", spell);
                    }
                }
                else
                {
                    NotMade(rules, owner, "spells the data describes and does not name", spell);
                }
            }
        }
    }

    /// <summary>
    /// What a spell choice offers: "level=0|class=Wizard" is Aurora's "0,Wizard", "level=1|school=E;D" its
    /// "1,(Enchantment||Divination)". Limits it has no term for ("spell attack=m") are named, so the wider choice is reported.
    /// </summary>
    private (string? Supports, List<string> Missing) SpellSupports(JsonNode choice, bool modern)
    {
        var missing = new List<string>();
        if (FiveEToolsJson.Child(choice, "from") is JsonArray names)
        {
            var ids = names.Select(n => (Name: n?.ToString() ?? string.Empty, Id: SpellId(n?.ToString() ?? string.Empty, modern))).ToList();
            missing.AddRange(ids.Where(i => i.Id is null).Select(i => i.Name));
            return (ids.Any(i => i.Id is not null) ? string.Join("|", ids.Select(i => i.Id).OfType<string>()) : null, missing);
        }
        if (choice is not JsonValue v || !v.TryGetValue<string>(out var filter))
        {
            return (null, missing);
        }
        var terms = new List<string>();
        foreach (var part in filter.Split('|', StringSplitOptions.RemoveEmptyEntries).Select(p => p.Split('=', 2)))
        {
            var values = part.ElementAtOrDefault(1)?.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries) ?? [];
            string[] options = part[0].Trim().ToLowerInvariant() switch
            {
                "level" => values,
                "class" => [.. values.Select(Title)],
                "school" => [.. values.Select(FiveEToolsText.School)],
                "components & miscellaneous" when values is [var only] && only.Equals("ritual", StringComparison.OrdinalIgnoreCase) => ["Ritual"],
                _ => [],
            };
            if (options.Length == 0 || options.Any(o => o.StartsWith('!')))
            {
                missing.Add(string.Join('=', part));
                continue;
            }
            terms.Add(options.Length == 1 ? options[0] : $"({string.Join("||", options)})");
        }
        return (terms.Count > 0 ? string.Join(",", terms) : null, missing);
    }

    /// <summary>A 5etools by-level map ({"1": [...], "3": [...]}, "_" for always, or nested daily/rest) as (level, spells).</summary>
    private static IEnumerable<(int Level, List<JsonNode?> Spells)> Levels(JsonNode? node)
    {
        if (node is not JsonObject byLevel)
        {
            yield break;
        }
        foreach (var (key, value) in byLevel)
        {
            var level = int.TryParse(key, out var l) ? l : key is "_" ? 1 : 0;
            if (level == 0 && key is not "_")
            {
                continue;
            }
            switch (value)
            {
                case JsonArray spells:
                    yield return (level, spells.ToList());
                    break;
                case JsonObject nested:
                    // {"daily": {"1": [...]}} or {"rest": {...}}
                    foreach (var inner in nested.Select(n => n.Value).OfType<JsonObject>())
                    {
                        foreach (var spells in inner.Select(i => i.Value).OfType<JsonArray>())
                        {
                            yield return (level, spells.ToList());
                        }
                    }
                    foreach (var spells in nested.Select(n => n.Value).OfType<JsonArray>())
                    {
                        yield return (level, spells.ToList());
                    }
                    break;
            }
        }
    }
}
