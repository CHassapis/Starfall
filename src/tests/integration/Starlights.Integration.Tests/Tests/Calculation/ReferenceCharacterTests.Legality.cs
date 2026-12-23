using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using AwesomeAssertions;

namespace Starlights.Integration.Tests.Calculation;

/// <summary>
/// What a character may take, through the API: what it meets, what it does not, and what only the DM can tell; whose level
/// a class's option counts; what the current pick itself gave; both classes' scores for multiclassing; and the DM's
/// exceptions, which are on record. The content is the tests' own.
/// </summary>
public sealed partial class ReferenceCharacterTests
{
    [TestMethod]
    [Timeout(600_000, CooperativeCancellation = true)]
    public async Task WhatOnlyTheDmCanTell_IsAskedFor_AndTheAnswerIsKeptWithThePick()
    {
        await using var host = await StartAsync();
        var table = await TableAsync(host, """
            <element name="Gate Walker" type="Class" source="Table Test" id="ID_TABLE_CLASS_GATE">
              <setters><set name="hd">d8</set></setters>
              <rules><select type="Feat" name="Gate Feat" supports="Table Gate Feat" /></rules>
            </element>
            <element name="Plain" type="Feat" source="Table Test" id="ID_TABLE_PLAIN"><supports>Table Gate Feat</supports></element>
            <element name="Planar" type="Feat" source="Table Test" id="ID_TABLE_PLANAR">
              <supports>Table Gate Feat</supports><prerequisite>Planescape Campaign</prerequisite>
              <rules><select type="Feat" name="Planar Gift" supports="Table Planar Gift" /></rules>
            </element>
            <element name="Far Planar" type="Feat" source="Table Test" id="ID_TABLE_FAR_PLANAR">
              <supports>Table Gate Feat</supports><prerequisite>Level 8+, Planescape Campaign</prerequisite><requirements>[character:8]</requirements>
            </element>
            <element name="Gift of Doors" type="Feat" source="Table Test" id="ID_TABLE_GIFT"><supports>Table Planar Gift</supports></element>
            """);
        await table.PickAsync("Class", "Gate Walker");

        // the list tells the three apart; the DM's word would not make up for the missing levels
        var choice = await table.ChoiceAsync("Gate Feat");
        (await table.OptionAsync(choice, "Plain")).Should().Match<JsonNode>(o => o["eligible"]!.GetValue<bool>() && o["askDm"] == null);
        (await table.OptionAsync(choice, "Planar")).Should().Match<JsonNode>(o => !o["eligible"]!.GetValue<bool>() && o["askDm"]!.GetValue<string>() == "Planescape Campaign");
        (await table.OptionAsync(choice, "Far Planar")).Should().Match<JsonNode>(o => !o["eligible"]!.GetValue<bool>() && o["askDm"] == null);

        // not taken as met: refused, and the choice stays open
        (await table.RefusedAsync(choice, "Planar")).Should().Contain("Planescape Campaign").And.Contain("when your DM agrees");
        (await table.RefusedAsync(choice, "Far Planar")).Should().Contain("Level 8+");
        (await table.ChoiceAsync("Gate Feat"))["selected"].Should().BeNull();

        // a character from an Aurora file has it already, nobody asked: said, and nothing taken away
        await table.TakeAsync(choice, "Planar", allowIneligible: true);
        await table.PickAsync("Planar Gift", "Gift of Doors");
        var replayed = (await table.ChoiceAsync("Gate Feat"))["selected"]!;
        replayed["askDm"]!.GetValue<string>().Should().Be("Ask your DM: Starfall cannot check what it needs (Planescape Campaign).");
        (replayed["warning"], replayed["allowed"], replayed["allowedAt"]).Should().Be(((JsonNode?)null, (JsonNode?)null, (JsonNode?)null));

        // the DM agrees to the pick as it is: only that is written down, and what was chosen under it stays
        var before = await table.RegistrationOfAsync("Planar");
        await table.TakeAsync(choice, "Planar", dmAgreed: true);
        (await table.RegistrationOfAsync("Planar")).Should().Be(before);
        (await table.ChoiceAsync("Planar Gift"))["selected"]!["name"]!.GetValue<string>().Should().Be("Gift of Doors");
        async Task<string> AllowedAsync(string when)
        {
            var pick = (await table.ChoiceAsync("Gate Feat"))["selected"]!;
            (pick["warning"], pick["askDm"]).Should().Be(((JsonNode?)null, (JsonNode?)null), when);
            pick["allowed"]!.GetValue<string>().Should().Be("Your DM allowed it: it needs Planescape Campaign.", when);
            return pick["allowedAt"]!.GetValue<string>();
        }
        var allowedAt = await AllowedAsync("agreed");

        // it is part of the character: worked out again, changed and discarded in the builder, moved to another server
        (await CheckSettledAsync(host, table.Builder, "agreed")).Should().BeEmpty();
        (await AllowedAsync("worked out again")).Should().Be(allowedAt);
        (await table.PostAsync("/builder/session")).EnsureSuccessStatusCode();
        await table.TakeAsync(choice, "Plain");
        var plain = (await table.ChoiceAsync("Gate Feat"))["selected"]!;
        plain["name"]!.GetValue<string>().Should().Be("Plain");
        (plain["warning"], plain["askDm"], plain["allowed"], plain["allowedAt"]).Should().Be(((JsonNode?)null, (JsonNode?)null, (JsonNode?)null, (JsonNode?)null));
        (await table.RefusedAsync(choice, "Planar")).Should().Contain("Planescape Campaign", "the answer was for the pick that was given up");
        (await table.PostAsync("/builder/session/discard")).EnsureSuccessStatusCode();
        await table.Builder.SettleAsync();
        (await AllowedAsync("discarded")).Should().Be(allowedAt);
        await table.Builder.ApplyAsync(JsonNode.Parse("""{ "exportImport": true }""")!);
        (await AllowedAsync("moved")).Should().Be(allowedAt);

        // and a plain exception to what is not met is marked the same way
        await table.TakeAsync(await table.ChoiceAsync("Gate Feat"), "Far Planar", dmAgreed: true);
        (await table.ChoiceAsync("Gate Feat"))["selected"]!["allowed"]!.GetValue<string>().Should().Be("Your DM allowed it: it needs Level 8+, Planescape Campaign.");
    }

