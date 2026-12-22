using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AwesomeAssertions;
using Starlights.Integration.Drivers.CharacterCreation;
using Starlights.Integration.Extensions;
using Starlights.Modules.Characters.Endpoints.Campaigns;

namespace Starlights.Integration.Tests.Security;

/// <summary>
/// What a campaign shows to someone who is not its DM, asked for directly over HTTP (not through the web app):
/// unrevealed entries, the DM's notes on an entry, the DM's notebook, an encounter's hit points and notes, the
/// campaign archive and every DM write stay out of reach. The DM gets all of it. Phase 2's DM tools (party effects,
/// party defenses) and the players' fight marks are checked the same way. Synthetic data only.
/// </summary>
[TestClass]
public sealed class CampaignPrivacyEndpointTests : IntegrationTestBase
{
    private const string TokenHeader = "X-Player-Token";
    private const string DmPassword = "synthetic-dm-pass";
    private const string HiddenTitle = "Unrevealed scene QX7";
    private const string DmSecret = "dm-only-remark-ZK4";
    private const string NotebookSecret = "dm-notebook-line-VR2";
    private const string MonsterNote = "really-a-vampire-JP9";

    private IntegrationHost _integration = default!;

    [TestInitialize]
    public void Initialize() => _integration = IntegrationHost.CreateDefaultBuilder(this).Build();

    [TestCleanup]
    public void Cleanup() => _integration.Dispose();

    [TestMethod]
    public async Task ACampaign_ReadWithoutTheDmToken_ShowsNoHiddenEntriesOrDmNotes()
    {
        var (campaignId, dmToken) = await CreateCampaignAsync();
        await AddEntryAsync(campaignId, dmToken, "session", "Revealed session", visible: true, dmNotes: DmSecret);
        await AddEntryAsync(campaignId, dmToken, "npc", HiddenTitle, visible: false, dmNotes: DmSecret);
        await AddNoteAsync(campaignId, dmToken, "dm", NotebookSecret);

        using var anyone = _integration.CreateClient();
        var text = await anyone.GetStringAsync($"/api/campaigns/{campaignId}", _integration.CancellationToken);

        text.Should().Contain("Revealed session");
        text.Should().NotContain(HiddenTitle).And.NotContain(DmSecret).And.NotContain(NotebookSecret);
        JsonDocument.Parse(text).RootElement.GetProperty("dm").GetBoolean().Should().BeFalse();

        using var dm = Client(dmToken);
        var dmText = await dm.GetStringAsync($"/api/campaigns/{campaignId}", _integration.CancellationToken);
        dmText.Should().Contain(HiddenTitle).And.Contain(DmSecret).And.Contain(NotebookSecret);
    }

