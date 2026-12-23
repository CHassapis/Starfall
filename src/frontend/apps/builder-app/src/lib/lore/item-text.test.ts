import { describe, expect, it } from "vitest";
import { itemSubtitle, valueText } from "./item-text";
import type { LoreEntry } from "./types";

const line = (fields: Record<string, unknown>) => itemSubtitle({ name: "Test", source: "TST", ...fields } as LoreEntry);

describe("an item's type line", () => {
  it("puts the kind, the rarity and the attunement in order", () => {
    expect(line({ _type: "Wondrous Item", wondrous: true, tattoo: true, rarity: "rare", tier: "major", reqAttune: "by a {@class tester}" })).toBe("Wondrous Item (Tattoo), rare, major tier (requires attunement by a tester)");
    expect(line({ _type: "Heavy Armor", rarity: "legendary", reqAttune: true })).toBe("Heavy Armor, legendary (requires attunement)");
    expect(line({ _type: "Rod", rarity: "uncommon", reqAttune: "optional" })).toBe("Rod, uncommon (attunement optional)");
    expect(line({ _type: "Poison", poison: true, poisonTypes: ["contact", "injury"], rarity: "none" })).toBe("Poison (Contact or Injury)");
  });

  it("names a weapon's category with its type, and apart from a type that is no weapon", () => {
    expect(line({ _type: "Melee Weapon", weaponCategory: "martial", rarity: "none" })).toBe("Martial Melee Weapon");
    expect(line({ _type: "Spellcasting Focus", weaponCategory: "simple", staff: true, rarity: "rare" })).toBe("Staff, Spellcasting Focus, Simple Weapon, rare");
    expect(line({ _type: "Ranged Weapon", weaponCategory: "martial", firearm: true, age: "futuristic", rarity: "none" })).toBe("Martial Ranged Weapon, Firearm, Futuristic");
  });

  it("does not print the data's own words for a rarity the book leaves out", () => {
    expect(line({ _type: "Wondrous Item", wondrous: true, rarity: "unknown" })).toBe("Wondrous Item");
    expect(line({ _type: "Wondrous Item", wondrous: true, rarity: "unknown (magic)" })).toBe("Wondrous Item, magic");
    expect(line({ _type: "Wondrous Item", wondrous: true, rarity: "varies" })).toBe("Wondrous Item, rarity varies");
  });

  it("writes prices in the largest whole coin", () => {
    expect([valueText(1500), valueText(50), valueText(5), valueText(150000), valueText(0), valueText(undefined)]).toEqual(["15 gp", "5 sp", "5 cp", "1,500 gp", "", ""]);
  });
});
