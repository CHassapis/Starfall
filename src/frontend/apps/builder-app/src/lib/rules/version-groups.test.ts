import { describe, expect, it } from "vitest";
import { groupVersions, hasVersions, toggleRow, versionLines, versionName, type Versioned, type VersionGroup } from "./version-groups";

const OLD = "Player’s Handbook", NEW = "Player’s Handbook (2024)", LATER = "Later Book", HOMEBREW = "Table Homebrew";
const o = (id: string, name: string, source: string | null, extra: Partial<Versioned> = {}): Versioned => ({ id, name, source, ...extra });
const rulesOf = (s: string | null | undefined): "2014" | "2024" => (s === NEW || s === LATER ? "2024" : "2014");
const rows = (g: VersionGroup<Versioned>[]) => g.map((x) => [x.option.id, x.versions.map((v) => v.id).join("+")]);

describe("versions of one thing in a choice list", () => {
  const list = [o("alert14", "Alert", OLD), o("actor", "Actor", OLD), o("alert24", "Alert", NEW), o("lucky", "Lucky", NEW)];
  const first = (options: Versioned[], prefer?: Parameters<typeof groupVersions>[1]) => groupVersions(options, prefer)[0].option.id;

  it("one row for a name from several books, in the list's order; the others stay as they are", () => {
    expect(rows(groupVersions(list))).toEqual([["alert14", "alert14+alert24"], ["actor", "actor"], ["lucky", "lucky"]]);
  });

  it("the row stands for the character's pick, then its books' rules, then a preferred book, then its classes' rules", () => {
    expect(first(list, { rules: { edition: "2024", rulesOf } })).toBe("alert24");
    // the preference never goes against the rules the character's books are switched to
    expect(first(list, { rules: { edition: "2014", rulesOf }, books: [NEW] })).toBe("alert14");
    // both rules on: the reader's book, else what its classes follow, else the list's order
    expect(first(list, { rules: { edition: "mixed", lean: "2014", rulesOf }, books: [NEW] })).toBe("alert24");
    expect(first(list, { rules: { edition: "mixed", lean: "2024", rulesOf } })).toBe("alert24");
    expect(first(list, { rules: { edition: null, rulesOf } })).toBe("alert14");
    // what the character has comes before everything
    expect(first([o("alert14", "Alert", OLD, { picked: true }), list[2]], { rules: { edition: "2024", rulesOf }, books: [NEW] })).toBe("alert14");
  });

  it("never for a version that can't be taken while another can, unless the character has it", () => {
    const some = [o("a", "Alert", NEW, { disabled: true }), o("b", "Alert", OLD)];
    expect(first(some, { rules: { edition: "2024", rulesOf }, books: [NEW] })).toBe("b");
    expect(first([{ ...some[0], picked: true }, some[1]])).toBe("a");
  });

  it("a second version the character has keeps its own row", () => {
    const both = [o("a", "Shield", OLD, { picked: true }), o("b", "Shield", NEW, { picked: true }), o("c", "Shield", HOMEBREW)];
    expect(rows(groupVersions(both))).toEqual([["a", "a+c"], ["b", "b"]]);
  });

  it("things that only share a name stay apart: twice in one book, without a book, of another kind", () => {
    expect(rows(groupVersions([o("a", "Barrier Tattoo", OLD), o("b", "Barrier Tattoo", OLD), o("c", "Barrier Tattoo", NEW)]))).toEqual([["a", "a"], ["b", "b"], ["c", "c"]]);
    expect(rows(groupVersions([o("a", "Common", null), o("b", "Common", NEW)]))).toEqual([["a", "a"], ["b", "b"]]);
    expect(rows(groupVersions([o("a", "Net", OLD, { type: "Weapon" }), o("b", "Net", NEW, { type: "Item" })]))).toEqual([["a", "a"], ["b", "b"]]);
    expect(rows(groupVersions([o("a", "Net", OLD, { type: "Item" }), o("b", "Net", NEW, { type: "Item" })]))).toEqual([["a", "a+b"]]);
  });

  it("sees through accents, apostrophes and capitals, and nothing else", () => {
    expect(versionName("Uk’otoa’s  Émbrace")).toBe("uk'otoa's embrace");
    expect(groupVersions([o("a", "Hunter’s Mark", OLD), o("b", "Hunter's mark", NEW)])).toHaveLength(1);
    expect(groupVersions([o("a", "Path of the Berserker", OLD), o("b", "Berserker", NEW)])).toHaveLength(2);
  });

  it("changes nothing of the options, and every one of them is still there", () => {
    const before = structuredClone(list);
    const groups = groupVersions(list, { rules: { edition: "2024", rulesOf }, books: [NEW] });
    expect(list).toEqual(before);
    expect(groups.flatMap((g) => g.versions)).toHaveLength(list.length);
    expect(groups[0].option).toBe(list[2]);
  });

  it("an open row shows its other versions under it", () => {
    const groups = groupVersions(list);
    expect(versionLines(groups, new Set()).map((l) => [l.option.id, l.versions])).toEqual([["alert14", 2], ["actor", 1], ["lucky", 1]]);
    const open = toggleRow(new Set(), list[0]);
    expect(versionLines(groups, open).map((l) => [l.option.id, l.versions, l.open])).toEqual([["alert14", 2, true], ["alert24", 0, false], ["actor", 1, false], ["lucky", 1, false]]);
    expect(toggleRow(open, list[2]).size).toBe(0); // any version closes the row it is in
    expect(toggleRow(open, list[0], true).size).toBe(1);
  });

  it("tells whether a pick was one of several versions (its book is remembered)", () => {
    expect(hasVersions(list[0], list)).toBe(true);
    expect(hasVersions(list[1], list)).toBe(false);
    expect(hasVersions(o("a", "Alert", OLD), [o("a", "Alert", OLD), o("b", "Alert", OLD)])).toBe(false);
  });
});
