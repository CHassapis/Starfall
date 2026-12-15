using AwesomeAssertions;
using Microsoft.Extensions.Logging;
using Moq;
using Starlights.Modules.Characters.Data;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Domain.Registrations;
using Starlights.Modules.Characters.Services.Processing;
using Starlights.Modules.Elements.Integration;
using Starlights.Modules.Elements.Integration.Models;
using Starlights.Platform.Data;

namespace Starlights.Modules.Characters.Tests.Registrations;

/// <summary>
/// Which carried items are registered with the character (their rules apply), and bringing those registrations in
/// line with the catalog as it is now: an item whose content gained rules after it was saved (a built-in
/// correction, an edited homebrew item) applies them, one that lost them gives them back.
/// </summary>
[TestClass]
public sealed class AttachedRegistrationsTests
{
    private readonly Mock<IPersistence> _persistence = new();
    private readonly Mock<IRegistrationRepository> _registrations = new();
    private readonly Mock<IRegistrationManager> _manager = new();
    private readonly Mock<IElementsModuleQueries> _elements = new();
    private readonly List<Registration> _created = [];

    private static ItemInfo Item(string name, bool hasRules = true, bool buildOption = false, MagicInfo? magic = null) => new()
    {
        Id = Guid.NewGuid(), Name = name, ElementType = "Magic Item", AuroraId = name, Categories = [],
        HasRules = hasRules, BuildOption = buildOption, Magic = magic,
    };

    private static MagicInfo Magic(bool attunement) => new("Uncommon", attunement, null, null, false, null);

    private static InventoryItem Entry(ItemInfo item, string? equipped = "Worn", bool attuned = false, bool stored = false, Guid? registrationId = null) => new()
    {
        Id = $"entry-{item.Name}", ElementId = item.Id, Equipped = equipped, Attuned = attuned, Stored = stored, RegistrationId = registrationId,
    };

    private AttachedRegistrations Create()
    {
        _persistence.Setup(p => p.GetRepository<IRegistrationRepository>()).Returns(_registrations.Object);
        _elements.Setup(e => e.GetElementWithRules(It.IsAny<Guid>()))
                 .ReturnsAsync((Guid id) => new ElementDataModel { Id = id, Name = "Item", Type = "Magic Item" });
        _manager.Setup(m => m.Register(It.IsAny<Registration>())).Callback<Registration>(_created.Add).Returns(Task.CompletedTask);
        _manager.Setup(m => m.Unregister(It.IsAny<Registration>())).ReturnsAsync((Registration r) => [r.Id]);
        return new AttachedRegistrations(_persistence.Object, _manager.Object, _elements.Object, Mock.Of<ILogger<AttachedRegistrations>>());
    }

    /// <summary>An existing attached (parentless) registration of the item, as an earlier inventory save made it.</summary>
    private Registration Registered(Character character, ItemInfo item)
    {
        var registration = Registration.Create(character.Id, new(item.Id), item.Name, item.ElementType);
        _registrations.Setup(r => r.GetRegistrationAsync(registration.Id)).ReturnsAsync(registration);
        return registration;
    }

    private static Character Carrying(params InventoryItem[] items)
    {
        var character = Character.Create("Test");
        character.UpdateInventory(new CharacterInventory
        {
            Revision = 7, Items = [.. items], Coins = new() { ["gp"] = 5 }, Treasure = "a ruby", QuestItems = "the letter",
        });
        return character;
    }

    // ---- ShouldRegister

    [TestMethod]
    public void ShouldRegister_NeedsAnItemOfTheCatalogWithRules()
    {
        var item = Item("Cloak of Elvenkind");
        AttachedRegistrations.ShouldRegister(Entry(item), null).Should().BeFalse("a homebrew entry or an item no longer in the catalog has no rules");
        AttachedRegistrations.ShouldRegister(Entry(item), item with { HasRules = false }).Should().BeFalse("a mundane item is worked out from the catalog");
        AttachedRegistrations.ShouldRegister(Entry(item), item).Should().BeTrue();
    }

