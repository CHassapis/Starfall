using System.Text.Json.Nodes;
using System.Xml.Linq;
using Starlights.Modules.Elements.Integration;

namespace Starlights.Modules.Elements.Services.FiveETools;

/// <summary>Classes and subclasses.</summary>
internal sealed partial class FiveEToolsContent
{
    // the classes generated here, by "name|source", for their subclasses
    private readonly Dictionary<string, (string Id, string SubclassSupport)> _classes = new(StringComparer.OrdinalIgnoreCase);

    private void Classes()
    {
        foreach (var cls in Ordered(_json.Load("class/class-*.json", "class")))
        {
            var (name, source) = (Name(cls), SourceOf(cls));
            if (Skip(cls, "class") || name.Length == 0)
            {
                continue;
            }
            // "Mage" is the Wizard under another name (5etools' reskinOf): a class of its own would only repeat it
            if (cls["reskinOf"] is not null)
            {
                Leave("class", cls, Reskin);
                continue;
            }
            var id = IdOf("CLASS", source, name);
            if (AuroraHas("class", cls, id))
            {
                continue;
            }
            var modern = IsModern(cls);
            var multiclassId = IdOf("MULTICLASS", source, name);
            var notMulticlass = $"!{multiclassId}";
            var subclassSupport = Token($"{name} Subclass");
            _classes[$"{name}|{source}"] = (id, subclassSupport);

            var element = NewElement("classes", name, "Class", source, id, modern, Description(ClassIntroduction(cls)));
            element.Add(new XElement("sheet", new XAttribute("display", "false")));
            if (cls["hd"] is JsonObject hd && FiveEToolsJson.Int(hd, "faces") is { } faces)
            {
                element.Add(new XElement("setters", new XElement("set", new XAttribute("name", "hd"), $"d{faces}")));
            }
            var rules = RulesOf(element);

            // what a character starting in this class gets (a multiclass character gets less, see below)
            if (cls["proficiency"] is JsonArray saves)
            {
                foreach (var save in saves.Select(s => _aurora.SavingThrow(s?.ToString() ?? "")).OfType<string>())
                {
                    rules.Add(Grant("Proficiency", save, requirements: notMulticlass));
                }
            }
            if (cls["startingProficiencies"] is JsonObject starting)
            {
                StartingProficiencies(rules, starting, name, modern, notMulticlass);
            }

            ClassFeatures(element, cls, name, source, modern, subclassSupport);
            Progressions(rules, cls, name, modern);
            ClassSpells(element, cls, name, name, modern);
            Multiclass(element, cls, multiclassId, name, modern);
        }
    }

    // the class's own text: its features are elements of their own, so only a line about it stays
    private JsonNode ClassIntroduction(JsonObject cls) =>
        new JsonArray(JsonValue.Create($"The {Name(cls)} class, from {BookName(SourceOf(cls))}. Its features are listed by level."));

    private void StartingProficiencies(XElement rules, JsonObject starting, string owner, bool modern, string? requirements)
    {
        var entry = new JsonObject();
        if (starting["skills"] is JsonArray skills)
        {
            entry["skillProficiencies"] = skills.DeepClone();
        }
        if (starting["toolProficiencies"] is JsonArray tools)
        {
            entry["toolProficiencies"] = tools.DeepClone();
        }
        Proficiencies(rules, entry, owner, modern, requirements);

        Named("armor", "armor training", _aurora.Armor);
        Named("weapons", "weapon proficiency", _aurora.Weapon);
        // the same tools in words, where the data has them as a list too
        if (starting["toolProficiencies"] is null)
        {
            Named("tools", "tool proficiency", tool => _aurora.Tool(tool) ?? _aurora.Tool(Title(tool)));
        }

        void Named(string field, string kind, Func<string, string?> idOf)
        {
            foreach (var name in Items(starting[field]))
            {
                if (idOf(name) is { } id)
                {
                    rules.Add(Grant("Proficiency", id, requirements: requirements));
                }
                else
                {
                    NotFound(rules, owner, kind, name);
                }
            }
        }

        // "light", "{@item shield|phb|shields}" or {"proficiency": "…", "full": "…"}
        static IEnumerable<string> Items(JsonNode? node) => node is JsonArray list
            ? list.Select(i => i is JsonObject o ? FiveEToolsJson.Str(o, "proficiency") ?? "" : FiveEToolsRenderer.PlainText(i?.ToString() ?? "")).Where(i => i.Length > 0)
            : [];
    }

