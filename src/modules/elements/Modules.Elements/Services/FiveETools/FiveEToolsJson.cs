using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Starlights.Modules.Elements.Services.FiveETools;

/// <summary>
/// Reads the 5etools data files as editable JSON, with entries written as "a copy of another entry, with these
/// edits" (5etools' <c>_copy</c> with <c>_mod</c>, which newer books use for species and backgrounds) resolved into
/// whole entries.
/// </summary>
internal sealed class FiveEToolsJson
{
    private readonly string _dataPath;

    public FiveEToolsJson(string dataPath) => _dataPath = dataPath;

    /// <summary>The entries under <paramref name="key"/> of every file matching the pattern (e.g. "class/class-*.json").</summary>
    public List<JsonObject> Load(string pattern, string key)
    {
        var folder = Path.Combine(_dataPath, Path.GetDirectoryName(pattern) ?? "");
        if (!Directory.Exists(folder))
        {
            return [];
        }
        var entries = new List<JsonObject>();
        foreach (var file in Directory.EnumerateFiles(folder, Path.GetFileName(pattern)).Order(StringComparer.Ordinal))
        {
            if (Path.GetFileName(file).StartsWith("fluff-", StringComparison.Ordinal))
            {
                continue;
            }
            using var stream = File.OpenRead(file);
            if (JsonNode.Parse(stream) is JsonObject root && root[key] is JsonArray array)
            {
                entries.AddRange(array.OfType<JsonObject>());
            }
        }
        return ResolveCopies(entries);
    }

    public JsonObject? LoadObject(string file)
    {
        var path = Path.Combine(_dataPath, file);
        if (!File.Exists(path))
        {
            return null;
        }
        using var stream = File.OpenRead(path);
        return JsonNode.Parse(stream) as JsonObject;
    }

    // what a copy takes over from the entry it copies only when it says so (its _preserve)
    private static readonly string[] NotCopied = ["reprintedAs", "srd", "srd52", "basicRules", "basicRules2024", "otherSources", "referenceSources", "page", "hasFluff", "hasFluffImages", "_versions", "additionalSources"];

    private static List<JsonObject> ResolveCopies(List<JsonObject> entries)
    {
        var byKey = entries.ToLookup(KeyOf);
        var resolved = new Dictionary<JsonObject, JsonObject>(ReferenceEqualityComparer.Instance);

        JsonObject Resolve(JsonObject entry, int depth)
        {
            if (resolved.TryGetValue(entry, out var done))
            {
                return done;
            }
            if (entry["_copy"] is not JsonObject copy || depth > 10)
            {
                return resolved[entry] = entry;
            }
            // by name and book, and whatever else it says (two classes can have a feature of one name in one book)
            var baseKey = KeyOf(copy);
            if (byKey[baseKey].FirstOrDefault(e => e != entry && copy.All(p => p.Key is "name" or "source" || p.Key.StartsWith('_') || string.Equals(p.Value?.ToString(), e[p.Key]?.ToString(), StringComparison.OrdinalIgnoreCase))) is not { } baseEntry)
            {
                return resolved[entry] = entry;
            }
            var result = (JsonObject)Resolve(baseEntry, depth + 1).DeepClone();
            foreach (var key in NotCopied.Where(k => Child(copy["_preserve"], k) is null && Child(copy["_preserve"], "*") is null))
            {
                result.Remove(key);
            }
            foreach (var (key, value) in entry)
            {
                if (key != "_copy")
                {
                    result[key] = value?.DeepClone();
                }
            }
            if (copy["_mod"] is JsonObject mods)
            {
                ApplyMods(result, mods);
            }
            // which entry it copies: 5etools' 2014 subclasses on the 2024 classes are such copies
            result["_copiedFrom"] = baseKey;
            return resolved[entry] = result;
        }

        return entries.Select(e => Resolve(e, 0)).ToList();
    }

    /// <summary>
    /// The versions of an entry (5etools' <c>_versions</c>: a species' lineages), each a whole entry: the entry with the
    /// version's own fields and edits. A template with variables ("{{color}} Dragonborn") gives one for each set of them.
    /// </summary>
    public List<JsonObject> Versions(JsonObject entry)
    {
        var versions = new List<JsonObject>();
        foreach (var version in (entry["_versions"] as JsonArray ?? []).OfType<JsonObject>())
        {
            if (version["_abstract"] is JsonObject template && version["_implementations"] is JsonArray implementations)
            {
                foreach (var implementation in implementations.OfType<JsonObject>())
                {
                    var filled = (JsonObject)FillVariables(template, implementation["_variables"] as JsonObject)!;
                    foreach (var (key, value) in implementation.Where(p => p.Key != "_variables"))
                    {
                        filled[key] = value?.DeepClone();
                    }
                    versions.Add(Version(entry, filled));
                }
                continue;
            }
            versions.Add(Version(entry, version));
        }
        return versions;
    }

