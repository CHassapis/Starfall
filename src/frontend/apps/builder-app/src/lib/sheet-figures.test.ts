import { describe, expect, it } from "vitest";
import { TraceRecorder } from "@/lib/rules/trace";
import { attacksPerAction, describedAt, featureLevel, passivePerceptionOf, spellcastingFigures } from "./sheet-figures";

describe("a spellcasting's attack bonus and save DC on the sheet", () => {
  it("are the server's, item bonuses included", () => {
    // they were proficiency + modifier (2 + Cha 3: +5, DC 13) on the sheet, in the battle view and in the sheet
    // texts' placeholders, while the server, the PDF's spell pages and the magic tab had +6 and DC 14 with a rod's +1
    expect(spellcastingFigures("Ref Bard", 3, 2, [{ name: "Ref Bard", attack: 6, dc: 14 }])).toEqual({ attackBonus: 6, saveDc: 14 });
    expect(spellcastingFigures("ref bard", 3, 2, [{ name: "Ref Bard", attack: 6, dc: 14 }])).toEqual({ attackBonus: 6, saveDc: 14 });
  });

  it("are proficiency + modifier for a spellcasting the server has not worked out", () => {
    expect(spellcastingFigures("Ref Wizard", 3, 2, [{ name: "Ref Bard", attack: 6, dc: 14 }])).toEqual({ attackBonus: 5, saveDc: 13 });
    expect(spellcastingFigures("Ref Wizard", 3, 2, undefined)).toEqual({ attackBonus: 5, saveDc: 13 });
  });

  it("add what items give every caster (spellcasting:attack/dc: Wand of the War Mage +2) when the server has not worked it out", () => {
    expect(spellcastingFigures("Ref Wizard", 3, 2, undefined, { attack: 2, dc: 1 })).toEqual({ attackBonus: 7, saveDc: 14 });
    // the server's figures already hold them
    expect(spellcastingFigures("Ref Bard", 3, 2, [{ name: "Ref Bard", attack: 8, dc: 14 }], { attack: 2, dc: 0 })).toEqual({ attackBonus: 8, saveDc: 14 });
  });
});

describe("passive Perception", () => {
  it("is 10 + Perception, plus perception:passive (2014 Observant or Sentinel Shield +5)", () => {
    expect(passivePerceptionOf(4, 2)).toBe(14);
    const trace = new TraceRecorder();
    expect(passivePerceptionOf(4, 2, trace, 5, { source: "Sentinel Shield" })).toBe(19);
    const t = trace.get("passive-perception");
    expect(t?.final).toBe(19);
    expect(JSON.stringify(t?.steps)).toContain("Sentinel Shield");
  });
});

describe("a feature's sheet text by level", () => {
  // a text with a second tier, like the 2024 Rogue's Cunning Strike: one effect, two from Rogue 11
  const tiers = [
    { level: 1, text: "one effect" },
    { level: 11, text: "two effects" },
  ];
  const reg = (registrationId: string, type: string) => ({ registrationId, type });
  const rogue = reg("rogue", "Class");
  const warlock = reg("warlock", "Class");
  const classLevels = new Map([["rogue", 8], ["warlock", 5]]);
  const cunningStrike = [reg("cunning-strike", "Class Feature"), rogue];

  it("follows the level in the class that gives the feature, not the character level", () => {
    // Rogue 8 / Warlock 5: character level 13 showed the Rogue 11 text
    expect(featureLevel(cunningStrike, classLevels, 13)).toBe(8);
    expect(describedAt(tiers, featureLevel(cunningStrike, classLevels, 13))?.text).toBe("one effect");
    expect(featureLevel([reg("invocation", "Class Feature"), reg("invocations", "Class Feature"), warlock], classLevels, 13)).toBe(5);
    expect(featureLevel([reg("assassinate", "Archetype Feature"), reg("assassin", "SubClass"), rogue], classLevels, 13)).toBe(8);
  });

  it("is the character level for a feat, also one taken at a class's Ability Score Improvement", () => {
    const feat = [reg("feat", "Feat"), reg("asi", "Class Feature"), rogue];
    expect(featureLevel(feat, classLevels, 13)).toBe(13);
    expect(featureLevel([reg("genie-magic", "Feat Feature"), reg("asi", "Class Feature"), rogue], classLevels, 13)).toBe(13);
    expect(featureLevel([reg("part-of-the-feat", "Class Feature"), ...feat], classLevels, 13)).toBe(13);
  });

  it("is the character level outside a class, and the same as before for a single class", () => {
    expect(featureLevel([reg("legacy", "Species Feature"), reg("tiefling", "Species")], classLevels, 13)).toBe(13);
    expect(describedAt(tiers, featureLevel(cunningStrike, new Map([["rogue", 11]]), 11))?.text).toBe("two effects");
  });

  it("is no text when there is none, or none yet", () => {
    expect(describedAt(undefined, 5)).toBeUndefined();
    expect(describedAt([{ level: 3 }], 2)).toBeUndefined();
  });
});

describe("attacks per Attack action", () => {
  it("counts Extra Attack, and not what only the pact weapon gets", () => {
    expect(attacksPerAction(["Rogue", "Level 5: Extra Attack"])).toBe(2);
    expect(attacksPerAction(["Two Extra Attacks"])).toBe(3);
    // the figure stands beside every weapon, a crossbow's too, and no inventory entry says which is the pact weapon
    expect(attacksPerAction(["Warlock", "Thirsting Blade", "Devouring Blade"])).toBe(1);
  });
});
