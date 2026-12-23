import { describe, expect, it } from "vitest";
import { isLoadFailure, isOtherBuild } from "./new-build";

describe("a page whose files are gone after an update", () => {
  it.each([
    "Failed to fetch dynamically imported module: https://example.org/assets/battle-page-1a2b.js", // Chrome, Edge
    "error loading dynamically imported module: https://example.org/assets/battle-page-1a2b.js", // Firefox
    "Importing a module script failed.", // Safari
    "Unable to preload CSS for /assets/battle-page-1a2b.css", // Vite
  ])("knows it by the browser's words: %s", (message) => {
    expect(isLoadFailure(new TypeError(message))).toBe(true);
  });

  it.each([new TypeError("Cannot read properties of undefined (reading 'name')"), new Error("This character does not exist"), "nothing", undefined])("is not any other error: %s", (error) => {
    expect(isLoadFailure(error)).toBe(false);
  });

  const page = (entry: string) => `<head><script src="/theme-boot.js"></script>\n<script type="module" crossorigin src="${entry}"></script><link rel="modulepreload" href="/assets/vendor.js"></head>`;

  it("asks whether the server has another build by the name of the entry script", () => {
    expect(isOtherBuild("/assets/index-old.js", page("/assets/index-new.js"))).toBe(true);
    expect(isOtherBuild("/assets/index-old.js", page("/assets/index-old.js"))).toBe(false);
  });

  it("does not guess: no entry script on either side means no new build (a login page, a proxy's error)", () => {
    expect(isOtherBuild("/assets/index-old.js", "<html><body>401 Authorization Required</body></html>")).toBe(false);
    expect(isOtherBuild(null, page("/assets/index-new.js"))).toBe(false);
  });
});