    private static JsonObject Version(JsonObject entry, JsonObject version)
    {
        var whole = (JsonObject)entry.DeepClone();
        whole.Remove("_versions");
        foreach (var (key, value) in version.Where(p => p.Key != "_mod"))
        {
            // null takes a field away
            if (value is null)
            {
                whole.Remove(key);
            }
            else
            {
                whole[key] = value.DeepClone();
            }
        }
        if (version["_mod"] is JsonObject mods)
        {
            ApplyMods(whole, mods);
        }
        return whole;
    }

    private static JsonNode? FillVariables(JsonNode? node, JsonObject? variables) => node switch
    {
        JsonObject entry => new JsonObject(entry.Select(p => KeyValuePair.Create(p.Key, FillVariables(p.Value, variables)))),
        JsonArray list => new JsonArray([.. list.Select(i => FillVariables(i, variables))]),
        JsonValue text when text.TryGetValue<string>(out var words) => JsonValue.Create(Variable.Replace(words, m => variables?[m.Groups[1].Value]?.ToString() ?? m.Value)),
        _ => node?.DeepClone(),
    };

    private static readonly Regex Variable = new(@"\{\{([^{}]+)\}\}", RegexOptions.Compiled);

    // a magic variant's book is written with what it gives
    private static string KeyOf(JsonObject entry) => $"{Str(entry, "name")}|{Str(entry, "source") ?? Str(entry["inherits"], "source")}".ToLowerInvariant();

    /// <summary>5etools' edits: set a field or take it away, replace, add, insert or remove items of a list, or replace words in the text.</summary>
    internal static void ApplyMods(JsonObject target, JsonObject mods)
    {
        foreach (var (path, value) in mods)
        {
            // "inherits.rarity" is the rarity in what a magic variant gives
            var (owner, property) = (target, path);
            for (var dot = property.IndexOf('.'); dot > 0; dot = property.IndexOf('.'))
            {
                if (owner[property[..dot]] is not JsonObject inner)
                {
                    owner[property[..dot]] = inner = [];
                }
                (owner, property) = (inner, property[(dot + 1)..]);
            }
            foreach (var mod in value is JsonArray many ? many.ToList() : [value])
            {
                if (mod is JsonObject edit)
                {
                    ApplyMod(owner, property, edit);
                }
                else if (mod?.ToString() == "remove")
                {
                    owner.Remove(property);
                }
            }
        }
    }

    /// <summary>The edits <see cref="ApplyMod"/> knows; the data has more for creatures, which are not read here.</summary>
    internal static readonly string[] EditModes = ["setProp", "appendArr", "appendIfNotExistsArr", "prependArr", "insertArr", "replaceArr", "replaceOrAppendArr", "removeArr", "replaceTxt"];

    private static void ApplyMod(JsonObject target, string property, JsonObject mod)
    {
        if (Str(mod, "mode") == "setProp")
        {
            target[property] = mod["value"]?.DeepClone();
            return;
        }
        var items = mod["items"] is JsonArray a ? a.Select(i => i?.DeepClone()).ToList() : mod["items"] is { } single ? [single.DeepClone()] : [];
        if (target[property] is not JsonArray array)
        {
            if (Str(mod, "mode") is "appendArr" or "appendIfNotExistsArr" or "prependArr" or "insertArr" or "replaceOrAppendArr")
            {
                target[property] = array = [];
            }
            else
            {
                return;
            }
        }

        int IndexOf(JsonNode? match) => match switch
        {
            JsonValue v when v.TryGetValue<string>(out var name) => array.ToList().FindIndex(i =>
                i is JsonObject o ? string.Equals(Str(o, "name"), name, StringComparison.OrdinalIgnoreCase) : i?.ToString() == name),
            JsonObject o when o["index"] is JsonValue index && index.TryGetValue<int>(out var at) => at,
            // the first the pattern matches, by its name or, without one, its text ("^While wearing this ring,": a copy that rewords a sentence)
            JsonObject o when Str(o, "regex") is { } pattern =>
                array.ToList().FindIndex(i => (Str(i, "name") ?? (i is JsonValue t && t.TryGetValue<string>(out var text) ? text : null)) is { } words && Regex.IsMatch(words, pattern)),
            _ => -1,
        };

        switch (Str(mod, "mode"))
        {
            case "appendArr":
                items.ForEach(array.Add);
                break;
            case "appendIfNotExistsArr":
                items.Where(i => !array.Any(x => JsonNode.DeepEquals(x, i))).ToList().ForEach(array.Add);
                break;
            case "prependArr":
                for (var i = items.Count - 1; i >= 0; i--)
                {
                    array.Insert(0, items[i]);
                }
                break;
            case "insertArr":
                // -1 is the end
                var insertAt = Int(mod, "index") is >= 0 and var index ? Math.Min(index, array.Count) : array.Count;
                for (var i = items.Count - 1; i >= 0; i--)
                {
                    array.Insert(insertAt, items[i]);
                }
                break;
            case "replaceArr":
            case "replaceOrAppendArr":
                var at = IndexOf(mod["replace"]);
                if (at < 0)
                {
                    if (Str(mod, "mode") == "replaceOrAppendArr")
                    {
                        items.ForEach(array.Add);
                    }
                    break;
                }
                array.RemoveAt(at);
                for (var i = items.Count - 1; i >= 0; i--)
                {
                    array.Insert(at, items[i]);
                }
                break;
            case "removeArr":
                var names = mod["names"] is JsonArray n ? n.Select(x => x?.ToString()).ToList() : mod["names"] is { } one ? [one.ToString()] : items.Select(i => i?.ToString()).ToList();
                foreach (var name in names)
                {
                    if (IndexOf(JsonValue.Create(name)) is >= 0 and var found)
                    {
                        array.RemoveAt(found);
                    }
                }
                break;
            case "replaceTxt":
                target[property] = ReplaceText(array, mod);
                break;
        }
    }

