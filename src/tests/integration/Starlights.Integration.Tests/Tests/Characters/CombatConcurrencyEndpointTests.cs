using System.Net;
using System.Net.Http.Json;
using AwesomeAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Starlights.Integration.Drivers.CharacterCreation;
using Starlights.Integration.Extensions;
using Starlights.Modules.Characters.Data.EntityFramework;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Endpoints.Characters.CreateCharacter;
using Starlights.Modules.Characters.Endpoints.Campaigns;
using Starlights.Modules.Elements.Data.EntityFramework;

namespace Starlights.Integration.Tests.Characters;

/// <summary>
/// Concurrency of the fight state and of a running encounter (Phase 2 mission 01a): a character's state carries a
/// revision every write moves on, so a save made from an older one (another tab, a save overtaken by another) is
/// refused with 409 and the current state; a save that names no revision (an API client from before) is checked as
/// before. Saves racing from one revision: one wins. A party member's potion with a request id heals once however
/// often it is sent. A DM's fight saves racing from one revision: one wins (the row is held while it is checked).
/// Synthetic characters and campaigns only.
/// </summary>
/// <remarks>On SQL Server (<c>STARFALL_TEST_SQLSERVER</c>), as <see cref="CombatResourcesEndpointTests"/>: row locks.</remarks>
[TestClass]
[TestCategory("SqlServer")]
public sealed class CombatConcurrencyEndpointTests : IntegrationTestBase
{
    private const string PlayerTokenHeader = "X-Player-Token";

    private IntegrationHost _integration = default!;
    private string _connection = default!;
    private string _root = default!;

