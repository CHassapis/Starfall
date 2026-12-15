import { describe, expect, it } from "vitest";
import { TraceRecorder } from "@/lib/rules/trace";
import { passivePerceptionOf, spellcastingFigures } from "./sheet-figures";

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
