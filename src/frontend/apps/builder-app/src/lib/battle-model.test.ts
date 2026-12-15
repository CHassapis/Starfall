import { describe, expect, it } from "vitest";
import type { SheetData } from "@/lib/api/sheet";
import { buildBattleModel, explainResource } from "@/lib/battle-model";
import { resourceTraceKey, type CustomResource } from "@/lib/rules/battle";
import { sheetAttackLines } from "@/lib/sheet-model";
import { attackModes, type CharacterFacts, type Inventory, type ItemInfo } from "@/lib/rules/items";

// a synthetic artificer: an equipped longsword, and an armor attack written by hand in Aurora (no item behind it)
const longsword: ItemInfo = {
  id: "longsword", name: "Longsword", elementType: "Weapon", auroraId: "ID_LONGSWORD", categories: ["Weapons"], weight: 3, slot: "onehand",
  weapon: { damage: "1d8", damageType: "slashing", versatile: "1d10", properties: ["Versatile"], martial: true },
};
const catalog = new Map([[longsword.id, longsword]]);
const facts: CharacterFacts = {
  mod: (a) => ({ STR: 2, INT: 3 })[a as "STR" | "INT"] ?? 0,
  proficiencyBonus: 3,
  stat: () => undefined,
  statNames: [],
  has: new Set(["ID_PROFICIENCY_WEAPON_PROFICIENCY_MARTIAL_WEAPONS"]),
};
const inventory: Inventory = {
  items: [{ id: "sword", elementId: "longsword", quantity: 1, equipped: "Main Hand", attack: 1 }],
  coins: {},
  customAttacks: [{ id: "custom-1", name: "Thunder Gauntlets", range: "5 ft", toHit: "+6 vs AC", damage: "1d8+3 thunder", description: "Guardian armor", place: 2 }],
};

function sheet(inv: Inventory): SheetData {
  return {
    edition: "2024",
    abilities: [{ abbreviation: "STR", calculatedModifier: 2 }, { abbreviation: "INT", calculatedModifier: 3 }],
    proficiencyBonus: 3,
    skills: [],
    spellcasting: [],
    features: [],
    speciesTraits: [],
    backgroundFeature: null,
    cardSpells: [],
    items: [],
    speeds: { walk: 30 },
    attacks: sheetAttackLines(inv, catalog, facts),
    attackModes: attackModes(inv, catalog, facts),
  } as unknown as SheetData;
}

describe("custom attacks in the Battle Action Simulator", () => {
  it("offers an armor attack that no item stands behind, with its written figures, next to the weapons", () => {
    const model = buildBattleModel(sheet(inventory));
    expect(model.weapons.map((w) => w.name)).toContain("Longsword");
    const gauntlets = model.weapons.find((w) => w.name === "Thunder Gauntlets");
    expect(gauntlets).toMatchObject({ bonus: 6, range: "5 ft", melee: true, notes: ["Guardian armor"], properties: [] });
    expect(gauntlets?.roll).toEqual({ dice: [{ count: 1, sides: 8 }], bonus: 3, type: "thunder" });
  });

  it("offers it when the character carries no weapon at all", () => {
    const model = buildBattleModel(sheet({ ...inventory, items: [] }));
    expect(model.weapons.map((w) => w.name)).toEqual(["Thunder Gauntlets"]);
  });
});

it("uses edited custom figures in the sheet/PDF data and battle, then removes deleted attacks", async () => {
  const { saveCustomAttack, removeCustomAttack } = await import("@/lib/rules/custom-attacks");
  const edited = { ...inventory, ...saveCustomAttack(inventory, { ...inventory.customAttacks![0], name: "Frost Gauntlets", damage: "2d8+4 cold", toHit: "+8 vs AC" }, false) };
  expect(sheet(edited).attacks.find((a) => a.name === "Frost Gauntlets")).toMatchObject({ damage: "2d8+4 cold", attack: "+8 vs AC" });
  expect(buildBattleModel(sheet(edited)).weapons.find((a) => a.name === "Frost Gauntlets")).toMatchObject({ bonus: 8, roll: { dice: [{ count: 2, sides: 8 }], bonus: 4, type: "cold" } });
  const removed = { ...edited, ...removeCustomAttack(edited, "custom-1") };
  expect(sheet(removed).attacks.map((a) => a.name)).toEqual(["Longsword"]);
  expect(buildBattleModel(sheet(removed)).weapons.some((a) => a.name === "Frost Gauntlets")).toBe(false);
});

