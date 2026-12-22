/// <reference types="node" />
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { checkShape, type OpenApiDocument } from "@/lib/contracts/openapi-contract";
import { CharacterReport, type CharacterReportData } from "./character-report";

const document = JSON.parse(readFileSync(new URL("../../../../../../../docs/api/openapi.json", import.meta.url), "utf8")) as OpenApiDocument;
const text = (report: CharacterReportData) => renderToStaticMarkup(<CharacterReport report={report} />).replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();

describe("what a content update did to the characters", () => {
  it("names the characters it could not update, and what changed for whom", () => {
    const report: CharacterReportData = {
      updated: 2,
      failed: ["Cass"],
      changed: [{ character: "Bo", changes: Array.from({ length: 14 }, (_, i) => `figure${i} 1 → 2`) }],
    };
    expect(text(report)).toContain("Could not be updated, still as before: Cass.");
    expect(text(report)).toContain("Changed for 1 of 3 characters");
    expect(text(report)).toContain("figure11 1 → 2 and 2 more");
    expect(text(report)).not.toContain("figure12");
    expect(checkShape(document, "ContentCharacterReport", report)).toEqual([]);
  });

  it("says so when nothing changed", () => {
    expect(text({ updated: 31, failed: [], changed: [] })).toBe("31 characters compared: no figure, feature or spell changed.");
    expect(text({ updated: 1, failed: [], changed: [] })).toContain("1 character compared");
  });
});
