import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ingestBooks } from "./books";
import { Report, type Writer } from "./common";

describe("book chapter formats", () => {
  it.each([
    ["book", false], ["book", true], ["adventure", false], ["adventure", true],
  ] as const)("imports %s chapters (wrapped: %s) with section links", (kind, wrapped) => {
    const dir = mkdtempSync(join(tmpdir(), "starlights-books-"));
    try {
      const chapters = [{ name: "Synthetic chapter", id: "chapter", entries: [{ type: "section", name: "Synthetic place", id: "place", entries: ["A test location."] }] }];
      for (const list of ["book", "adventure"]) {
        writeFileSync(join(dir, `${list}s.json`), JSON.stringify({ [list]: list === kind ? [{ id: "TEST", name: "Synthetic volume" }] : [] }));
      }
      mkdirSync(join(dir, kind));
      writeFileSync(join(dir, kind, `${kind}-test.json`), JSON.stringify(wrapped
        ? { [`${kind}Data`]: [{ id: "OTHER", data: [] }, { id: "test", data: chapters }] }
        : { data: chapters }));
      const written = new Map<string, unknown>();
      const writer = { write: (path: string, value: unknown) => written.set(path, value) } as unknown as Writer;
      const report = new Report();
      const result = ingestBooks({ data: dir, sources: {}, report }, writer);
      expect(result[`${kind}s`][0].chapters).toBe(1);
      expect(written.get(`reader/${kind}s/test/0.json`)).toEqual(chapters[0]);
      expect(written.get(`reader/${kind}s/test/toc.json`)).toMatchObject({ ids: { chapter: 0, place: 0 } });
      expect(report.problems).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("finds every text of a section in the book's search, wherever it stands, and what the chapter was prepared with", () => {
    const dir = mkdtempSync(join(tmpdir(), "starlights-books-"));
    try {
      const place = {
        type: "section", name: "Place", id: "place",
        entries: [
          { type: "wrapper", wrappeds: ["in a wrapper", { type: "statblock", name: "Lore" }] },
          { type: "list", items: [{ type: "item", name: "Item", entry: "in a list" }] },
          { type: "table", rows: [["in a cell", { type: "cell", entry: "in a rolled cell" }], { type: "row", row: ["in a styled row"] }] },
          { type: "tableGroup", tables: [{ type: "table", rows: [["in a grouped table"]] }] },
          { type: "flowchart", blocks: [{ type: "flowBlock", entries: ["in a flowchart"] }] },
          { type: "spellcasting", headerEntries: ["before the spells"], footerEntries: ["after the spells"] },
        ],
      };
      writeFileSync(join(dir, "books.json"), JSON.stringify({ book: [{ id: "TEST", name: "Synthetic volume" }] }));
      writeFileSync(join(dir, "adventures.json"), JSON.stringify({ adventure: [] }));
      mkdirSync(join(dir, "book"));
      writeFileSync(join(dir, "book", "book-test.json"), JSON.stringify({ data: [{ name: "Chapter", entries: [place] }] }));
      const written = new Map<string, unknown>();
      const writer = { write: (path: string, value: unknown) => written.set(path, value) } as unknown as Writer;
      const prepare = (chapter: unknown) => JSON.parse(JSON.stringify(chapter).replace('{"type":"statblock","name":"Lore"}', '"written in"')) as Record<string, unknown>;
      ingestBooks({ data: dir, sources: {}, report: new Report() }, writer, prepare);
      const [section] = written.get("reader/books/test/search.json") as { text: string }[];
      expect(section.text).toBe("in a wrapper written in in a list in a cell in a rolled cell in a styled row in a grouped table in a flowchart before the spells after the spells");
      expect(JSON.stringify(written.get("reader/books/test/0.json"))).toContain('"written in"');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
