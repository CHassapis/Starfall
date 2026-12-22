using AwesomeAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Starlights.Modules.Characters.Data.EntityFramework;
using Starlights.Modules.Elements.Data.EntityFramework;
using Starlights.Platform.Components.Data.EntityFramework;

namespace Starlights.Integration.Tests.Characters;

/// <summary>
/// The event logs grew without end (695,000 handled events in three months on one server), and the processing service
/// reads the whole log every second: minutes of disk work an hour, and every save waiting for it. Handled events go
/// after a day; what still waits, failed or was handled recently stays.
/// </summary>
/// <remarks>On SQL Server (<c>STARFALL_TEST_SQLSERVER</c>), as <see cref="CharacterRowsSqlServerTests"/>.</remarks>
[TestClass]
[TestCategory("SqlServer")]
public sealed class EventLogSqlServerTests
{
    private string _connection = default!;

    public TestContext TestContext { get; set; } = default!;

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
        _connection = new SqlConnectionStringBuilder(server) { InitialCatalog = $"starfall_log_{Guid.NewGuid():N}"[..28] }.ConnectionString;
        await using var elements = Elements();
        await elements.Database.MigrateAsync(TestContext.CancellationToken);
        await using var characters = Characters();
        await characters.Database.MigrateAsync(TestContext.CancellationToken);
    }

    [TestCleanup]
    public async Task Cleanup()
    {
        if (_connection is null)
        {
            return;
        }
        SqlConnection.ClearPool(new SqlConnection(_connection));
        var database = new SqlConnectionStringBuilder(_connection).InitialCatalog;
        await using var master = new SqlConnection(new SqlConnectionStringBuilder(_connection) { InitialCatalog = "master" }.ConnectionString);
        await master.OpenAsync(TestContext.CancellationToken);
        await using var drop = new SqlCommand($"ALTER DATABASE [{database}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{database}];", master);
        await drop.ExecuteNonQueryAsync(TestContext.CancellationToken);
    }

    private ElementsContext Elements() => new(new DbContextOptionsBuilder<ElementsContext>().UseSqlServer(_connection).Options);

    private CharactersContext Characters() => new(new DbContextOptionsBuilder<CharactersContext>().UseSqlServer(_connection).Options);

    // rows as the app writes them: handled `processed` (an SQL expression; NULL while waiting), with or without an error
#pragma warning disable EF1002 // the texts are this test's own
    private static Task<int> AddAsync(DbContext context, string schema, int count, string kind, string processed, string error = "NULL") =>
        context.Database.ExecuteSqlRawAsync($$"""
            INSERT INTO [{{schema}}].event_messages (Id, EventType, Payload, OccurredOn, ProcessedOn, ErrorMessage)
            SELECT TOP ({{count}}) NEWID(), '{{kind}}', '[]', DATEADD(day, -30, SYSUTCDATETIME()), {{processed}}, {{error}}
            FROM sys.all_objects a CROSS JOIN sys.all_objects b
            """);
#pragma warning restore EF1002

    private static async Task<Dictionary<string, int>> KindsAsync(DbContext context) =>
        await context.Set<EventMessage>().GroupBy(e => e.EventType).ToDictionaryAsync(g => g.Key, g => g.Count());

    [TestMethod]
    [Timeout(120_000, CooperativeCancellation = true)]
    public async Task HandledEventsGoAfterADay_EverythingElseStays()
    {
        await using var context = Characters();
        await AddAsync(context, "characters", 3_000, "old", "DATEADD(hour, -25, SYSUTCDATETIME())");
        await AddAsync(context, "characters", 40, "recent", "DATEADD(hour, -23, SYSUTCDATETIME())");
        await AddAsync(context, "characters", 7, "waiting", "NULL");
        await AddAsync(context, "characters", 2, "failed", "NULL", "'it broke'");
        await using var elements = Elements();
        await AddAsync(elements, "elements", 5, "old", "DATEADD(day, -3, SYSUTCDATETIME())");
        var pruning = new EventLogPruning(NullLogger.Instance);

        (await pruning.RunAsync(context, TestContext.CancellationToken)).Should().BeFalse("that was all of it");

        (await KindsAsync(context)).Should().BeEquivalentTo(new Dictionary<string, int> { ["recent"] = 40, ["waiting"] = 7, ["failed"] = 2 });
        (await KindsAsync(elements)).Should().BeEquivalentTo(new Dictionary<string, int> { ["old"] = 5 }, "each log is pruned by its own service");

        // done for this hour: the service asks every second, and that must cost nothing
        await AddAsync(context, "characters", 1, "old", "DATEADD(day, -3, SYSUTCDATETIME())");
        (await pruning.RunAsync(context, TestContext.CancellationToken)).Should().BeFalse();
        (await KindsAsync(context)).Should().ContainKey("old");
        // (a restart begins anew)
        await new EventLogPruning(NullLogger.Instance).RunAsync(context, TestContext.CancellationToken);
        (await KindsAsync(context)).Should().NotContainKey("old");
    }

    [TestMethod]
    [Timeout(120_000, CooperativeCancellation = true)]
    public async Task ALargeBacklog_GoesInSeveralRuns()
    {
        await using var context = Elements();
        await AddAsync(context, "elements", 25_000, "old", "DATEADD(day, -3, SYSUTCDATETIME())");
        await AddAsync(context, "elements", 3, "waiting", "NULL");
        var pruning = new EventLogPruning(NullLogger.Instance);

        (await pruning.RunAsync(context, TestContext.CancellationToken)).Should().BeTrue("a run stops after a while so that new events are handled in between");
        (await KindsAsync(context))["old"].Should().Be(5_000);
        (await pruning.RunAsync(context, TestContext.CancellationToken)).Should().BeFalse();

        (await KindsAsync(context)).Should().BeEquivalentTo(new Dictionary<string, int> { ["waiting"] = 3 });
    }

    [TestMethod]
    public async Task ADatabaseThatFails_IsNotAskedAgainAtOnce()
    {
        var gone = new SqlConnectionStringBuilder(_connection) { InitialCatalog = "starfall_never_made", ConnectTimeout = 5 }.ConnectionString;
        await using var context = new CharactersContext(new DbContextOptionsBuilder<CharactersContext>().UseSqlServer(gone).Options);
        var pruning = new EventLogPruning(NullLogger.Instance);

        (await pruning.RunAsync(context, TestContext.CancellationToken)).Should().BeFalse("handling events goes on; the clean-up can wait");
        (await pruning.RunAsync(context, TestContext.CancellationToken)).Should().BeFalse();
    }
}