    /// <summary>
    /// Words replaced in the texts of a list: in the ones that stand by themselves, and in the parts of the others the
    /// edit names (their entries, when it names none), however deep. Inside {@tags} only when it says so: "Goblins" to
    /// "Dankwood goblins" leaves the creature a tag links to alone.
    /// </summary>
    private static JsonArray ReplaceText(JsonArray list, JsonObject mod)
    {
        if (Str(mod, "replace") is not { Length: > 0 } find)
        {
            return list;
        }
        var with = Str(mod, "with") ?? "";
        var regex = new Regex(find, Str(mod, "flags")?.Contains('i') == true ? RegexOptions.IgnoreCase : RegexOptions.None);
        var insideTags = Bool(mod, "tagInsensitive");
        // null among the names is the texts by themselves
        var parts = mod["props"] is JsonArray named ? named.Select(p => p?.ToString()).ToList() : [null, "entries", "headerEntries", "footerEntries"];
        return new JsonArray([.. list.Select(item => item is JsonObject entry
            ? new JsonObject(entry.Select(p => KeyValuePair.Create(p.Key, parts.Contains(p.Key) ? Walk(p.Value) : p.Value?.DeepClone())))
            : parts.Contains(null) && item is JsonValue ? Walk(item) : item?.DeepClone())]);

        JsonNode? Walk(JsonNode? node) => node switch
        {
            JsonValue text when text.TryGetValue<string>(out var words) => JsonValue.Create(insideTags ? regex.Replace(words, with) : OutsideTags(words)),
            JsonArray inner => new JsonArray([.. inner.Select(Walk)]),
            JsonObject inner => new JsonObject(inner.Select(p => KeyValuePair.Create(p.Key, Walk(p.Value)))),
            _ => node?.DeepClone(),
        };

        string OutsideTags(string words)
        {
            var done = new System.Text.StringBuilder();
            var from = 0;
            while (from < words.Length)
            {
                var start = words.IndexOf("{@", from, StringComparison.Ordinal);
                if (start < 0)
                {
                    start = words.Length;
                }
                done.Append(regex.Replace(words[from..start], with));
                from = start;
                for (var depth = 0; from < words.Length; from++)
                {
                    depth += words[from] switch { '{' => 1, '}' => -1, _ => 0 };
                    if (depth == 0)
                    {
                        from++;
                        break;
                    }
                }
                done.Append(words, start, from - start);
            }
            return done.ToString();
        }
    }

    /// <summary>A property of an object; null for anything else (the data writes "fire" where it can also write {"choose": …}).</summary>
    public static JsonNode? Child(JsonNode? node, string property) => node is JsonObject o ? o[property] : null;

    public static string? Str(JsonNode? node, string property) =>
        node is JsonObject o && o[property] is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;

    public static int? Int(JsonNode? node, string property) =>
        node is JsonObject o && o[property] is JsonValue v && v.TryGetValue<int>(out var i) ? i : null;

    public static bool Bool(JsonNode? node, string property) =>
        node is JsonObject o && o[property] is JsonValue v && v.TryGetValue<bool>(out var b) && b;

    public static JsonElement Element(JsonNode? node) => JsonSerializer.SerializeToElement(node);
}

