using AwesomeAssertions;
using Starlights.Modules.Elements.Endpoints.Installation;
using Starlights.Modules.Elements.Integration;
using Starlights.Modules.Elements.Services.Items;

namespace Starlights.Integration.Tests.Elements;

/// <summary>
/// A homebrew magic item's +N (the Homebrew page's "Magic bonus"): written as Aurora's "Weapon, +1" / "Armor, +1" /
/// "Shield (+2)" write it, read back for the form, and read by the item catalog as the builder and sheet use it.
/// No host or database: <see cref="HomebrewItemXml"/> is internal to the endpoints (visible to this project only).
/// </summary>
[TestClass]
public sealed class HomebrewItemXmlTests
{
    private const string Id = "ID_STARLIGHTS_HOMEBREW_ITEM_TEST";

    private static HomebrewItemModel Item(string kind, string? @base, int? enhancement) => new()
    {
        Name = "The First Wound",
        Source = "Curse of Strahd (homebrew)",
        Kind = kind,
        Rarity = "Artifact",
        Base = @base,
        Enhancement = enhancement,
        Description = "You have a bonus to attack and damage rolls made with this magic weapon.",
    };

    private static ItemInfo Catalog(HomebrewItemModel m)
    {
        var xml = HomebrewItemXml.ToXml(m, Id);
        return ItemClassifier.Classify(Guid.NewGuid(), m.Name, "Magic Item", Id, m.Source, xml.ToString(), _ => null);
    }

    private static string? Setter(HomebrewItemModel m, string name) =>
        HomebrewItemXml.ToXml(m, Id).Element("setters")!.Elements("set").FirstOrDefault(s => (string?)s.Attribute("name") == name)?.Value;

    private static List<(string? Name, string? Value, string? Bonus)> Stats(HomebrewItemModel m) =>
        HomebrewItemXml.ToXml(m, Id).Element("rules")?.Elements("stat")
            .Select(s => ((string?)s.Attribute("name"), (string?)s.Attribute("value"), (string?)s.Attribute("bonus"))).ToList() ?? [];

    [TestMethod]
    public void Weapon_WithABonus_WritesTheEnhancement_AndReadsItBack()
    {
        var m = Item("Weapon", "Longsword", 3);

        Setter(m, "enhancement").Should().Be("3");
        Stats(m).Should().BeEmpty("a weapon's +N is read from the enhancement, not a rule");
        HomebrewItemXml.FromXml(HomebrewItemXml.ToXml(m, Id)).Enhancement.Should().Be(3);

        var item = Catalog(m);
        item.Magic!.Enhancement.Should().Be(3);
        item.Base.Should().BeEquivalentTo(new { Kind = "Weapon", Rule = "Longsword" });
        item.Effects.Should().Contain("+3 to attack and damage rolls");
        item.HasRules.Should().BeFalse();
    }

    [TestMethod]
    public void Weapon_WithoutABonus_WritesNone()
    {
        foreach (var none in new int?[] { null, 0 })
        {
            var m = Item("Weapon", "Longsword", none);
            Setter(m, "enhancement").Should().BeNull();
            HomebrewItemXml.FromXml(HomebrewItemXml.ToXml(m, Id)).Enhancement.Should().BeNull();
            Catalog(m).Magic!.Enhancement.Should().BeNull();
            Catalog(m).Effects.Should().BeEmpty();
        }
    }

    [TestMethod]
    public void Armor_WithABonus_AddsItToArmoredAC()
    {
        var m = Item("Armor", "Chain Shirt", 2);

        Setter(m, "enhancement").Should().Be("2");
        Stats(m).Should().Equal(("ac:armored:enhancement", "2", "enhancement"));
        HomebrewItemXml.FromXml(HomebrewItemXml.ToXml(m, Id)).Enhancement.Should().Be(2);

        var item = Catalog(m);
        item.Magic!.Enhancement.Should().Be(2);
        item.Base.Should().BeEquivalentTo(new { Kind = "Armor", Rule = "Chain Shirt" });
        item.Armor.Should().BeNull("its figures come from the Chain Shirt it is made from");
        item.Effects.Should().Equal("+2 AC");
        item.HasRules.Should().BeTrue();
    }

    [TestMethod]
    public void Armor_WithoutABonus_WritesNoRules()
    {
        var m = Item("Armor", "Chain Shirt", null);

        Setter(m, "enhancement").Should().BeNull();
        HomebrewItemXml.ToXml(m, Id).Element("rules").Should().BeNull();
        Catalog(m).HasRules.Should().BeFalse();
    }

    [TestMethod]
    public void Shield_WithABonus_WritesItsOwnTwoAndTheBonus_AsTheBooksDo()
    {
        // lower case on purpose: it is the whole-shield kind either way
        var m = Item("Armor", "shield", 1);

        Setter(m, "armor").Should().Be("Shield");
        Setter(m, "enhancement").Should().Be("1");
        // the sheet counts as magic what ac:shield holds above a whole shield's own +2: 2 + 1 − 2 = +1, once
        Stats(m).Should().Equal(("ac:shield", "2", "shield"), ("ac:shield", "1", "enhancement"));
        HomebrewItemXml.FromXml(HomebrewItemXml.ToXml(m, Id)).Should().BeEquivalentTo(new { Base = "Shield", Enhancement = 1 });

        var item = Catalog(m);
        item.Armor.Should().BeEquivalentTo(new { Kind = "Shield", ArmorClass = 2 });
        item.Base.Should().BeNull();
        item.Magic!.Enhancement.Should().Be(1);
        item.Effects.Should().Equal("+1 AC");
    }

    [TestMethod]
    public void Shield_WithoutABonus_StaysAsBefore()
    {
        var m = Item("Armor", "Shield", 0);

        Setter(m, "enhancement").Should().BeNull();
        HomebrewItemXml.ToXml(m, Id).Element("rules").Should().BeNull();
        Catalog(m).Armor.Should().BeEquivalentTo(new { Kind = "Shield", ArmorClass = 2 });
    }

    [TestMethod]
    public void ABonus_WithoutABase_OrOnAnotherKind_IsNotWritten()
    {
        // armor with no base is not worn armor: its +N would land on whatever armor is worn
        foreach (var m in new[] { Item("Armor", null, 2), Item("Weapon", " ", 2), Item("Wondrous Item", "Longsword", 2) })
        {
            Setter(m, "enhancement").Should().BeNull();
            HomebrewItemXml.ToXml(m, Id).Element("rules").Should().BeNull();
        }
    }
}
