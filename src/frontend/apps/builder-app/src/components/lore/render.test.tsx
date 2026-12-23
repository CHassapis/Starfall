// The renderer, drawn to HTML without a browser, on made-up entries.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { LoreMeta } from "@/lib/lore/types";
import { Entries, LoreRenderProvider } from "./render";

const meta: LoreMeta = { version: "t", built: "", imageBase: "https://img.example/", sources: {}, tagDefaults: {}, categories: { conditions: { id: "conditions", count: 1, sources: {} } }, redirects: {} };
const client = new QueryClient();
const html = (entries: unknown) =>
  renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <LoreRenderProvider value={{ meta }}>
          <Entries entries={entries} depth={0} />
        </LoreRenderProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
/** What a reader sees: the drawn text without its elements. */
const text = (entries: unknown) => html(entries).replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();

describe("the entry renderer", () => {
  it("draws sections, run-in names, lists and tables", () => {
    const out = html([
      { type: "section", name: "Chapter", id: "001", entries: ["Text {@b bold}.", { type: "entries", name: "Deep", entries: [{ type: "entries", name: "Deeper", entries: [{ type: "entries", name: "Run-in", entries: ["After."] }] }] }] },
      { type: "list", items: ["one", { type: "item", name: "Two", entry: "second" }] },
      { type: "table", caption: "Roll", colLabels: ["d6", "Result"], rows: [[{ type: "cell", roll: { min: 1, max: 3 } }, "Low"], ["4–6", "High"]] },
    ]);
    expect(out).toContain('<h2 id="e-001"');
    expect(out).toContain("<strong>bold</strong>");
    expect(out).toContain("Run-in.</strong>");
    expect(out).toContain("<li");
    expect(out).toContain("1–3");
    expect(out).toContain("<caption");
  });

  it("draws insets, read-aloud boxes, quotes, pictures and dice", () => {
    const out = html([
      { type: "insetReadaloud", entries: ["You enter a room."] },
      { type: "inset", name: "Note", entries: ["Aside."] },
      { type: "quote", entries: ["Words."], by: "Someone" },
      { type: "image", href: { type: "internal", path: "covers/X.webp" }, title: "Cover" },
      "Roll {@dice 2d6} or hit {@hit 5}; {@spell nowhere} stays text.",
    ]);
    expect(out).toContain("font-serif");
    expect(out).toContain("Aside.");
    expect(out).toContain("— Someone");
    expect(out).toContain('src="https://img.example/covers/X.webp"');
    expect(out).toContain('loading="lazy"');
    expect(out).toContain("Roll 2d6");
    expect(out).toContain("+5");
    expect(out).toContain("nowhere");
  });

  it("draws everything a book puts in wrappers, in lists of blocks and between sentences", () => {
    expect(text([{ type: "wrapper", wrappeds: ["First.", { type: "entries", name: "Second", entries: ["Third."] }] }])).toBe("First. Second Third.");
    expect(text([{ type: "wrapper", wrapped: "Only." }])).toBe("Only.");
    expect(text([{ type: "inlineBlock", entries: ["See ", { type: "link", href: { type: "external", url: "https://example.org" }, entry: "this page" }, " and these:", { type: "list", items: ["one", "two"] }, "Then stop."] }])).toBe("See this page and these: one two Then stop.");
    expect(text([{ type: "gallery", name: "Maps", images: [] }])).toBe("Maps");
    expect(text([{ type: "spellcasting", name: "Spellcasting", headerEntries: ["It casts:"], daily: { "2e": ["{@spell test blast}"] }, footerEntries: ["Nothing else."] }])).toBe("Spellcasting. It casts: 2/day each: test blast Nothing else.");
  });

  it("gives lists their title and number, and names the punctuation they ask for", () => {
    const out = html([{ type: "list", name: "Steps", style: "list-decimal", start: 4, items: ["Go on."] }]);
    expect(out).toContain("Steps");
    expect(out).toContain('<ol start="4"');
    const items = [{ type: "item", name: "Plain", entry: "a" }, { type: "item", name: "No dot", nameDot: false, entry: "b" }, { type: "item", name: "Really?", entry: "c" }, { type: "item", name: "Colon:", entry: "d" }];
    expect(text([{ type: "list", items }])).toBe("Plain. a No dot b Really? c Colon: d");
    expect(text(items)).toBe("Plain. a No dot b Really? c Colon: d");
  });

  it("gives a column without a heading an empty cell, not an empty heading", () => {
    const out = html([{ type: "table", colLabels: ["", "Cost"], rows: [["Rope", "1 gp"]] }]);
    expect(out).toMatch(/<thead><tr[^>]*><td><\/td><th[^>]*>Cost<\/th><\/tr><\/thead>/);
  });

  it("draws the headings, rolls and notes of tables", () => {
    const table = {
      type: "table",
      colLabelRows: [["", { type: "cellHeader", entry: "Grouped", width: 2 }], ["d100", "A", "B"]],
      rows: [[{ type: "cell", roll: { min: 1, max: 4, pad: true } }, "x", 7], { type: "row", row: [{ type: "cell", roll: { exact: 5, pad: true } }, { type: "cell", entry: "y" }, ""] }, [{ type: "cell", roll: { min: 6, max: 100 }, entry: "6 or more" }, "z", ""]],
      footnotes: ["A note."],
    };
    expect(html([table])).toContain('colSpan="2"');
    expect(text([table])).toBe("Grouped d100 A B 01–04 x 7 05 y 6 or more z A note.");
  });

  it("writes formulas out and credits every speaker and artist", () => {
    expect(text([{ type: "abilityDc", name: "Test", attributes: ["wis"] }])).toBe("Test save DC = 8 + your proficiency bonus + your Wisdom modifier");
    expect(text([{ type: "abilityAttackMod", name: "Test", attributes: ["str", "dex"] }])).toBe("Test attack modifier = your proficiency bonus + your Strength or Dexterity modifier (your choice)");
    expect(text([{ type: "abilityGeneric", name: "Pool", entry: "1d4 + your level" }])).toBe("Pool = 1d4 + your level");
    expect(text([{ type: "quote", entries: ["Words."], by: ["One", "Two"], from: "A Test" }])).toBe("Words. — One, Two, A Test");
    expect(html([{ type: "image", href: { type: "internal", path: "a.webp" }, altText: "A tall test", credit: "{@b Somebody}" }])).toContain('alt="A tall test"');
  });

  it("prints a block from elsewhere: by its page, whole, folded away, or as a name", () => {
    client.setQueryData(["lore", "t", "chunk", "conditions", "tst"], { entries: { tested_tst: { name: "Tested", source: "TST", entries: ["You are being tested."] } } });
    // the book was built with the key of the page, which its name alone would not give
    expect(text([{ type: "statblock", tag: "condition", name: "Test", source: "OLD", _category: "conditions", _key: "tested_tst" }])).toContain("You are being tested.");
    expect(text([{ type: "statblock", tag: "condition", name: "Tested", source: "TST", displayName: "Tested Twice" }])).toContain("Tested Twice");
    const whole = { type: "statblockInline", statblockType: "condition", statblockData: { name: "Printed", source: "TST", entries: ["It is all here."] } };
    expect(text([whole])).toContain("It is all here.");
    expect(html([{ ...whole, collapsed: true }])).toMatch(/<details[^>]*><summary[^>]*>Printed<\/summary>/);
    // a kind without pages
    expect(text([{ type: "statblock", tag: "nothing", name: "Only a name" }])).toBe("Only a name");
  });
});
