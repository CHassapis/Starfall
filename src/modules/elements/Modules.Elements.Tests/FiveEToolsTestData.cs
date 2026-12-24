using System.Xml.Linq;
using Microsoft.Extensions.Logging.Abstractions;
using Starlights.Modules.Elements.Integration;
using Starlights.Modules.Elements.Services.FiveETools;

namespace Starlights.Modules.Elements.Tests;

/// <summary>
/// Made-up entries in the format of the 5etools data (no book text), in a folder of their own, and what the translation
/// makes of them. "TST" is a book of the 2014 rules, "NEW" one of the 2024 rules.
/// </summary>
internal sealed class FiveEToolsTestData
{
    private static readonly Dictionary<string, (string Name, DateTime? Published)> Books = new(StringComparer.OrdinalIgnoreCase)
    {
        ["TST"] = ("The Test Book", new DateTime(2020, 1, 1)),
        ["NEW"] = ("The New Test Book", new DateTime(2026, 1, 1)),
        ["PHB"] = ("Player's Handbook (2014)", new DateTime(2014, 8, 19)),
        ["XPHB"] = ("Player's Handbook (2024)", new DateTime(2024, 9, 17)),
        ["XDMG"] = ("Dungeon Master's Guide (2024)", new DateTime(2024, 11, 12)),
    };

    private readonly string _folder = Directory.CreateTempSubdirectory("fivetools-test").FullName;

    /// <summary>The folder read as the 5etools data.</summary>
    public FiveEToolsJson Json => new(_folder);

    public string Folder => _folder;

    public FiveEToolsTestData With(string file, string json)
    {
        var path = Path.Combine(_folder, file);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, json);
        return this;
    }

    public Made Translate(IEnumerable<AuroraCatalogElement> aurora, Func<string, bool>? imported = null)
    {
        var diagnostics = new List<ImportDiagnostic>();
        var content = new FiveEToolsContent(Json, new FiveEToolsAuroraIndex(aurora), Books, NullLogger.Instance, diagnostics, imported);
        return new Made([.. content.Generate().Root!.Elements().Where(e => (string)e.Attribute("type")! != "Source")], diagnostics);
    }

    /// <summary>An element Aurora has, by what the translation asks of it: its id, name, kind, book and supports.</summary>
    public static AuroraCatalogElement Aurora(string id, string type, string name, string source = "The Test Book", params string[] supports) =>
        new(id, name, type, source, supports, XElement.Parse("<element />"));

    internal sealed record Made(List<XElement> Elements, List<ImportDiagnostic> Diagnostics)
    {
        public XElement this[string name] => Elements.Single(e => (string)e.Attribute("name")! == name);

        public IEnumerable<string> Names(string type) => Elements.Where(e => (string)e.Attribute("type")! == type).Select(e => (string)e.Attribute("name")!);

        /// <summary>The rules of an element, each as one line: "grant Spell ID_X (level=3)", "stat speed 30", "select Feat Origin x2".</summary>
        public List<string> Rules(string name) => [.. this[name].Element("rules")?.Elements().Select(Line) ?? []];

        public string? Setter(string name, string setter) => this[name].Element("setters")?.Elements("set").FirstOrDefault(s => (string)s.Attribute("name")! == setter)?.Value;

        /// <summary>What the import reports of an element, without the element's own name.</summary>
        public List<string> Reports(string name, ImportDiagnosticCode code) =>
            [.. Diagnostics.Where(d => d.Code == code && d.ElementName == name).Select(d => d.Message)];

        private static string Line(XElement rule)
        {
            string? Attribute(string name) => (string?)rule.Attribute(name);
            var more = rule.Attributes().Where(a => a.Name.LocalName is not ("type" or "id" or "name" or "value" or "supports" or "number")).Select(a => $"{a.Name}={a.Value}").ToList();
            var what = rule.Name.LocalName switch
            {
                "grant" => $"grant {Attribute("type")} {Attribute("id")}",
                "select" => $"select {Attribute("type")} [{Attribute("supports") ?? "any"}]{(Attribute("number") is { } n ? $" x{n}" : string.Empty)}",
                "stat" => $"stat {Attribute("name")} {Attribute("value")}",
                var other => other,
            };
            return more.Count == 0 ? what : $"{what} ({string.Join(", ", more)})";
        }
    }
}
