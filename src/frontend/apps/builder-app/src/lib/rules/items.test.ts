import { describe, expect, it } from "vitest";
import { attackKey, TraceRecorder } from "./trace";
import {
  attackModes,
  armorClass,
  attacks,
  attunementMax,
  auroraAttackList,
  carryingMultiplier,
  sheetAttacks,
  displayName,
  equipProblems,
  equipSlots,
  groupInventory,
  isActive,
  resolve,
  weight,
  type CharacterFacts,
  type Inventory,
  type InventoryEntry,
  type ItemInfo,
} from "./items";

// a small catalog shaped like the server's (GET /api/elements/items)
const items: ItemInfo[] = [
  { id: "longsword", name: "Longsword", elementType: "Weapon", auroraId: "ID_LONGSWORD", categories: ["Weapons"], weight: 3, slot: "onehand",
    weapon: { damage: "1d8", damageType: "slashing", versatile: "1d10", properties: ["Versatile"], martial: true, proficiencyId: "ID_PROFICIENCY_WEAPON_PROFICIENCY_LONGSWORD" } },
  { id: "rapier", name: "Rapier", elementType: "Weapon", auroraId: "ID_RAPIER", categories: ["Weapons"], weight: 2,
    weapon: { damage: "1d8", damageType: "piercing", properties: ["Finesse"], martial: true, proficiencyId: "ID_PROFICIENCY_WEAPON_PROFICIENCY_RAPIER" } },
  { id: "dagger", name: "Dagger", elementType: "Weapon", auroraId: "ID_DAGGER", categories: ["Weapons"], weight: 1,
    weapon: { damage: "1d4", damageType: "piercing", range: "20/60", properties: ["Finesse", "Light", "Thrown"], proficiencyId: "ID_PROFICIENCY_WEAPON_PROFICIENCY_DAGGER" } },
  { id: "longbow", name: "Longbow", elementType: "Weapon", auroraId: "ID_LONGBOW", categories: ["Weapons"], weight: 2,
    weapon: { damage: "1d8", damageType: "piercing", range: "150/600", properties: ["Ammunition", "Heavy", "Two-Handed"], martial: true, ranged: true } },
  { id: "glaive", name: "Glaive", elementType: "Weapon", auroraId: "ID_GLAIVE", categories: ["Weapons"], weight: 6,
    weapon: { damage: "1d10", damageType: "slashing", properties: ["Heavy", "Reach", "Two-Handed"], martial: true, proficiencyId: "ID_PROFICIENCY_WEAPON_PROFICIENCY_GLAIVE" } },
  { id: "chain", name: "Chain Mail", elementType: "Armor", auroraId: "ID_CHAIN", categories: ["Armor"], weight: 55, slot: "body",
    armor: { kind: "Heavy", armorClass: 16, strengthRequirement: 13, stealthDisadvantage: true } },
  { id: "leather", name: "Leather Armor", elementType: "Armor", auroraId: "ID_LEATHER", categories: ["Armor"], weight: 10, armor: { kind: "Light", armorClass: 11 } },
  { id: "breastplate", name: "Breastplate", elementType: "Armor", auroraId: "ID_BREASTPLATE", categories: ["Armor"], weight: 20, armor: { kind: "Medium", armorClass: 14 } },
  { id: "shield", name: "Shield", elementType: "Armor", auroraId: "ID_SHIELD", categories: ["Armor"], weight: 6, armor: { kind: "Shield", armorClass: 2 } },
  { id: "chainshirt", name: "Chain Shirt", elementType: "Armor", auroraId: "ID_CHAIN_SHIRT", categories: ["Armor"], weight: 20, armor: { kind: "Medium", armorClass: 13 } },
  { id: "weapon+1", name: "Weapon, +1", elementType: "Magic Item", auroraId: "ID_WEAPON_1", categories: ["Magic Weapons", "Weapons"],
    magic: { rarity: "Uncommon", enhancement: 1 }, base: { kind: "Weapon", rule: "ID_…", nameFormat: "{{parent}} +{{enhancement}}" } },
  { id: "flametongue", name: "Flame Tongue", elementType: "Magic Item", auroraId: "ID_FLAME", categories: ["Magic Weapons", "Weapons"],
    magic: { rarity: "Rare", attunement: true }, base: { kind: "Weapon", rule: "ID_…", nameFormat: "Flame Tongue {{parent}}" } },
  { id: "cloak", name: "Cloak of Protection", elementType: "Magic Item", auroraId: "ID_CLOAK", categories: ["Wondrous Items"], slot: "shoulders",
    magic: { rarity: "Uncommon", attunement: true }, hasRules: true, effects: ["+1 to all saving throws", "+1 AC"] },
  { id: "bag", name: "Bag of Holding", elementType: "Magic Item", auroraId: "ID_BAG", categories: ["Wondrous Items"], weight: 15, magic: { rarity: "Uncommon" },
    container: { capacityLb: 500, weightless: true } },
  { id: "backpack", name: "Backpack", elementType: "Item", auroraId: "ID_BACKPACK", categories: ["Adventuring Gear"], weight: 5, container: { capacityLb: 30 } },
  { id: "cart", name: "Cart", elementType: "Item", auroraId: "ID_CART", categories: ["Mounts & Vehicles"], weight: 200, excludeEncumbrance: true, container: { detached: true } },
  { id: "rope", name: "Rope", elementType: "Item", auroraId: "ID_ROPE", categories: ["Adventuring Gear"], weight: 5 },
  { id: "ingot", name: "Gold Ingot", elementType: "Item", auroraId: "ID_INGOT", categories: ["Trade Goods"], weight: 1, stackable: true },
];
const catalog = new Map(items.map((i) => [i.id, i]));

const entry = (id: string, elementId: string, more: Partial<InventoryEntry> = {}): InventoryEntry => ({ id, elementId, quantity: 1, ...more });
const inv = (...entries: InventoryEntry[]): Inventory => ({ items: entries, coins: {} });

function facts(scores: Partial<Record<"STR" | "DEX" | "CON" | "INT" | "WIS" | "CHA", number>>, stats: Record<string, number> = {}, has: string[] = []): CharacterFacts {
  return {
    mod: (a) => Math.floor(((scores[a] ?? 10) - 10) / 2),
    proficiencyBonus: 3,
    stat: (n) => stats[n],
    statNames: Object.keys(stats),
    has: new Set(has),
  };
}

describe("names", () => {
  it("formats a magic item on its base like Aurora", () => {
    expect(displayName(entry("a", "weapon+1", { baseElementId: "longsword" }), catalog.get("weapon+1"), catalog.get("longsword"))).toBe("Longsword +1");
    expect(displayName(entry("b", "flametongue", { baseElementId: "rapier" }), catalog.get("flametongue"), catalog.get("rapier"))).toBe("Flame Tongue Rapier");
  });
  it("prefers the player's own name", () => {
    expect(displayName(entry("a", "longsword", { name: "Oathkeeper" }), catalog.get("longsword"))).toBe("Oathkeeper");
  });
});