    [TestMethod]
    public void ShouldRegister_NeverABuildOption()
    {
        // Optional Class Features and Additional Feats are "items" of the extras flow, registered there
        var option = Item("Additional Feat", buildOption: true);
        AttachedRegistrations.ShouldRegister(Entry(option), option).Should().BeFalse();
    }

    [TestMethod]
    public void ShouldRegister_NotWhileStored()
    {
        var item = Item("Ring of Protection", magic: Magic(attunement: true));
        AttachedRegistrations.ShouldRegister(Entry(item, attuned: true, stored: true), item).Should().BeFalse();
        var plain = Item("Eyes of Deceit", magic: Magic(attunement: false));
        AttachedRegistrations.ShouldRegister(Entry(plain, stored: true), plain).Should().BeFalse();
    }

    [TestMethod]
    public void ShouldRegister_WithoutAttunement_WhileEquipped()
    {
        var magic = Item("Eyes of Deceit", magic: Magic(attunement: false));
        AttachedRegistrations.ShouldRegister(Entry(magic, equipped: "Worn"), magic).Should().BeTrue();
        AttachedRegistrations.ShouldRegister(Entry(magic, equipped: null), magic).Should().BeFalse("carried, not worn");

        // an item with rules but no magic layer works the same way
        var mundane = Item("Gauntlets");
        AttachedRegistrations.ShouldRegister(Entry(mundane, equipped: "Worn"), mundane).Should().BeTrue();
        AttachedRegistrations.ShouldRegister(Entry(mundane, equipped: null), mundane).Should().BeFalse();

        // being attuned to an item that needs no attunement does not make it active
        AttachedRegistrations.ShouldRegister(Entry(magic, equipped: null, attuned: true), magic).Should().BeFalse();
    }

    [TestMethod]
    public void ShouldRegister_WithAttunement_WhileAttuned_WornOrNot()
    {
        var ring = Item("Ring of Protection", magic: Magic(attunement: true));
        AttachedRegistrations.ShouldRegister(Entry(ring, equipped: "Worn", attuned: false), ring).Should().BeFalse("worn but not attuned");
        AttachedRegistrations.ShouldRegister(Entry(ring, equipped: "Worn", attuned: true), ring).Should().BeTrue();
        // attunement alone decides (as Aurora applies it): an attuned item that is carried, not worn, still applies
        AttachedRegistrations.ShouldRegister(Entry(ring, equipped: null, attuned: true), ring).Should().BeTrue();
    }

    // ---- SyncInventoryAsync

    [TestMethod]
    public async Task SyncInventory_RegistersAnItemThatGainedRules()
    {
        // saved while "Eyes of Deceit" had no rules, so no registration; the content now gives deception +5
        var eyes = Item("Eyes of Deceit", magic: Magic(attunement: false));
        var character = Carrying(Entry(eyes));
        var attached = Create();

        var inventory = await attached.SyncInventoryAsync(character, new ItemCatalogSnapshot(2, [eyes]));

        inventory.Should().NotBeNull();
        _created.Should().ContainSingle();
        var registration = _created[0];
        registration.CharacterId.Should().Be(character.Id);
        registration.AssociatedElementId.Value.Should().Be(eyes.Id);
        registration.ParentRegistrationId.Should().BeNull("an attached registration is parentless, like the creation root");
        inventory!.Items.Should().ContainSingle().Which.RegistrationId.Should().Be(registration.Id.Value);
        _manager.Verify(m => m.Unregister(It.IsAny<Registration>()), Times.Never);
    }