    [TestMethod]
    public async Task AnotherCampaignsDmToken_DoesNotOpenThisCampaignsDmView()
    {
        var (campaignId, _) = await CreateCampaignAsync();
        var (_, otherDmToken) = await CreateCampaignAsync();
        using var hidden = await AddEntryAsync(campaignId, (await DmUnlockAsync(campaignId))!, "npc", HiddenTitle, visible: false, dmNotes: DmSecret);

        using var other = Client(otherDmToken);
        var text = await other.GetStringAsync($"/api/campaigns/{campaignId}", _integration.CancellationToken);
        text.Should().NotContain(HiddenTitle).And.NotContain(DmSecret);
        (await other.GetAsync($"/api/campaigns/{campaignId}/export", _integration.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [TestMethod]
    public async Task DmUnlock_WithTheWrongPassword_GivesNoToken()
    {
        var (campaignId, _) = await CreateCampaignAsync();
        using var anyone = _integration.CreateClient();

        var response = await anyone.PostAsJsonAsync($"/api/campaigns/{campaignId}/dm-unlock", new CampaignPasswordRequest("not-the-dm-password"), _integration.CancellationToken);

        response.IsSuccessStatusCode.Should().BeFalse();
    }

    [TestMethod]
    public async Task TheArchiveAndEveryDmWrite_NeedTheDmToken()
    {
        var (campaignId, dmToken) = await CreateCampaignAsync();
        using var entry = await AddEntryAsync(campaignId, dmToken, "session", "Revealed session", visible: true, dmNotes: DmSecret);
        var entryId = JsonDocument.Parse(await entry.Content.ReadAsStringAsync(_integration.CancellationToken)).RootElement.GetProperty("id").GetGuid();
        using var anyone = _integration.CreateClient();

        (await anyone.GetAsync($"/api/campaigns/{campaignId}/export", _integration.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await anyone.PostAsJsonAsync($"/api/campaigns/{campaignId}/entries", Entry("npc", "Planted", true, null), _integration.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await anyone.PutAsJsonAsync($"/api/campaigns/{campaignId}/entries/{entryId}", Entry("session", "Rewritten", true, null), _integration.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await anyone.DeleteAsync($"/api/campaigns/{campaignId}/entries/{entryId}", _integration.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await anyone.PostAsJsonAsync($"/api/campaigns/{campaignId}/notes", new SaveNoteRequest("Mine now", "x", "dm"), _integration.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await anyone.PutAsJsonAsync($"/api/campaigns/{campaignId}/dm", new CampaignDmRequest("Someone", "taken-over-1"), _integration.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.Forbidden);

        using var dm = Client(dmToken);
        (await dm.GetAsync($"/api/campaigns/{campaignId}/export", _integration.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.OK);
        var text = await dm.GetStringAsync($"/api/campaigns/{campaignId}", _integration.CancellationToken);
        text.Should().Contain("Revealed session").And.NotContain("Rewritten").And.NotContain("Planted");
    }

    [TestMethod]
    public async Task ARunningFight_ShowsPlayersNoHitPointsNotesOrHiddenCreatures()
    {
        var (campaignId, dmToken) = await CreateCampaignAsync();
        using var entry = await AddEntryAsync(campaignId, dmToken, "encounter", "Ambush at the bridge", visible: true, dmNotes: DmSecret);
        var entryId = JsonDocument.Parse(await entry.Content.ReadAsStringAsync(_integration.CancellationToken)).RootElement.GetProperty("id").GetGuid();
        var fight = JsonDocument.Parse($$"""
            {"active":true,"round":1,"combatants":[
              {"id":"m1","kind":"monster","name":"Pale stranger","initiative":12,"hp":30,"maxHp":82,"ac":16,"notes":"{{MonsterNote}}","conditions":[]},
              {"id":"m2","kind":"monster","name":"Lurker QX8","initiative":15,"hp":11,"maxHp":11,"ac":13,"hidden":true,"conditions":[]}]}
            """).RootElement;
        using var dm = Client(dmToken);
        var saved = await dm.PutAsJsonAsync($"/api/campaigns/{campaignId}/entries/{entryId}/fight", new SaveFightRequest(fight, 0), _integration.CancellationToken);
        saved.StatusCode.Should().Be(HttpStatusCode.OK);

        using var anyone = _integration.CreateClient();
        var text = await anyone.GetStringAsync($"/api/campaigns/{campaignId}/entries/{entryId}/fight", _integration.CancellationToken);

        text.Should().Contain("Pale stranger");
        text.Should().NotContain(MonsterNote).And.NotContain("Lurker QX8");
        var stranger = JsonDocument.Parse(text).RootElement.GetProperty("fight").GetProperty("combatants").EnumerateArray()
            .Single(c => c.GetProperty("name").GetString() == "Pale stranger");
        foreach (var secret in new[] { "hp", "maxHp", "ac", "notes", "saves" })
        {
            stranger.TryGetProperty(secret, out _).Should().BeFalse($"players must not get the monster's {secret}");
        }
        (await anyone.PutAsJsonAsync($"/api/campaigns/{campaignId}/entries/{entryId}/fight", new SaveFightRequest(fight, 1), _integration.CancellationToken))
            .StatusCode.Should().Be(HttpStatusCode.Forbidden);

        var dmText = await dm.GetStringAsync($"/api/campaigns/{campaignId}/entries/{entryId}/fight", _integration.CancellationToken);
        dmText.Should().Contain(MonsterNote).And.Contain("Lurker QX8");
    }

    [TestMethod]
    public async Task APasswordProtectedCampaign_ShowsNothingWithoutItsToken()
    {
        var (campaignId, dmToken) = await CreateCampaignAsync();
        await AddEntryAsync(campaignId, dmToken, "session", "Revealed session", visible: true, dmNotes: null);
        using var dm = Client(dmToken);
        (await dm.PutAsJsonAsync($"/api/campaigns/{campaignId}/password", new CampaignPasswordRequest("synthetic-party-pass"), _integration.CancellationToken))
            .IsSuccessStatusCode.Should().BeTrue();

        using var anyone = _integration.CreateClient();
        var response = await anyone.GetAsync($"/api/campaigns/{campaignId}", _integration.CancellationToken);

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await response.Content.ReadAsStringAsync(_integration.CancellationToken)).Should().NotContain("Revealed session");
    }

    [TestMethod]
    public async Task PartyEffectsAndDefenses_NeedThisCampaignsDmToken_AndOnlyReachItsParty()
    {
        await _integration.InitializeElements();
        var hero = await _integration.GetDriver<CharacterCreationDriver>().CreateCharacterAsync();
        var (campaignId, dmToken) = await CreateCampaignAsync([hero]);
        var (otherId, otherDmToken) = await CreateCampaignAsync();
        object Heal(Guid id) => new { requestId = $"r-{Guid.NewGuid():N}", targets = new[] { new { characterId = id, kind = "heal", amount = 3 } } };

        using var anyone = _integration.CreateClient();
        using var otherDm = Client(otherDmToken);
        foreach (var client in new[] { anyone, otherDm })
        {
            (await client.PostAsJsonAsync($"/api/campaigns/{campaignId}/party-effect", Heal(hero), _integration.CancellationToken))
                .StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await client.GetAsync($"/api/campaigns/{campaignId}/party-defenses", _integration.CancellationToken))
                .StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }
        // a DM can't reach a character outside their own party through their own campaign
        (await otherDm.PostAsJsonAsync($"/api/campaigns/{otherId}/party-effect", Heal(hero), _integration.CancellationToken))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);

        using var dm = Client(dmToken);
        (await dm.PostAsJsonAsync($"/api/campaigns/{campaignId}/party-effect", Heal(hero), _integration.CancellationToken))
            .StatusCode.Should().Be(HttpStatusCode.OK);
        (await dm.GetAsync($"/api/campaigns/{campaignId}/party-defenses", _integration.CancellationToken))
            .StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [TestMethod]
    public async Task AFightMark_ForACharacterOutsideTheParty_IsRefused()
    {
        await _integration.InitializeElements();
        var hero = await _integration.GetDriver<CharacterCreationDriver>().CreateCharacterAsync();
        var stranger = await _integration.GetDriver<CharacterCreationDriver>().CreateCharacterAsync();
        var (campaignId, dmToken) = await CreateCampaignAsync([hero]);
        using var entry = await AddEntryAsync(campaignId, dmToken, "encounter", "Ambush at the ford", visible: true, dmNotes: null);
        var entryId = JsonDocument.Parse(await entry.Content.ReadAsStringAsync(_integration.CancellationToken)).RootElement.GetProperty("id").GetGuid();
        var fight = JsonDocument.Parse("""
            {"active":true,"round":1,"combatants":[{"id":"m1","kind":"monster","name":"Test wolf","initiative":12,"hp":11,"maxHp":11,"ac":13,"conditions":[]}]}
            """).RootElement;
        using var dm = Client(dmToken);
        (await dm.PutAsJsonAsync($"/api/campaigns/{campaignId}/entries/{entryId}/fight", new SaveFightRequest(fight, 0), _integration.CancellationToken))
            .StatusCode.Should().Be(HttpStatusCode.OK);

        using var anyone = _integration.CreateClient();
        var url = $"/api/campaigns/{campaignId}/entries/{entryId}/fight/mark";
        (await anyone.PostAsJsonAsync(url, new MarkFightRequest(stranger, "m1", "Prone", true), _integration.CancellationToken))
            .StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await anyone.PostAsJsonAsync(url, new MarkFightRequest(hero, "m1", "Prone", true), _integration.CancellationToken))
            .StatusCode.Should().Be(HttpStatusCode.OK, "an unlocked party member may mark");
    }

    // ---------------------------------------------------------------------------------------------------------------

    private HttpClient Client(string token)
    {
        var client = _integration.CreateClient();
        client.DefaultRequestHeaders.Add(TokenHeader, token);
        return client;
    }

    private async Task<(Guid Id, string DmToken)> CreateCampaignAsync(List<Guid>? party = null)
    {
        using var client = _integration.CreateClient();
        var response = await client.PostAsJsonAsync("/api/campaigns", new SaveCampaignRequest($"Test campaign {Guid.NewGuid():N}", "Synthetic", null, party ?? [], "Test DM", DmPassword), _integration.CancellationToken);
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var model = (await response.Content.ReadFromJsonAsync<CampaignModel>(_integration.CancellationToken))!;
        model.DmToken.Should().NotBeNullOrEmpty();
        return (model.Id, model.DmToken!);
    }

    private async Task<string?> DmUnlockAsync(Guid campaignId)
    {
        using var client = _integration.CreateClient();
        var response = await client.PostAsJsonAsync($"/api/campaigns/{campaignId}/dm-unlock", new CampaignPasswordRequest(DmPassword), _integration.CancellationToken);
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        return (await response.Content.ReadFromJsonAsync<CampaignUnlockResponse>(_integration.CancellationToken))!.Token;
    }

    private static SaveEntryRequest Entry(string kind, string title, bool visible, string? dmNotes) =>
        new(kind, title, null, null, visible, $"{title} body", dmNotes, null, null, 0);

    private async Task<HttpResponseMessage> AddEntryAsync(Guid campaignId, string dmToken, string kind, string title, bool visible, string? dmNotes)
    {
        using var dm = Client(dmToken);
        var response = await dm.PostAsJsonAsync($"/api/campaigns/{campaignId}/entries", Entry(kind, title, visible, dmNotes), _integration.CancellationToken);
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        return response;
    }

    private async Task AddNoteAsync(Guid campaignId, string dmToken, string scope, string body)
    {
        using var dm = Client(dmToken);
        var response = await dm.PostAsJsonAsync($"/api/campaigns/{campaignId}/notes", new SaveNoteRequest("Notebook", body, scope), _integration.CancellationToken);
        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }
}