    /// <summary>The features by level: each its own element, with the subclass choice, ASIs, Epic Boon and spellcasting as rules.</summary>
    private void ClassFeatures(XElement element, JsonObject cls, string name, string source, bool modern, string subclassSupport)
    {
        var rules = RulesOf(element);
        var subclassTitle = FiveEToolsJson.Str(cls, "subclassTitle") ?? $"{name} Subclass";
        var subclassChosen = false;
        foreach (var item in cls["classFeatures"] is JsonArray features ? features : [])
        {
            var reference = item is JsonObject o ? FiveEToolsJson.Str(o, "classFeature") : item?.ToString();
            var gainsSubclass = item is JsonObject g && FiveEToolsJson.Bool(g, "gainSubclassFeature");
            if (reference is null)
            {
                continue;
            }
            if (ClassFeature(reference) is not { } feature)
            {
                Report(ImportDiagnosticCode.ClassFeatureMissing, $"{name} lists the feature {reference}, which is not in the 5etools data; it was left out.",
                    (string?)element.Attribute("id"), name, reference);
                continue;
            }
            var featureName = Name(feature);
            var level = FiveEToolsJson.Int(feature, "level") ?? 1;
            if (gainsSubclass && subclassChosen)
            {
                continue; // "Subclass Feature": the subclass grants its own
            }

            var featureId = IdOf("CLASS_FEATURE", source, name, featureName, level.ToString());
            var featureElement = NewElement("class features", $"Level {level}: {featureName}", "Class Feature", source, featureId, modern, Description(feature["entries"]));
            var featureRules = RulesOf(featureElement);
            if (gainsSubclass)
            {
                subclassChosen = true;
                featureElement.Add(new XElement("sheet", new XAttribute("display", "false")));
                featureRules.Add(Select("Archetype", subclassTitle, subclassSupport));
            }
            else if (featureName.Equals("Ability Score Improvement", StringComparison.OrdinalIgnoreCase))
            {
                featureElement.Add(new XElement("sheet", new XAttribute("display", "false")));
                // 2024: a feat (the Ability Score Improvement feat among them); 2014: Aurora's "Improvement Option" choice
                featureRules.Add(modern
                    ? Select("Feat", $"Ability Score Improvement ({name} {level})", null, level: level)
                    : Select("Class Feature", "Ability Score Improvement", $"Improvement Option,{name},{level}", level: level));
            }
            else if (featureName.Equals("Epic Boon", StringComparison.OrdinalIgnoreCase))
            {
                featureElement.Add(new XElement("sheet", new XAttribute("display", "false")));
                featureRules.Add(Select("Feat", $"Epic Boon ({name} {level})", _aurora.Elements.Any(e => e.Supports.Contains("Epic Boon")) ? "Epic Boon" : null, level: level));
            }
            else if (featureName is "Spellcasting" or "Pact Magic" && FiveEToolsJson.Str(cls, "spellcastingAbility") is { } ability)
            {
                featureElement.Add(Sheet(featureElement.Element("description")!, featureName));
                Spellcasting(featureElement, cls, name, ability, featureName == "Pact Magic" || FiveEToolsJson.Str(cls, "casterProgression") == "pact");
            }
            else
            {
                featureElement.Add(Sheet(featureElement.Element("description")!, featureName));
            }
            Tidy(featureElement);
            rules.Add(Grant("Class Feature", featureId, level));
        }
    }