describe("weight", () => {
  it("counts items, quantities and coins (50 to the pound)", () => {
    const w = weight({ items: [entry("r", "rope", { quantity: 2 }), entry("s", "longsword")], coins: { gp: 100 } }, catalog, 10);
    expect(w.carried).toBe(15);
    expect(w.coins).toBe(2);
    expect(w.capacity).toBe(150);
    expect(w.pushDragLift).toBe(300);
    expect(w.encumbered).toBe(false);
  });

  it("counts a backpack and what is in it", () => {
    const w = weight(inv(entry("p", "backpack"), entry("r", "rope", { containerId: "p", quantity: 2 })), catalog, 10);
    expect(w.carried).toBe(15);
    expect(w.contents.get("p")).toBe(10);
  });

  it("lets a Bag of Holding weigh only itself, however deep things are inside it", () => {
    const w = weight(inv(entry("b", "bag"), entry("p", "backpack", { containerId: "b" }), entry("i", "ingot", { containerId: "p", quantity: 40 })), catalog, 10);
    expect(w.carried).toBe(15);
  });

  it("leaves out mounts and vehicles and what is loaded on them, and stored things", () => {
    const w = weight(inv(entry("c", "cart"), entry("i", "ingot", { containerId: "c", quantity: 100 }), entry("r", "rope", { stored: true })), catalog, 10);
    expect(w.carried).toBe(0);
  });

  it("flags containers holding more than they can", () => {
    const w = weight(inv(entry("p", "backpack"), entry("i", "ingot", { containerId: "p", quantity: 31 })), catalog, 20);
    expect(w.overfull).toEqual(["p"]);
  });

  it("says when the character is over their carrying capacity", () => {
    expect(weight(inv(entry("i", "ingot", { quantity: 151 })), catalog, 10).encumbered).toBe(true);
  });

  it("has a capacity by the creature's size: half for Tiny, the same for Small and Medium, doubled for each size above", () => {
    const of = (...marks: string[]) => carryingMultiplier(new Set(marks));
    expect([of("ID_SIZE_TINY"), of("ID_SIZE_SMALL"), of("ID_SIZE_MEDIUM"), of("ID_SIZE_LARGE"), of("ID_SIZE_HUGE"), of("ID_SIZE_GARGANTUAN")]).toEqual([0.5, 1, 1, 2, 4, 8]);
    // a species whose content names no size counts as Medium
    expect(of()).toBe(1);
  });

  it("counts Powerful Build as one size larger, which gives a Small creature nothing, and doubles it for the Totem Warrior's bear", () => {
    const larger = "ID_INTERNAL_GRANTS_WEIGHT_CAPACITY_COUNTS_AS_LARGER", doubled = "ID_INTERNAL_GRANTS_WEIGHT_CAPACITY_DOUBLED";
    expect(carryingMultiplier(new Set(["ID_SIZE_MEDIUM", larger]))).toBe(2);
    expect(carryingMultiplier(new Set(["ID_SIZE_SMALL", larger]))).toBe(1);
    expect(carryingMultiplier(new Set(["ID_SIZE_TINY", larger]))).toBe(1);
    expect(carryingMultiplier(new Set(["ID_SIZE_MEDIUM", doubled]))).toBe(2);
    expect(carryingMultiplier(new Set(["ID_SIZE_MEDIUM", larger, doubled]))).toBe(4);
    // a goliath with Strength 16: 16 × 15 × 2
    const w = weight(inv(), catalog, 16, carryingMultiplier(new Set(["ID_SIZE_MEDIUM", larger])));
    expect([w.capacity, w.pushDragLift]).toEqual([480, 960]);
  });

  it("weighs a magic item by its own weight, or as what it is made from when it has none", () => {
    const staff: ItemInfo = { id: "staff", name: "Test Staff", elementType: "Magic Item", auroraId: "ID_TEST_STAFF", categories: ["Staffs"], weight: 4, magic: { rarity: "Rare" }, base: { kind: "Weapon", rule: "Longsword" } };
    const blade: ItemInfo = { ...staff, id: "blade", name: "Test Blade", auroraId: "ID_TEST_BLADE", weight: 0 };
    const both = new Map([...catalog, ["staff", staff], ["blade", blade]] as [string, ItemInfo][]);
    expect(weight(inv(entry("s", "staff")), both, 10).carried).toBe(4);
    expect(weight(inv(entry("s", "staff", { baseElementId: "longsword" })), both, 10).carried).toBe(4);
    expect(weight(inv(entry("b", "blade", { baseElementId: "longsword" })), both, 10).carried).toBe(3);
  });

  it("uses a homebrew item's own weight", () => {
    const w = weight(inv({ id: "h", name: "Anvil", quantity: 1, custom: { weight: 100 } }), catalog, 10);
    expect(w.carried).toBe(100);
  });
});

describe("magic weapons with dice of their own", () => {
  it("take their damage from the item and everything else from the base weapon", () => {
    const dagger1d6: ItemInfo = { id: "dawndagger", name: "Dagger of Dawn", elementType: "Magic Item", auroraId: "ID_DAWN_DAGGER", categories: ["Magic Weapons"], magic: { rarity: "Uncommon" } as ItemInfo["magic"], weapon: { damage: "1d6" } };
    const withIt = new Map(catalog).set("dawndagger", dagger1d6);
    const r = resolve(entry("u", "dawndagger", { baseElementId: "dagger" }), withIt);
    expect(r.weapon?.damage).toBe("1d6");
    expect(r.weapon?.damageType).toBe("piercing");
    expect(r.weapon?.properties).toEqual(["Finesse", "Light", "Thrown"]);
    expect(resolve(entry("d", "dagger"), withIt).weapon?.damage).toBe("1d4");
  });

  it("are the weapon they name when the DM gave them without picking one (no base on the entry)", () => {
    const dagger1d6: ItemInfo = {
      id: "dawndagger", name: "Dagger of Dawn", elementType: "Magic Item", auroraId: "ID_DAWN_DAGGER", categories: ["Magic Weapons"],
      magic: { rarity: "Uncommon" } as ItemInfo["magic"], weapon: { damage: "1d6" }, base: { kind: "Weapon", rule: "Dagger" },
    };
    const dagger2024: ItemInfo = { ...catalog.get("dagger")!, id: "dagger24", source: "Player’s Handbook (2024)", weapon: { ...catalog.get("dagger")!.weapon!, mastery: "Nick" } };
    const withIt = new Map(catalog).set("dawndagger", dagger1d6).set("dagger24", dagger2024);
    const r = resolve(entry("u", "dawndagger"), withIt);
    expect(r.weapon).toMatchObject({ damage: "1d6", damageType: "piercing", range: "20/60", properties: ["Finesse", "Light", "Thrown"], mastery: "Nick" });
    expect(r.base?.id).toBe("dagger24");
    expect(r.baseImplied).toBe(true);
    expect(r.name).toBe("Dagger of Dawn");
    // finesse: Dexterity for its attack and damage, like any dagger
    const lines = sheetAttacks(inv(entry("u", "dawndagger", { equipped: "Main Hand" })), withIt, facts({ STR: 8, DEX: 18 }, {}, ["ID_PROFICIENCY_WEAPON_PROFICIENCY_DAGGER"]));
    expect(lines[0]).toMatchObject({ name: "Dagger of Dawn", attack: "+7 vs AC", damage: "1d6+4 piercing" });
  });

  it("add the range and the properties they have of their own to their weapon's", () => {
    // as the server sends them: a figure the item does not say is null
    const own = (id: string, name: string, rule: string, weapon: ItemInfo["weapon"]): [string, ItemInfo] =>
      [id, { id, name, elementType: "Magic Item", auroraId: `ID_${id}`, categories: ["Magic Weapons"], magic: { rarity: "Rare" }, base: { kind: "Weapon", rule }, weapon }];
    const withThem = new Map([
      ...catalog,
      own("dart", "Far Dagger", "Dagger", { damage: "1d4", damageType: "piercing", versatile: null, range: "60/150", properties: ["Thrown"] }),
      own("twin", "Twin Blade", "Longsword", { damage: "1d8", damageType: "slashing", versatile: "1d10", range: null, properties: ["Finesse", "Light", "Versatile"] }),
    ]);
    expect(resolve(entry("a", "dart"), withThem).weapon).toMatchObject({ range: "60/150", properties: ["Finesse", "Light", "Thrown"] });
    expect(resolve(entry("b", "twin"), withThem).weapon).toMatchObject({ versatile: "1d10", properties: ["Versatile", "Finesse", "Light"], martial: true });
    // finesse of its own: Dexterity counts, which no other longsword allows
    const lines = sheetAttacks(inv(entry("b", "twin", { equipped: "Main Hand" })), withThem, facts({ STR: 8, DEX: 18 }, {}, ["ID_PROFICIENCY_WEAPON_PROFICIENCY_LONGSWORD"]));
    expect(lines[0]).toMatchObject({ name: "Twin Blade", attack: "+7 vs AC", damage: "1d8+4 slashing" });
  });

  it("imply no base when their rule is a category of weapons (+1 Weapon)", () => {
    expect(resolve(entry("w", "weapon+1"), catalog).base).toBeUndefined();
  });
});