describe("magic ammunition in the Battle Action Simulator", () => {
  it("is a ranged weapon line of its own, with the ammunition's +N, next to the plain one", () => {
    const longbow: ItemInfo = { id: "longbow", name: "Longbow", elementType: "Weapon", auroraId: "ID_LONGBOW", categories: ["Weapons"], weight: 2,
      weapon: { damage: "1d8", damageType: "piercing", range: "150/600", properties: ["Ammunition", "Heavy", "Two-Handed"], martial: true, ranged: true } };
    const arrows: ItemInfo = { id: "ammo+1", name: "Ammunition, +1", elementType: "Magic Item", auroraId: "ID_AMMUNITION_1", categories: ["Ammunition", "Magic Weapons", "Weapons"],
      magic: { rarity: "Uncommon", enhancement: 1 }, stackable: true };
    const withBow = new Map([[longbow.id, longbow], [arrows.id, arrows]]);
    const inv: Inventory = { items: [{ id: "bow", elementId: "longbow", quantity: 1, equipped: "Two-Handed" }, { id: "a", elementId: "ammo+1", quantity: 20 }], coins: {} };
    const model = buildBattleModel({ ...sheet({ items: [], coins: {} }), attackModes: attackModes(inv, withBow, facts) });
    const bows = model.weapons.filter((w) => w.entryId === "bow");
    expect(bows.map((w) => [w.name, w.mode, w.melee, w.bonus, w.roll.bonus])).toEqual([
      ["Longbow", "Ranged", false, 3, 0],
      ["Longbow · Ammunition, +1", "Ranged", false, 4, 1],
    ]);
    expect(bows.map((w) => w.itemName)).toEqual([undefined, "Longbow"]);
    expect(model.opportunity?.name).toBe("Unarmed Strike");
  });

  it("firearms are ranged lines and never the opportunity attack, however strong the character", () => {
    const musket: ItemInfo = { id: "musket", name: "Musket", elementType: "Weapon", auroraId: "ID_MUSKET", categories: ["Weapons"], weight: 10,
      weapon: { damage: "1d12", damageType: "piercing", range: "40/120", properties: ["Ammunition", "Loading", "Two-Handed"] } };
    const pistol: ItemInfo = { id: "pistol", name: "Pistol", elementType: "Weapon", auroraId: "ID_DMG_PISTOL", categories: ["Weapons"], weight: 3,
      weapon: { damage: "1d10", damageType: "piercing", range: "30/90", properties: ["Loading"] } };
    const guns = new Map([[musket.id, musket], [pistol.id, pistol]]);
    const strong: CharacterFacts = { ...facts, mod: (a) => ({ STR: 5, DEX: 1 })[a as "STR" | "DEX"] ?? 0, has: new Set(["ID_PROFICIENCY_WEAPON_PROFICIENCY_SIMPLE_WEAPONS"]) };
    const inv: Inventory = { items: [{ id: "m", elementId: "musket", quantity: 1, equipped: "Two-Handed" }, { id: "p", elementId: "pistol", quantity: 1 }], coins: {} };
    const model = buildBattleModel({ ...sheet({ items: [], coins: {} }), attackModes: attackModes(inv, guns, strong) });
    expect(model.weapons.map((w) => [w.name, w.mode, w.melee, w.bonus])).toEqual([
      ["Musket", undefined, false, 4],
      ["Pistol", undefined, false, 4],
    ]);
    expect(model.opportunity?.name).toBe("Unarmed Strike");
  });
});

describe("spells with no class spellcasting", () => {
  it("add what items give every caster's spells (Wand of the War Mage +2) to a feat's spell", () => {
    const spell = { name: "Ray of Sickness", level: 1, school: "Necromancy", time: "1 action", range: "60 feet", duration: "Instantaneous", components: "V, S",
      concentration: false, ritual: false, description: "", origin: "Fey Touched (Intelligence)", source: "", ability: "Intelligence" };
    const base = { ...sheet({ items: [], coins: {} }), spellcasting: [], cardSpells: [spell] } as SheetData;
    expect(buildBattleModel(base).spells[0]).toMatchObject({ attackBonus: 6, saveDc: 14 });
    expect(buildBattleModel({ ...base, spellBonus: { attack: 2, dc: 2 } }).spells[0]).toMatchObject({ attackBonus: 8, saveDc: 16 });
  });
});

describe("the player's own resources", () => {
  // a made-up level 7 character: Paladin 5, Wizard 2, Charisma +2
  const data = { ...sheet({ ...inventory, items: [] }), level: 7, classLevels: [{ name: "Paladin", level: 5 }, { name: "Wizard", level: 2 }], abilities: [{ abbreviation: "CHA", calculatedModifier: 2 }], features: [{ title: "Lucky", usage: "3/Long Rest", text: "" }] } as SheetData;
  const pool: CustomResource = { id: "p1", name: "Test Hands", max: { from: "class-level", className: "paladin", times: 5 }, recharge: "long" };
  const spender: CustomResource = { id: "s1", name: "Test Touch", max: { from: "number", value: 1 }, recharge: "long", pool: "Test Hands", cost: 5 };
  const lucky: CustomResource = { id: "l1", name: "Lucky", max: { from: "ability", ability: "CHA", atLeast: 1 }, recharge: "dawn" };

  it("are listed with the sheet's features, the same in every view that builds the model", () => {
    const model = buildBattleModel(data, [pool, spender, lucky]);
    const own = model.features.filter((f) => f.resource);
    // 5 × Paladin level 5 = 25; Charisma +2
    expect(own.map((f) => [f.title, f.usesKey, f.parsedUsage, f.cost])).toEqual([
      ["Test Hands", "custom:p1", { kind: "count", max: 25, recharge: "long" }, 1],
      ["Test Touch", "custom:s1", { kind: "pool", pool: "Test Hands", cost: 5 }, 5],
      ["Lucky", "custom:l1", { kind: "count", max: 2, recharge: "dawn" }, 1],
    ]);
    expect(model.features.filter((f) => f.title === "Lucky").map((f) => f.usesKey ?? f.title)).toEqual(["Lucky", "custom:l1"]);
    expect(buildBattleModel(data).features.some((f) => f.resource)).toBe(false);
    expect(buildBattleModel(data, null).features).toEqual(buildBattleModel(data).features);
  });

  it("explain their maximum as the model works it out", () => {
    const t = explainResource(data, pool)(resourceTraceKey("p1"))!;
    expect([t.label, t.final, t.steps!.map((s) => s.label)]).toEqual(["Test Hands: maximum uses", 25, ["paladin level", "Times 5"]]);
  });
});
