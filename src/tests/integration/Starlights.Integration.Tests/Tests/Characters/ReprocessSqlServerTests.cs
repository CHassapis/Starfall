using System.Net;
using System.Net.Http.Json;
using AwesomeAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Starlights.Integration.Drivers.CharacterCreation;
using Starlights.Integration.Extensions;
using Starlights.Modules.Characters.Data.EntityFramework;
using Starlights.Modules.Characters.Endpoints.Characters.Players;
using Starlights.Modules.Characters.Services.Processing;
using Starlights.Modules.Elements.Data.EntityFramework;

namespace Starlights.Integration.Tests.Characters;

/// <summary>
/// Running every character through the rules again (after a content update): one that cannot be processed is named and
/// left as it was, the others go on, and a run that changes nothing says so. Synthetic characters only.
/// </summary>
/// <remarks>On SQL Server (<c>STARFALL_TEST_SQLSERVER</c>), as <see cref="CharacterRowsSqlServerTests"/>: it takes row locks.</remarks>
[TestClass]
[TestCategory("SqlServer")]
public sealed class ReprocessSqlServerTests : IntegrationTestBase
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
        _connection = new SqlConnectionStringBuilder(server) { InitialCatalog = $"starfall_rep_{Guid.NewGuid():N}"[..28] }.ConnectionString;
        await using (var elements = new ElementsContext(new DbContextOptionsBuilder<ElementsContext>().UseSqlServer(_connection).Options))
        {
            await elements.Database.MigrateAsync();
        }
        await using (var characters = new CharactersContext(new DbContextOptionsBuilder<CharactersContext>().UseSqlServer(_connection).Options))
        {
            await characters.Database.MigrateAsync();
        }
        _root = Directory.CreateTempSubdirectory("starfall-reprocess").FullName;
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
    public async Task ACharacterThatCannotBeProcessed_IsNamed_AndTheOthersGoOn()
    {
        var creation = _integration.GetDriver<CharacterCreationDriver>();
        var broken = await creation.CreateCharacterAsync();
        var fine = await creation.CreateCharacterAsync();
        var reprocessing = _integration.Services.GetRequiredService<CharacterReprocessing>();
        var before = await reprocessing.StatesAsync(_integration.CancellationToken);
        before.Keys.Should().BeEquivalentTo([broken, fine]);
        before[fine].Figures.Should().NotBeEmpty();
        before[fine].Has.Should().NotBeEmpty();

        // nothing changed: nothing to report
        (await reprocessing.RunAsync(_integration.CancellationToken)).Should().BeEquivalentTo(new ReprocessResult(2, []));
        CharacterReprocessing.Compare(before, await reprocessing.StatesAsync(_integration.CancellationToken)).Should().BeEmpty();

        // a registration of an element that is gone from the content
        await using (var connection = new SqlConnection(_connection))
        {
            await connection.OpenAsync(_integration.CancellationToken);
            await using var command = new SqlCommand("UPDATE characters.character SET name = 'Broken' WHERE id = @id; UPDATE TOP (1) characters.registration SET associated_element_id = NEWID() WHERE character_id = @id;", connection);
            command.Parameters.AddWithValue("@id", broken);
            await command.ExecuteNonQueryAsync(_integration.CancellationToken);
        }
        using var admin = _integration.CreateAdminClient();
        var response = await admin.PostAsJsonAsync("/api/admin/reprocess-characters", new { }, _integration.CancellationToken);

        response.StatusCode.Should().Be(HttpStatusCode.OK, "one character's trouble is not the run's");
        var result = await response.Content.ReadFromJsonAsync<ReprocessCharactersResponse>(_integration.CancellationToken);
        result!.Characters.Should().Be(1);
        result.Failed.Should().Equal("Broken");
        var after = await reprocessing.StatesAsync(_integration.CancellationToken);
        CharacterReprocessing.Compare(new Dictionary<Guid, CharacterState> { [fine] = before[fine] }, after).Should().BeEmpty();
    }
}