describe("a magic weapon's +N", () => {
  const proficient = ["ID_PROFICIENCY_WEAPON_PROFICIENCY_MARTIAL_WEAPONS", "ID_PROFICIENCY_WEAPON_PROFICIENCY_SIMPLE_WEAPONS"];
  const morningstar: ItemInfo = { id: "morningstar", name: "Morningstar", elementType: "Weapon", auroraId: "ID_MORNINGSTAR", categories: ["Weapons"], weight: 4,
    weapon: { damage: "1d8", damageType: "piercing", properties: [], martial: true } };
  // Aurora: <set name="weapon">Morningstar</set> and <set name="enhancement">3</set>, a rod rather than a weapon
  const rubyRod: ItemInfo = { id: "rubyrod", name: "Ruby Rod of Asmodeus", elementType: "Magic Item", auroraId: "ID_RUBY_ROD", categories: ["Rods"], weight: 2,
    magic: { rarity: "Artifact", attunement: true, charges: 66, enhancement: 3 }, base: { kind: "Weapon", rule: "Morningstar" } };
  // a magic weapon with a weapon of its own and no base at all (a homebrew or third-party one)
  const boomerang: ItemInfo = { id: "boomerang", name: "Hunter's Boomerang", elementType: "Magic Item", auroraId: "ID_BOOMERANG", categories: ["Magic Weapons"],
    magic: { rarity: "Rare", enhancement: 2 }, weapon: { damage: "1d4", damageType: "bludgeoning", range: "60/120", properties: ["Thrown"], ranged: true } };
  const magicBase: ItemInfo = { ...catalog.get("longsword")!, id: "oathsword", name: "Oath Sword", elementType: "Magic Item", magic: { rarity: "Rare", enhancement: 2 } };
  const withThem = new Map(catalog).set("morningstar", morningstar).set("rubyrod", rubyRod).set("boomerang", boomerang).set("oathsword", magicBase);
  const line = (e: InventoryEntry, scores = { STR: 16 }) => attacks(inv(e), withThem, facts(scores, {}, proficient))[0];

  it("counts when the weapon is the one it names outright, with no base picked (Ruby Rod of Asmodeus)", () => {
    expect(line(entry("r", "rubyrod", { equipped: "Main Hand", attuned: true }))).toMatchObject({ name: "Ruby Rod of Asmodeus", attack: "+9 vs AC", damage: "1d8+6 piercing" });
  });

  it("counts once with that weapon picked as its base", () => {
    expect(line(entry("r", "rubyrod", { baseElementId: "morningstar", attuned: true }))).toMatchObject({ attack: "+9 vs AC", damage: "1d8+6 piercing" });
  });

  it("needs attunement when the item does: not attuned, it is the plain weapon (a Defender held but not attuned)", () => {
    expect(line(entry("r", "rubyrod", { equipped: "Main Hand" }))).toMatchObject({ attack: "+6 vs AC", damage: "1d8+3 piercing" });
    const trace = new TraceRecorder();
    attacks(inv(entry("r", "rubyrod")), withThem, facts({ STR: 16 }, {}, proficient), trace);
    const hit = trace.get(attackKey("r", "to-hit"));
    expect(hit?.final).toBe(6);
    expect(JSON.stringify(hit?.excluded)).toContain("needs attunement");
    // a +N weapon that needs no attunement counts either way
    expect(line(entry("w", "weapon+1", { baseElementId: "longsword" }))).toMatchObject({ attack: "+7 vs AC" });
  });

  it("counts for a magic item that is a weapon itself, with no base", () => {
    expect(line(entry("b", "boomerang"), { STR: 10, DEX: 16 } as { STR: number })).toMatchObject({ attack: "+8 vs AC", damage: "1d4+5 bludgeoning" });
  });

  it("is the item's own, never its base's as well, and a plain weapon adds nothing", () => {
    expect(line(entry("w", "weapon+1", { baseElementId: "oathsword" }))).toMatchObject({ attack: "+7 vs AC", damage: "1d8+4 slashing" });
    expect(line(entry("s", "longsword"))).toMatchObject({ attack: "+6 vs AC", damage: "1d8+3 slashing" });
  });

  it("shows in the trace as the magic weapon", () => {
    const trace = new TraceRecorder();
    attacks(inv(entry("r", "rubyrod", { attuned: true })), withThem, facts({ STR: 16 }, {}, proficient), trace);
    const hit = trace.get(attackKey("r", "to-hit"));
    expect(hit?.final).toBe(9);
    expect(JSON.stringify(hit)).toContain("Ruby Rod of Asmodeus (magic weapon)");
  });
});

describe("firearms, which the catalog does not mark ranged", () => {
  const proficient = ["ID_PROFICIENCY_WEAPON_PROFICIENCY_MARTIAL_WEAPONS", "ID_PROFICIENCY_WEAPON_PROFICIENCY_SIMPLE_WEAPONS"];
  // as the server sends them: the 2024 Musket with the Ammunition property, the 2014 DMG Pistol with only a range
  const musket: ItemInfo = { id: "musket", name: "Musket", elementType: "Weapon", auroraId: "ID_MUSKET", categories: ["Weapons"], weight: 10,
    weapon: { damage: "1d12", damageType: "piercing", range: "40/120", properties: ["Ammunition", "Loading", "Two-Handed"], mastery: "Slow" } };
  const pistol: ItemInfo = { id: "pistol", name: "Pistol", elementType: "Weapon", auroraId: "ID_DMG_PISTOL", categories: ["Weapons"], weight: 3,
    weapon: { damage: "1d10", damageType: "piercing", range: "30/90", properties: ["Loading"] } };
  const hoopak: ItemInfo = { id: "hoopak", name: "Hoopak", elementType: "Weapon", auroraId: "ID_HOOPAK", categories: ["Weapons"], weight: 2,
    weapon: { damage: "1d6", damageType: "piercing", range: "30/120", properties: ["Finesse", "Special", "Ammunition", "Two-Handed"], martial: true } };
  const ammo: ItemInfo = { id: "ammo+1", name: "Ammunition, +1", elementType: "Magic Item", auroraId: "ID_AMMUNITION_1", categories: ["Ammunition", "Magic Weapons", "Weapons"],
    magic: { rarity: "Uncommon", enhancement: 1 }, stackable: true };
  const withThem = new Map(catalog).set("musket", musket).set("pistol", pistol).set("hoopak", hoopak).set("ammo+1", ammo);
  const strong = facts({ STR: 18, DEX: 14 }, {}, proficient);

  it("are ranged: one Ranged line with Dexterity, no melee or two-handed line", () => {
    for (const id of ["musket", "pistol"]) {
      expect(resolve(entry("f", id), withThem).weapon?.ranged).toBe(true);
      const list = attackModes(inv(entry("f", id, { equipped: id === "musket" ? "Two-Handed" : "Main Hand" })), withThem, strong);
      expect(list.map((m) => [m.mode, m.attack])).toEqual([["Ranged", "+5 vs AC"]]);
    }
    expect(attacks(inv(entry("m", "musket")), withThem, strong)[0]).toMatchObject({ range: "40/120", damage: "1d12+2 piercing" });
  });

  it("shoot magic ammunition too", () => {
    expect(attackModes(inv(entry("p", "pistol"), entry("a", "ammo+1", { name: "Bullets +1" })), withThem, strong).map((m) => [m.name, m.attack])).toEqual([
      ["Pistol", "+5 vs AC"], ["Pistol · Bullets +1", "+6 vs AC"],
    ]);
  });

  it("leave the hoopak (a finesse melee weapon with a sling) and thrown weapons melee", () => {
    expect(resolve(entry("h", "hoopak"), withThem).weapon?.ranged).toBeFalsy();
    expect(resolve(entry("d", "dagger"), withThem).weapon?.ranged).toBeFalsy();
    expect(attackModes(inv(entry("h", "hoopak"), entry("a", "ammo+1")), withThem, strong).map((m) => m.mode)).toEqual(["Two hands"]);
  });
});