/// <summary>Words for the values 5etools stores as codes: abilities, schools, casting times, ranges and durations.</summary>
internal static class FiveEToolsText
{
    public static readonly string[] Abilities = ["str", "dex", "con", "int", "wis", "cha"];

    public static string AbilityName(string code) => code.ToLowerInvariant() switch
    {
        "str" => "Strength",
        "dex" => "Dexterity",
        "con" => "Constitution",
        "int" => "Intelligence",
        "wis" => "Wisdom",
        "cha" => "Charisma",
        _ => code,
    };

    public static string School(string? code) => code switch
    {
        "A" => "Abjuration",
        "C" => "Conjuration",
        "D" => "Divination",
        "E" => "Enchantment",
        "V" => "Evocation",
        "I" => "Illusion",
        "N" => "Necromancy",
        "T" => "Transmutation",
        _ => code ?? "",
    };

    /// <summary>
    /// "Action", "Reaction, which you take when you fall", "1 minute or Action": every way to cast it, as Aurora's 2024
    /// spells write it, with what it waits for.
    /// </summary>
    public static string CastingTime(JsonNode? time)
    {
        return time is JsonArray times ? string.Join(" or ", times.OfType<JsonObject>().Select(One).Where(t => t.Length > 0)) : "";

        static string One(JsonObject time)
        {
            var number = FiveEToolsJson.Int(time, "number") ?? 1;
            var words = FiveEToolsJson.Str(time, "unit") switch
            {
                "action" => number == 1 ? "Action" : $"{number} actions",
                "bonus" => "Bonus Action",
                "reaction" => "Reaction",
                { } unit => $"{number} {Plural(unit, number)}",
                null => "",
            };
            if (FiveEToolsJson.Str(time, "note") is { Length: > 0 } note)
            {
                words += $" ({FiveEToolsRenderer.PlainText(note)})";
            }
            return FiveEToolsJson.Str(time, "condition") is { Length: > 0 } condition ? $"{words}, {FiveEToolsRenderer.PlainText(condition)}" : words;
        }
    }

    public static string Range(JsonNode? range)
    {
        var distance = range?["distance"];
        var type = FiveEToolsJson.Str(distance, "type");
        var amount = FiveEToolsJson.Int(distance, "amount");
        // a self-centred area: "Self (15-foot cone)"
        if (FiveEToolsJson.Str(range, "type") is "cone" or "line" or "sphere" or "emanation" or "radius" or "cube" or "hemisphere" or "cylinder" && amount is { } size)
        {
            return $"Self ({size}-{(type == "miles" ? "mile" : "foot")} {FiveEToolsJson.Str(range, "type")})";
        }
        return type switch
        {
            "self" => "Self",
            "touch" => "Touch",
            "sight" => "Sight",
            "unlimited" => "Unlimited",
            "plane" => "Unlimited on the same plane",
            "feet" when amount is { } feet => feet == 1 ? "1 foot" : $"{feet} feet",
            "miles" when amount is { } miles => miles == 1 ? "1 mile" : $"{miles} miles",
            _ => FiveEToolsJson.Str(range, "type") == "special" ? "Special" : "",
        };
    }

    /// <summary>"Instantaneous", "Concentration, up to 1 minute", "Until dispelled or triggered"; every one, when a spell has several.</summary>
    public static (string Text, bool Concentration) Duration(JsonNode? duration)
    {
        var durations = duration is JsonArray several ? several.OfType<JsonObject>().ToList() : [];
        return (string.Join(" or ", durations.Select(One).Where(t => t.Length > 0)), durations.Any(d => FiveEToolsJson.Bool(d, "concentration")));

        static string One(JsonObject duration)
        {
            switch (FiveEToolsJson.Str(duration, "type"))
            {
                case "instant":
                    return "Instantaneous";
                case "special":
                    return "Special";
                case "permanent":
                    var ends = (duration["ends"] as JsonArray ?? []).Select(e => e?.ToString() switch { "dispel" => "dispelled", "trigger" => "triggered", "discharge" => "discharged", var other => other }).ToList();
                    return ends.Count > 0 ? $"Until {string.Join(" or ", ends)}" : "Permanent";
                case "timed" when duration["duration"] is JsonObject lasts:
                    var amount = FiveEToolsJson.Int(lasts, "amount") ?? 1;
                    var time = $"{amount} {Plural(FiveEToolsJson.Str(lasts, "type") ?? "", amount)}";
                    return FiveEToolsJson.Bool(duration, "concentration") ? $"Concentration, up to {time}" : FiveEToolsJson.Bool(lasts, "upTo") ? $"Up to {time}" : time;
                default:
                    return "";
            }
        }
    }

    private static string Plural(string unit, int number) => number == 1 ? unit : $"{unit}s";
}
