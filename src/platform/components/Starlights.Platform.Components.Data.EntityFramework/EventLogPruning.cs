using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Starlights.Platform.Components.Data.EntityFramework;

/// <summary>
/// Keeps an event log (<see cref="EventMessage"/>) small. An event is saved with the change it describes and handled
/// moments later; after that nothing reads it again, while the processing service looks through the whole log every
/// second. So handled events older than <see cref="Keep"/> are deleted, a few thousand at a time, when nothing waits.
/// </summary>
public sealed class EventLogPruning
{
    /// <summary>How long a handled event stays, to look into something that went wrong.</summary>
    public static readonly TimeSpan Keep = TimeSpan.FromDays(1);

    /// <summary>Events deleted per statement: few enough that SQL Server locks those rows, not the whole log.</summary>
    public const int BatchSize = 2_000;

    // statements per run: about a second's work, so a change made meanwhile is handled as promptly as ever
    private const int BatchesPerRun = 10;
    private static readonly TimeSpan Interval = TimeSpan.FromHours(1);

    private readonly ILogger _logger;
    private DateTime _next = DateTime.MinValue;
    private int _removed;

    public EventLogPruning(ILogger logger) => _logger = logger;

    /// <summary>Once an hour (the first time at once), deletes what is old enough; a large backlog takes several runs.</summary>
    /// <returns>Whether there is more to delete, so the next quiet moment should come soon.</returns>
    public async Task<bool> RunAsync(DbContext context, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        // (an in-memory store, for trying the app out, goes with the process)
        if (now < _next || context.Database.ProviderName?.EndsWith("InMemory", StringComparison.Ordinal) == true)
        {
            return false;
        }

        try
        {
            for (var i = 0; i < BatchesPerRun; i++)
            {
                var deleted = await DeleteBatchAsync(context, now - Keep, ct);
                _removed += deleted;
                if (deleted < BatchSize)
                {
                    if (_removed > 0)
                    {
                        _logger.LogInformation("removed {Count} handled events older than {Hours} hours from the event log", _removed, Keep.TotalHours);
                    }
                    _removed = 0;
                    _next = now + Interval;
                    return false;
                }
            }
            return true;
        }
        // housekeeping never gets in the way of handling events: it is tried again in an hour
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogWarning(ex, "could not remove old events from the event log; trying again later");
            _next = now + Interval;
            return false;
        }
    }

    /// <summary>Deletes up to <see cref="BatchSize"/> events handled before <paramref name="before"/>; returns how many.</summary>
    public static Task<int> DeleteBatchAsync(DbContext context, DateTime before, CancellationToken ct) =>
        context.Set<EventMessage>()
            .Where(e => e.ProcessedOn < before)
            .OrderBy(e => e.Id)
            .Take(BatchSize)
            .ExecuteDeleteAsync(ct);
}