describe("magic ammunition", () => {
  const proficient = ["ID_PROFICIENCY_WEAPON_PROFICIENCY_MARTIAL_WEAPONS", "ID_PROFICIENCY_WEAPON_PROFICIENCY_SIMPLE_WEAPONS"];
  // as the server sends the Dungeon Master's Guide's: any ammunition, no base, no weapon of its own
  const ammo = (n: number): ItemInfo => ({ id: `ammo+${n}`, name: `Ammunition, +${n}`, elementType: "Magic Item", auroraId: `ID_AMMUNITION_${n}`,
    categories: ["Ammunition", "Magic Weapons", "Weapons"], magic: { rarity: "Uncommon", enhancement: n }, stackable: true });
  const arrow: ItemInfo = { id: "arrow", name: "Arrow", elementType: "Item", auroraId: "ID_ARROW", categories: ["Ammunition"], weight: 0.05, stackable: true };
  const crossbow: ItemInfo = { id: "crossbow", name: "Crossbow, Light", elementType: "Weapon", auroraId: "ID_LIGHT_CROSSBOW", categories: ["Weapons"], weight: 5,
    weapon: { damage: "1d8", damageType: "piercing", range: "80/320", properties: ["Ammunition", "Loading", "Two-Handed"], ranged: true } };
  const withAmmo = new Map(catalog).set("ammo+1", ammo(1)).set("ammo+2", ammo(2)).set("arrow", arrow).set("crossbow", crossbow);
  const modesOf = (...entries: InventoryEntry[]) => attackModes(inv(...entries), withAmmo, facts({ DEX: 16 }, {}, proficient));

  it("adds a line of its own with its +N to attack and damage, and keeps the plain one", () => {
    const list = modesOf(entry("b", "longbow", { equipped: "Two-Handed" }), entry("a", "ammo+1", { quantity: 20 }));
    expect(list.map((m) => [m.name, m.mode, m.attack, m.damage])).toEqual([
      ["Longbow", "Ranged", "+6 vs AC", "1d8+3 piercing"],
      ["Longbow · Ammunition, +1", "Ranged", "+7 vs AC", "1d8+4 piercing"],
    ]);
    expect(list[1]).toMatchObject({ entryId: "b", itemName: "Longbow", current: true, ammunition: { entryId: "a", enhancement: 1 } });
  });

  it("stacks with the weapon's own +N", () => {
    const list = modesOf(entry("b", "weapon+1", { baseElementId: "longbow" }), entry("a", "ammo+2", { quantity: 10 }));
    expect(list.map((m) => [m.name, m.attack, m.damage])).toEqual([
      ["Longbow +1", "+7 vs AC", "1d8+4 piercing"],
      ["Longbow +1 · Ammunition, +2", "+9 vs AC", "1d8+6 piercing"],
    ]);
  });

  it("is only for what is carried, and each kind once", () => {
    expect(modesOf(entry("b", "longbow"), entry("a", "ammo+1", { stored: true }))).toHaveLength(1);
    expect(modesOf(entry("b", "longbow"), entry("a", "ammo+1", { quantity: 0 }))).toHaveLength(1);
    expect(modesOf(entry("b", "longbow"), entry("a", "ammo+1"), entry("c", "ammo+1"), entry("d", "ammo+2")).map((m) => m.name)).toEqual([
      "Longbow", "Longbow · Ammunition, +1", "Longbow · Ammunition, +2",
    ]);
  });

  it("goes with the weapon that shoots it when it says which (its base or its name), and with none that do not", () => {
    const list = modesOf(entry("b", "longbow"), entry("c", "crossbow"), entry("a", "ammo+1", { baseElementId: "arrow" }), entry("x", "ammo+2", { name: "Bolts +2" }));
    expect(list.map((m) => m.name)).toEqual(["Longbow", "Longbow · Ammunition, +1 (Arrow)", "Crossbow, Light", "Crossbow, Light · Bolts +2"]);
    // plain ammunition and melee or thrown weapons get nothing
    expect(modesOf(entry("d", "dagger"), entry("p", "arrow"), entry("a", "ammo+1")).map((m) => m.name)).toEqual(["Dagger", "Dagger", "Dagger"]);
  });

  it("follows the weapon's own ammunition setting when it has one", () => {
    const odd = new Map(withAmmo).set("bow", { ...catalog.get("longbow")!, id: "bow", name: "Siege Bow", weapon: { ...catalog.get("longbow")!.weapon!, ammunitionId: "ID_ARROW" } });
    const list = attackModes(inv(entry("b", "bow"), entry("a", "ammo+1", { name: "Bolts +1" }), entry("x", "ammo+2", { name: "Arrows +2" })), odd, facts({ DEX: 16 }, {}, proficient));
    expect(list.map((m) => m.name)).toEqual(["Siege Bow", "Siege Bow · Arrows +2"]);
  });
});

describe("equipping and attunement", () => {
  it("offers the slots Aurora would", () => {
    expect(equipSlots(resolve(entry("a", "longsword"), catalog))).toEqual(["Main Hand", "Off Hand", "Two-Handed"]);
    expect(equipSlots(resolve(entry("a", "glaive"), catalog))).toEqual(["Two-Handed"]);
    expect(equipSlots(resolve(entry("a", "chain"), catalog))).toEqual(["Armor"]);
    expect(equipSlots(resolve(entry("a", "shield"), catalog))).toEqual(["Off Hand"]);
    expect(equipSlots(resolve(entry("a", "cloak"), catalog))).toEqual(["Worn"]);
    expect(equipSlots(resolve(entry("a", "rope"), catalog))).toEqual([]);
    expect(equipSlots(resolve(entry("a", "weapon+1", { baseElementId: "rapier" }), catalog))).toEqual(["Main Hand", "Off Hand"]);
  });

  it("counts an item that needs attunement as active only while attuned and worn", () => {
    expect(isActive(resolve(entry("c", "cloak", { equipped: "Worn" }), catalog))).toBe(false);
    expect(isActive(resolve(entry("c", "cloak", { equipped: "Worn", attuned: true }), catalog))).toBe(true);
    // attuned but in the pack, or put away in a container: it does nothing
    expect(isActive(resolve(entry("c", "cloak", { attuned: true }), catalog))).toBe(false);
    expect(isActive(resolve(entry("c", "cloak", { attuned: true, containerId: "bag" }), catalog))).toBe(false);
    expect(isActive(resolve(entry("s", "longsword", { equipped: "Main Hand" }), catalog))).toBe(true);
    expect(isActive(resolve(entry("s", "longsword"), catalog))).toBe(false);
  });

  it("counts an attuned item with no place to be worn at all as active (a custom one, not magic)", () => {
    const r = resolve({ id: "x", quantity: 1, attuned: true, custom: { attunement: true, category: "Trinket" } }, catalog);
    expect(equipSlots(r)).toEqual([]);
    expect(isActive(r)).toBe(true);
  });

  it("warns about hands, armor and attunement", () => {
    const problems = equipProblems(
      inv(
        entry("g", "glaive", { equipped: "Two-Handed" }),
        entry("s", "shield", { equipped: "Off Hand" }),
        entry("a", "chain", { equipped: "Armor" }),
        entry("b", "leather", { equipped: "Armor" }),
        entry("c1", "cloak", { attuned: true }),
        entry("c2", "cloak", { attuned: true }),
        entry("c3", "cloak", { attuned: true }),
        entry("c4", "cloak", { attuned: true }),
      ),
      catalog,
    );
    expect(problems.hands).toBe(3);
    expect(problems.messages).toHaveLength(3);
  });

  it("takes the attunement limit from attunement:max (artificers), else 3", () => {
    expect(attunementMax({ stat: () => undefined })).toBe(3);
    expect(attunementMax({ stat: (n) => (n === "attunement:max" ? 5 : undefined) })).toBe(5);
  });
});