    /// <summary>
    /// What a class or subclass chooses more of as it goes up: invocations, metamagic, maneuvers, of the class options
    /// Aurora (or this translation) has, and feats of a kind (a Fighting Style).
    /// </summary>
    private void Progressions(XElement rules, JsonObject data, string owner, bool modern)
    {
        foreach (var progression in Each(data["optionalfeatureProgression"]).OfType<JsonObject>())
        {
            Growing("Class Feature", progression, Each(progression["featureType"]).Select(kind => OptionSupport(kind?.ToString() ?? string.Empty, modern)));
        }
        // the Epic Boon is a feature of the class, which has its choice
        foreach (var progression in Each(data["featProgression"]).OfType<JsonObject>().Where(p => !(FiveEToolsJson.Str(p, "name") == "Epic Boon" && data["classFeatures"] is not null)))
        {
            Growing("Feat", progression, Each(progression["category"]).Select(category => FeatCategories.GetValueOrDefault(category?.ToString() ?? string.Empty)));
        }

        void Growing(string type, JsonObject progression, IEnumerable<string?> kinds)
        {
            var label = FiveEToolsJson.Str(progression, "name") ?? "Option";
            var supports = kinds.OfType<string>().Distinct().ToList();
            if (supports.Count == 0)
            {
                NotMade(rules, owner, $"a choice ({label}) of something Starfall has none of", progression);
                return;
            }
            var previous = 0;
            foreach (var (level, count) in Progression(progression["progression"]))
            {
                if (count > previous)
                {
                    rules.Add(Select(type, $"{label} ({owner})", string.Join("||", supports), count - previous, level));
                }
                previous = Math.Max(previous, count);
            }
        }
    }

    /// <summary>A per-level table: an array of 20 numbers, or {"level": count}.</summary>
    private static IEnumerable<(int Level, int Count)> Progression(JsonNode? node)
    {
        switch (node)
        {
            case JsonArray levels:
                for (var i = 0; i < levels.Count; i++)
                {
                    if (levels[i] is JsonValue v && v.TryGetValue<int>(out var count))
                    {
                        yield return (i + 1, count);
                    }
                }
                break;
            case JsonObject byLevel:
                var running = 0;
                foreach (var (key, value) in byLevel.OrderBy(p => int.TryParse(p.Key, out var l) ? l : 99))
                {
                    if (int.TryParse(key, out var level) && value is JsonValue v && v.TryGetValue<int>(out var count))
                    {
                        running = count;
                        yield return (level, running);
                    }
                }
                break;
        }
    }

    /// <summary>
    /// Spell slots, prepared or known spells and cantrips, from the class's tables, written the way Aurora's
    /// classes write them ("name:spellcasting:slots:1" per level), so the builder and the sheet read them alike.
    /// </summary>
    private void Spellcasting(XElement feature, JsonObject caster, string name, string ability, bool pact)
    {
        var slug = name.ToLowerInvariant().Replace(' ', '-');
        var prepares = caster["preparedSpellsProgression"] is not null || caster["preparedSpells"] is not null;
        feature.Add(new XElement("spellcasting",
            new XAttribute("name", name),
            new XAttribute("ability", FiveEToolsText.AbilityName(ability)),
            prepares ? new XAttribute("prepare", "true") : null,
            new XElement("list", name)));
        var rules = RulesOf(feature);

        var castingGrant = pact ? "ID_INTERNAL_GRANTS_PACT_MAGIC_FEATURE" : "ID_INTERNAL_GRANTS_SPELLCASTING_FEATURE";
        if (_aurora.Exists(castingGrant))
        {
            rules.Add(Grant("Grants", castingGrant));
        }
        var multiclassSlots = FiveEToolsJson.Str(caster, "casterProgression") switch
        {
            "full" => "ID_INTERNAL_GRANT_MULTICLASS_SPELLCASTING_SLOTS_FULL",
            "1/2" => "ID_INTERNAL_GRANT_MULTICLASS_SPELLCASTING_SLOTS_HALF",
            "1/3" => "ID_INTERNAL_GRANT_MULTICLASS_SPELLCASTING_SLOTS_THIRD",
            "artificer" => "ID_INTERNAL_GRANT_MULTICLASS_SPELLCASTING_SLOTS_HALF_UP",
            "pact" => "ID_INTERNAL_GRANT_MULTICLASS_SPELLCASTING_SLOTS_SOLO",
            _ => null,
        };
        if (multiclassSlots is not null && _aurora.Exists(multiclassSlots) && _aurora.Exists("ID_INTERNAL_GRANT_MULTICLASS"))
        {
            rules.Add(Grant("Grants", multiclassSlots, requirements: "ID_INTERNAL_GRANT_MULTICLASS"));
        }

        var groups = (caster["classTableGroups"] ?? caster["subclassTableGroups"]) is JsonArray g ? g.OfType<JsonObject>().ToList() : [];
        if (pact)
        {
            PactSlots(rules, groups, slug);
        }
        else if (groups.FirstOrDefault(t => t["rowsSpellProgression"] is JsonArray)?["rowsSpellProgression"] is JsonArray rows)
        {
            // slots gained at each level, per spell level
            var previous = new int[9];
            for (var level = 1; level <= rows.Count; level++)
            {
                var row = rows[level - 1] as JsonArray ?? [];
                for (var spellLevel = 1; spellLevel <= Math.Min(9, row.Count); spellLevel++)
                {
                    var count = row[spellLevel - 1]?.GetValue<int>() ?? 0;
                    if (count > previous[spellLevel - 1])
                    {
                        rules.Add(Stat($"{slug}:spellcasting:slots:{spellLevel}", (count - previous[spellLevel - 1]).ToString(), level));
                    }
                    previous[spellLevel - 1] = Math.Max(previous[spellLevel - 1], count);
                }
            }
        }

        Increments(caster["preparedSpellsProgression"], (level, more) => rules.Add(Stat($"{slug}:spellcasting:prepare", more.ToString(), level)));
        Increments(caster["cantripProgression"], (level, more) =>
            rules.Add(Select("Spell", $"Cantrip ({name})", "$(spellcasting:list), 0", more, level).WithSpellcasting(name)));
        if (!prepares)
        {
            Increments(caster["spellsKnownProgression"], (level, more) =>
                rules.Add(Select("Spell", $"Spell ({name})", "$(spellcasting:list), $(spellcasting:slots)", more, level).WithSpellcasting(name)));
        }

        static void Increments(JsonNode? progression, Action<int, int> add)
        {
            var previous = 0;
            foreach (var (level, count) in Progression(progression))
            {
                if (count > previous)
                {
                    add(level, count - previous);
                }
                previous = Math.Max(previous, count);
            }
        }
    }

