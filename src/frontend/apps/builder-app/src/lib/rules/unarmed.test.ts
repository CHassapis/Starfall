import { describe, expect, it } from "vitest";
import { withUnarmedStrike, type SheetData } from "@/lib/api/sheet";
import { buildBattleModel } from "@/lib/battle-model";
import { unarmedBonus, unarmedFromText, type UnarmedItem } from "@/lib/rules/unarmed";

// the item texts as the content words them (paraphrased to the sentence that matters)
const wraps: UnarmedItem = {
  name: "Wraps of Unarmed Power, +2",
  elementName: "Wraps of Unarmed Power, +2",
  active: true,
  enhancement: 2,
  html: "<p>While wearing these wraps, you have a +2 bonus to attack rolls and damage rolls made with your Unarmed Strikes.</p>",
};
const tattoo: UnarmedItem = {
  name: "Eldritch Claw Tattoo",
  elementName: "Eldritch Claw Tattoo",
  active: true,
  html: "<p><strong><em>Magical Strikes.</em></strong> While the tattoo is on your skin, your unarmed strikes are considered magical, and you gain a +1 bonus to attack and damage rolls with unarmed strikes.</p>",
};
const insignia: UnarmedItem = {
  name: "Insignia of Claws",
  elementName: "Insignia of Claws",
  active: true,
  html: "<p>While wearing the insigna, you gain a +1 bonus to the attack rolls and the damage rolls you make with unarmed strikes and natural weapons.</p>",
};
// the server's statistics for the Insignia's <stat name="unarmed:attack"> and "unarmed:damage"
const insigniaStats = ["attack", "damage"].map((what) => ({
  groupName: `unarmed:${what}`,
  totalValue: 1,
  values: [{ source: "Insignia of Claws", displayName: "Insignia of Claws", value: 1 }],
}));

describe("unarmed strike bonuses", () => {
  it("reads the wordings the books use", () => {
    expect(unarmedFromText(wraps.html)).toEqual({ attack: 2, damage: 2 });
    expect(unarmedFromText(tattoo.html)).toEqual({ attack: 1, damage: 1 });
    expect(unarmedFromText(insignia.html)).toEqual({ attack: 1, damage: 1 });
    expect(unarmedFromText("you gain a +3 bonus to the attack and damage rolls of your unarmed strikes")).toEqual({ attack: 3, damage: 3 });
    expect(unarmedFromText("You have a +1 bonus to attack and damage rolls made with this magic weapon.")).toBeNull();
  });

  it("adds a statistic, an enhancement and a text up, each item once (Wraps +2, Tattoo +1, Insignia +1)", () => {
    const b = unarmedBonus(insigniaStats, [wraps, tattoo, insignia]);
    expect(b).toMatchObject({ attack: 4, damage: 4 });
    expect(b.sources.map((s) => s.name).sort()).toEqual(["Eldritch Claw Tattoo", "Insignia of Claws", "Wraps of Unarmed Power, +2"]);
  });

  it("takes a +N with no rules and no matching sentence from the enhancement", () => {
    const plain = { ...wraps, html: "<p>These wraps empower your Unarmed Strikes.</p>" };
    expect(unarmedBonus([], [plain])).toMatchObject({ attack: 2, damage: 2 });
  });

  it("leaves out items that are not active, and a magic weapon's own +N", () => {
    expect(unarmedBonus([], [{ ...wraps, active: false }, { ...tattoo, active: false }])).toMatchObject({ attack: 0, damage: 0 });
    const sword = { name: "Longsword +1", elementName: "Weapon +1", active: true, enhancement: 1, weaponOrArmor: true, html: "<p>+1 to attack and damage rolls made with this magic weapon. Unarmed strike.</p>" };
    expect(unarmedBonus([], [sword])).toMatchObject({ attack: 0, damage: 0 });
  });

  it("does not stack two copies of one item", () => {
    expect(unarmedBonus([], [wraps, { ...wraps }])).toMatchObject({ attack: 2, damage: 2 });
  });

  it("reads the Unearthed Arcana tattoo's statistic under the server's name", () => {
    const stats = [{ groupName: "unarmed-strike:attack", totalValue: 1, values: [{ source: "Eldritch Claw Tattoo", value: 1 }] }];
    expect(unarmedBonus(stats, [tattoo])).toMatchObject({ attack: 1, damage: 0 });
  });
});

function monk(extra: Partial<SheetData>): SheetData {
  return {
    edition: "2014",
    abilities: [{ abbreviation: "STR", calculatedModifier: 4 }, { abbreviation: "DEX", calculatedModifier: 2 }],
    proficiencyBonus: 3,
    skills: [],
    spellcasting: [],
    features: [
      { title: "Martial Arts", text: "You can roll a d6 in place of the normal damage of your unarmed strike.", usage: null },
      { title: "Ki", text: "Flurry of Blows. Immediately after you take the Attack action, you can spend 1 ki point to make two unarmed strikes as a bonus action.", usage: null },
    ],
    speciesTraits: [],
    backgroundFeature: null,
    cardSpells: [],
    items: [],
    speeds: { walk: 30 },
    attacks: [],
    attackModes: [],
    ...extra,
  } as unknown as SheetData;
}

