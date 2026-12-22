using System.Xml;
using System.Xml.Linq;
using FastEndpoints;
using Starlights.Modules.Elements.Data;
using Starlights.Modules.Elements.Services.Items;
using Starlights.Modules.Elements.Services.Mechanics;
using Starlights.Platform.Data;

namespace Starlights.Application.Content;

/// <summary>One element the content health report names.</summary>
public sealed record ContentHealthEntry(string AuroraId, string Name, string Type, string? Source, List<string> Effects);

/// <summary>
/// How the imported content's mechanics reach the rules engine (P2-C1, Content Health on the Content page): per
/// element type, how many are structured (rules cover what the text states), recognised (a rule was added from the
/// text), partial, manual (conditional, chance or unsupported: played by hand), in conflict (text and rules disagree),
/// or state nothing the recogniser knows. Only magic items get recognised rules; another type whose text states an
/// always-on effect no rule covers counts as manual.
/// </summary>
public sealed record ContentHealthResponse(
    long ContentVersion,
    Dictionary<string, int> Counts,
    Dictionary<string, Dictionary<string, int>> ByType,
    List<ContentHealthEntry> Recognised,
    List<ContentHealthEntry> Conflicts);

/// <summary>GET /api/admin/content-health (admin only, as every /api/admin path): the report, cached per content version.</summary>
public sealed class ContentHealthEndpoint : EndpointWithoutRequest<ContentHealthResponse>
{
    private static readonly string[] Types = ["Magic Item", "Feat", "Class Feature", "Archetype Feature", "Racial Trait"];
    private static ContentHealthResponse? s_cached;
    private static readonly SemaphoreSlim s_gate = new(1, 1);

    private readonly IPersistence _persistence;

    public ContentHealthEndpoint(IPersistence persistence)
    {
        _persistence = persistence;
    }

    public override void Configure()
    {
        Get("admin/content-health");
        AllowAnonymous();
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        var version = ElementsContentVersion.Current;
        if (s_cached is { } hit && hit.ContentVersion == version)
        {
            await Send.OkAsync(hit, ct);
            return;
        }
        await s_gate.WaitAsync(ct);
        try
        {
            if (s_cached is not { } again || again.ContentVersion != version)
            {
                var elements = await _persistence.GetRepository<IElementsRepository>().GetAuroraElementsAsync(Types);
                s_cached = Build(version, elements);
            }
            await Send.OkAsync(s_cached, ct);
        }
        finally
        {
            s_gate.Release();
        }
    }

    /// <summary>The report for these elements (their stored Aurora XML, rules as imported).</summary>
    public static ContentHealthResponse Build(long version, IEnumerable<AuroraElementXml> elements)
    {
        var counts = Enum.GetNames<MechanicsSupport>().ToDictionary(n => n.ToLowerInvariant(), _ => 0);
        var byType = new Dictionary<string, Dictionary<string, int>>();
        var recognised = new List<ContentHealthEntry>();
        var conflicts = new List<ContentHealthEntry>();
        foreach (var e in elements.DistinctBy(e => e.AuroraId))
        {
            XElement xml;
            try
            {
                xml = XElement.Parse(e.RawXml);
            }
            catch (XmlException)
            {
                continue;
            }
            var (support, toAdd, effects) = TextMechanics.Classify(xml);
            var applied = xml.Descendants().Where(x => (string?)x.Attribute("starfall") == "recognised").ToList();
            if (support == MechanicsSupport.Recognised && applied.Count == 0)
            {
                // stated in words but not added: only magic items get recognised rules
                support = MechanicsSupport.Manual;
            }
            var key = support.ToString().ToLowerInvariant();
            counts[key]++;
            var perType = byType.TryGetValue(e.AuroraType, out var t) ? t : byType[e.AuroraType] = [];
            perType[key] = perType.GetValueOrDefault(key) + 1;
            if (support is MechanicsSupport.Recognised or MechanicsSupport.Partial && applied.Count > 0)
            {
                recognised.Add(new(e.AuroraId, e.Name, e.AuroraType, e.Source, [.. effects.Where(x => !x.Conditional).Select(TextMechanics.Describe).Distinct()]));
            }
            else if (support == MechanicsSupport.Conflict)
            {
                conflicts.Add(new(e.AuroraId, e.Name, e.AuroraType, e.Source, [.. effects.Where(x => !x.Conditional).Select(TextMechanics.Describe).Distinct()]));
            }
        }
        return new ContentHealthResponse(version, counts, byType,
            [.. recognised.OrderBy(r => r.Name, StringComparer.OrdinalIgnoreCase)],
            [.. conflicts.OrderBy(r => r.Name, StringComparer.OrdinalIgnoreCase)]);
    }
}