    /// <summary>Pact Magic: a few slots, all of one level, from the "Spell Slots" and "Slot Level" columns, as Aurora's Warlock does.</summary>
    private static void PactSlots(XElement rules, List<JsonObject> groups, string slug)
    {
        foreach (var group in groups)
        {
            var labels = group["colLabels"] is JsonArray l ? l.Select(x => FiveEToolsRenderer.PlainText(x?.ToString() ?? "")).ToList() : [];
            var (slotsColumn, levelColumn) = (labels.FindIndex(x => x.Contains("Spell Slots", StringComparison.OrdinalIgnoreCase)), labels.FindIndex(x => x.Contains("Slot Level", StringComparison.OrdinalIgnoreCase)));
            if (slotsColumn < 0 || levelColumn < 0 || group["rows"] is not JsonArray rows)
            {
                continue;
            }
            int Cell(int level, int column)
            {
                var cell = (rows[level - 1] as JsonArray)?[column];
                var text = cell is JsonObject o ? o["value"]?.ToString() ?? "" : FiveEToolsRenderer.PlainText(cell?.ToString() ?? "");
                return int.TryParse(new string(text.TakeWhile(char.IsDigit).ToArray()), out var n) ? n : 0;
            }
            int previousCount = 0, previousLevel = 0;
            for (var level = 1; level <= rows.Count; level++)
            {
                var (count, slotLevel) = (Cell(level, slotsColumn), Cell(level, levelColumn));
                if (count > previousCount)
                {
                    rules.Add(Stat($"{slug}:spellcasting:slots:count", (count - previousCount).ToString(), level));
                }
                if (slotLevel > previousLevel)
                {
                    rules.Add(Stat($"{slug}:spellcasting:slot", (slotLevel - previousLevel).ToString(), level));
                    if (previousLevel > 0)
                    {
                        rules.Add(Stat($"{slug}:spellcasting:slots:{previousLevel}", $"-{slug}:spellcasting:slots:count", level));
                    }
                    rules.Add(Stat($"{slug}:spellcasting:slots:{slotLevel}", $"{slug}:spellcasting:slots:count", level));
                }
                previousCount = Math.Max(previousCount, count);
                previousLevel = Math.Max(previousLevel, slotLevel);
            }
            return;
        }
    }

