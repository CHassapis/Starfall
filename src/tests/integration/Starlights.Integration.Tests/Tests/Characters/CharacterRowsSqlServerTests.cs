using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using AwesomeAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Starlights.Integration.Drivers.CharacterCreation;
using Starlights.Integration.Extensions;
using Starlights.Modules.Characters.Data;
using Starlights.Modules.Characters.Data.EntityFramework;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Domain.Progression;
using Starlights.Modules.Characters.Services.Processing;
using Starlights.Modules.Elements.Data.EntityFramework;
using Starlights.Platform.Data;
using CharacterRegistration = Starlights.Modules.Characters.Domain.Registrations.Registration;

namespace Starlights.Integration.Tests.Characters;

/// <summary>
/// A character's rows taken away or put back, against a real SQL Server database (the in-memory provider runs no SQL):
/// <see cref="ICharacterSnapshotsRepository.DeleteRowsAsync"/>, which used to fail on its own statement
/// (character_snapshot has no column "id") and left half-made imports behind; and deleting a character or discarding
/// its changes while the last of them are still being worked through, which ended in an error or in mixed rows; and what
/// the builder is told meanwhile.
/// </summary>
/// <remarks>Needs <c>STARFALL_TEST_SQLSERVER</c>, like <see cref="Elements.HomebrewSqlServerTests"/>.</remarks>
[TestClass]
[TestCategory("SqlServer")]
public sealed class CharacterRowsSqlServerTests : IntegrationTestBase
{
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

        _connection = new SqlConnectionStringBuilder(server) { InitialCatalog = $"starfall_test_{Guid.NewGuid():N}"[..28] }.ConnectionString;
        await using (var elements = new ElementsContext(new DbContextOptionsBuilder<ElementsContext>().UseSqlServer(_connection).Options))
        {
            await elements.Database.MigrateAsync(TestContext.CancellationToken);
        }
        await using (var characters = new CharactersContext(new DbContextOptionsBuilder<CharactersContext>().UseSqlServer(_connection).Options))
        {
            await characters.Database.MigrateAsync(TestContext.CancellationToken);
        }

