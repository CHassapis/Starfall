// The blocks a book prints from elsewhere, on a made-up release.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { entryKey } from "../src/lib/lore/keys";
import { Report, type Context, type Json } from "./common";
import { embedResolver, patternText, type Built } from "./embeds";

let root = "";
const report = new Report();
const write = (rel: string, value: unknown) => writeFileSync(join(root, rel), typeof value === "string" ? value : JSON.stringify(value));

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "starlights-embeds-"));
  for (const folder of ["js", "data", "data/bestiary"]) mkdirSync(join(root, folder));
  write("js/parser.js", 'Parser.VEHICLE_UPGRADE_TYPE_TO_FULL = {\n\t"TST:W": "Test Machine Upgrade, Weapon",\n};\n');
  write("data/fluff-items.json", { itemFluff: [{ name: "Test Ring", source: "TST", entries: ["The ring's story."] }] });
  write("data/bestiary/fluff-index.json", { TST: "fluff-bestiary-tst.json" });
  write("data/bestiary/fluff-bestiary-tst.json", { monsterFluff: [{ name: "Test Beast", source: "TST", entries: [{ type: "section", name: "Test Beast", entries: ["The beast's story."] }] }] });
  write("data/vehicles.json", { vehicleUpgrade: [{ name: "Test Ram", source: "TST", upgradeType: ["TST:W"], cost: 5000, entries: ["It rams."] }] });
  write("data/senses.json", { sense: [{ name: "Testsight", source: "TST", entries: ["It sees tests."] }] });
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

const rowsOf = (...keys: string[]) => keys.map((k) => ({ k }));
const built: Built = {
  bestiary: { rows: rowsOf(entryKey("Test Beast", "TST")), chunks: {} },
  deities: { rows: rowsOf(entryKey("Testor (Testing)", "TST")), chunks: {} },
  species: { rows: rowsOf(entryKey("New Folk", "TST")), chunks: {} },
  classes: { rows: rowsOf("way%20of%20tests%20(monk%20phb)_tst"), chunks: { TST: { "way%20of%20tests%20(monk%20phb)_tst": { name: "Way of Tests", shortName: "Tests", className: "Monk", classSource: "PHB", source: "TST", _class: { name: "Monk" } } } } },
};
const resolve = (block: Json) => {
  const ctx: Context = { data: join(root, "data"), sources: {}, report };
  const chapter = embedResolver(ctx, root, built, { creature: "TST" }, { species: { [entryKey("Old Folk", "TST")]: entryKey("New Folk", "TST") } })({ type: "section", entries: [{ type: "inset", entries: [{ type: "statblock", ...block }] }] }, "TEST");
  return (((chapter.entries as Json[])[0].entries as unknown[]) ?? [])[0] as Json;
};

describe("blocks printed in a book", () => {
  it("writes descriptions into the chapter, with or without their first heading", () => {
    expect(resolve({ prop: "monsterFluff", name: "Test Beast", source: "TST" })).toEqual({ type: "entries", entries: [{ type: "section", name: "Test Beast", entries: ["The beast's story."] }] });
    expect(resolve({ prop: "monsterFluff", name: "Test Beast", source: "TST", data: { renderCompact: { isSkipRootName: true } } })).toEqual({ type: "entries", entries: [{ type: "section", entries: ["The beast's story."] }] });
    expect(resolve({ prop: "itemFluff", name: "Test Ring", source: "TST" })).toEqual({ type: "entries", entries: ["The ring's story."] });
  });

  it("writes in the kinds of entry that have no page", () => {
    expect(resolve({ prop: "vehicleUpgrade", name: "Test Ram", source: "TST" })).toEqual({ type: "entries", name: "Test Ram", entries: ["{@i Test Machine Upgrade, Weapon}", "{@b Cost:} 50 gp", "It rams."] });
    expect(resolve({ tag: "sense", name: "Testsight", source: "TST" })).toEqual({ type: "entries", name: "Testsight", entries: ["It sees tests."] });
  });

  it("gives every other block the category and key of its page", () => {
    expect(resolve({ tag: "creature", name: "Test Beast" })).toMatchObject({ _category: "bestiary", _key: entryKey("Test Beast", "TST") });
    expect(resolve({ tag: "deity", name: "Testor", pantheon: "Testing", source: "TST" })).toMatchObject({ _category: "deities", _key: entryKey("Testor (Testing)", "TST") });
    // a subclass is named by its short name and its class
    expect(resolve({ prop: "subclass", tag: "subclass", name: "Way of Tests", shortName: "Tests", className: "Monk", source: "TST" })).toMatchObject({ _category: "classes", _key: "way%20of%20tests%20(monk%20phb)_tst" });
    // renamed since the book was printed
    expect(resolve({ tag: "race", name: "Old Folk", source: "TST" })).toMatchObject({ _category: "species", _key: entryKey("New Folk", "TST") });
    expect(report.problems).toEqual([]);
  });

  it("reports a block that leads nowhere and keeps its name", () => {
    expect(resolve({ tag: "creature", name: "Nobody", source: "TST" })).toBe("{@b Nobody}");
    expect(resolve({ prop: "monsterFluff", name: "Nobody", source: "TST" })).toBe("{@b Nobody}");
    expect(report.problems).toEqual(["TEST: the block creature Nobody (TST) leads nowhere", "TEST: the block monsterFluff Nobody (TST) leads nowhere"]);
  });

  it("sets a crochet pattern out with its hooks, sizes and designers", () => {
    const text = JSON.stringify(patternText({ name: "Test Hat", level: 2, designers: ["A", "B", "C"], hooks: [5, { name: "Brim", hooks: [4] }], size: [{ name: "Small", width: { entry: "10 in." } }], yarn: ["Wool."], instructions: [{ type: "entries", name: "Rows", entries: ["Row 1."] }] }, { "2": "Easy" }, { "5": "H-8" }));
    expect(text).toContain("{@i Skill level: Easy. Designed by A, B and C.}");
    expect(text).toContain("US H-8 / 5 mm crochet hook");
    expect(text).toContain('"name":"Brim","entries":["4 mm crochet hook"]');
    expect(text).toContain("{@b Width:} 10 in.");
    expect(text).not.toContain("Gauge");
    expect(text).toContain("Row 1.");
  });
});
