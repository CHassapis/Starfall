using System.Text;
using System.Text.Json;
using System.Xml.Linq;

namespace Starlights.Modules.Elements.Services.FiveETools;

/// <summary>
/// Turns 5etools "entries" (nested JSON of paragraphs, named sections, lists, tables and quotes, with inline
/// {@tag text|source|display} references) into the same small XHTML the Aurora descriptions use: p, h5, ul/li,
/// table, blockquote, strong and em. References become the words they show (<see cref="FiveEToolsTags"/>); images and
/// stat blocks are left out.
/// </summary>
internal static class FiveEToolsRenderer
{
    public static List<XNode> Entries(JsonElement entries)
    {
        var nodes = new List<XNode>();
        if (entries.ValueKind == JsonValueKind.Array)
        {
            foreach (var entry in entries.EnumerateArray())
            {
                nodes.AddRange(Entry(entry));
            }
        }
        else
        {
            nodes.AddRange(Entry(entries));
        }
        return nodes;
    }

    public static string ToHtml(IEnumerable<XNode> nodes) =>
        string.Concat(nodes.Select(n => n.ToString(SaveOptions.DisableFormatting)));

    private static IEnumerable<XNode> Entry(JsonElement entry)
    {
        if (entry.ValueKind is JsonValueKind.String or JsonValueKind.Number)
        {
            yield return new XElement("p", Inline(entry.ToString()));
            yield break;
        }
        if (entry.ValueKind != JsonValueKind.Object)
        {
            yield break;
        }

        var type = Text(entry, "type") ?? "entries";
        var name = Text(entry, "name");
        switch (type)
        {
            case "list":
                if (name is not null)
                {
                    yield return new XElement("p", new XElement("strong", Inline(name)));
                }
                yield return new XElement("ul", Items(entry).Select(ListItem));
                break;

            case "table":
                foreach (var node in Part(entry, "intro"))
                {
                    yield return node;
                }
                if (Table(entry) is { } table)
                {
                    yield return table;
                }
                foreach (var node in Part(entry, "outro").Concat(Part(entry, "footnotes")))
                {
                    yield return node;
                }
                break;

            case "tableGroup":
                foreach (var node in Part(entry, "tables"))
                {
                    yield return node;
                }
                break;

            case "quote":
                var quote = new XElement("blockquote", Children(entry));
                var by = entry.TryGetProperty("by", out var who) ? who.ValueKind == JsonValueKind.Array ? string.Join(", ", who.EnumerateArray()) : who.ToString() : null;
                if (string.Join(", ", new[] { by, Text(entry, "from") }.Where(s => !string.IsNullOrEmpty(s))) is { Length: > 0 } credit)
                {
                    quote.Add(new XElement("p", new XElement("em", Inline("— " + credit))));
                }
                yield return quote;
                break;

            case "inset":
            case "insetReadaloud":
                var inset = new XElement("blockquote");
                if (name is not null)
                {
                    inset.Add(new XElement("p", new XElement("strong", Inline(name))));
                }
                inset.Add(Children(entry));
                yield return inset;
                break;

            case "image":
            case "gallery":
            case "statblock":
            case "statblockInline":
            case "hr":
            case "flowchart":
                break;

            case "item":
            case "itemSub":
            case "itemSpell":
                // a named list item outside a list ("Name. text")
                yield return new XElement("p", ItemContent(entry));
                break;

            // a paragraph put together from parts, broken where a block stands between them
            case "inline":
            case "inlineBlock":
                var sentence = new XElement("p");
                foreach (var part in ListOf(entry, "entries"))
                {
                    if (InlineWords(part) is { } words)
                    {
                        sentence.Add(Inline(words));
                        continue;
                    }
                    if (sentence.Nodes().Any())
                    {
                        yield return sentence;
                        sentence = new XElement("p");
                    }
                    foreach (var node in Entry(part))
                    {
                        yield return node;
                    }
                }
                if (sentence.Nodes().Any())
                {
                    yield return sentence;
                }
                break;

            case "dice":
            case "bonus":
            case "bonusSpeed":
            case "link":
                yield return new XElement("p", Inline(InlineWords(entry) ?? string.Empty));
                break;

            case "abilityDc":
            case "abilityAttackMod":
            case "abilityGeneric":
                yield return new XElement("p", new XElement("strong", Inline(AbilityFormula(entry, type, name))));
                break;

            default:
                if (name is not null)
                {
                    yield return new XElement("h5", Inline(name));
                }
                foreach (var node in Children(entry))
                {
                    yield return node;
                }
                break;
        }
    }

