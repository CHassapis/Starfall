import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PickMarks } from "@/lib/api/builder";
import { exceptionFor } from "@/lib/rules/option-filters";
import { PickNote } from "./dm-exception";

const text = (marks: PickMarks) =>
  renderToStaticMarkup(<PickNote elementId="e" name="Planar" marks={marks} onAgree={() => {}} />)
    .replace(/<svg.*?<\/svg>/g, "")
    .replace(/<[^>]+>/g, "");

describe("what is taken on the DM's word", () => {
  it("asks about what the character does not meet, and about what Starfall cannot tell, and nothing else", () => {
    expect(exceptionFor({ elementId: "e", name: "Grappler", eligible: true, prerequisite: "Strength 13" })).toBeNull();
    expect(exceptionFor({ elementId: "e", name: "Grappler", eligible: false, prerequisite: "Strength 13" })).toEqual({
      elementId: "e",
      name: "Grappler",
      ask: "anyway",
      why: "Grappler needs Strength 13.",
    });
    expect(exceptionFor({ elementId: "e", name: "Planar", eligible: false, prerequisite: "Level 4+, Planescape Campaign", askDm: "Planescape Campaign" })).toMatchObject({
      ask: "allow",
      why: "Planar asks for something Starfall cannot check: Planescape Campaign.",
    });
  });
});

describe("the note under a pick", () => {
  it("says nothing about a pick that is in order", () => {
    expect(text({})).toBe("");
    expect(text({ warning: null, askDm: null, allowed: null, allowedAt: null })).toBe("");
  });

  it("lets the player note that the DM agreed, as long as nobody has", () => {
    expect(text({ warning: "Not legal now: it needs Strength 13." })).toBe("Not legal now: it needs Strength 13.My DM agreed…");
    expect(text({ askDm: "Ask your DM: Starfall cannot check what it needs (Planescape Campaign)." })).toBe(
      "Ask your DM: Starfall cannot check what it needs (Planescape Campaign).My DM agreed…",
    );
    const allowed = text({ allowed: "Your DM allowed it: it needs Strength 13.", allowedAt: "2026-12-23T19:09:53+00:00" });
    expect(allowed).toMatch(/^Your DM allowed it: it needs Strength 13\. Noted on .*2026\.$/);
    expect(allowed).not.toContain("My DM agreed");
  });
});
