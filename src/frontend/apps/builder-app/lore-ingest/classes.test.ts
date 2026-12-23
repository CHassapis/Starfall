// A class's features put in place, on a made-up release.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { entryKey } from "../src/lib/lore/keys";
import { ingestClasses } from "./classes";
import { Report } from "./common";

describe("class features", () => {
  it("writes in the features another feature points to, and links the options and feats it offers", () => {
    const dir = mkdtempSync(join(tmpdir(), "starlights-classes-"));
    try {
      mkdirSync(join(dir, "class"));
      const write = (file: string, value: unknown) => writeFileSync(join(dir, "class", file), JSON.stringify(value));
      write("index.json", { tester: "class-tester.json" });
      write("fluff-index.json", {});
      const feature = { className: "Tester", classSource: "TST", level: 1, source: "TST" };
      write("class-tester.json", {
        class: [{ name: "Tester", source: "TST", classFeatures: ["Testing Style|Tester|TST|1"] }],
        classFeature: [
          {
            ...feature,
            name: "Testing Style",
            entries: ["Choose one.", { type: "options", entries: [{ type: "refOptionalfeature", optionalfeature: "Quick Test|TST" }, { type: "refFeat", feat: "Careful Test|TST" }, { type: "refClassFeature", classFeature: "Slow Test|Tester|TST|1" }] }],
          },
          { ...feature, name: "Slow Test", entries: ["Take your time."] },
        ],
      });
      const report = new Report();
      const { chunks } = ingestClasses({ data: dir, sources: {}, report });
      expect(chunks.TST[entryKey("Tester", "TST")]._features).toEqual([
        {
          name: "Testing Style",
          level: 1,
          source: "TST",
          entries: ["Choose one.", { type: "options", entries: ["{@optfeature Quick Test|TST}", "{@feat Careful Test|TST}", { type: "entries", name: "Slow Test", entries: ["Take your time."] }] }],
        },
      ]);
      expect(report.problems.filter((p) => !p.startsWith("unknown source"))).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