    /// <summary>The words of an entry that stands inside a sentence; null for one that is a block of its own.</summary>
    private static string? InlineWords(JsonElement entry)
    {
        if (entry.ValueKind is JsonValueKind.String or JsonValueKind.Number)
        {
            return entry.ToString();
        }
        string Value(string property) => entry.TryGetProperty(property, out var v) ? v.ToString() : string.Empty;
        string Signed(string number) => number.StartsWith('-') ? number : $"+{number}";
        return Text(entry, "type") switch
        {
            "link" => Text(entry, "text") ?? Text(entry, "entry") ?? string.Empty,
            "bonus" => Signed(Value("value")),
            "bonusSpeed" => $"{Signed(Value("value"))} ft.",
            "dice" => string.Join(" + ", ListOf(entry, "toRoll").Select(d =>
                $"{(d.TryGetProperty("number", out var n) ? n.ToString() : "1")}d{(d.TryGetProperty("faces", out var f) ? f.ToString() : string.Empty)}"
                + (d.TryGetProperty("modifier", out var m) && m.ToString() != "0" ? m.ToString().StartsWith('-') ? $" - {m.ToString()[1..]}" : $" + {m}" : string.Empty))),
            _ => null,
        };
    }

    /// <summary>"Ki save DC = 8 + your proficiency bonus + your Wisdom modifier", as the class texts set such a line apart.</summary>
    private static string AbilityFormula(JsonElement entry, string type, string? name)
    {
        var choices = ListOf(entry, "attributes").Select(a => a.ToString() == "spellcasting" ? "spellcasting ability" : FiveEToolsText.AbilityName(a.ToString())).ToList();
        var abilities = choices.Count == 0 ? string.Empty : $"{string.Join(" or ", choices)} modifier{(choices.Count > 1 ? " (your choice)" : string.Empty)}";
        return type switch
        {
            "abilityDc" => $"{name} save DC = 8 + your proficiency bonus + your {abilities}",
            "abilityAttackMod" => $"{name} attack modifier = your proficiency bonus + your {abilities}",
            _ => $"{(name is null ? string.Empty : $"{name} = ")}{string.Join(' ', new[] { Text(entry, "text") ?? Text(entry, "entry"), abilities }.Where(s => !string.IsNullOrEmpty(s)))}",
        };
    }

    private static List<XNode> Children(JsonElement entry)
    {
        // "wrapped" and "wrappeds": text the data sets aside for a list of its own; it is read where it stands
        List<XNode> nodes = [.. Part(entry, "entries"), .. Part(entry, "entry"), .. Part(entry, "wrapped"), .. Part(entry, "wrappeds")];
        return nodes;
    }

    private static List<XNode> Part(JsonElement entry, string property) => entry.TryGetProperty(property, out var part) ? Entries(part) : [];

    private static IEnumerable<JsonElement> ListOf(JsonElement entry, string property) =>
        entry.ValueKind == JsonValueKind.Object && entry.TryGetProperty(property, out var list) && list.ValueKind == JsonValueKind.Array ? list.EnumerateArray() : [];

    private static IEnumerable<JsonElement> Items(JsonElement list) => ListOf(list, "items");

    private static XElement ListItem(JsonElement item)
    {
        if (item.ValueKind == JsonValueKind.String)
        {
            return new XElement("li", Inline(item.GetString() ?? string.Empty));
        }
        if (Text(item, "type") is "item" or "itemSub" or "itemSpell")
        {
            return new XElement("li", ItemContent(item));
        }
        return new XElement("li", Entry(item));
    }