describe("armor class", () => {
  it("is 10 + DEX without armor", () => {
    expect(armorClass(inv(), catalog, facts({ DEX: 14 })).total).toBe(12);
  });

  it("does not take a negative DEX from heavy armor's AC (it ignores DEX either way)", () => {
    expect(armorClass(inv(entry("a", "chain", { equipped: "Armor" })), catalog, facts({ DEX: 8 })).total).toBe(16);
  });

  it("counts only armor that is worn: a suit carried in the pack leaves AC at 10 + DEX", () => {
    expect(armorClass(inv(entry("a", "chain")), catalog, facts({ DEX: 14 })).total).toBe(12);
    expect(armorClass(inv(entry("a", "leather", { equipped: null })), catalog, facts({ DEX: 14 })).total).toBe(12);
  });

  it("adds all of DEX to light armor, at most 2 to medium, none to heavy", () => {
    expect(armorClass(inv(entry("a", "leather", { equipped: "Armor" })), catalog, facts({ DEX: 18 })).total).toBe(15);
    expect(armorClass(inv(entry("a", "breastplate", { equipped: "Armor" })), catalog, facts({ DEX: 18 })).total).toBe(16);
    expect(armorClass(inv(entry("a", "breastplate", { equipped: "Armor" })), catalog, facts({ DEX: 18 }, { "ac:armored:dexterity:cap": 3 })).total).toBe(17);
    const heavy = armorClass(inv(entry("a", "chain", { equipped: "Armor" })), catalog, facts({ DEX: 18 }));
    expect(heavy.total).toBe(16);
    expect(heavy.stealthDisadvantage).toBe(true);
  });

  it("has no Stealth disadvantage in armor that is mithral (its mark), and keeps the rest of the armor", () => {
    const heavy = armorClass(inv(entry("a", "chain", { equipped: "Armor" })), catalog, facts({ DEX: 18 }, {}, ["ID_INTERNAL_GRANTS_IGNORE_STEALTH_DISADVANTAGE"]));
    expect([heavy.total, heavy.stealthDisadvantage]).toEqual([16, false]);
  });

  it("does not count armor that is only carried", () => {
    expect(armorClass(inv(entry("a", "chain")), catalog, facts({ DEX: 12 })).total).toBe(11);
  });

  it("adds a shield, and magic from the statistics of active items", () => {
    const ac = armorClass(
      inv(entry("a", "chain", { equipped: "Armor" }), entry("s", "shield", { equipped: "Off Hand" })),
      catalog,
      // the engine's ac:shield holds the shield's own +2 as well: 3 for a +1 shield
      facts({}, { "ac:armored:enhancement": 1, "ac:shield": 3, "ac:misc": 1 }),
    );
    expect(ac.total).toBe(16 + 1 + 2 + 1 + 1);
    expect(ac.parts.map((p) => p.label)).toEqual(["Chain Mail", "Magic armor", "Shield", "Magic shield", "Other bonuses"]);
  });

  it("counts a whole magic shield given without a base as a shield (Spellguard, Sentinel, Shield of the Cavalier)", () => {
    const spellguard: ItemInfo = { id: "spellguard", name: "Spellguard Shield", elementType: "Magic Item", auroraId: "ID_SPELLGUARD", categories: ["Armor"],
      magic: { rarity: "Very Rare", attunement: true }, base: { kind: "Armor", rule: "ID_INTERNAL_ARMOR_GROUP_SHIELD" } };
    const cavalier: ItemInfo = { ...spellguard, id: "cavalier", name: "Shield of the Cavalier", auroraId: "ID_CAVALIER", hasRules: true };
    const withThem = new Map(catalog).set("spellguard", spellguard).set("cavalier", cavalier);
    const r = resolve(entry("g", "spellguard"), withThem);
    expect([r.armor?.kind, r.base?.id, r.baseImplied, r.name]).toEqual(["Shield", "shield", true, "Spellguard Shield"]);
    expect(equipSlots(r)).toEqual(["Off Hand"]);
    expect(armorClass(inv(entry("g", "spellguard", { equipped: "Off Hand", attuned: true })), withThem, facts({})).total).toBe(12);
    // the Cavalier's rule (ac:shield 2, its magic): the shield's +2 and the +2 on top, as with a base picked
    expect(armorClass(inv(entry("c", "cavalier", { equipped: "Off Hand", attuned: true })), withThem, facts({}, { "ac:shield": 2 })).total).toBe(14);
    expect(armorClass(inv(entry("c", "cavalier", { baseElementId: "shield", equipped: "Off Hand", attuned: true })), withThem, facts({}, { "ac:shield": 2 })).total).toBe(14);
    // armor named outright (Dragon Scale Mail's Scale Mail) was already worked out the same way
    const dsm: ItemInfo = { id: "dsm", name: "Dragon Scale Mail (Red)", elementType: "Magic Item", auroraId: "ID_DSM", categories: ["Armor"],
      magic: { rarity: "Very Rare", attunement: true, enhancement: 1 }, base: { kind: "Armor", rule: "Chain Mail" } };
    expect(resolve(entry("m", "dsm"), new Map(catalog).set("dsm", dsm)).armor).toMatchObject({ kind: "Heavy", armorClass: 16 });
    // any other group still needs a pick
    expect(resolve(entry("w", "weapon+1"), catalog).base).toBeUndefined();
  });

  it("counts a magic shield made from a base shield: the base's +2 here, the +1 from its rule", () => {
    const ac = armorClass(inv(entry("a", "chain", { equipped: "Armor" }), entry("s", "weapon+1", { baseElementId: "shield", equipped: "Off Hand" })), catalog, facts({}, { "ac:shield": 1 }));
    expect(ac.total).toBe(16 + 2 + 1);
  });

  it("uses the best unarmored calculation a feature gives (Draconic Resilience)", () => {
    expect(armorClass(inv(), catalog, facts({ DEX: 12 }, { "ac:draconic-resilience": 14 })).total).toBe(14);
    // worn armor replaces it
    expect(armorClass(inv(entry("a", "leather", { equipped: "Armor" })), catalog, facts({ DEX: 12 }, { "ac:draconic-resilience": 14 })).total).toBe(12);
  });

  it("counts a plain shield's +2 once, though its rule also puts it in ac:shield (Mira: Chain Shirt 13 + DEX 1 + 2 = 16)", () => {
    const ac = armorClass(inv(entry("a", "chainshirt", { equipped: "Armor" }), entry("s", "shield", { equipped: "Off Hand" })), catalog, facts({ DEX: 12 }, { "ac:shield": 2 }));
    expect(ac.total).toBe(16);
  });

  // an autognome's Armored Casing is "armor casing:ac" in Aurora (no "ac:" prefix): only ac:calculation names it
  const autognome = (dex: number, extra: Record<string, number> = {}) => ({
    ...facts({ DEX: dex }, { "armor-casing:ac": 13 + Math.floor((dex - 10) / 2), "ac:calculation": 13 + Math.floor((dex - 10) / 2), ...extra }),
    statSource: (n: string) => (n === "ac:calculation" ? "Armored Casing" : undefined),
  });

  it("uses Aurora's ac:calculation when the feature's statistic has another name (autognome's Armored Casing)", () => {
    const ac = armorClass(inv(), catalog, autognome(16));
    expect(ac.total).toBe(16);
    expect(ac).toMatchObject({ calculation: "ac:calculation", calculationSource: "Armored Casing" });
    expect(ac.parts[0]).toEqual({ label: "Armored Casing", value: 16 });
    expect(armorClass(inv(entry("s", "shield", { equipped: "Off Hand" })), catalog, autognome(16)).total).toBe(18);
  });

  it("ignores ac:calculation under armor, and keeps a feature's own name when both say the same", () => {
    expect(armorClass(inv(entry("a", "chain", { equipped: "Armor" })), catalog, autognome(16)).total).toBe(16);
    const draconic = armorClass(inv(), catalog, { ...facts({ DEX: 14 }, { "ac:draconic-resilience": 15, "ac:calculation": 15 }), statSource: () => "Level 3: Draconic Resilience" });
    expect(draconic).toMatchObject({ total: 15, calculation: "ac:draconic-resilience", calculationSource: undefined });
  });

  it("names the level-prefixed source without its level", () => {
    const ac = armorClass(inv(), catalog, { ...facts({ DEX: 10 }, { "ac:calculation": 17 }), statSource: () => "Level 1: Natural Armor" });
    expect(ac).toMatchObject({ total: 17, calculationSource: "Natural Armor" });
  });

  it("drops monk-style unarmored defense when a shield is carried", () => {
    const stats = { "ac:unarmored-defense-monk": 17 };
    expect(armorClass(inv(), catalog, facts({ DEX: 16 }, stats)).total).toBe(17);
    expect(armorClass(inv(entry("s", "shield", { equipped: "Off Hand" })), catalog, facts({ DEX: 16 }, stats)).total).toBe(13 + 2);
  });
});