    /// <summary>Taking the class as an additional class: its ability score requirement and the proficiencies it gives.</summary>
    private void Multiclass(XElement element, JsonObject cls, string multiclassId, string name, bool modern)
    {
        var multiclass = new XElement("multiclass", new XAttribute("id", multiclassId));
        element.Add(multiclass);
        var requirements = cls["multiclassing"]?["requirements"] as JsonObject;
        // the 2024 rule: 13 in the class's primary ability (one of them, when it has a choice)
        if (requirements is null && cls["primaryAbility"] is JsonArray primary && primary.Count > 0)
        {
            var abilities = primary.OfType<JsonObject>().SelectMany(p => p.Where(a => a.Value is JsonValue v && v.TryGetValue<bool>(out var yes) && yes).Select(a => a.Key)).Distinct().ToList();
            requirements = abilities.Count == 1
                ? new JsonObject { [abilities[0]] = 13 }
                : new JsonObject { ["or"] = new JsonArray(new JsonObject(abilities.Select(a => KeyValuePair.Create(a, (JsonNode?)JsonValue.Create(13))))) };
        }
        if (requirements is not null)
        {
            // {"int": 13} needs all; {"or": [{"str": 13, "dex": 13}]} needs one
            var all = requirements.Where(p => FiveEToolsText.Abilities.Contains(p.Key)).Select(p => (p.Key, Score: p.Value?.ToString())).ToList();
            var any = requirements["or"] is JsonArray or ? or.OfType<JsonObject>().SelectMany(o => o).Select(p => (p.Key, Score: p.Value?.ToString())).ToList() : [];
            var words = all.Select(a => $"{FiveEToolsText.AbilityName(a.Key)} {a.Score}").ToList();
            var terms = all.Select(a => $"[{a.Key}:{a.Score}]").ToList();
            if (any.Count > 0)
            {
                words.Add(string.Join(" or ", any.Select(a => $"{FiveEToolsText.AbilityName(a.Key)} {a.Score}")));
                terms.Add($"({string.Join("||", any.Select(a => $"[{a.Key}:{a.Score}]"))})");
            }
            if (words.Count > 0)
            {
                multiclass.Add(new XElement("prerequisite", string.Join(", ", words)));
                var expression = string.Join(",", terms);
                multiclass.Add(new XElement("requirements", _aurora.Exists("ID_INTERNAL_GRANTS_MULTICLASS_UNLOCKER") ? $"({expression})||ID_INTERNAL_GRANTS_MULTICLASS_UNLOCKER" : expression));
            }
        }

        var gained = cls["multiclassing"]?["proficienciesGained"] as JsonObject;
        var rules = RulesOf(multiclass);
        if (_aurora.Exists("ID_INTERNAL_GRANT_MULTICLASS"))
        {
            rules.Add(Grant("Grants", "ID_INTERNAL_GRANT_MULTICLASS"));
        }
        if (gained is not null)
        {
            StartingProficiencies(rules, gained, $"{name} Multiclass", modern, null);
        }
        // "Light Armor, Shields, Martial Weapons", as Aurora's own multiclass entries list them
        var given = rules.Elements("grant").Select(g => _aurora.Get((string)g.Attribute("id")!)).OfType<AuroraCatalogElement>().Where(e => e.Type == "Proficiency").Select(e => e.Name)
            .Concat(rules.Elements("select").Select(s => (string)s.Attribute("name")!)).ToList();
        rules.AddBeforeSelf(new XElement("setters", new XElement("set", new XAttribute("name", "multiclass proficiencies"), given.Count == 0 ? "—" : string.Join(", ", given))));
    }

