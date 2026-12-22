using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Starlights.Modules.Characters.Data;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Services.Statistics;
using Starlights.Modules.Elements.Integration;
using Starlights.Platform.Data;

namespace Starlights.Modules.Characters.Services.Processing;

/// <summary>How many characters were run through the rules again, and the names of those that could not be.</summary>
public sealed record ReprocessResult(int Characters, IReadOnlyList<string> Failed);

/// <summary>A character's figures (every statistic's total) and what it has (features, spells, proficiencies… by element).</summary>
public sealed record CharacterState(string Name, IReadOnlyDictionary<string, int> Figures, IReadOnlySet<(string Type, string Name, Guid Element)> Has);

/// <summary>What a content update changed for one character, in words: "strength 16 → 18", "gained Spell: Bless".</summary>
public sealed record CharacterChange(string Character, IReadOnlyList<string> Changes);

/// <summary>
/// Runs every character through the builder rules again, so content added or changed since (a new choice, an updated
/// book, an item that gained a rule) reaches characters that already exist; and says what that changed. Used by the
/// admin endpoint and by the content update of a self-managed install. Each character has a scope of its own, so one
/// that cannot be processed is named and the others go on.
/// </summary>
public sealed class CharacterReprocessing
{
    private static readonly TimeSpan Settling = TimeSpan.FromSeconds(60);

    private readonly IServiceScopeFactory _scopes;
    private readonly ILogger<CharacterReprocessing> _logger;

    public CharacterReprocessing(IServiceScopeFactory scopes, ILogger<CharacterReprocessing> logger)
    {
        _scopes = scopes;
        _logger = logger;
    }

    public async Task<ReprocessResult> RunAsync(CancellationToken ct = default)
    {
        var (characters, catalog) = await StartAsync(ct);
        var failed = new List<string>();
        var count = 0;
        foreach (var (id, name) in characters)
        {
            using var scope = _scopes.CreateScope();
            try
            {
                await SyncItemsAsync(scope.ServiceProvider, id, catalog);
                if (!(await scope.ServiceProvider.GetRequiredService<IRegistrationProcessor>().ReproccessRegistrations(id)).HasError)
                {
                    count++;
                    continue;
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "could not run {CharacterId} through the rules again", id.Value);
            }
            failed.Add(name);
        }
        return new ReprocessResult(count, failed);
    }

    /// <summary>Every character as it is now; after a run, once the background processing it started has finished.</summary>
    public async Task<IReadOnlyDictionary<Guid, CharacterState>> StatesAsync(CancellationToken ct = default)
    {
        var (characters, _) = await StartAsync(ct);
        var states = new Dictionary<Guid, CharacterState>();
        var until = DateTimeOffset.UtcNow + Settling;
        foreach (var (id, name) in characters)
        {
            while (true)
            {
                using var scope = _scopes.CreateScope();
                var persistence = scope.ServiceProvider.GetRequiredService<IPersistence>();
                if (await persistence.GetRepository<ICharacterSnapshotsRepository>().IsProcessingAsync(id.Value) && DateTimeOffset.UtcNow < until)
                {
                    await Task.Delay(250, ct);
                    continue;
                }
                var registrations = await persistence.GetRepository<IRegistrationRepository>().GetRegistrationsAsync(id);
                if (await persistence.GetRepository<ICharactersRepository>().GetCharacterAsync(id) is { } character)
                {
                    var figures = scope.ServiceProvider.GetRequiredService<StatisticsCalculator>().Calculate(character, registrations).Statistics
                        .Where(g => g.GetStatisticValues().Count > 0 && !g.GroupName.Contains(":half", StringComparison.Ordinal))
                        .ToDictionary(g => g.GroupName, g => g.Sum());
                    states[id.Value] = new CharacterState(name, figures,
                        registrations.Select(r => (r.AssociatedElementType, r.AssociatedElementName, r.AssociatedElementId.Value)).ToHashSet());
                }
                break;
            }
        }
        return states;
    }

    /// <summary>
    /// The characters that differ, by name. An element replaced by another of the same type and name is another version of
    /// it (a spell's 2024 text), said as such. A character made or deleted in between is not a change of the update.
    /// </summary>
    public static IReadOnlyList<CharacterChange> Compare(IReadOnlyDictionary<Guid, CharacterState> before, IReadOnlyDictionary<Guid, CharacterState> after)
    {
        var changed = new List<CharacterChange>();
        foreach (var (id, was) in before.OrderBy(b => b.Value.Name, StringComparer.OrdinalIgnoreCase))
        {
            if (!after.TryGetValue(id, out var now))
            {
                continue;
            }
            var lines = was.Figures.Keys.Union(now.Figures.Keys).Order(StringComparer.Ordinal)
                .Where(f => was.Figures.GetValueOrDefault(f) != now.Figures.GetValueOrDefault(f))
                .Select(f => $"{f} {was.Figures.GetValueOrDefault(f)} → {now.Figures.GetValueOrDefault(f)}")
                .ToList();
            var lost = was.Has.Except(now.Has).OrderBy(h => h.Type, StringComparer.Ordinal).ThenBy(h => h.Name, StringComparer.Ordinal).ToList();
            var gained = now.Has.Except(was.Has).OrderBy(h => h.Type, StringComparer.Ordinal).ThenBy(h => h.Name, StringComparer.Ordinal).ToList();
            foreach (var l in lost)
            {
                var same = gained.FindIndex(g => g.Type == l.Type && g.Name == l.Name);
                if (same >= 0)
                {
                    gained.RemoveAt(same);
                    lines.Add($"another version of {l.Type}: {l.Name}");
                }
                else
                {
                    lines.Add($"lost {l.Type}: {l.Name}");
                }
            }
            lines.AddRange(gained.Select(g => $"gained {g.Type}: {g.Name}"));
            if (lines.Count > 0)
            {
                changed.Add(new CharacterChange(was.Name, lines));
            }
        }
        return changed;
    }

    private async Task<(IReadOnlyList<(CharacterId Id, string Name)> Characters, ItemCatalogSnapshot Catalog)> StartAsync(CancellationToken ct)
    {
        using var scope = _scopes.CreateScope();
        var characters = await scope.ServiceProvider.GetRequiredService<IPersistence>().GetRepository<ICharactersRepository>().GetCharactersAsync();
        var catalog = await scope.ServiceProvider.GetRequiredService<IItemCatalog>().GetAsync(ct);
        return ([.. characters.Select(c => (c.Id, c.Name))], catalog);
    }

    /// <summary>The character's item registrations as the catalog now has them, saved under the character's lock.</summary>
    private static async Task SyncItemsAsync(IServiceProvider services, CharacterId characterId, ItemCatalogSnapshot catalog)
    {
        var persistence = services.GetRequiredService<IPersistence>();
        var repository = persistence.GetRepository<ICharactersRepository>();
        await using var locked = await repository.LockAsync(characterId.Value);
        var character = await repository.GetCharacterAsync(characterId);
        if (character is null || await services.GetRequiredService<AttachedRegistrations>().SyncInventoryAsync(character, catalog) is not { } inventory)
        {
            return;
        }
        // the revision stays: registrations belong to the server, and an app with the inventory open may still save
        character.UpdateInventory(inventory);
        await persistence.SaveChangesAsync();
        await locked.CommitAsync();
    }
}