describe("attacks", () => {
  const proficient = ["ID_PROFICIENCY_WEAPON_PROFICIENCY_MARTIAL_WEAPONS", "ID_PROFICIENCY_WEAPON_PROFICIENCY_SIMPLE_WEAPONS"];

  it("matches Aurora's glaive line, except reach: 10 ft by the rules where Aurora prints 5 ft (STR 14, proficiency +3)", () => {
    const [glaive] = attacks(inv(entry("g", "glaive", { equipped: "Two-Handed" })), catalog, facts({ STR: 14 }, {}, ["ID_PROFICIENCY_WEAPON_PROFICIENCY_GLAIVE"]));
    expect(glaive).toMatchObject({ name: "Glaive", range: "10 ft", attack: "+5 vs AC", damage: "1d10+2 slashing" });
    expect(glaive.properties.join(", ")).toBe("Heavy, Reach, Two-Handed");
  });

  it("uses DEX for ranged weapons and the better of STR and DEX for finesse", () => {
    const list = attacks(inv(entry("b", "longbow"), entry("r", "rapier")), catalog, facts({ STR: 8, DEX: 16 }, {}, proficient));
    expect(list.find((a) => a.name === "Longbow")).toMatchObject({ attack: "+6 vs AC", damage: "1d8+3 piercing", range: "150/600" });
    expect(list.find((a) => a.name === "Rapier")).toMatchObject({ attack: "+6 vs AC", damage: "1d8+3 piercing", range: "5 ft" });
  });

  it("uses the ability the player chose for a weapon (a Pact of the Blade longsword with Charisma)", () => {
    const pact = { STR: 8, DEX: 12, CHA: 18 } as const;
    const [sword] = attacks(inv(entry("s", "longsword", { equipped: "Main Hand", ability: "CHA" })), catalog, facts(pact, {}, proficient));
    expect(sword).toMatchObject({ attack: "+7 vs AC", damage: "1d8+4 slashing" });
    const modes = attackModes(inv(entry("s", "longsword", { equipped: "Main Hand", ability: "CHA" })), catalog, facts(pact, {}, proficient));
    expect(modes.find((m) => m.mode === "Two hands")).toMatchObject({ attack: "+7 vs AC", damage: "1d10+4 slashing" });
    // left to the rules, it is Strength again
    expect(attacks(inv(entry("s", "longsword", { equipped: "Main Hand" })), catalog, facts(pact, {}, proficient))[0].attack).toBe("+2 vs AC");
  });

  it("keeps a chosen ability even where the rules would pick the better one (Strength on a rapier)", () => {
    const [rapier] = attacks(inv(entry("r", "rapier", { ability: "STR" })), catalog, facts({ STR: 12, DEX: 18 }, {}, proficient));
    expect(rapier).toMatchObject({ attack: "+4 vs AC", damage: "1d8+1 piercing" });
  });

  it("explains a chosen ability in the attack's trace", () => {
    const trace = new TraceRecorder();
    attacks(inv(entry("s", "longsword", { ability: "WIS" })), catalog, facts({ WIS: 16 }, {}, proficient), trace);
    const hit = trace.get("attack:s:to-hit")!;
    expect(JSON.stringify(hit)).toContain("Wisdom modifier");
    expect(JSON.stringify(hit)).toContain("Wisdom chosen for this weapon");
  });

  it("leaves out proficiency the character does not have", () => {
    const [sword] = attacks(inv(entry("s", "longsword")), catalog, facts({ STR: 14 }));
    expect(sword.attack).toBe("+2 vs AC");
    expect(sword.proficient).toBe(false);
  });

  it("uses versatile dice two-handed, and the full modifier off-hand, like Aurora", () => {
    const list = attacks(inv(entry("a", "longsword", { equipped: "Two-Handed" }), entry("b", "dagger", { equipped: "Off Hand" })), catalog, facts({ STR: 16 }, {}, proficient));
    expect(list.find((a) => a.entryId === "a")!.damage).toBe("1d10+3 slashing");
    expect(list.find((a) => a.entryId === "b")).toMatchObject({ damage: "1d4+3 piercing", range: "20/60" });
  });

  it("lists the weapon mastery with the properties, like Aurora's \"Finesse, Vex\"", () => {
    const mastered = new Map(catalog);
    mastered.set("rapier", { ...catalog.get("rapier")!, weapon: { ...catalog.get("rapier")!.weapon!, mastery: "Vex" } });
    const [rapier] = attacks(inv(entry("r", "rapier", { equipped: "Main Hand" })), mastered, facts({ DEX: 16 }, {}, proficient));
    expect(rapier.properties.join(", ")).toBe("Finesse, Vex");
  });

  it("always shows the damage modifier, like Aurora's 1d8+0", () => {
    const [sword] = attacks(inv(entry("s", "longsword", { equipped: "Main Hand" })), catalog, facts({ STR: 10 }, {}, proficient));
    expect(sword.damage).toBe("1d8+0 slashing");
  });

  it("puts the listed weapons on the sheet in their order, else the equipped ones once each", () => {
    const listed = inv(entry("a", "longsword", { attack: 2 }), entry("b", "rapier", { equipped: "Main Hand", attack: 1 }), entry("c", "dagger"));
    expect(sheetAttacks(listed, catalog, facts({})).map((a) => a.name)).toEqual(["Rapier", "Longsword"]);
    const unlisted = inv(entry("a", "dagger", { equipped: "Main Hand" }), entry("b", "dagger"), entry("c", "longbow"), entry("d", "dagger", { equipped: "Off Hand" }));
    expect(sheetAttacks(unlisted, catalog, facts({})).map((a) => a.entryId)).toEqual(["a"]);
  });

  it("adds a magic weapon's +1 to attack and damage, with the base weapon's figures", () => {
    const [sword] = attacks(inv(entry("m", "weapon+1", { baseElementId: "longsword", equipped: "Main Hand" })), catalog, facts({ STR: 16 }, {}, proficient));
    expect(sword).toMatchObject({ name: "Longsword +1", attack: "+7 vs AC", damage: "1d8+4 slashing" });
  });

  // Homebrew page items with a "Magic bonus", as the server catalogs them (HomebrewItemXml + ItemClassifier): a weapon
  // made from a named base, a whole shield whose rules put its own +2 and its +N in ac:shield, armor made from a base
  const homebrew = new Map(catalog);
  homebrew.set("hbblade", { id: "hbblade", name: "Blade of Dawn", elementType: "Magic Item", auroraId: "ID_HB_BLADE", categories: ["Magic Weapons", "Weapons"],
    magic: { rarity: "Artifact", attunement: true, enhancement: 3 }, base: { kind: "Weapon", rule: "Longsword" } });
  homebrew.set("hbshield", { id: "hbshield", name: "Shield of Dawn", elementType: "Magic Item", auroraId: "ID_HB_SHIELD", categories: ["Magic Armor", "Armor"],
    magic: { rarity: "Rare", enhancement: 2 }, armor: { kind: "Shield", armorClass: 2 }, hasRules: true });
  homebrew.set("hbshirt", { id: "hbshirt", name: "Mail of Dusk", elementType: "Magic Item", auroraId: "ID_HB_SHIRT", categories: ["Magic Armor", "Armor"],
    magic: { rarity: "Rare", enhancement: 1 }, base: { kind: "Armor", rule: "Chain Shirt" }, hasRules: true });

  it("adds a homebrew weapon's magic bonus (Blade of Dawn +3) to attack and damage", () => {
    // it needs attunement: its +3 counts once attuned
    const [sword] = attacks(inv(entry("m", "hbblade", { equipped: "Main Hand", attuned: true })), homebrew, facts({ STR: 16 }, {}, proficient));
    expect(sword).toMatchObject({ attack: "+9 vs AC", damage: "1d8+6 slashing" });
  });

  it("counts a homebrew shield's and armor's magic bonus once (ac:shield 2 + 2, ac:armored:enhancement 1)", () => {
    const ac = armorClass(inv(entry("a", "hbshirt", { equipped: "Armor" }), entry("s", "hbshield", { equipped: "Off Hand" })), homebrew, facts({ DEX: 12 }, { "ac:shield": 4, "ac:armored:enhancement": 1 }));
    expect(ac.total).toBe(13 + 1 + 1 + 2 + 2);
    expect(ac.parts.map((p) => [p.label, p.value])).toEqual([["Mail of Dusk", 13], ["Dexterity (max 2)", 1], ["Magic armor", 1], ["Shield of Dawn", 2], ["Magic shield", 2]]);
  });

  it("lists equipped weapons first and leaves out stored ones", () => {
    const list = attacks(inv(entry("a", "dagger"), entry("b", "longsword", { equipped: "Main Hand" }), entry("c", "rapier", { stored: true })), catalog, facts({}));
    expect(list.map((a) => a.name)).toEqual(["Longsword", "Dagger"]);
  });
});

