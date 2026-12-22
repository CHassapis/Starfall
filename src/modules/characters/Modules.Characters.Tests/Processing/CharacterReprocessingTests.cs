using AwesomeAssertions;
using Starlights.Modules.Characters.Services.Processing;

namespace Starlights.Modules.Characters.Tests.Processing;

/// <summary>What a content update says it changed for each character (the runs themselves: ReprocessSqlServerTests).</summary>
[TestClass]
public class CharacterReprocessingTests
{
    private static readonly Guid A = Guid.Parse("00000000-0000-0000-0000-00000000000a");
    private static readonly Guid B = Guid.Parse("00000000-0000-0000-0000-00000000000b");
    private static readonly Guid Old = Guid.Parse("00000000-0000-0000-0000-000000000001");
    private static readonly Guid New = Guid.Parse("00000000-0000-0000-0000-000000000002");

    private static CharacterState State(string name, Dictionary<string, int> figures, params (string, string, Guid)[] has) => new(name, figures, has.ToHashSet());

    [TestMethod]
    public void Compare_NamesMovedFigures_AndWhatWasGainedLostOrBecameAnotherVersion()
    {
        var before = new Dictionary<Guid, CharacterState>
        {
            [B] = State("Bo", new() { ["strength"] = 16, ["speed"] = 30 }, ("Spell", "Bless", Old), ("Feat", "Alert", Old)),
            [A] = State("Ash", new() { ["strength"] = 10 }, ("Class", "Wizard", Old)),
        };
        var after = new Dictionary<Guid, CharacterState>
        {
            [A] = State("Ash", new() { ["strength"] = 10 }, ("Class", "Wizard", Old)),
            [B] = State("Bo", new() { ["strength"] = 18, ["speed:fly"] = 30, ["speed"] = 30 }, ("Spell", "Bless", New), ("Language", "Draconic", New)),
        };

        var changes = CharacterReprocessing.Compare(before, after);

        changes.Should().ContainSingle("nothing moved for Ash").Which.Character.Should().Be("Bo");
        changes[0].Changes.Should().Equal("speed:fly 0 → 30", "strength 16 → 18", "lost Feat: Alert", "another version of Spell: Bless", "gained Language: Draconic");
    }

    [TestMethod]
    public void Compare_LeavesOutCharactersMadeOrDeletedMeanwhile()
    {
        var some = State("Ash", new() { ["strength"] = 10 });

        CharacterReprocessing.Compare(new Dictionary<Guid, CharacterState> { [A] = some }, new Dictionary<Guid, CharacterState> { [B] = some }).Should().BeEmpty();
    }
}