        _root = Directory.CreateTempSubdirectory("starfall-sqlserver-tests").FullName;
        _integration = IntegrationHost.CreateDefaultBuilder(this)
            .ConfigureOptions(o =>
            {
                o.TestTimeout = TimeSpan.FromMinutes(2);
                o.Settings["Integration:SqlServer"] = _connection;
                o.Settings["Aurora:ContentPath"] = Directory.CreateDirectory(Path.Combine(_root, "content")).FullName;
                o.Settings["Aurora:HomebrewPath"] = Directory.CreateDirectory(Path.Combine(_root, "homebrew")).FullName;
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
            // as in HomebrewSqlServerTests: not EnsureDeleted, which clears every connection pool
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
    public async Task DeleteRows_RemovesTheCharacterAndEveryRowItSpans_AndNoOtherCharacter()
    {
        var creation = _integration.GetDriver<CharacterCreationDriver>();
        var kept = await creation.CreateCharacterAsync();
        var removed = await creation.CreateCharacterAsync();
        await WaitForProcessingAsync(kept, removed);

        var keptBefore = await CaptureAsync(kept);
        // a builder snapshot as well, so the snapshot table's row goes too
        await ExecuteAsync("INSERT INTO characters.character_snapshot (character_id, data, taken_at) VALUES (@id, @data, SYSUTCDATETIME())",
            removed, await CaptureAsync(removed));
        (await RowsAsync(removed)).Values.Should().Contain(n => n > 0, "the character has rows before it is removed");

        using (var scope = _integration.Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<IPersistence>().GetRepository<ICharacterSnapshotsRepository>().DeleteRowsAsync(removed);
        }

        (await RowsAsync(removed)).Should().OnlyContain(table => table.Value == 0, "every row of the removed character is gone");
        (await CaptureAsync(kept)).Should().Be(keptBefore, "the other character is untouched");
    }

    [TestMethod]
    [Timeout(120_000, CooperativeCancellation = true)]
    public async Task Delete_WaitsForTheRunUnderWay_AndTakesTheRowsItLeft()
    {
        var creation = _integration.GetDriver<CharacterCreationDriver>();
        var id = await creation.CreateCharacterAsync();
        await WaitForProcessingAsync(id);
        using var client = _integration.CreateClient();
        (await client.PostAsync($"/api/characters/{id}/builder/session", null, TestContext.CancellationToken)).EnsureSuccessStatusCode();

        Task<HttpResponseMessage> deletion;
        using (var scope = _integration.Services.CreateScope())
        using (await scope.ServiceProvider.GetRequiredService<IRegistrationProcessor>().HoldAsync(new CharacterId(id)))
        {
            deletion = client.DeleteAsync($"/api/characters/{id}", TestContext.CancellationToken);
            await Task.Delay(1000, TestContext.CancellationToken);
            deletion.IsCompleted.Should().BeFalse("a run of the character's rules is under way");

            // what such a run does: it takes registrations away and adds others
            await ExecuteAsync("DELETE FROM characters.registration WHERE id IN (SELECT TOP (3) id FROM characters.registration WHERE character_id = @id ORDER BY id DESC)", id, "");
            var persistence = scope.ServiceProvider.GetRequiredService<IPersistence>();
            persistence.GetRepository<IRegistrationRepository>().Add(CharacterRegistration.Create(new CharacterId(id), new(Guid.NewGuid()), "Added by the run", "Feat"));
            await persistence.SaveChangesAsync();
        }

        (await deletion).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await RowsAsync(id)).Should().OnlyContain(table => table.Value == 0, "nothing of the character is left");

        // what was still to be worked through finds nothing, and holds nobody else up
        await WaitForProcessingAsync(id);
        (await IsProcessingAsync(id)).Should().BeFalse();
        (await RowsAsync(id)).Should().OnlyContain(table => table.Value == 0, "nothing brings a part of it back");
        (await client.DeleteAsync($"/api/characters/{id}", TestContext.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [TestMethod]
    [Timeout(120_000, CooperativeCancellation = true)]
    public async Task Discard_WaitsForTheRunUnderWay_AndPutsTheCharacterBack()
    {
        var creation = _integration.GetDriver<CharacterCreationDriver>();
        var id = await creation.CreateCharacterAsync();
        await WaitForProcessingAsync(id);
        using var client = _integration.CreateClient();
        (await client.PostAsync($"/api/characters/{id}/builder/session", null, TestContext.CancellationToken)).EnsureSuccessStatusCode();
        var before = await CaptureAsync(id);

        var scores = await client.GetFromJsonAsync<JsonNode>($"/api/characters/{id}/ability-scores", TestContext.CancellationToken);
        var strength = scores!["abilityScores"]!.AsArray().First()!["abilityScoreId"]!.GetValue<Guid>();
        (await client.PostAsJsonAsync($"/api/characters/{id}/ability-scores/{strength}/base", new { value = 18 }, TestContext.CancellationToken)).EnsureSuccessStatusCode();
        await WaitForProcessingAsync(id);
        var changed = await CaptureAsync(id);
        changed.Should().NotBe(before);

        Task<HttpResponseMessage> discard;
        using (var scope = _integration.Services.CreateScope())
        using (await scope.ServiceProvider.GetRequiredService<IRegistrationProcessor>().HoldAsync(new CharacterId(id)))
        {
            discard = client.PostAsync($"/api/characters/{id}/builder/session/discard", null, TestContext.CancellationToken);
            await Task.Delay(1000, TestContext.CancellationToken);
            discard.IsCompleted.Should().BeFalse("a run of the character's rules is under way");
            (await CaptureAsync(id)).Should().Be(changed, "the rows that run has read stay until it is done");
        }

        (await discard).StatusCode.Should().Be(HttpStatusCode.OK);
        await WaitForProcessingAsync(id);
        // (the inventory's revision goes up: another tab with the equipment open has to load it again)
        static string WithoutRevision(string capture) => Regex.Replace(capture, @"\\""Revision\\"":\d+", "");
        WithoutRevision(await CaptureAsync(id)).Should().Be(WithoutRevision(before), "the character is as it was when the builder was opened");
    }

    [TestMethod]
    [Timeout(120_000, CooperativeCancellation = true)]
    public async Task Choices_ArePending_AsLongAsAChangeWaits_AlsoOneThatMarksNoPick()
    {
        var id = await _integration.GetDriver<CharacterCreationDriver>().CreateCharacterAsync();
        await WaitForProcessingAsync(id);
        using var client = _integration.CreateClient();
        async Task<bool> PendingAsync() =>
            (await client.GetFromJsonAsync<JsonNode>($"/api/characters/{id}/builder/choices", TestContext.CancellationToken))!["pending"]!.GetValue<bool>();
        (await PendingAsync()).Should().BeFalse("nothing was changed");

        using (var scope = _integration.Services.CreateScope())
        using (await scope.ServiceProvider.GetRequiredService<IRegistrationProcessor>().HoldAsync(new CharacterId(id)))
        {
            var persistence = scope.ServiceProvider.GetRequiredService<IPersistence>();
            var character = (await persistence.GetRepository<ICharactersRepository>().GetCharacterAsync(new CharacterId(id)))!;
            character.UpdateComponent<ProgressionComponent>((progression, _) => progression.SetCharacterLevel(2));
            await persistence.SaveChangesAsync();

            var registrations = await persistence.GetRepository<IRegistrationRepository>().GetRegistrationsAsync(new CharacterId(id));
            registrations.Should().OnlyContain(r => r.IsProcessed, "a new level marks no pick");
            (await PendingAsync()).Should().BeTrue("the new level is not worked through yet");
        }

        await WaitForProcessingAsync(id);
        (await PendingAsync()).Should().BeFalse("the new level is worked through");
    }

    private async Task<bool> IsProcessingAsync(Guid character)
    {
        using var scope = _integration.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<IPersistence>().GetRepository<ICharacterSnapshotsRepository>().IsProcessingAsync(character);
    }

    private async Task WaitForProcessingAsync(params Guid[] characters)
    {
        foreach (var character in characters)
        {
            for (var tries = 0; tries < 200; tries++)
            {
                if (!await IsProcessingAsync(character))
                {
                    break;
                }
                await Task.Delay(100, TestContext.CancellationToken);
            }
        }
    }

    private async Task<string> CaptureAsync(Guid character)
    {
        using var scope = _integration.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<IPersistence>().GetRepository<ICharacterSnapshotsRepository>().CaptureAsync(character);
    }

    /// <summary>The character's rows in each table it spans (including those reached through its components and registrations).</summary>
    private async Task<Dictionary<string, int>> RowsAsync(Guid character)
    {
        string[] queries =
        [
            "character WHERE id = @id",
            "character_snapshot WHERE character_id = @id",
            "registration WHERE character_id = @id",
            "registration_include_rules WHERE parent_registration_id IN (SELECT id FROM characters.registration WHERE character_id = @id)",
            "component_abilities WHERE parent_character = @id",
            "component_appearance WHERE parent_character = @id",
            "component_class WHERE parent_character = @id",
            "component_progression WHERE parent_character = @id",
            "component_saving_throws WHERE parent_character = @id",
            "component_skills WHERE parent_character = @id",
        ];
        var rows = new Dictionary<string, int>();
        await using var connection = new SqlConnection(_connection);
        await connection.OpenAsync(TestContext.CancellationToken);
        foreach (var query in queries)
        {
            await using var command = new SqlCommand("SELECT COUNT(*) FROM characters." + query, connection);
            command.Parameters.AddWithValue("@id", character);
            rows[query.Split(' ')[0]] = (int)(await command.ExecuteScalarAsync(TestContext.CancellationToken))!;
        }
        return rows;
    }

    private async Task ExecuteAsync(string sql, Guid character, string data)
    {
        await using var connection = new SqlConnection(_connection);
        await connection.OpenAsync(TestContext.CancellationToken);
        await using var command = new SqlCommand(sql, connection);
        command.Parameters.AddWithValue("@id", character);
        command.Parameters.AddWithValue("@data", data);
        await command.ExecuteNonQueryAsync(TestContext.CancellationToken);
    }
}