describe("the Battle view's unarmed strike", () => {
  it("adds item bonuses to hit and damage, and lists where they come from", () => {
    const model = buildBattleModel(monk({ unarmedBonus: unarmedBonus(insigniaStats, [wraps, tattoo, insignia]) }));
    expect(model.unarmed.bonus).toBe(4 + 3 + 4);
    expect(model.unarmed.roll).toEqual({ dice: [{ count: 1, sides: 6 }], bonus: 4 + 4, type: "bludgeoning" });
    expect(model.unarmed.notes).toContain("+2 to hit and damage: Wraps of Unarmed Power, +2");
  });

  it("is the same strike for Martial Arts' and Flurry of Blows' bonus action strikes", () => {
    const model = buildBattleModel(monk({}));
    expect(model.bonusStrikes).toEqual({ martialArts: true, flurry: 2 });
    expect(model.unarmed.bonus).toBe(4 + 3);
  });

  it("rolls the Unarmed Fighting die when it is larger than the Martial Arts die, and none without either", () => {
    expect(buildBattleModel(monk({ unarmedFightingDie: 8 })).unarmed.roll.dice).toEqual([{ count: 1, sides: 8 }]);
    const fighter = buildBattleModel(monk({ features: [] }));
    expect(fighter.unarmed.roll).toEqual({ dice: [], bonus: 5, type: "bludgeoning" });
    expect(fighter.bonusStrikes).toEqual({ martialArts: false, flurry: 0 });
  });
});

describe("the sheets' Unarmed Strike row", () => {
  const sword = { traceId: "e1", name: "Longsword", range: "5 ft", attack: "+7 vs AC", damage: "1d8+4 slashing", description: "Versatile" };

  it("leads the attack list of a monk, with the same figures as the Battle view", () => {
    const sheet = monk({ attacks: [sword], unarmedBonus: unarmedBonus(insigniaStats, [wraps, tattoo, insignia]) });
    const rows = withUnarmedStrike(sheet);
    expect(rows.map((r) => r.name)).toEqual(["Unarmed Strike", "Longsword"]);
    expect(rows[0]).toMatchObject({ attack: "+11 vs AC", damage: "1d6+8 bludgeoning", range: "5 ft", unarmed: true });
    expect(rows[0].description).toContain("Martial Arts");
    expect(rows[0].description).toContain("Wraps of Unarmed Power, +2");
    const model = buildBattleModel({ ...sheet, attacks: rows });
    expect(model.unarmed.bonus).toBe(11);
    // the row is not a weapon of its own in the Battle view
    expect(model.weapons.map((w) => w.name)).not.toContain("Unarmed Strike");
  });

  it("comes last, with 1 + Strength damage, for a character whose unarmed strike is plain", () => {
    const rows = withUnarmedStrike(monk({ features: [], attacks: [sword] }));
    expect(rows.map((r) => r.name)).toEqual(["Longsword", "Unarmed Strike"]);
    expect(rows[1]).toMatchObject({ attack: "+7 vs AC", damage: "5 bludgeoning", description: "" });
  });

  it("is added once, however often the list is worked out", () => {
    const once = withUnarmedStrike(monk({ attacks: [sword] }));
    expect(withUnarmedStrike(monk({ attacks: once })).filter((r) => r.unarmed)).toHaveLength(1);
  });
});

describe("College of Dance and armor (Phase 1, G4)", () => {
  const footwork = { title: "Dazzling Footwork", text: "While you aren't wearing armor or wielding a Shield, your base AC is 17. Additionally, you can use Dexterity instead of Strength for your Unarmed Strikes, which can deal 1d8+4 bludgeoning damage instead of the normal amount.", usage: null };
  const bard = (extra: Partial<SheetData>) => monk({ features: [footwork], abilities: [{ abbreviation: "STR", calculatedModifier: -1 }, { abbreviation: "DEX", calculatedModifier: 4 }], ...extra } as Partial<SheetData>);

  it("a Dance bard's unarmed strike uses Dexterity and rolls the Bardic Inspiration die plus Dexterity", () => {
    const [row] = withUnarmedStrike(bard({ armor: { armorKind: null, hasShield: false } } as Partial<SheetData>));
    expect(row).toMatchObject({ name: "Unarmed Strike", attack: "+7 vs AC", damage: "1d8+4 bludgeoning" });
    expect(row.description).toContain("Dazzling Footwork");
    const model = buildBattleModel(bard({ armor: { armorKind: null, hasShield: false } } as Partial<SheetData>));
    expect(model.unarmed.bonus).toBe(4 + 3);
    expect(model.unarmed.roll).toEqual({ dice: [{ count: 1, sides: 8 }], bonus: 4, type: "bludgeoning" });
  });

  it("loses Bardic Damage with armor or a shield, and Martial Arts too", () => {
    const armored = withUnarmedStrike(bard({ armor: { armorKind: "Light", hasShield: false } } as Partial<SheetData>)).find((r) => r.unarmed)!;
    expect(armored).toMatchObject({ attack: "+2 vs AC", damage: "0 bludgeoning" });
    const shielded = buildBattleModel(monk({ armor: { armorKind: null, hasShield: true } } as Partial<SheetData>));
    expect(shielded.unarmed.roll).toEqual({ dice: [], bonus: 1 + 4, type: "bludgeoning" });
  });
});
