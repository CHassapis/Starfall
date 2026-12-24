import { readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { expect, it } from "vitest";

const app = resolve(import.meta.dirname, "..");
const repository = resolve(app, "../../../..");

/** The files a module loads, itself included: what its imports lead to, as far as they are files of this repository. */
function loads(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const [, name] of readFileSync(file, "utf8").matchAll(/^(?:import|export)\b[^"']*["'](\.[^"']+)["']/gm)) loads(resolve(dirname(file), name), seen);
  return seen;
}

// a self-hosted install builds the Compendium inside the API's image: a file the image lacks stops the content update
it("the API's image has every file the builder loads, where it looks for them", () => {
  const dockerfile = readFileSync(resolve(repository, "deploy/backend.Dockerfile"), "utf8");
  const copied = [...dockerfile.matchAll(/^COPY (src\/\S+) \/app\/lore-ingest\/(\S+)$/gm)].map(([, from, to]) => {
    expect(resolve(repository, from), "copied to another place than in the app").toBe(resolve(app, to));
    return `${resolve(repository, from)}/`;
  });
  const files = [...loads(resolve(app, "lore-ingest/ingest.ts"))];
  expect(files.length).toBeGreaterThan(15);
  expect(files.filter((file) => !copied.some((folder) => file.startsWith(folder))).map((file) => relative(app, file))).toEqual([]);
});