    private void Subclasses()
    {
        foreach (var subclass in Ordered(_json.Load("class/class-*.json", "subclass")))
        {
            var (name, source) = (Name(subclass), SourceOf(subclass));
            var shortName = FiveEToolsJson.Str(subclass, "shortName") ?? name;
            if (Skip(subclass, "subclass") || name.Length == 0)
            {
                continue;
            }
            // 5etools' copies of the 2014 subclasses onto the 2024 classes: Aurora's subclass choices offer those already
            if (subclass["_copiedFrom"] is not null)
            {
                Leave("subclass", subclass, CopiedEntry);
                continue;
            }
            var (className, classSource) = (FiveEToolsJson.Str(subclass, "className") ?? "", FiveEToolsJson.Str(subclass, "classSource") ?? "PHB");
            var id = IdOf("SUBCLASS", source, className, name);
            if (AuroraHas("subclass", subclass, id, shortName))
            {
                continue;
            }
            var modern = IsModern(subclass);
            var support = SubclassSupport(className, classSource);
            if (support is null)
            {
                Report(ImportDiagnosticCode.SubclassClassMissing, $"{name} is a subclass of {className} ({BookName(classSource)}), a class Starfall does not have; it was left out.",
                    null, name, $"{className}|{classSource}");
                continue;
            }

            var features = new List<JsonObject>();
            foreach (var reference in Each(subclass["subclassFeatures"]).Select(r => r?.ToString()).OfType<string>())
            {
                if (Listed(reference) is { } found)
                {
                    features.Add(found);
                }
            }
            // the first feature, named like the subclass, is its introduction
            var introduction = features.FirstOrDefault(f => Name(f) == shortName || Name(f) == name);
            var element = NewElement("subclasses", name, "Archetype", source, id, modern,
                Description(introduction is null ? null : new JsonArray(Plain(introduction).ToArray())));
            element.Add(new XElement("supports", support));
            element.Add(new XElement("sheet", new XAttribute("display", "false")));
            var rules = RulesOf(element);

            foreach (var feature in features)
            {
                var level = FiveEToolsJson.Int(feature, "level") ?? 1;
                // the introduction's text is the subclass's; what it lists are features of their own
                List<JsonObject> parts = feature == introduction ? [.. Named(feature)] : [feature, .. Named(feature)];
                foreach (var part in parts)
                {
                    var partName = Name(part);
                    var partId = IdOf("SUBCLASS_FEATURE", source, className, name, partName, level.ToString());
                    var partElement = NewElement("subclass features", $"Level {level}: {partName}", "Archetype Feature", source, partId, modern,
                        Description(new JsonArray(Plain(part).ToArray())));
                    partElement.Add(Sheet(partElement.Element("description")!, partName));
                    rules.Add(Grant("Archetype Feature", partId, level));
                }
            }

            Progressions(rules, subclass, name, modern);
            SubclassSpells(element, subclass, className, name, source, modern);
            if (FiveEToolsJson.Str(subclass, "spellcastingAbility") is { } ability && FiveEToolsJson.Str(subclass, "casterProgression") is not null)
            {
                // a subclass that casts (the Eldritch Knight kind): its own spellcasting, named after it
                var castingId = IdOf("SUBCLASS_FEATURE", source, className, name, "Spellcasting");
                var casting = NewElement("subclass features", $"{name} Spellcasting", "Archetype Feature", source, castingId, modern, Description(null));
                casting.Element("description")!.AddFirst(new XElement("p", $"You cast spells as a {name}; see the subclass's description."));
                Spellcasting(casting, subclass, name, ability, false);
                rules.Add(Grant("Archetype Feature", castingId, features.Select(f => FiveEToolsJson.Int(f, "level") ?? 3).DefaultIfEmpty(3).Min()));
            }
            Tidy(element);

            JsonObject? Listed(string reference)
            {
                var found = SubclassFeature(reference);
                if (found is null)
                {
                    Report(ImportDiagnosticCode.ClassFeatureMissing, $"{name} lists the feature {reference}, which is not in the 5etools data; it was left out.", id, name, reference);
                }
                return found;
            }

            // the features a feature is made of ("Channel Divinity": "Sacred Weapon" and "Turn the Unholy"), and what those are made of
            IEnumerable<JsonObject> Named(JsonObject feature, int depth = 0) => depth > 4 ? [] : Each(feature["entries"])
                .Where(e => FiveEToolsJson.Str(e, "type") == "refSubclassFeature")
                .Select(e => Listed(FiveEToolsJson.Str(e, "subclassFeature") ?? string.Empty)).OfType<JsonObject>()
                .SelectMany(found => Named(found, depth + 1).Prepend(found));
        }

        // the entries of a feature without the features it is made of
        static IEnumerable<JsonNode?> Plain(JsonObject feature) =>
            Each(feature["entries"]).Where(e => FiveEToolsJson.Str(e, "type") is not "refSubclassFeature").Select(e => e?.DeepClone());
    }