describe("every way to attack with a weapon", () => {
  const proficient = ["ID_PROFICIENCY_WEAPON_PROFICIENCY_MARTIAL_WEAPONS", "ID_PROFICIENCY_WEAPON_PROFICIENCY_SIMPLE_WEAPONS"];
  const modes = (list: ReturnType<typeof attackModes>, name: string) => Object.fromEntries(list.filter((m) => m.name === name).map((m) => [m.mode, m]));

  it("a versatile weapon one- and two-handed, with the grip in use marked", () => {
    const m = modes(attackModes(inv(entry("s", "longsword", { equipped: "Two-Handed" })), catalog, facts({ STR: 16 }, {}, proficient)), "Longsword");
    expect(Object.keys(m)).toEqual(["One hand", "Two hands"]);
    expect([m["One hand"].damage, m["One hand"].current]).toEqual(["1d8+3 slashing", false]);
    expect([m["Two hands"].damage, m["Two hands"].current]).toEqual(["1d10+3 slashing", true]);
  });

  it("a dagger in hand, thrown and off-hand", () => {
    const m = modes(attackModes(inv(entry("d", "dagger", { equipped: "Main Hand" })), catalog, facts({ STR: 8, DEX: 16 }, {}, proficient)), "Dagger");
    expect(Object.keys(m)).toEqual(["One hand", "Thrown", "Off hand"]);
    expect([m.Thrown.range, m.Thrown.damage]).toEqual(["20/60", "1d4+3 piercing"]);
    expect([m["Off hand"].damage, m["Off hand"].action]).toEqual(["1d4+0 piercing", "Bonus Action"]);
  });

  it("Dueling +2 only when no other weapon is held; Two-Weapon Fighting keeps the off-hand modifier", () => {
    const dueling = ["ID_WOTC_PHB24_FEAT_DUELING", ...proficient];
    const alone = modes(attackModes(inv(entry("r", "rapier", { equipped: "Main Hand" })), catalog, facts({ DEX: 16 }, {}, dueling)), "Rapier");
    expect(alone["One hand"].damage).toBe("1d8+5 piercing");
    const both = attackModes(inv(entry("r", "rapier", { equipped: "Main Hand" }), entry("d", "dagger", { equipped: "Off Hand" })), catalog, facts({ DEX: 16 }, {}, dueling));
    expect(modes(both, "Rapier")["One hand"].damage).toBe("1d8+3 piercing");
    const twf = modes(attackModes(inv(entry("d", "dagger", { equipped: "Off Hand" })), catalog, facts({ DEX: 16 }, {}, ["ID_WOTC_PHB_CLASS_FEATURE_FIGHTINGSTYLE_TWOWEAPON_FIGHTING", ...proficient])), "Dagger");
    expect(twf["Off hand"].damage).toBe("1d4+3 piercing");
  });

  it("the sheet's line gets 2024 Dueling's +2 for a one-handed melee weapon held alone, a shield allowed", () => {
    const dueling = ["ID_WOTC_PHB24_FEAT_DUELING", ...proficient];
    const line = (...items: InventoryEntry[]) => attacks(inv(...items), catalog, facts({ STR: 18, DEX: 10 }, {}, dueling));
    const withShield = inv(entry("s", "longsword", { equipped: "Main Hand", attack: 1 }), entry("sh", "shield", { equipped: "Off Hand" }));
    expect(sheetAttacks(withShield, catalog, facts({ STR: 18, DEX: 10 }, {}, dueling))[0].damage).toBe("1d8+6 slashing");
    expect(line(entry("s", "longsword", { equipped: "Two-Handed" }))[0].damage).toBe("1d10+4 slashing");
    const twoWeapons = line(entry("s", "longsword", { equipped: "Main Hand" }), entry("d", "dagger", { equipped: "Off Hand" }));
    expect(twoWeapons.map((a) => a.damage)).toEqual(["1d8+4 slashing", "1d4+4 piercing"]);
    expect(line(entry("s", "longsword"))[0].damage).toBe("1d8+4 slashing");
    expect(line(entry("b", "longbow", { equipped: "Two-Handed" }))[0].damage).toBe("1d8+0 piercing");
  });

  it("2014 Dueling (no rule in Aurora's content, so no melee:damage from the server) adds +2 like 2024's, one hand only", () => {
    const has = ["ID_WOTC_PHB_CLASS_FEATURE_FIGHTINGSTYLE_DUELING", ...proficient];
    const sword = (e: InventoryEntry, ...more: InventoryEntry[]) => attackModes(inv(e, ...more), catalog, facts({ STR: 16 }, {}, has));
    const m = modes(sword(entry("s", "weapon+1", { baseElementId: "longsword", equipped: "Main Hand" })), "Longsword +1");
    expect([m["One hand"].damage, m["Two hands"].damage]).toEqual(["1d8+6 slashing", "1d10+4 slashing"]);
    // the sheet's line (the grip in use): +2 in one hand with a shield, none with a second weapon or in two hands
    const line = (...items: InventoryEntry[]) => attacks(inv(...items), catalog, facts({ STR: 16 }, {}, has))[0].damage;
    expect(line(entry("s", "longsword", { equipped: "Main Hand" }), entry("sh", "shield", { equipped: "Off Hand" }))).toBe("1d8+5 slashing");
    expect(line(entry("s", "longsword", { equipped: "Main Hand" }), entry("d", "dagger", { equipped: "Off Hand" }))).toBe("1d8+3 slashing");
    expect(line(entry("s", "longsword", { equipped: "Two-Handed" }))).toBe("1d10+3 slashing");
    // nothing is taken off the other lines: the off-hand dagger keeps its own figures
    const both = sword(entry("s", "longsword", { equipped: "Main Hand" }), entry("d", "dagger", { equipped: "Off Hand" }));
    expect(modes(both, "Dagger")["Off hand"].damage).toBe("1d4+0 piercing");
    expect(modes(both, "Longsword")["Two hands"].damage).toBe("1d10+3 slashing");
  });

  it("Archery's ranged:attack is for ranged weapons, not a thrown melee weapon; ranged:damage stays with the throw", () => {
    const archery = facts({ STR: 10, DEX: 16 }, { "ranged:attack": 2 }, proficient);
    const dagger = modes(attackModes(inv(entry("d", "weapon+1", { baseElementId: "dagger" })), catalog, archery), "Dagger +1");
    expect([dagger.Thrown.attack, dagger["One hand"].attack]).toEqual(["+7 vs AC", "+7 vs AC"]);
    expect(modes(attackModes(inv(entry("b", "longbow")), catalog, archery), "Longbow").Ranged.attack).toBe("+8 vs AC");
    const thrownDamage = modes(attackModes(inv(entry("d", "dagger")), catalog, facts({ DEX: 16 }, { "ranged:damage": 1 }, proficient)), "Dagger");
    expect([thrownDamage.Thrown.damage, thrownDamage["One hand"].damage]).toEqual(["1d4+4 piercing", "1d4+3 piercing"]);
  });

  it("the Nick mastery makes the off-hand attack part of the Attack action only when the character picked it", () => {
    const nicked = new Map(catalog);
    nicked.set("dagger", { ...catalog.get("dagger")!, weapon: { ...catalog.get("dagger")!.weapon!, mastery: "Nick" } });
    const without = modes(attackModes(inv(entry("d", "dagger", { equipped: "Main Hand" })), nicked, facts({ DEX: 16 }, {}, proficient)), "Dagger");
    expect([without["Off hand"].action, without["Off hand"].masteryKnown]).toEqual(["Bonus Action", false]);
    const picked = modes(attackModes(inv(entry("d", "dagger", { equipped: "Main Hand" })), nicked, facts({ DEX: 16 }, {}, ["ID_WOTC_PHB24_CLASS_FEATURE_MASTERY_PROPERTY_DAGGER_NICK", ...proficient])), "Dagger");
    expect([picked["Off hand"].action, picked["Off hand"].masteryKnown]).toEqual(["Attack", true]);
  });

  it("Archery and per-weapon bonuses from the character's statistics, as Aurora names them", () => {
    const list = attacks(inv(entry("b", "longbow"), entry("s", "longsword")), catalog, facts({ STR: 10, DEX: 16 }, { "ranged:attack": 2, "longsword:attack": 1, "longbow:damage": 2 }, proficient));
    expect(list.find((a) => a.name === "Longbow")).toMatchObject({ attack: "+8 vs AC", damage: "1d8+5 piercing" });
    expect(list.find((a) => a.name === "Longsword")).toMatchObject({ attack: "+4 vs AC", damage: "1d8+0 slashing" });
  });
});

describe("grouping for the Equipment tab", () => {
  it("puts things where they are, containers with their contents and whether those are with the character", () => {
    const g = groupInventory(
      inv(
        entry("s", "longsword", { equipped: "Main Hand" }),
        entry("p", "backpack"),
        entry("r", "rope", { containerId: "p", quantity: 2 }),
        entry("c", "cart"),
        entry("i", "ingot", { containerId: "c", quantity: 10 }),
        entry("b", "bag", { stored: true }),
        entry("d", "dagger", { stored: true }),
      ),
      catalog,
    );
    expect(g.equipped.map((r) => r.entry.id)).toEqual(["s"]);
    expect(g.carried.map((r) => r.entry.id)).toEqual(["p", "c"]);
    expect(g.stored.map((r) => r.entry.id)).toEqual(["b", "d"]);
    const byId = new Map(g.containers.map((c) => [c.container.entry.id, c]));
    expect(byId.get("p")).toMatchObject({ contents: 10, capacity: 30, away: false });
    expect(byId.get("c")).toMatchObject({ contents: 10, away: true });
    expect(byId.get("b")).toMatchObject({ contents: 0, capacity: 500, away: true });
  });
});

// Aurora's Manage → Attacks: an attack written by hand that no item stands behind (synthetic figures)
describe("custom attacks", () => {
  const proficient = ["ID_PROFICIENCY_WEAPON_PROFICIENCY_MARTIAL_WEAPONS", "ID_PROFICIENCY_WEAPON_PROFICIENCY_SIMPLE_WEAPONS"];
  const armorAttack = {
    id: "6f1d2c3b-0000-4000-8000-000000000001",
    name: "Thunder Gauntlets",
    range: "5 ft",
    toHit: "+6 vs AC",
    damage: "1d8+3 thunder",
    ability: "Intelligence",
    description: "Guardian armor: the target has disadvantage on attacks against others.",
  };
  // an artificer with a longsword on the attack list (place 1) and the armor attack after it (place 2)
  const artificer = (): Inventory => ({
    ...inv(entry("sword", "longsword", { equipped: "Main Hand", attack: 1 }), entry("plate", "breastplate", { equipped: "Armor" })),
    customAttacks: [{ ...armorAttack, place: 2 }],
  });

  it("shows an artificer's armor attack that no item stands behind, figures as written", () => {
    const rows = sheetAttacks(artificer(), catalog, facts({ STR: 14, INT: 16 }, {}, proficient));
    expect(rows.map((a) => a.name)).toEqual(["Longsword", "Thunder Gauntlets"]);
    expect(rows[1]).toMatchObject({ custom: true, range: "5 ft", attack: "+6 vs AC", toHit: 6, damage: "1d8+3 thunder", entryId: `custom:${armorAttack.id}` });
    expect(rows[1].properties).toEqual([armorAttack.description]);
  });

  it("keeps the weapon worked out from the item next to it", () => {
    const [sword] = sheetAttacks(artificer(), catalog, facts({ STR: 14 }, {}, proficient));
    expect(sword).toMatchObject({ attack: "+5 vs AC", damage: "1d8+2 slashing" });
    expect(sword.custom).toBeUndefined();
  });

  it("follows Aurora's order when the custom attack comes first", () => {
    const first = { ...artificer(), customAttacks: [{ ...armorAttack, place: 1 }], items: [entry("sword", "longsword", { equipped: "Main Hand", attack: 2 })] };
    expect(sheetAttacks(first, catalog, facts({})).map((a) => a.name)).toEqual(["Thunder Gauntlets", "Longsword"]);
  });

  it("adds custom attacks after the equipped weapons when nothing has a place", () => {
    const unplaced: Inventory = { ...inv(entry("d", "dagger", { equipped: "Main Hand" })), customAttacks: [{ ...armorAttack }] };
    expect(sheetAttacks(unplaced, catalog, facts({})).map((a) => a.name)).toEqual(["Dagger", "Thunder Gauntlets"]);
    expect(sheetAttacks({ ...inv(), customAttacks: [armorAttack] }, catalog, facts({})).map((a) => a.name)).toEqual(["Thunder Gauntlets"]);
  });
});