    [TestMethod]
    [Timeout(600_000, CooperativeCancellation = true)]
    public async Task ALevelAnOptionAsksFor_IsTheLevelInItsClass_AndTheCurrentPickCountsForNothing()
    {
        await using var host = await StartAsync();
        var table = await TableAsync(host, """
            <element name="Rune Smith" type="Class" source="Table Test" id="ID_TABLE_CLASS_SMITH">
              <setters><set name="hd">d8</set></setters>
              <rules>
                <select type="Class Feature" name="Rune" supports="Table Rune" />
                <select type="Feat" name="Smith Feat" supports="Table Level Feat" />
                <select type="Feat" name="Strength Feat" supports="Table Strength Feat" />
              </rules>
              <multiclass id="ID_TABLE_MULTICLASS_SMITH"><rules><select type="Class Feature" name="Rune" supports="Table Rune" /></rules></multiclass>
            </element>
            <element name="Fog Reader" type="Class" source="Table Test" id="ID_TABLE_CLASS_FOG">
              <setters><set name="hd">d8</set></setters>
              <multiclass id="ID_TABLE_MULTICLASS_FOG"></multiclass>
            </element>
            <element name="Small Rune" type="Class Feature" source="Table Test" id="ID_TABLE_RUNE_SMALL"><supports>Table Rune</supports></element>
            <element name="Great Rune" type="Class Feature" source="Table Test" id="ID_TABLE_RUNE_GREAT">
              <supports>Table Rune</supports><prerequisite>3rd level</prerequisite><requirements>[level:3]</requirements>
            </element>
            <element name="Veteran" type="Feat" source="Table Test" id="ID_TABLE_VETERAN">
              <supports>Table Level Feat</supports><prerequisite>3rd level</prerequisite><requirements>[level:3]</requirements>
            </element>
            <element name="Brawn" type="Feat" source="Table Test" id="ID_TABLE_BRAWN"><supports>Table Strength Feat</supports><rules><stat name="strength" value="1" /></rules></element>
            <element name="Mighty" type="Feat" source="Table Test" id="ID_TABLE_MIGHTY">
              <supports>Table Strength Feat</supports><prerequisite>Strength 13</prerequisite><requirements>[str:13]</requirements>
            </element>
            """);
        await table.AbilitiesAsync(strength: 12, dexterity: 10);
        await table.PickAsync("Class", "Rune Smith");
        await table.Builder.ApplyAsync(JsonNode.Parse("""{ "multiclass": "Fog Reader" }""")!);
        await table.Builder.ApplyAsync(JsonNode.Parse("""{ "level": "Fog Reader", "to": 2 }""")!);

        // character level 3, Rune Smith level 1: a feat asks for the first, the class's rune for the second
        async Task<bool> EligibleAsync(string choice, string option) => (await table.OptionAsync(await table.ChoiceAsync(choice), option))["eligible"]!.GetValue<bool>();
        (await EligibleAsync("Smith Feat", "Veteran")).Should().BeTrue();
        (await EligibleAsync("Rune", "Great Rune")).Should().BeFalse();
        (await table.RefusedAsync(await table.ChoiceAsync("Rune"), "Great Rune")).Should().Contain("3rd level");
        await table.Builder.ApplyAsync(JsonNode.Parse("""{ "level": "Rune Smith", "to": 3 }""")!);
        (await EligibleAsync("Rune", "Great Rune")).Should().BeTrue();
        await table.TakeAsync(await table.ChoiceAsync("Rune"), "Great Rune");
        await table.Builder.ApplyAsync(JsonNode.Parse("""{ "level": "Rune Smith", "to": 2 }""")!);
        (await table.ChoiceAsync("Rune"))["selected"]!["warning"]!.GetValue<string>().Should().Be("Not legal now: it needs 3rd level.", "kept, and said");

        // Strength 13 with the feat that raises it: giving that feat up for the other one takes the 13 away again
        await table.TakeAsync(await table.ChoiceAsync("Strength Feat"), "Brawn");
        (await EligibleAsync("Strength Feat", "Mighty")).Should().BeFalse();
        (await table.RefusedAsync(await table.ChoiceAsync("Strength Feat"), "Mighty")).Should().Contain("Strength 13");
        await table.AbilitiesAsync(strength: 13, dexterity: 10);
        (await EligibleAsync("Strength Feat", "Mighty")).Should().BeTrue();
    }

