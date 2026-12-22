using AwesomeAssertions;
using Starlights.Modules.Characters.Domain.Characters;

namespace Starlights.Modules.Characters.Tests.Characters;

[TestClass]
public class CharacterRenameTests
{
    [TestMethod]
    public void Rename_TrimsAndKeepsTheNewName()
    {
        var character = Character.Create("Wren");

        character.Rename("  Wren Nightsong ");

        character.Name.Should().Be("Wren Nightsong");
    }

    [TestMethod]
    public void Rename_RefusesAnEmptyName_AndKeepsTheOldOne()
    {
        var character = Character.Create("Wren");

        var act = () => character.Rename("   ");

        act.Should().Throw<ArgumentException>();
        character.Name.Should().Be("Wren");
    }

    [TestMethod]
    public void Rename_RefusesANameOverTheLimit()
    {
        var character = Character.Create("Wren");

        var act = () => character.Rename(new string('a', Character.MaxNameLength + 1));

        act.Should().Throw<ArgumentException>();
        character.Rename(new string('a', Character.MaxNameLength));
        character.Name.Should().HaveLength(Character.MaxNameLength);
    }
}