    /// <summary>
    /// What the class's subclass choice asks for: "Cleric Subclass" for the 2024 Cleric, "Arcane Tradition" for the
    /// 2014 Wizard; found on the class or the feature that makes the choice. A class neither Aurora nor this
    /// translation has gets nothing (its subclasses could not be chosen).
    /// </summary>
    private string? SubclassSupport(string className, string classSource)
    {
        if (_classes.TryGetValue($"{className}|{classSource}", out var generated))
        {
            return generated.SubclassSupport;
        }
        var modern = classSource == "XPHB" || _books.TryGetValue(classSource, out var book) && book.Published >= new DateTime(2024, 9, 1);
        var cls = _aurora.Find("Class", className, SourceName(classSource), modern).FirstOrDefault(c => c.Type == "Class");
        if (cls is null)
        {
            return null;
        }
        var owners = new[] { cls.Xml }.Concat(cls.Xml.Element("rules")?.Elements("grant")
            .Select(g => _aurora.Get((string?)g.Attribute("id") ?? "")?.Xml).OfType<XElement>() ?? []);
        var select = owners.SelectMany(o => o.Element("rules")?.Elements("select") ?? [])
            .FirstOrDefault(s => (string?)s.Attribute("type") is "Archetype" or "SubClass");
        return SupportToken((string?)select?.Attribute("supports"));
    }

    /// <summary>The spells of a subclass, as a feature of its own at the first level it gives any.</summary>
    private void SubclassSpells(XElement subclass, JsonObject data, string className, string name, string source, bool modern)
    {
        var sets = Each(data["additionalSpells"]).OfType<JsonObject>().ToList();
        if (sets.Count == 0)
        {
            return;
        }
        // what a list only opens up ("expanded") is there from the start
        var first = sets.SelectMany(s => new[] { "prepared", "known", "innate" }.SelectMany(part => Levels(s[part]))).Select(l => l.Level).DefaultIfEmpty(1).Min();
        var id = IdOf("SUBCLASS_FEATURE", source, className, name, "Spells");
        var feature = NewElement("subclass features", $"Level {first}: {name} Spells", "Archetype Feature", source, id, modern, Description(null));
        feature.Element("description")!.AddFirst(new XElement("p", $"The spells of the {name}; see the subclass's description."));
        feature.Add(new XElement("sheet", new XAttribute("display", "false")));
        ClassSpells(feature, data, className, name, modern);
        Tidy(feature);
        RulesOf(subclass).Add(Grant("Archetype Feature", id, first));
    }

    /// <summary>
    /// Spells a class or subclass gives: those always prepared (Domain Spells, Oath Spells) as Aurora's 2024 subclasses write
    /// them, others (a barbarian's rituals) as spells of the character's; and those it adds to the class's list (a 2014
    /// patron's expanded list) as an extension of that list.
    /// </summary>
    private void ClassSpells(XElement feature, JsonObject data, string className, string owner, bool modern)
    {
        if (data["additionalSpells"] is not JsonArray { Count: > 0 } alternatives)
        {
            return;
        }
        var rules = RulesOf(feature);
        if (alternatives.Count > 1 || alternatives[0] is not JsonObject set)
        {
            NotMade(rules, owner, "a choice between several sets of spells that Starfall cannot offer as one", alternatives);
            return;
        }
        KnownSpells(rules, set, ["prepared"], owner, modern, new XAttribute("spellcasting", className), new XAttribute("prepared", "true"));
        KnownSpells(rules, set, ["known", "innate"], owner, modern);

        var extends = new List<string>();
        foreach (var spell in (set["expanded"] as JsonObject ?? []).SelectMany(p => Each(p.Value)))
        {
            if (spell is not JsonValue)
            {
                NotMade(rules, owner, "a whole list of spells it adds to the class's", spell);
            }
            else if (SpellId(spell.ToString(), modern) is { } id)
            {
                extends.Add(id);
            }
            else
            {
                NotFound(rules, owner, "spell", Title(spell.ToString().Split('|', '#')[0]));
            }
        }
        if (extends.Count > 0)
        {
            feature.Add(new XElement("spellcasting", new XAttribute("name", className), new XAttribute("extend", "true"),
                extends.Distinct().Select(s => new XElement("extend", s))));
        }
    }
}

internal static class FiveEToolsXmlExtensions
{
    /// <summary>A spell choice that belongs to a spellcasting ("Cantrip (Wizard)" is the Wizard's).</summary>
    public static XElement WithSpellcasting(this XElement select, string name)
    {
        select.Add(new XAttribute("spellcasting", name));
        return select;
    }
}