    [TestMethod]
    [Timeout(600_000, CooperativeCancellation = true)]
    public async Task AnotherClass_AsksForItsOwnScores_AndForThoseOfTheClassesTheCharacterHas()
    {
        await using var host = await StartAsync();
        var table = await TableAsync(host, """
            <element name="Bruiser" type="Class" source="Table Test" id="ID_TABLE_CLASS_BRUISER">
              <setters><set name="hd">d10</set></setters>
              <multiclass id="ID_TABLE_MULTICLASS_BRUISER"><prerequisite>Strength 13</prerequisite><requirements>[str:13]</requirements></multiclass>
            </element>
            <element name="Sneak" type="Class" source="Table Test" id="ID_TABLE_CLASS_SNEAK">
              <setters><set name="hd">d8</set></setters>
              <multiclass id="ID_TABLE_MULTICLASS_SNEAK"><prerequisite>Dexterity 13</prerequisite><requirements>[dex:13]</requirements></multiclass>
            </element>
            <element name="Guild Mage" type="Class" source="Table Test" id="ID_TABLE_CLASS_GUILD">
              <setters><set name="hd">d6</set></setters>
              <multiclass id="ID_TABLE_MULTICLASS_GUILD"><prerequisite>The guild's blessing</prerequisite></multiclass>
            </element>
            """);
        await table.AbilitiesAsync(strength: 12, dexterity: 14);
        await table.PickAsync("Class", "Bruiser");

        async Task<JsonNode> OptionAsync(string name) => (await table.GetAsync("/multiclass"))["options"]!.AsArray().Single(o => o!["name"]!.GetValue<string>() == name)!;
        async Task<JsonNode> TakenAsync(string name) => (await table.GetAsync("/multiclass"))["taken"]!.AsArray().Single(o => o!["name"]!.GetValue<string>() == $"{name} (multiclass)")!;
        async Task<HttpResponseMessage> AddAsync(string name, bool dmAgreed = false) =>
            await table.PostAsync("/multiclass", new { ElementId = await table.Builder.ElementIdAsync($"ID_TABLE_MULTICLASS_{name.Split(' ')[0].ToUpperInvariant()}"), DmAgreed = dmAgreed });
        static (bool Eligible, string? Needs, string? AskDm) Read(JsonNode o) => (o["eligible"]!.GetValue<bool>(), o["prerequisite"]?.GetValue<string>(), o["askDm"]?.GetValue<string>());

        // Dexterity 14 is enough for the Sneak, and Strength 12 not enough to leave the Bruiser's class
        Read(await OptionAsync("Sneak")).Should().Be((false, "Dexterity 13, and Strength 13 for its Bruiser levels", null));
        Read(await OptionAsync("Guild Mage")).Should().Be((false, "The guild's blessing, and Strength 13 for its Bruiser levels", null), "no blessing makes up for the score");
        var refused = await AddAsync("Sneak");
        refused.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await refused.Content.ReadAsStringAsync(TestContext.CancellationToken)).Should().Contain("Strength 13 for its Bruiser levels");