    // "Name. entry" on one line; further entries as their own paragraphs. A name that ends in a mark of its own keeps it
    // ("Skill Proficiencies:"), and the data can ask for none
    private static List<object> ItemContent(JsonElement item)
    {
        var content = new List<object>();
        if (Text(item, "name") is { Length: > 0 } name)
        {
            var plain = item.TryGetProperty("nameDot", out var dot) && dot.ValueKind == JsonValueKind.False || name[^1] is '.' or ',' or '!' or '?' or ';' or ':' or '"';
            content.Add(new XElement("strong", Inline(plain ? name : name + ".")));
            content.Add(new XText(" "));
        }
        var parts = new List<JsonElement>();
        if (item.TryGetProperty("entry", out var entry))
        {
            parts.Add(entry);
        }
        if (item.TryGetProperty("entries", out var entries) && entries.ValueKind == JsonValueKind.Array)
        {
            parts.AddRange(entries.EnumerateArray());
        }
        for (var i = 0; i < parts.Count; i++)
        {
            if (i == 0 && parts[i].ValueKind == JsonValueKind.String)
            {
                content.AddRange(Inline(parts[i].GetString() ?? string.Empty));
            }
            else
            {
                content.AddRange(Entry(parts[i]));
            }
        }
        return content;
    }

    private static XElement? Table(JsonElement table)
    {
        if (!table.TryGetProperty("rows", out var rows) || rows.ValueKind != JsonValueKind.Array)
        {
            return null;
        }

        var element = new XElement("table");
        if (Text(table, "caption") is { } caption)
        {
            element.Add(new XElement("caption", Inline(caption)));
        }
        // most tables have one row of headings; some group columns under a heading above it
        var headings = ListOf(table, "colLabelRows").Any() ? ListOf(table, "colLabelRows").Select(r => r.EnumerateArray().ToList()).ToList() : [ListOf(table, "colLabels").ToList()];
        if (headings.Any(row => row.Count > 0))
        {
            element.Add(new XElement("thead", headings.Select(row => new XElement("tr", row.Select(l => new XElement("th", Span(l), CellContent(l)))))));
        }
        var body = new XElement("tbody");
        foreach (var row in rows.EnumerateArray())
        {
            var cells = row.ValueKind == JsonValueKind.Object && row.TryGetProperty("row", out var r) ? r : row;
            if (cells.ValueKind == JsonValueKind.Array)
            {
                body.Add(new XElement("tr", cells.EnumerateArray().Select(c => new XElement("td", Span(c), CellContent(c)))));
            }
        }
        element.Add(body);
        return element;

        static XAttribute? Span(JsonElement cell) =>
            cell.ValueKind == JsonValueKind.Object && cell.TryGetProperty("width", out var width) && width.TryGetInt32(out var columns) && columns > 1 ? new XAttribute("colspan", columns) : null;
    }

    private static IEnumerable<XNode> CellContent(JsonElement cell)
    {
        if (cell.ValueKind is JsonValueKind.String or JsonValueKind.Number)
        {
            return Inline(cell.ToString());
        }
        if (cell.ValueKind == JsonValueKind.Object && Text(cell, "type") is "cell" or "cellHeader" or null)
        {
            // the book's own words for a roll ("4 or lower") stand in place of its numbers
            return cell.TryGetProperty("entry", out var own) ? CellContent(own) : cell.TryGetProperty("roll", out var roll) ? [new XText(RollText(roll))] : Entry(cell);
        }
        return Entry(cell);
    }

    /// <summary>The numbers of a roll that give a table row: "7", "01–04".</summary>
    private static string RollText(JsonElement roll)
    {
        var digits = roll.TryGetProperty("pad", out var pad) && pad.ValueKind == JsonValueKind.True ? 2 : 1;
        string? Number(string property) => roll.TryGetProperty(property, out var n) ? n.ToString().PadLeft(digits, '0') : null;
        return Number("exact") ?? (Number("max") is { } max && max != Number("min") ? $"{Number("min")}–{max}" : Number("min") ?? string.Empty);
    }

