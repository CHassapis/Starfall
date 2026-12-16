import { describe, expect, it } from "vitest";
import type { SheetData, SheetSpell } from "@/lib/api/sheet";
import { buildBattleModel, restablesOf } from "@/lib/battle-model";
import { longRest, shortRest, type CombatState } from "@/lib/rules/battle";
import { ARCANUM, freeCastFrom, freeCastKey, poolCastFrom } from "./free-casts";

describe("free casts read from the granting feature", () => {
  it("a 2024 species or feat spell: once per long rest, slots too", () => {
    expect(freeCastFrom(["You can cast it once without a spell slot, and you regain the ability to cast it in that way when you finish a Long Rest. You can also cast the spell using any spell slots you have."], 3))
      .toEqual({ uses: 1, recharge: "long", slots: true });
  });

  it("a 2014 trait: once with this trait until a long rest", () => {
    expect(freeCastFrom(["Once you reach 3rd level, you can cast the faerie fire spell once with this trait and regain the ability to do so when you finish a long rest."], 2))
      .toEqual({ uses: 1, recharge: "long", slots: true });
  });

  it("comes back on a short rest when the text says a short or long rest", () => {
    expect(freeCastFrom(["Once you cast either spell with this trait, you can't cast it again with this trait until you finish a short or long rest."], 2)?.recharge).toBe("short");
  });

  it("counts proficiency bonus uses when the text says so", () => {
    expect(freeCastFrom(["You can cast it without a spell slot a number of times equal to your proficiency bonus, and you regain all expended uses when you finish a long rest."], 4)?.uses).toBe(4);
  });

  it("reads the sheet's {{proficiency}} placeholder as the proficiency bonus (2024 Forest Gnome)", () => {
    expect(freeCastFrom(["You know the Minor Illusion cantrip, and you can cast the Speak with Animals spell {{proficiency}} times per Long Rest. Wisdom is your spellcasting ability for the spells you cast with this trait."], 3))
      .toEqual({ uses: 3, recharge: "long", slots: true });
  });

  it("gives nothing when no text speaks of casting without a slot (the slots stay the only way)", () => {
    expect(freeCastFrom(["You learn the light cantrip.", ""], 3)).toBeNull();
  });

  it("takes the nearest feature that speaks of it", () => {
    const nearest = "You can cast it once without a spell slot and regain the ability to do so when you finish a short rest.";
    expect(freeCastFrom(["", nearest, "Once per long rest you can cast it without a spell slot."], 2)?.recharge).toBe("short");
  });
});

function spell(name: string, level: number, free: SheetSpell["free"], origin = "Drow Magic"): SheetSpell {
  return { name, level, school: "Evocation", time: "1 action", range: "60 feet", duration: "1 minute", components: "V", concentration: false, ritual: false, description: "", origin, source: "Player's Handbook", free };
}

function sheet(cardSpells: SheetSpell[]): SheetData {
  return {
    edition: "2024",
    abilities: [{ abbreviation: "STR", calculatedModifier: 0 }, { abbreviation: "DEX", calculatedModifier: 2 }, { abbreviation: "CHA", calculatedModifier: 3 }],
    proficiencyBonus: 3,
    skills: [],
    spellcasting: [],
    features: [],
    speciesTraits: [],
    backgroundFeature: null,
    cardSpells,
    items: [],
    speeds: { walk: 30 },
    attacks: [],
    attackModes: [],
  } as unknown as SheetData;
}

const state = (uses: Record<string, number>): CombatState => ({ damage: 0, temporaryHitPoints: 0, hitDiceSpent: 0, uses, exhaustion: 0 }) as unknown as CombatState;

describe("free casts in the Battle view", () => {
  const model = buildBattleModel(
    sheet([
      spell("Faerie Fire", 1, { uses: 1, recharge: "long", slots: true }),
      spell("Detect Magic", 1, { uses: 1, recharge: "short", slots: true }, "Firbolg Magic"),
      spell("Mass Suggestion", 6, ARCANUM, "Mystic Arcanum (Warlock)"),
      spell("Shield", 1, null, "Spellcasting (Wizard)"),
    ]),
  );

  it("keeps each spell's free casts as uses of their own, not as features", () => {
    expect(model.spellUses.map((u) => [u.title, u.usesKey, u.usage])).toEqual([
      ["Faerie Fire", "spell:Faerie Fire", "1/Long Rest"],
      ["Detect Magic", "spell:Detect Magic", "1/Short Rest"],
      ["Mass Suggestion", "spell:Mass Suggestion", "1/Long Rest"],
    ]);
    expect(model.features.map((f) => f.title)).not.toContain("Faerie Fire");
    expect(model.spells.find((s) => s.name === "Mass Suggestion")?.free).toEqual(ARCANUM);
  });

  it("brings them back with the rest their feature names", () => {
    const spent = state({ [freeCastKey("Faerie Fire")]: 1, [freeCastKey("Detect Magic")]: 1, [freeCastKey("Mass Suggestion")]: 1 });
    expect(shortRest(spent, restablesOf(model), 0, 0).uses).toEqual({ [freeCastKey("Faerie Fire")]: 1, [freeCastKey("Mass Suggestion")]: 1 });
    expect(longRest(spent, restablesOf(model), 5, "2024").uses).toEqual({});
  });
});

describe("spells cast with points of a pool (Phase 1, G5)", () => {
  it("reads the pool and the cost for the spell the text names", () => {
    expect(poolCastFrom(["Darkness. You can expend 1 Focus Point to cast the Darkness spell without spell components."], "Darkness")).toEqual({ pool: "Focus Point", cost: 1 });
    expect(poolCastFrom(["You can spend 3 ki points to cast hold person."], "Hold Person")).toEqual({ pool: "Ki", cost: 3 });
  });

  it("gives nothing for another spell, or text that names no cost", () => {
    expect(poolCastFrom(["You can expend 1 Focus Point to cast the Darkness spell."], "Minor Illusion")).toBeNull();
    expect(poolCastFrom(["You know the Minor Illusion spell."], "Minor Illusion")).toBeNull();
  });
});
