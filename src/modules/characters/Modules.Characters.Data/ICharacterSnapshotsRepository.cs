using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Platform.Data;

namespace Starlights.Modules.Characters.Data;

/// <summary>
/// Snapshots of characters for the builder's Save and Discard: everything the builder changes (name, sources, story,
/// equipment, extras, prepared spells, ability scores, classes, every choice and what it registered), not what
/// happens in a fight.
/// </summary>
public interface ICharacterSnapshotsRepository : IRepository
{
    Task<CharacterSnapshot?> GetAsync(Guid characterId);

    /// <summary>The character as it is now, as JSON (the same for the same character: rows in id order).</summary>
    Task<string> CaptureAsync(Guid characterId);

    /// <summary>
    /// A digest of everything <see cref="CaptureAsync"/> captures, to tell whether anything about the character changed;
    /// null when the store cannot say (the in-memory one). A registration being marked as handled is no change.
    /// </summary>
    Task<string?> FingerprintAsync(Guid characterId);

    /// <summary>Puts the character back as the captured JSON describes it (in one transaction).</summary>
    Task RestoreAsync(Guid characterId, string data);

    /// <summary>Whether the character still has changes being worked through (events not yet processed).</summary>
    Task<bool> IsProcessingAsync(Guid characterId);

    /// <summary>
    /// As <see cref="CaptureAsync"/>, plus the character's play state (combat: hit points, conditions, resources, used
    /// slots), for exporting a whole character to another Starlights server.
    /// </summary>
    Task<string> CapturePortableAsync(Guid characterId);

    /// <summary>Puts a portable capture (<see cref="CapturePortableAsync"/>) into an existing character, play state too.</summary>
    Task RestorePortableAsync(Guid characterId, string data);

    /// <summary>
    /// Deletes a character and every row it spans directly in the database: whatever rows there are at that moment, not
    /// the ones read before. What the request's context has read of the character is out of date afterwards.
    /// </summary>
    Task DeleteRowsAsync(Guid characterId);

    /// <summary>The columns of the tables a capture spans (table → column names), to compare captures across versions.</summary>
    Task<Dictionary<string, List<string>>> GetCaptureColumnsAsync();

    void Add(CharacterSnapshot snapshot);

    void Remove(CharacterSnapshot snapshot);
}