    [TestMethod]
    public async Task SyncInventory_KeepsEverythingElseOfTheInventory()
    {
        var eyes = Item("Eyes of Deceit");
        var rope = Item("Rope", hasRules: false);
        var character = Carrying(Entry(eyes) with { Quantity = 1, Notes = "from Ismark", ChargesUsed = 2 }, Entry(rope, equipped: null) with { Quantity = 3 });

        var inventory = await Create().SyncInventoryAsync(character, new ItemCatalogSnapshot(2, [eyes, rope]));

        inventory.Should().NotBeNull();
        // registrations belong to the server: the revision stays, so an app with the inventory open can still save
        inventory!.Revision.Should().Be(7);
        inventory.Coins.Should().Equal(new Dictionary<string, int> { ["gp"] = 5 });
        inventory.Treasure.Should().Be("a ruby");
        inventory.QuestItems.Should().Be("the letter");
        inventory.Items.Should().HaveCount(2);
        inventory.Items[0].Should().Be(character.Inventory.Items[0] with { RegistrationId = _created.Single().Id.Value });
        inventory.Items[1].Should().Be(character.Inventory.Items[1]);
        // the character itself is not changed: the caller saves the returned inventory under the character's lock
        character.Inventory.Items[0].RegistrationId.Should().BeNull();
    }

    [TestMethod]
    public async Task SyncInventory_RemovesTheRegistrationOfAnItemThatLostItsRules()
    {
        var eyes = Item("Eyes of Deceit");
        var character = Carrying();
        var attached = Create();
        var registration = Registered(character, eyes);
        character.UpdateInventory(character.Inventory with { Items = [Entry(eyes, registrationId: registration.Id.Value)] });

        var inventory = await attached.SyncInventoryAsync(character, new ItemCatalogSnapshot(2, [eyes with { HasRules = false }]));

        _manager.Verify(m => m.Unregister(registration), Times.Once);
        _manager.Verify(m => m.Register(It.IsAny<Registration>()), Times.Never);
        inventory.Should().NotBeNull();
        inventory!.Items.Should().ContainSingle().Which.RegistrationId.Should().BeNull();
    }

    [TestMethod]
    public async Task SyncInventory_RemovesTheRegistrationOfAnItemNoLongerActive()
    {
        // unequipped (or an attunement item no longer attuned) while the registration stayed
        var eyes = Item("Eyes of Deceit");
        var ring = Item("Ring of Protection", magic: Magic(attunement: true));
        var character = Carrying();
        var attached = Create();
        var eyesRegistration = Registered(character, eyes);
        var ringRegistration = Registered(character, ring);
        character.UpdateInventory(character.Inventory with
        {
            Items = [Entry(eyes, equipped: null, registrationId: eyesRegistration.Id.Value), Entry(ring, attuned: false, registrationId: ringRegistration.Id.Value)],
        });

        var inventory = await attached.SyncInventoryAsync(character, new ItemCatalogSnapshot(2, [eyes, ring]));

        _manager.Verify(m => m.Unregister(eyesRegistration), Times.Once);
        _manager.Verify(m => m.Unregister(ringRegistration), Times.Once);
        inventory.Should().NotBeNull();
        inventory!.Items.Should().AllSatisfy(i => i.RegistrationId.Should().BeNull());
    }

    [TestMethod]
    public async Task SyncInventory_ReturnsNull_WhenNothingChanged()
    {
        var eyes = Item("Eyes of Deceit");
        var rope = Item("Rope", hasRules: false);
        var character = Carrying();
        var attached = Create();
        var registration = Registered(character, eyes);
        character.UpdateInventory(character.Inventory with
        {
            Items =
            [
                Entry(eyes, registrationId: registration.Id.Value),
                Entry(rope),
                new InventoryItem { Id = "homebrew", Name = "Strahd's letter", Equipped = "Worn" },
            ],
        });

        var inventory = await attached.SyncInventoryAsync(character, new ItemCatalogSnapshot(2, [eyes, rope]));

        inventory.Should().BeNull();
        _manager.Verify(m => m.Register(It.IsAny<Registration>()), Times.Never);
        _manager.Verify(m => m.Unregister(It.IsAny<Registration>()), Times.Never);
    }