    /// <summary>
    /// Inline text with {@tag …} references: bold/italic become strong/em, everything else the words it shows.
    /// </summary>
    public static List<XNode> Inline(string text)
    {
        text = text.Replace("&nbsp;", "\u00a0", StringComparison.Ordinal);
        var nodes = new List<XNode>();
        var plain = new StringBuilder();
        var i = 0;
        while (i < text.Length)
        {
            if (text[i] == '{' && i + 1 < text.Length && text[i + 1] == '@' && MatchingBrace(text, i) is var end && end > i)
            {
                if (plain.Length > 0)
                {
                    nodes.Add(new XText(plain.ToString()));
                    plain.Clear();
                }
                nodes.AddRange(Tag(text[(i + 2)..end]));
                i = end + 1;
                continue;
            }
            plain.Append(text[i]);
            i++;
        }
        if (plain.Length > 0)
        {
            nodes.Add(new XText(plain.ToString()));
        }
        return nodes;
    }

    /// <summary>Plain text of inline content, for short fields (titles, symbols).</summary>
    public static string PlainText(string text) => string.Concat(Inline(text).Select(n => n is XElement e ? e.Value : ((XText)n).Value));

    private static int MatchingBrace(string text, int start)
    {
        var depth = 0;
        for (var i = start; i < text.Length; i++)
        {
            if (text[i] == '{')
            {
                depth++;
            }
            else if (text[i] == '}' && --depth == 0)
            {
                return i;
            }
        }
        return -1;
    }

    private static IEnumerable<XNode> Tag(string body)
    {
        var space = body.AsSpan().IndexOfAny(" \t\r\n");
        var tag = space < 0 ? body : body[..space];
        var content = space < 0 ? string.Empty : body[(space + 1)..];
        switch (tag)
        {
            case "b" or "bold":
                return [new XElement("strong", Inline(content))];
            case "i" or "italic" or "note":
                return [new XElement("em", Inline(content))];
            case "code" or "kbd":
                return [new XText(content)];
            // the shorthand of attacks and saving throws is set in italics, as the books do
            case "atk" or "atkr" or "h" or "m" or "hom" or "actSave" or "actSaveFail" or "actSaveFailBy" or "actSaveSuccess" or "actSaveSuccessOrFail" or "actTrigger" or "actResponse":
                return [new XElement("em", FiveEToolsTags.Words(tag, content))];
            default:
                return Inline(FiveEToolsTags.Words(tag, content));
        }
    }

    // where a description's text breaks when it is written as one line: a block, a list item, a table's row and cell
    private static readonly HashSet<string> Blocks = new(StringComparer.Ordinal) { "p", "h5", "ul", "ol", "li", "blockquote", "table", "caption", "thead", "tbody", "tr", "td", "th" };

    /// <summary>
    /// A description as one line of text, for the character sheet: paragraphs and list items apart by a space, the name of
    /// a section ended by a full stop ("Frost Shock. You hurl …"), a table's cells by commas and its rows by semicolons,
    /// where the text has no mark of its own there.
    /// </summary>
    public static string LineOfText(IEnumerable<XElement> description)
    {
        var line = new StringBuilder();
        foreach (var element in description)
        {
            Add(element);
        }
        return line.ToString().Trim();

        void Add(XNode node)
        {
            if (node is XText text)
            {
                line.Append(line.Length == 0 || char.IsWhiteSpace(line[^1]) ? text.Value.TrimStart() : text.Value);
                return;
            }
            if (node is not XElement element)
            {
                return;
            }
            var block = Blocks.Contains(element.Name.LocalName);
            if (block)
            {
                Break(element.Name.LocalName is "td" or "th" && element.ElementsBeforeSelf().Any() ? ',' : null);
            }
            foreach (var child in element.Nodes())
            {
                Add(child);
            }
            if (block)
            {
                Break(element.Name.LocalName switch { "caption" => ':', "tr" when element.Parent != null && (element.ElementsAfterSelf().Any() || element.Parent.ElementsAfterSelf().Any()) => ';', "table" or "h5" => '.', _ => null });
            }
        }

        void Break(char? mark)
        {
            while (line.Length > 0 && char.IsWhiteSpace(line[^1]))
            {
                line.Length--;
            }
            if (line.Length == 0)
            {
                return;
            }
            if (mark is { } m && (char.IsLetterOrDigit(line[^1]) || line[^1] is ')' or '%' or '\'' or '’' or '"'))
            {
                line.Append(m);
            }
            line.Append(' ');
        }
    }

    public static string? Text(JsonElement element, string property) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString()
            : null;
}
