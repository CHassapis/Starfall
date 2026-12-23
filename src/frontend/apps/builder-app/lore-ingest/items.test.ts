// Items on a made-up release: shared texts, the rules of types and properties, and items made from others.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { entryKey } from "../src/lib/lore/keys";
import { Report, type Json } from "./common";
import { fromBase, ingestItems, withSharedEntries } from "./items";

describe("item texts", () => {
  it("works out weights and prices from the base item", () => {
    const problems: string[] = [];
    const problem = (m: string) => problems.push(m);
    expect(fromBase("[[baseItem.value]] + 10000", { value: 1500 }, problem)).toBe(11500);
    expect(fromBase("[[baseItem.weight]] * 0.5", { weight: 4 }, problem)).toBe(2);
    // a base item without a price
    expect(fromBase("[[baseItem.value]] + 10000", {}, problem)).toBeUndefined();
    expect(problems).toEqual([]);
    expect(fromBase("something else", { value: 1 }, problem)).toBeUndefined();
    expect(problems).toEqual(["unknown expression something else"]);
  });

  it("fills in the text that several items share", () => {
    const problems: string[] = [];
    const shared = new Map<string, Json>([[entryKey("Ring of Tests", "DMG"), { entriesTemplate: ["You resist {{getFullImmRes item.resist}} damage.", { type: "list", items: ["A {{item.detail1}} gem"] }] }]]);
    const item = { name: "Ring of Cold Tests", resist: ["cold"], detail1: "blue", entries: ["{#itemEntry Ring of Tests}", "Its own line."] };
    expect(withSharedEntries(item, shared, (m) => problems.push(m)).entries).toEqual(["You resist cold damage.", { type: "list", items: ["A blue gem"] }, "Its own line."]);
    expect(problems).toEqual([]);
    withSharedEntries({ name: "Bad", entries: ["{#itemEntry Ring of Tests}"] }, shared, (m) => problems.push(m));
    withSharedEntries({ name: "Worse", entries: ["{#itemEntry Nothing|TST}"] }, shared, (m) => problems.push(m));
    expect(problems).toEqual(["Bad: its shared text needs resist", "Bad: its shared text needs detail1", "Worse: shared text Nothing not found"]);
  });
});

describe("the item list", () => {
  it("gives items the rules of their type and properties, and makes the specific ones", () => {
    const dir = mkdtempSync(join(tmpdir(), "starlights-items-"));
    try {
      const write = (file: string, value: unknown) => writeFileSync(join(dir, file), JSON.stringify(value));
      write("items-base.json", {
        itemType: [{ abbreviation: "R", source: "PHB", name: "Ranged Weapon" }, { abbreviation: "GS", source: "PHB", name: "Gaming Set", entries: ["The rule of gaming sets."] }],
        itemTypeAdditionalEntries: [{ appliesTo: "GS|PHB", entries: ["An added rule."] }],
        itemProperty: [
          { abbreviation: "2H", source: "PHB", entries: [{ type: "entries", name: "two-handed", entries: ["The rule of two hands."] }] },
          { abbreviation: "RLD", source: "DMG", entries: [{ type: "entries", name: "reload", entries: ["The rule of reloading."] }] },
        ],
        baseitem: [{ name: "Test Gun", source: "TST", type: "R", weapon: true, weight: 3, value: 100, reload: 6, property: ["RLD", { uid: "2H", note: "unless mounted" }] }],
      });
      write("items.json", { item: [{ name: "Test Dice", source: "TST", type: "GS" }] });
      write("magicvariants.json", {
        magicvariant: [{ name: "Fine Weapon", type: "GV", requires: [{ weapon: true }], inherits: { namePrefix: "Fine ", source: "TST", rarity: "rare", weightExpression: "[[baseItem.weight]] * 2", entries: ["A fine {=baseName/l}."] } }],
      });
      write("fluff-items.json", {});
      const report = new Report();
      const { rows, chunks, rules } = ingestItems({ data: dir, sources: {}, report });
      const get = (name: string) => chunks.TST[entryKey(name, "TST")];
      expect(rows.map((r) => [r.name, r.kind])).toEqual([["Fine Test Gun", "specific"], ["Fine Weapon", "generic"], ["Test Dice", "item"], ["Test Gun", "base"]]);
      expect(get("Test Gun")._props).toEqual(["Reload (6 shots)", "Two-Handed (unless mounted)"]);
      // "RLD" names no book, and only the DMG has a rule of that name here
      expect(get("Test Gun")._rules).toEqual(["property RLD|DMG", "property 2H|PHB"]);
      expect(get("Test Dice")._rules).toEqual(["type GS|PHB"]);
      expect(rules["type GS|PHB"]).toEqual(["The rule of gaming sets.", "An added rule."]);
      expect(get("Fine Test Gun")).toMatchObject({ weight: 6, rarity: "rare", entries: ["A fine test gun."] });
      expect(get("Fine Test Gun").value).toBeUndefined();
      expect(get("Fine Weapon")._specific).toEqual(["Fine Test Gun"]);
      expect(report.problems.filter((p) => !p.startsWith("unknown source"))).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
