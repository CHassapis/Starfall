using System.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Starlights.Modules.Characters.Data.EntityFramework;

/// <summary>
/// Update locks on rows of one table for the rest of a transaction (see <see cref="ICharactersRepository.LockAsync"/>):
/// the context's current transaction when there is one (several locks in one request share it), otherwise a new one
/// that the returned lock commits or rolls back.
/// </summary>
internal static class RowLocks
{
    public static async Task<ICharacterLock> LockAsync(DbContext context, string table, IEnumerable<Guid> rowIds)
    {
        // the in-memory provider (some integration tests) has neither transactions nor locks: nothing to hold there;
        // the SQL Server tests cover the locking
        if (!context.Database.IsRelational())
        {
            return NoLock.Instance;
        }
        var owned = context.Database.CurrentTransaction is null;
        var transaction = owned ? await context.Database.BeginTransactionAsync() : context.Database.CurrentTransaction!;
        var ids = rowIds.Distinct().Order().ToList();
        if (ids.Count > 0)
        {
            // update locks, in one statement in key order (two requests on the same rows can't deadlock)
            await using var command = context.Database.GetDbConnection().CreateCommand();
            command.Transaction = transaction.GetDbTransaction();
            command.CommandText = $"SELECT id FROM {table} WITH (UPDLOCK, ROWLOCK) WHERE id IN ({string.Join(", ", ids.Select((_, i) => $"@p{i}"))}) ORDER BY id";
            for (var i = 0; i < ids.Count; i++)
            {
                var parameter = command.CreateParameter();
                parameter.ParameterName = $"@p{i}";
                parameter.DbType = DbType.Guid;
                parameter.Value = ids[i];
                command.Parameters.Add(parameter);
            }
            await using var reader = await command.ExecuteReaderAsync();
            while (await reader.ReadAsync())
            {
            }
        }
        return new RowLock(transaction, owned);
    }

    private sealed class NoLock : ICharacterLock
    {
        public static readonly NoLock Instance = new();

        public Task CommitAsync() => Task.CompletedTask;

        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }

    private sealed class RowLock(IDbContextTransaction transaction, bool owned) : ICharacterLock
    {
        private bool _done;

        public async Task CommitAsync()
        {
            if (owned && !_done)
            {
                await transaction.CommitAsync();
            }
            _done = true;
        }

        public async ValueTask DisposeAsync()
        {
            if (owned)
            {
                if (!_done)
                {
                    await transaction.RollbackAsync();
                }
                await transaction.DisposeAsync();
            }
        }
    }
}
