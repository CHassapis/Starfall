using System.Net.Http.Json;
using System.Text.Json.Nodes;
using AwesomeAssertions;

namespace Starlights.Integration.Tests.Calculation;

public sealed partial class ReferenceCharacterTests
{
    /// <summary>
    /// A book Starfall has never seen (reference-characters/new-book: an Aurora file, and what 5etools has of the same
    /// book), brought in as a content update does it, next to a character that was already there. What is familiar in it
    /// works as worked out by hand, without a line of code about it; what is unfamiliar, conditional or contradicts itself
    /// is left alone or reported; the earlier character stays as it was; a correction to the book changes what it corrects
    /// and nothing else; and a broken download changes nothing.
    /// </summary>
    [TestMethod]
    [Timeout(600_000, CooperativeCancellation = true)]
    public async Task ANewBook_WorksWithoutCodeForIt_AndItsUpdatesAreSafe()
    {
        await using var host = await StartAsync();
        using var api = host.Integration.CreateClient();
        using var admin = host.Integration.CreateAdminClient();
        var book = Path.Combine(host.Root, "content", "almanac.xml");

        async Task<ReferenceCharacterBuilder> BuildAsync(JsonNode spec)
        {
            var builder = new ReferenceCharacterBuilder(host.Integration, api);
            await builder.CreateAsync(spec["title"]!.GetValue<string>());
            foreach (var step in spec["steps"]!.AsArray())
            {
                await builder.ApplyAsync(step!);
            }
            return builder;
        }
        // an update as the Content page and the homelab's nightly job run it: import what changed, then work out every character again
        async Task<JsonNode> UpdateAsync(string index)
        {
            var import = await admin.PostAsJsonAsync("/api/elements/import-aurora", new { Index = index, Replace = false, Update = true }, TestContext.CancellationToken);
            var report = await import.Content.ReadAsStringAsync(TestContext.CancellationToken);
            import.IsSuccessStatusCode.Should().BeTrue(report);
            var reprocess = await admin.PostAsync("/api/admin/reprocess-characters", null, TestContext.CancellationToken);
            var reprocessed = await reprocess.Content.ReadAsStringAsync(TestContext.CancellationToken);
            reprocess.IsSuccessStatusCode.Should().BeTrue(reprocessed);
            JsonNode.Parse(reprocessed)!["failed"]!.AsArray().Should().BeEmpty("every character can be worked out with the new content");
            return JsonNode.Parse(report)!;
        }
        static List<string> Reported(JsonNode report, string code) =>
            [.. report["diagnostics"]!.AsArray().Where(d => d!["code"]!.GetValue<string>() == code).Select(d => d!["elementId"]?.GetValue<string>() ?? d["file"]!.GetValue<string>()).Order(StringComparer.Ordinal)];
        static List<string> Problems(JsonNode report) =>
            [.. report["diagnostics"]!.AsArray().Where(d => d!["severity"]!.GetValue<string>() != "info").Select(d => d!["code"]!.GetValue<string>())];

        var earlierSpec = JsonNode.Parse(await File.ReadAllTextAsync(ReferenceFile("characters", "c01-fighter-2014.json"), TestContext.CancellationToken))!;
        var earlier = await BuildAsync(earlierSpec);
        var earlierFigures = (JsonObject)earlierSpec["expected"]!;
        (await CheckAsync(earlier, earlierFigures, "before the book")).Should().BeEmpty();

        // the book arrives: Aurora's file, then what 5etools has of it
        foreach (var file in new[] { "almanac.xml", "almanac.index" })
        {
            File.Copy(ReferenceFile("new-book", file), Path.Combine(host.Root, "content", file));
        }
        var fiveETools = Directory.CreateDirectory(Path.Combine(host.Root, "5etools")).FullName;
        foreach (var file in Directory.GetFiles(ReferenceFile("new-book", "5etools")))
        {
            File.Copy(file, Path.Combine(fiveETools, Path.GetFileName(file)));
        }
        var arrival = await UpdateAsync("almanac.index");
        arrival["elementsReplaced"]!.GetValue<int>().Should().Be(0, "nothing that was there changed");
        Reported(arrival, "mechanic-recognised").Should().Equal(["ID_NEW_MAGIC_BELT", "ID_NEW_MAGIC_BLADE"], "their effects are stated only in words");
        Reported(arrival, "mechanic-conflict").Should().Equal(["ID_NEW_MAGIC_BROOCH"], "its words say +2, its rule +1");
        Problems(arrival).Should().Equal(["mechanic-conflict"], "the one thing in the book that needs a look");

        // 5etools adds the ring Aurora's file lacks, and no second blade
        var other = await UpdateAsync("5etools");
        other["elementsImported"]!.GetValue<int>().Should().Be(1, "{0}", other);
        Problems(other).Should().BeEmpty();
        (await CatalogDifferencesAsync(api, Path.Combine("new-book", "catalog.json"), id => !id.StartsWith("ID_REF_", StringComparison.Ordinal))).Should().BeEmpty();

        // the Content page names what was read from words, and the contradiction; the condition and the oddity get no rule
        var health = JsonNode.Parse(await admin.GetStringAsync("/api/admin/content-health", TestContext.CancellationToken))!;
        health["recognised"]!.AsArray().Select(e => e!["auroraId"]!.GetValue<string>()).Should().BeEquivalentTo(["ID_NEW_MAGIC_BELT", "ID_NEW_MAGIC_BLADE"]);
        health["conflicts"]!.AsArray().Select(e => e!["auroraId"]!.GetValue<string>()).Should().Equal(["ID_NEW_MAGIC_BROOCH"]);

        // a character made from the book, and its figures with everything on, in armor, without the belt, a level later
        var spec = JsonNode.Parse(await File.ReadAllTextAsync(ReferenceFile("new-book", "character.json"), TestContext.CancellationToken))!;
        var sage = await BuildAsync(spec);
        var expected = (JsonObject)spec["expected"]!.DeepClone();
        var failures = await CheckAsync(sage, expected, "built");
        failures.AddRange(await CheckTracesAsync(sage, api, expected, "built"));
        (await SpellsAsync(sage)).Should().BeEquivalentTo(["Ref Sage: Ref Ember always", "other: Ref Glow known"], "the subclass's spell is prepared, the species' has its own use");
        foreach (var scenario in spec["scenarios"]!.AsArray())
        {
            foreach (var step in scenario!["steps"]!.AsArray())
            {
                await sage.ApplyAsync(step!);
            }
            expected = Merge(expected, (JsonObject)scenario["expected"]!);
            failures.AddRange(await CheckAsync(sage, expected, scenario["id"]!.GetValue<string>()));
            failures.AddRange(await CheckTracesAsync(sage, api, expected, scenario["id"]!.GetValue<string>()));
        }
        failures.Should().BeEmpty();
        (await SpellsAsync(sage)).Should().BeEquivalentTo(["Ref Sage: Ref Cinder always", "Ref Sage: Ref Ember always", "other: Ref Glow known"], "level 6 brings the subclass's second spell");

        async Task NothingElseChangedAsync(string stage)
        {
            (await CheckAsync(earlier, earlierFigures, $"{stage}, the earlier character")).Should().BeEmpty();
            (await CheckAsync(sage, expected, $"{stage}, the book's character")).Should().BeEmpty();
        }
        await NothingElseChangedAsync("with the book");

        // a corrected printing: the blade is +3, and the brooch's words now say what its rule does
        var printing = await File.ReadAllTextAsync(book, TestContext.CancellationToken);
        var corrected = printing
            .Replace("You gain a +2 bonus to attack and damage rolls made with this magic weapon.", "You gain a +3 bonus to attack and damage rolls made with this magic weapon.", StringComparison.Ordinal)
            .Replace("You gain a +2 bonus to AC while you wear this brooch.", "You gain a +1 bonus to AC while you wear this brooch.", StringComparison.Ordinal);
        await File.WriteAllTextAsync(book, corrected, TestContext.CancellationToken);
        var correction = await UpdateAsync("almanac.index");
        correction["elementsReplaced"]!.GetValue<int>().Should().Be(2, "the two entries that were corrected");
        Problems(correction).Should().BeEmpty("nothing contradicts itself any more");
        (await BladeAsync()).Should().Be(3);
        await NothingElseChangedAsync("after the correction");

        // the same book again: nothing to do
        var again = await UpdateAsync("almanac.index");
        (again["elementsReplaced"]!.GetValue<int>(), again["elementsImported"]!.GetValue<int>()).Should().Be((0, 0));

        // a download that broke off: said so, and nothing is lost
        await File.WriteAllTextAsync(book, corrected[..(corrected.Length / 2)], TestContext.CancellationToken);
        var broken = await UpdateAsync("almanac.index");
        Reported(broken, "unreadable-file").Should().Equal(["almanac.xml"]);
        (broken["elementsReplaced"]!.GetValue<int>(), broken["elementsImported"]!.GetValue<int>()).Should().Be((0, 0));
        (await BladeAsync()).Should().Be(3);
        await NothingElseChangedAsync("after the broken download");

        async Task<int?> BladeAsync() => JsonNode.Parse(await api.GetStringAsync("/api/elements/items", TestContext.CancellationToken))!["items"]!.AsArray()
            .Single(i => i!["name"]!.GetValue<string>() == "Ref Almanac Blade")!["magic"]!["enhancement"]?.GetValue<int>();

        static async Task<List<string>> SpellsAsync(ReferenceCharacterBuilder builder)
        {
            var facts = await builder.GetCharacterAsync("/spellcasting");
            return [.. facts["casters"]!.AsArray().SelectMany(c => c!["spells"]!.AsArray().Select(s => $"{c["name"]}: {s!["name"]} {s["kind"]}"))
                .Concat(facts["otherSpells"]!.AsArray().Select(s => $"other: {s!["name"]} {s["kind"]}"))];
        }
    }
}