    [TestInitialize]
    public async Task Initialize()
    {
        var server = Environment.GetEnvironmentVariable("STARFALL_TEST_SQLSERVER");
        if (string.IsNullOrWhiteSpace(server))
        {
            if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable("STARFALL_REQUIRE_SQLSERVER")))
            {
                Assert.Fail("STARFALL_REQUIRE_SQLSERVER is set but STARFALL_TEST_SQLSERVER is not");
            }
            Assert.Inconclusive("STARFALL_TEST_SQLSERVER is not set to a disposable SQL Server");
        }
        _connection = new SqlConnectionStringBuilder(server) { InitialCatalog = $"starfall_rev_{Guid.NewGuid():N}"[..28] }.ConnectionString;
        await using (var elements = new ElementsContext(new DbContextOptionsBuilder<ElementsContext>().UseSqlServer(_connection).Options))
        {
            await elements.Database.MigrateAsync();
        }
        await using (var characters = new CharactersContext(new DbContextOptionsBuilder<CharactersContext>().UseSqlServer(_connection).Options))
        {
            await characters.Database.MigrateAsync();
        }

        _root = Directory.CreateTempSubdirectory("starfall-revision").FullName;
        var content = Directory.CreateDirectory(Path.Combine(_root, "content")).FullName;
        _integration = IntegrationHost.CreateDefaultBuilder(this)
            .ConfigureOptions(o =>
            {
                o.TestTimeout = TimeSpan.FromMinutes(2);
                o.Settings["Integration:SqlServer"] = _connection;
                o.Settings["Aurora:ContentPath"] = content;
                o.Settings["Aurora:HomebrewPath"] = Path.Combine(_root, "homebrew");
                o.Settings["Aurora:PullRequestsPath"] = Path.Combine(_root, "no-pull-requests");
                o.Settings["FiveETools:Path"] = Path.Combine(_root, "no-5etools");
            })
            .Build();
        await _integration.InitializeElements();
    }

    [TestCleanup]
    public async Task Cleanup()
    {
        _integration?.Dispose();
        if (_connection is not null)
        {
            // as HomebrewSqlServerTests: not EnsureDeleted, which clears every connection pool
            var database = new SqlConnectionStringBuilder(_connection);
            SqlConnection.ClearPool(new SqlConnection(_connection));
            await using var master = new SqlConnection(new SqlConnectionStringBuilder(_connection) { InitialCatalog = "master" }.ConnectionString);
            await master.OpenAsync();
            await using var drop = new SqlCommand($"ALTER DATABASE [{database.InitialCatalog}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{database.InitialCatalog}];", master);
            await drop.ExecuteNonQueryAsync();
        }
        if (_root is not null)
        {
            Directory.Delete(_root, recursive: true);
        }
    }

    [TestMethod]
    [Timeout(120_000, CooperativeCancellation = true)]
    public async Task SaveFromAnOlderRevision_IsRefusedWithTheCurrentState()
    {
        var characterId = await _integration.GetDriver<CharacterCreationDriver>().CreateCharacterAsync();
        using var client = _integration.CreateClient();
        var url = $"/api/characters/{characterId}/combat";

        var first = await client.PutAsJsonAsync(url, new CharacterCombat { Revision = 0, Damage = 3 }, _integration.CancellationToken);
        first.StatusCode.Should().Be(HttpStatusCode.OK, await first.Content.ReadAsStringAsync(_integration.CancellationToken));
        (await first.Content.ReadFromJsonAsync<CharacterCombat>(_integration.CancellationToken))!.Revision.Should().Be(1);

        // another tab, still on revision 0
        var stale = await client.PutAsJsonAsync(url, new CharacterCombat { Revision = 0, Damage = 9 }, _integration.CancellationToken);
        stale.StatusCode.Should().Be(HttpStatusCode.Conflict);
        var current = (await stale.Content.ReadFromJsonAsync<CharacterCombat>(_integration.CancellationToken))!;
        current.Damage.Should().Be(3, "the refused save changed nothing");
        current.Revision.Should().Be(1);

        // made again on what is there
        var again = await client.PutAsJsonAsync(url, current with { Damage = 12 }, _integration.CancellationToken);
        again.StatusCode.Should().Be(HttpStatusCode.OK);
        (await again.Content.ReadFromJsonAsync<CharacterCombat>(_integration.CancellationToken))!.Revision.Should().Be(2);

        // an API client that sends no revision is checked as before (Received), and still moves it on
        (await client.PutAsJsonAsync(url, new { version = 1, damage = 1 }, _integration.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.OK);
        var read = (await client.GetFromJsonAsync<CharacterCombat>(url, _integration.CancellationToken))!;
        read.Damage.Should().Be(1);
        read.Revision.Should().Be(3);
        // a revision sent in a save is never taken as the new one
        (await client.PutAsJsonAsync(url, read with { Revision = 3, Received = 0 }, _integration.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.OK);
        (await client.GetFromJsonAsync<CharacterCombat>(url, _integration.CancellationToken))!.Revision.Should().Be(4);
    }

    [TestMethod]
    [Timeout(120_000, CooperativeCancellation = true)]
    public async Task SavesRacingFromOneRevision_OneWins()
    {
        var characterId = await _integration.GetDriver<CharacterCreationDriver>().CreateCharacterAsync();
        var url = $"/api/characters/{characterId}/combat";
        var clients = Enumerable.Range(0, 8).Select(_ => _integration.CreateClient()).ToList();
        try
        {
            var answers = await Task.WhenAll(clients.Select((c, i) => c.PutAsJsonAsync(url, new CharacterCombat { Revision = 0, Damage = i + 1 }, _integration.CancellationToken)));
            answers.Count(a => a.StatusCode == HttpStatusCode.OK).Should().Be(1);
            answers.Count(a => a.StatusCode == HttpStatusCode.Conflict).Should().Be(7);
            var read = (await clients[0].GetFromJsonAsync<CharacterCombat>(url, _integration.CancellationToken))!;
            read.Revision.Should().Be(1);
        }
        finally
        {
            clients.ForEach(c => c.Dispose());
        }
    }

    [TestMethod]
    [Timeout(120_000, CooperativeCancellation = true)]
    public async Task PotionWithARequestId_HealsOnce_AndMovesTheRevisionOn()
    {
        var driver = _integration.GetDriver<CharacterCreationDriver>();
        var giver = await driver.CreateCharacterAsync();
        var target = await driver.CreateCharacterAsync();
        using var client = _integration.CreateClient();
        var campaign = await CreateCampaignAsync(client, [giver, target]);
        var url = $"/api/characters/{target}/combat";
        (await client.PutAsJsonAsync(url, new CharacterCombat { Revision = 0, Damage = 20 }, _integration.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.OK);

        var request = new ItemEffectRequest(giver, target, "heal", 5, "0123456789abcdef0123456789abcdef");
        for (var i = 0; i < 3; i++)
        {
            var given = await client.PostAsJsonAsync($"/api/campaigns/{campaign.Id}/item-effect", request, _integration.CancellationToken);
            given.StatusCode.Should().Be(HttpStatusCode.OK, await given.Content.ReadAsStringAsync(_integration.CancellationToken));
        }
        var read = (await client.GetFromJsonAsync<CharacterCombat>(url, _integration.CancellationToken))!;
        read.Damage.Should().Be(15, "sent three times, healed once");
        read.Revision.Should().Be(2);
        read.Received.Should().Be(1);

        // the target's open tab, still on revision 1, is refused and reloads
        (await client.PutAsJsonAsync(url, new CharacterCombat { Revision = 1, Received = 0, Damage = 20 }, _integration.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.Conflict);
        // a bad request id is refused
        (await client.PostAsJsonAsync($"/api/campaigns/{campaign.Id}/item-effect", request with { RequestId = "not ok!" }, _integration.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [TestMethod]
    [Timeout(120_000, CooperativeCancellation = true)]
    public async Task FightSavesRacingFromOneRevision_OneWins()
    {
        using var client = _integration.CreateClient();
        var campaign = await CreateCampaignAsync(client, []);
        client.DefaultRequestHeaders.Add(PlayerTokenHeader, campaign.DmToken);
        var entry = await client.PostAsJsonAsync($"/api/campaigns/{campaign.Id}/entries",
            new SaveEntryRequest("encounter", "Test fight", null, null, false, null, null, null, null, 0), _integration.CancellationToken);
        entry.StatusCode.Should().Be(HttpStatusCode.OK, await entry.Content.ReadAsStringAsync(_integration.CancellationToken));
        var entryId = (await entry.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>(_integration.CancellationToken)).GetProperty("id").GetGuid();
        var url = $"/api/campaigns/{campaign.Id}/entries/{entryId}/fight";

        var clients = Enumerable.Range(0, 8).Select(_ =>
        {
            var c = _integration.CreateClient();
            c.DefaultRequestHeaders.Add(PlayerTokenHeader, campaign.DmToken);
            return c;
        }).ToList();
        try
        {
            var answers = await Task.WhenAll(clients.Select((c, i) => c.PutAsJsonAsync(url, new
            {
                fight = new { round = i + 1, combatants = new[] { new { id = $"m{i}", kind = "monster", name = $"Test creature {i}", conditions = Array.Empty<object>() } } },
                revision = 0,
            }, _integration.CancellationToken)));
            answers.Count(a => a.StatusCode == HttpStatusCode.OK).Should().Be(1);
            answers.Count(a => a.StatusCode == HttpStatusCode.Conflict).Should().Be(7);
            var read = await client.GetFromJsonAsync<System.Text.Json.JsonElement>(url, _integration.CancellationToken);
            read.GetProperty("fight").GetProperty("revision").GetInt32().Should().Be(1);
            read.GetProperty("fight").GetProperty("combatants").GetArrayLength().Should().Be(1);
        }
        finally
        {
            clients.ForEach(c => c.Dispose());
        }
    }

    [TestMethod]
    [Timeout(120_000, CooperativeCancellation = true)]
    public async Task DmDamage_ToSeveralPartyMembers_AllOrNothing_Once()
    {
        var driver = _integration.GetDriver<CharacterCreationDriver>();
        var a = await driver.CreateCharacterAsync();
        var b = await driver.CreateCharacterAsync();
        using var client = _integration.CreateClient();
        var campaign = await CreateCampaignAsync(client, [a, b]);
        // a's simulator worked out its maximum; b's never opened
        (await client.PutAsJsonAsync($"/api/characters/{a}/combat", new CharacterCombat { Revision = 0, MaxHitPoints = 20, TemporaryHitPoints = 3, Concentration = "Bless" }, _integration.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.OK);
        var url = $"/api/campaigns/{campaign.Id}/party-effect";
        object Hit(Guid id, int amount) => new { characterId = id, kind = "damage", amount };

        // players can't
        (await client.PostAsJsonAsync(url, new { requestId = "r0", targets = new[] { Hit(a, 5) } }, _integration.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        client.DefaultRequestHeaders.Add(PlayerTokenHeader, campaign.DmToken);

        // b's maximum is unknown: refused, and a is not changed either
        var refused = await client.PostAsJsonAsync(url, new { requestId = "r1", targets = new[] { Hit(a, 5), Hit(b, 5) } }, _integration.CancellationToken);
        refused.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await refused.Content.ReadAsStringAsync(_integration.CancellationToken)).Should().Contain("isn't known");
        (await client.GetFromJsonAsync<CharacterCombat>($"/api/characters/{a}/combat", _integration.CancellationToken))!.Damage.Should().Be(0);

        // damage to a: temporary hit points first, the concentration save's DC; sent twice, applied once
        var request = new { requestId = "r2", targets = new object[] { Hit(a, 8), new { characterId = a, kind = "condition", condition = "Prone", on = true } } };
        for (var i = 0; i < 2; i++)
        {
            var hit = await client.PostAsJsonAsync(url, request, _integration.CancellationToken);
            hit.StatusCode.Should().Be(HttpStatusCode.OK, await hit.Content.ReadAsStringAsync(_integration.CancellationToken));
            var result = (await hit.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>(_integration.CancellationToken)).GetProperty("results")[0];
            result.GetProperty("hitPoints").GetInt32().Should().Be(15);
            result.GetProperty("repeated").GetBoolean().Should().Be(i == 1);
            if (i == 0)
            {
                result.GetProperty("damage").GetProperty("absorbed").GetInt32().Should().Be(3);
                result.GetProperty("damage").GetProperty("concentrationDc").GetInt32().Should().Be(10);
            }
        }
        var state = (await client.GetFromJsonAsync<CharacterCombat>($"/api/characters/{a}/combat", _integration.CancellationToken))!;
        state.Damage.Should().Be(5);
        state.TemporaryHitPoints.Should().Be(0);
        state.Conditions.Should().Equal("Prone");
        state.Revision.Should().Be(2);
        state.PendingSaves.Should().ContainSingle().Which.Should().Be(new PendingSave(10, "Bless"), "the player makes the concentration save");
        // the player's app saves without knowing pending saves (an older app): they stay
        (await client.PutAsJsonAsync($"/api/characters/{a}/combat", state with { PendingSaves = null }, _integration.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.OK);
        state = (await client.GetFromJsonAsync<CharacterCombat>($"/api/characters/{a}/combat", _integration.CancellationToken))!;
        state.PendingSaves.Should().ContainSingle();

        // down to 0: unconscious, concentration ends
        var down = await client.PostAsJsonAsync(url, new { requestId = "r3", targets = new[] { Hit(a, 15) } }, _integration.CancellationToken);
        var outcome = (await down.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>(_integration.CancellationToken)).GetProperty("results")[0].GetProperty("damage");
        outcome.GetProperty("dropped").GetBoolean().Should().BeTrue();
        outcome.GetProperty("concentrationEnded").GetString().Should().Be("Bless");
        state = (await client.GetFromJsonAsync<CharacterCombat>($"/api/characters/{a}/combat", _integration.CancellationToken))!;
        state.Conditions.Should().Contain("Unconscious");
        state.Concentration.Should().BeNull();
        state.PendingSaves.Should().BeEmpty("the saves lapse with the concentration");

        // undo from the history: put back while nothing changed since, refused after the player's own save
        (await client.PutAsJsonAsync($"/api/characters/{b}/combat", new CharacterCombat { Revision = 0, MaxHitPoints = 30 }, _integration.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.OK);
        var hitB = (await (await client.PostAsJsonAsync(url, new { requestId = "r4", targets = new[] { Hit(b, 10) } }, _integration.CancellationToken))
            .Content.ReadFromJsonAsync<System.Text.Json.JsonElement>(_integration.CancellationToken)).GetProperty("results")[0];
        var undoUrl = $"/api/campaigns/{campaign.Id}/party-effect/undo";
        var undo = await client.PostAsJsonAsync(undoUrl, new { requestId = "u1", characterId = b, revision = hitB.GetProperty("revision").GetInt32(), before = hitB.GetProperty("before") }, _integration.CancellationToken);
        undo.StatusCode.Should().Be(HttpStatusCode.OK, await undo.Content.ReadAsStringAsync(_integration.CancellationToken));
        (await client.GetFromJsonAsync<CharacterCombat>($"/api/characters/{b}/combat", _integration.CancellationToken))!.Damage.Should().Be(0);
        var hitAgain = (await (await client.PostAsJsonAsync(url, new { requestId = "r5", targets = new[] { Hit(b, 7) } }, _integration.CancellationToken))
            .Content.ReadFromJsonAsync<System.Text.Json.JsonElement>(_integration.CancellationToken)).GetProperty("results")[0];
        var current = (await client.GetFromJsonAsync<CharacterCombat>($"/api/characters/{b}/combat", _integration.CancellationToken))!;
        (await client.PutAsJsonAsync($"/api/characters/{b}/combat", current with { HeroicInspiration = true }, _integration.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.OK);
        var late = await client.PostAsJsonAsync(undoUrl, new { requestId = "u2", characterId = b, revision = hitAgain.GetProperty("revision").GetInt32(), before = hitAgain.GetProperty("before") }, _integration.CancellationToken);
        late.StatusCode.Should().Be(HttpStatusCode.Conflict, "the player changed the character since");
        (await client.GetFromJsonAsync<CharacterCombat>($"/api/characters/{b}/combat", _integration.CancellationToken))!.Damage.Should().Be(7);

        // the DM sees the party's defenses
        var defenses = await client.GetFromJsonAsync<System.Text.Json.JsonElement>($"/api/campaigns/{campaign.Id}/party-defenses", _integration.CancellationToken);
        defenses.GetProperty("party").GetArrayLength().Should().Be(2);
    }

    private async Task<CampaignModel> CreateCampaignAsync(HttpClient client, List<Guid> party)
    {
        var created = await client.PostAsJsonAsync("/api/campaigns", new SaveCampaignRequest("Test campaign", "", null, party, DmPassword: "synthetic-dm-pass"), _integration.CancellationToken);
        created.StatusCode.Should().Be(HttpStatusCode.OK, await created.Content.ReadAsStringAsync(_integration.CancellationToken));
        return (await created.Content.ReadFromJsonAsync<CampaignModel>(_integration.CancellationToken))!;
    }
}