describe("Aurora's attack list on import", () => {
  const dagger = { identifier: "item-dagger", name: "Dagger", range: "20/60", attack: "+7 vs AC", damage: "1d4+4 piercing", ability: "Dexterity", description: "Finesse, Light, Thrown" };
  // a custom attack as Aurora writes it: no item has its identifier, and no ability attribute
  const gauntlets = { identifier: "custom-1", name: "Thunder Gauntlets", range: "5 ft", attack: "+6 vs AC", damage: "1d8+3 thunder", description: "Guardian armor" };

  it("numbers every displayed attack and keeps only the ones without an item as custom attacks", () => {
    const { places, customAttacks } = auroraAttackList([dagger, gauntlets], new Set(["item-dagger"]));
    expect([...places]).toEqual([["item-dagger", 1], ["custom-1", 2]]);
    expect(customAttacks).toEqual([
      { id: "custom-1", name: "Thunder Gauntlets", range: "5 ft", toHit: "+6 vs AC", damage: "1d8+3 thunder", ability: null, description: "Guardian armor", place: 2 },
    ]);
  });

  it("adds nothing twice when the same file comes in again, and updates the figures", () => {
    const once = auroraAttackList([dagger, gauntlets], new Set(["item-dagger"])).customAttacks;
    const again = auroraAttackList([dagger, { ...gauntlets, damage: "2d8+3 thunder" }], new Set(["item-dagger"]), once).customAttacks;
    expect(again).toHaveLength(1);
    expect(again[0].damage).toBe("2d8+3 thunder");
  });

  it("keeps the attack of a weapon that did not come in, and leaves out hidden ones", () => {
    const { places, customAttacks } = auroraAttackList([{ ...dagger, displayed: false }, dagger, gauntlets], new Set());
    expect(customAttacks.map((a) => [a.name, a.place])).toEqual([["Dagger", 1], ["Thunder Gauntlets", 2]]);
    expect(places.size).toBe(2);
  });

  it("keeps custom attacks added before that this file does not have", () => {
    const stored = [{ id: "older", name: "Bite", toHit: "+4 vs AC", damage: "1d6+2 piercing", place: 3 }];
    expect(auroraAttackList([gauntlets], new Set(), stored).customAttacks.map((a) => a.name)).toEqual(["Bite", "Thunder Gauntlets"]);
  });
});

describe("Martial Arts and monk weapons", () => {
  const monk = [
    ...items,
    { id: "scimitar", name: "Scimitar", elementType: "Weapon", auroraId: "ID_SCIMITAR", categories: ["Weapons"], weight: 3, slot: "onehand",
      weapon: { damage: "1d6", damageType: "slashing", properties: ["Finesse", "Light"], martial: true, mastery: "Nick" } },
    { id: "shortsword", name: "Shortsword", elementType: "Weapon", auroraId: "ID_SHORTSWORD", categories: ["Weapons"], weight: 2,
      weapon: { damage: "1d6", damageType: "piercing", properties: ["Finesse", "Light"], martial: true } },
    { id: "quarterstaff", name: "Quarterstaff", elementType: "Weapon", auroraId: "ID_QUARTERSTAFF", categories: ["Weapons"], weight: 4,
      weapon: { damage: "1d6", damageType: "bludgeoning", versatile: "1d8", properties: ["Versatile"] } },
    { id: "club", name: "Club", elementType: "Weapon", auroraId: "ID_CLUB", categories: ["Weapons"], weight: 2,
      weapon: { damage: "1d4", damageType: "bludgeoning", properties: ["Light"] } },
  ] satisfies ItemInfo[];
  const withMonk = new Map(monk.map((i) => [i.id, i]));
  const proficient = ["ID_PROFICIENCY_WEAPON_PROFICIENCY_MARTIAL_WEAPONS", "ID_PROFICIENCY_WEAPON_PROFICIENCY_SIMPLE_WEAPONS"];
  const monk2024 = (die: number) => facts({ STR: 12, DEX: 18 }, { "martial-arts:dice": die }, [...proficient, "ID_WOTC_PHB24_CLASS_FEATURE_MONK_MARTIAL_ARTS"]);
  const monk2014 = (die: number) => facts({ STR: 12, DEX: 18 }, { "martial-arts:dice": die }, [...proficient, "ID_WOTC_PHB_CLASS_FEATURE_MONK_MARTIAL_ARTS"]);
  const twin = inv(entry("dusk", "scimitar", { equipped: "Main Hand", name: "Dusk" }), entry("hush", "scimitar", { equipped: "Off Hand", name: "Hush" }));

  it("2024: two scimitars (martial, Light) roll the level 5 die with Dexterity, on the sheet and on every grip", () => {
    expect(attacks(twin, withMonk, monk2024(8)).map((a) => [a.name, a.attack, a.damage])).toEqual([
      ["Dusk", "+7 vs AC", "1d8+4 slashing"],
      ["Hush", "+7 vs AC", "1d8+4 slashing"],
    ]);
    const modes = attackModes(twin, withMonk, monk2024(8));
    // each named blade lists its grips; the Light property's extra attack still adds no positive modifier
    expect(modes.map((m) => [m.name, m.mode, m.damage])).toEqual([
      ["Dusk", "One hand", "1d8+4 slashing"],
      ["Dusk", "Off hand", "1d8+0 slashing"],
      ["Hush", "One hand", "1d8+4 slashing"],
      ["Hush", "Off hand", "1d8+0 slashing"],
    ]);
    expect(modes[0].notes).toContain("Martial Arts: d8 damage die, the better of Strength and Dexterity");
  });

  it("Martial Arts only replaces a smaller die: a two-handed quarterstaff keeps its d8 while the die is a d6", () => {
    const staff = inv(entry("q", "quarterstaff", { equipped: "Two-Handed" }));
    expect(attacks(staff, withMonk, monk2024(6))[0].damage).toBe("1d8+4 bludgeoning");
    expect(attacks(staff, withMonk, monk2024(10))[0].damage).toBe("1d10+4 bludgeoning");
  });

  it("2014: a shortsword is a monk weapon, a scimitar is not", () => {
    const sword = attacks(inv(entry("s", "shortsword", { equipped: "Main Hand" })), withMonk, monk2014(6))[0];
    expect(sword.damage).toBe("1d6+4 piercing");
    const club = attacks(inv(entry("c", "club", { equipped: "Main Hand" })), withMonk, monk2014(6))[0];
    expect([club.attack, club.damage]).toEqual(["+7 vs AC", "1d6+4 bludgeoning"]);
    expect(attacks(inv(entry("s", "scimitar", { equipped: "Main Hand" })), withMonk, monk2014(6))[0].damage).toBe("1d6+4 slashing"); // finesse, not Martial Arts
    expect(attacks(inv(entry("s", "scimitar", { equipped: "Main Hand" })), withMonk, monk2014(8))[0].damage).toBe("1d6+4 slashing");
  });

  it("no Martial Arts in armor, with a shield or holding a weapon that is not a monk weapon", () => {
    const club = (more: InventoryEntry[]) => attacks(inv(entry("c", "club", { equipped: "Main Hand" }), ...more), withMonk, monk2024(8)).find((a) => a.entryId === "c")!;
    expect(club([]).damage).toBe("1d8+4 bludgeoning");
    expect(club([entry("a", "leather", { equipped: "Armor" })]).damage).toBe("1d4+1 bludgeoning");
    expect(club([entry("s", "shield", { equipped: "Off Hand" })]).damage).toBe("1d4+1 bludgeoning");
    expect(club([entry("r", "rapier", { equipped: "Off Hand" })]).damage).toBe("1d4+1 bludgeoning");
    expect(club([entry("r", "rapier")]).damage).toBe("1d8+4 bludgeoning"); // carried, not held
  });

  it("characters without Martial Arts, and ranged weapons, are unchanged", () => {
    expect(attacks(twin, withMonk, facts({ STR: 12, DEX: 18 }, {}, proficient))[0].damage).toBe("1d6+4 slashing");
    expect(attacks(inv(entry("b", "longbow", { equipped: "Two-Handed" })), withMonk, monk2024(8))[0].damage).toBe("1d8+4 piercing");
  });
});