    [TestMethod]
    public async Task SyncInventory_ReturnsNull_ForAnEmptyInventory()
    {
        var inventory = await Create().SyncInventoryAsync(Carrying(), new ItemCatalogSnapshot(1, []));
        inventory.Should().BeNull();
    }

    [TestMethod]
    public async Task SyncInventory_DropsTheIdOfARegistrationThatNoLongerExists()
    {
        var eyes = Item("Eyes of Deceit");
        var gone = Guid.NewGuid();
        var character = Carrying(Entry(eyes, equipped: null, registrationId: gone));
        var attached = Create();
        _registrations.Setup(r => r.GetRegistrationAsync(new RegistrationId(gone))).ReturnsAsync((Registration?)null);

        var inventory = await attached.SyncInventoryAsync(character, new ItemCatalogSnapshot(2, [eyes]));

        inventory.Should().NotBeNull();
        inventory!.Items.Should().ContainSingle().Which.RegistrationId.Should().BeNull();
        _manager.Verify(m => m.Unregister(It.IsAny<Registration>()), Times.Never);
    }

    [TestMethod]
    public async Task SyncInventory_NeverRemovesARegistrationOfTheBuild()
    {
        // an entry pointing at a registration under the build (or another character's) must not take it away
        var eyes = Item("Eyes of Deceit");
        var character = Carrying();
        var attached = Create();
        var root = Registration.Create(character.Id, new(Guid.NewGuid()), "Character", "Root");
        var child = Registered(character, eyes);
        child.SetParentRegistration(root);
        var other = Registration.Create(Character.Create("Someone else").Id, new(eyes.Id), eyes.Name, eyes.ElementType);
        _registrations.Setup(r => r.GetRegistrationAsync(other.Id)).ReturnsAsync(other);
        character.UpdateInventory(character.Inventory with
        {
            Items =
            [
                Entry(eyes, equipped: null, registrationId: child.Id.Value) with { Id = "a" },
                Entry(eyes, equipped: null, registrationId: other.Id.Value) with { Id = "b" },
            ],
        });

        var inventory = await attached.SyncInventoryAsync(character, new ItemCatalogSnapshot(2, [eyes]));

        _manager.Verify(m => m.Unregister(It.IsAny<Registration>()), Times.Never);
        inventory.Should().NotBeNull();
        inventory!.Items.Should().AllSatisfy(i => i.RegistrationId.Should().BeNull());
    }

    [TestMethod]
    public async Task SyncInventory_ReplacesARegistrationOfAnotherElement()
    {
        // the entry's registration is of a different element (the entry was changed to another item)
        var eyes = Item("Eyes of Deceit");
        var cloak = Item("Cloak of Protection");
        var character = Carrying();
        var attached = Create();
        var stale = Registered(character, cloak);
        character.UpdateInventory(character.Inventory with { Items = [Entry(eyes, registrationId: stale.Id.Value)] });

        var inventory = await attached.SyncInventoryAsync(character, new ItemCatalogSnapshot(2, [eyes, cloak]));

        _manager.Verify(m => m.Unregister(stale), Times.Once);
        _created.Should().ContainSingle().Which.AssociatedElementId.Value.Should().Be(eyes.Id);
        inventory!.Items.Should().ContainSingle().Which.RegistrationId.Should().Be(_created[0].Id.Value);
    }

    [TestMethod]
    public async Task SyncInventory_LeavesAnItemWhoseElementIsMissingUnregistered()
    {
        var eyes = Item("Eyes of Deceit");
        var character = Carrying(Entry(eyes));
        var attached = Create();
        _elements.Setup(e => e.GetElementWithRules(eyes.Id)).ReturnsAsync((ElementDataModel?)null);

        var inventory = await attached.SyncInventoryAsync(character, new ItemCatalogSnapshot(2, [eyes]));

        inventory.Should().BeNull();
        _created.Should().BeEmpty();
    }
}