        await table.AbilitiesAsync(strength: 13, dexterity: 14);
        Read(await OptionAsync("Sneak")).Should().Be((true, "Dexterity 13", null));
        Read(await OptionAsync("Guild Mage")).Should().Be((false, "The guild's blessing", "The guild's blessing"));
        var asked = await AddAsync("Guild Mage");
        asked.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await asked.Content.ReadAsStringAsync(TestContext.CancellationToken)).Should().Contain("when your DM agrees");
        (await AddAsync("Guild Mage", dmAgreed: true)).StatusCode.Should().Be(HttpStatusCode.OK);
        (await AddAsync("Sneak")).StatusCode.Should().Be(HttpStatusCode.OK, "the guild's blessing was given once");
        await table.Builder.SettleAsync();
        (await TakenAsync("Guild Mage"))["allowed"]!.GetValue<string>().Should().Be("Your DM allowed it: it needs The guild's blessing.");
        var sneak = await TakenAsync("Sneak");
        (sneak["warning"], sneak["askDm"], sneak["allowed"], sneak["allowedAt"]).Should().Be(((JsonNode?)null, (JsonNode?)null, (JsonNode?)null, (JsonNode?)null));

        // the score falls: the class stays and is marked, until the DM agrees; its entry stays the same one
        await table.AbilitiesAsync(strength: 10, dexterity: 14);
        sneak = await TakenAsync("Sneak");
        sneak["warning"]!.GetValue<string>().Should().Be("Not legal now: it needs Dexterity 13, and Strength 13 for its Bruiser levels.");
        (await AddAsync("Sneak", dmAgreed: true)).StatusCode.Should().Be(HttpStatusCode.OK);
        var allowed = await TakenAsync("Sneak");
        allowed["extraId"]!.GetValue<string>().Should().Be(sneak["extraId"]!.GetValue<string>());
        (allowed["warning"], allowed["allowedAt"] is null).Should().Be(((JsonNode?)null, false));
        (await table.GetAsync("/classes"))["classes"]!.AsArray().Select(c => c!["name"]!.GetValue<string>()).Should().BeEquivalentTo("Bruiser", "Guild Mage", "Sneak");
    }

    /// <summary>A character with content of the test's own, driven as the builder page does it.</summary>
    private async Task<Table> TableAsync(ReferenceHost host, string elements)
    {
        var homebrew = Directory.CreateDirectory(Path.Combine(host.Root, "homebrew")).FullName;
        await File.WriteAllTextAsync(Path.Combine(homebrew, "table.xml"), $"<elements>{elements}</elements>", TestContext.CancellationToken);
        using var admin = host.Integration.CreateAdminClient();
        var import = await admin.PostAsJsonAsync("/api/elements/import-aurora", new { Index = "homebrew", Replace = false, Update = false }, TestContext.CancellationToken);
        import.IsSuccessStatusCode.Should().BeTrue(await import.Content.ReadAsStringAsync(TestContext.CancellationToken));

        var api = host.Integration.CreateClient();
        var table = new Table(api, new ReferenceCharacterBuilder(host.Integration, api), TestContext.CancellationToken);
        await table.Builder.CreateAsync("Table");
        return table;
    }

    private sealed class Table(HttpClient api, ReferenceCharacterBuilder builder, CancellationToken ct)
    {
        public ReferenceCharacterBuilder Builder => builder;

        public Task<JsonNode> GetAsync(string path) => builder.GetCharacterAsync(path);

        public Task<HttpResponseMessage> PostAsync(string path, object? body = null) => api.PostAsJsonAsync($"/api/characters/{builder.CharacterId}{path}", body ?? new { }, ct);

        public Task AbilitiesAsync(int strength, int dexterity) => builder.ApplyAsync(JsonNode.Parse(
            $$"""{ "abilities": { "Strength": {{strength}}, "Dexterity": {{dexterity}}, "Constitution": 10, "Intelligence": 10, "Wisdom": 10, "Charisma": 10 } }""")!);

        public Task PickAsync(string choice, string option) => builder.ApplyAsync(new JsonObject { ["pick"] = choice, ["option"] = option });

        public async Task<JsonNode> ChoiceAsync(string name) =>
            (await GetAsync("/builder/choices"))["choices"]!.AsArray().Single(c => c!["name"]!.GetValue<string>() == name)!;

        public async Task<JsonNode> OptionAsync(JsonNode choice, string name) =>
            (await GetAsync($"/builder/selection-rules/{choice["ruleId"]}/options"))["options"]!.AsArray().Single(o => o!["name"]!.GetValue<string>() == name)!;

        private async Task<(HttpStatusCode Status, string Body)> RegisterAsync(JsonNode choice, string option, bool dmAgreed, bool allowIneligible)
        {
            var response = await PostAsync($"/builder/selection-rules/{choice["ruleId"]}/register", new
            {
                ParentRegistration = choice["registrationId"]!.GetValue<Guid>(),
                ElementId = (await OptionAsync(choice, option))["elementId"]!.GetValue<Guid>(),
                DmAgreed = dmAgreed,
                AllowIneligible = allowIneligible,
            });
            return (response.StatusCode, await response.Content.ReadAsStringAsync(ct));
        }

        public async Task TakeAsync(JsonNode choice, string option, bool dmAgreed = false, bool allowIneligible = false)
        {
            var (status, body) = await RegisterAsync(choice, option, dmAgreed, allowIneligible);
            status.Should().Be(HttpStatusCode.OK, "{0} is taken: {1}", option, body);
            await builder.SettleAsync();
        }

        public async Task<string> RefusedAsync(JsonNode choice, string option)
        {
            var (status, body) = await RegisterAsync(choice, option, dmAgreed: false, allowIneligible: false);
            status.Should().Be(HttpStatusCode.BadRequest, "{0} is refused", option);
            return body.Replace("\\u0027", "'", StringComparison.Ordinal);
        }

        /// <summary>The registration of the character's element of that name.</summary>
        public async Task<Guid> RegistrationOfAsync(string name) =>
            Flatten((await GetAsync("/registrations"))["registrations"]!.AsArray()).Single(r => r["name"]!.GetValue<string>() == name)["registrationId"]!.GetValue<Guid>();
    }
}
