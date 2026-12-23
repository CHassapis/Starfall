/**
 * The blocks a book prints from elsewhere in the data ({"type": "statblock", …}), worked out when the book is
 * built. A creature's lore and other descriptions ("monsterFluff") are written into the chapter, where the search
 * inside the book finds them too; so are the few kinds of entry the compendium has no pages for (vehicle upgrades,
 * senses, crochet patterns). Any other block gets the category and key of its page (_category, _key), so the
 * reader need not know how each kind of entry is keyed.
 */
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { TAG_CATEGORY } from "../src/lib/lore/categories.ts";
import { valueText } from "../src/lib/lore/item-text.ts";
import { entryKey } from "../src/lib/lore/keys.ts";
import type { Fluff } from "../src/lib/lore/types.ts";
import { asJson, fluffByKey, parserTable, readIndexed, readJson, str, type Context, type Json } from "./common.ts";

/** What each category holds, as built so far. */
export type Built = Record<string, { rows: unknown[]; chunks: Record<string, Record<string, unknown>> }>;

const texts = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
const low = (v: unknown) => String(v ?? "").toLowerCase();

/** Lists whose name differs from the tag of their entries. */
const PROP_TAG: Record<string, string> = { monster: "creature", optionalfeature: "optfeature", crochetPattern: "crochet", vehicleUpgrade: "vehupgrade" };

/** Every description in the release, by the list it is in ("monsterFluff", …) and its key. */
function descriptions(ctx: Context): (prop: string) => Map<string, Fluff> {
  const files: Json[] = [
    ...readdirSync(ctx.data).filter((f) => f.startsWith("fluff-") && f.endsWith(".json")).map((f) => readJson(join(ctx.data, f))),
    ...["bestiary", "class", "spells"].flatMap((folder) => readIndexed(join(ctx.data, folder), "fluff-index.json")),
  ];
  const done = new Map<string, Map<string, Fluff>>();
  return (prop) => {
    if (!done.has(prop)) done.set(prop, fluffByKey(files.flatMap((f) => (Array.isArray(f[prop]) ? (f[prop] as Json[]) : [])), ctx.report));
    return done.get(prop)!;
  };
}

/** The entries of a list outside the compendium's categories, by key. */
function readOthers(ctx: Context, file: string, prop: string): Map<string, Json> {
  const path = join(ctx.data, file);
  const list = existsSync(path) ? readJson(path)[prop] : undefined;
  return new Map((Array.isArray(list) ? (list as Json[]) : []).map((e) => [entryKey(String(e.name), String(e.source)), e]));
}

const upgradeText = (e: Json, types: Record<string, string>): Json => {
  const kinds = texts(e.upgradeType).map((t) => types[String(t)] ?? String(t));
  return {
    type: "entries",
    name: e.name,
    entries: [...(kinds.length ? [`{@i ${kinds.join(", ")}}`] : []), ...(typeof e.cost === "number" ? [`{@b Cost:} ${valueText(e.cost)}`] : []), ...texts(e.entries)],
  };
};

/** A crochet pattern as the book sets it: what it needs in a box, then its instructions. */
export function patternText(e: Json, levels: Record<string, string>, hookSizes: Record<string, string>): Json {
  const hook = (mm: unknown) => `${hookSizes[String(mm)] ? `US ${hookSizes[String(mm)]} / ` : ""}${String(mm)} mm crochet hook`;
  const measure = (s: Json): Json[] => {
    const lines = [...(s.width ? [`{@b Width:} ${String(asJson(s.width).entry)}`] : []), ...(s.height ? [`{@b Height:} ${String(asJson(s.height).entry)}`] : [])];
    return [{ type: "item", ...(s.name ? { name: String(s.name) } : {}), entries: lines }];
  };
  const box = (name: string, entries: unknown[]) => (entries.length ? [{ type: "entries", name, entries }] : []);
  const designers = texts(e.designers).map(String);
  const by = designers.length > 1 ? `${designers.slice(0, -1).join(", ")} and ${designers.at(-1)}` : designers[0];
  return {
    type: "entries",
    name: e.name,
    entries: [
      `{@i Skill level: ${levels[String(e.level)] ?? String(e.level)}.${by ? ` Designed by ${by}.` : ""}}`,
      {
        type: "inset",
        entries: [
          ...box("Finished Measurements", [...texts(e.size).flatMap((s) => measure(asJson(s))), ...texts(e.sizeNote)]),
          ...box("Yarn", texts(e.yarn)),
          ...box("Hooks", texts(e.hooks).flatMap((h) => (typeof h === "number" ? [hook(h)] : [{ type: "item", name: String(asJson(h).name), entries: texts(asJson(h).hooks).map(hook) }]))),
          ...box("Notions", texts(e.notions)),
          ...box("Gauge", texts(e.gauge)),
          ...box("Special Stitches", texts(e.stitches)),
          ...box("Special Abbreviations", texts(e.abbreviations)),
          ...box("Notes", texts(e.notes)),
          ...box("Finishing", texts(e.finishing)),
        ],
      },
      ...texts(e.instructions),
    ],
  };
}

/** Works out the blocks of a chapter; blocks that lead nowhere are reported and keep only their name. */
export function embedResolver(ctx: Context, src: string, built: Built, tagDefaults: Record<string, string>, redirects: Record<string, Record<string, string>>) {
  const keys = new Map(Object.entries(built).map(([id, b]) => [id, new Set((b.rows as { k: string }[]).map((r) => r.k))]));
  const lore = descriptions(ctx);
  // a subclass is known by its short name, its class and its book; its page is keyed by its full name
  const subclassId = (s: { shortName?: unknown; className?: unknown; classSource?: unknown; source?: unknown }) => [s.shortName, s.className, s.classSource ?? "PHB", s.source].map(low).join("|");
  const subclasses = new Map<string, string>();
  for (const chunk of Object.values(built.classes?.chunks ?? {})) for (const [key, e] of Object.entries(chunk as Record<string, Json>)) if (e._class) subclasses.set(subclassId(e), key);
  const upgrades = readOthers(ctx, "vehicles.json", "vehicleUpgrade");
  const senses = readOthers(ctx, "senses.json", "sense");
  const patterns = readOthers(ctx, "homecrafts.json", "crochetPattern");
  const upgradeTypes = parserTable(src, "VEHICLE_UPGRADE_TYPE_TO_FULL");
  const levels = parserTable(src, "CROCHET_PATTERN_SKILL_LEVEL_TO_FULL");
  const hookSizes = parserTable(src, "CROCHET_HOOK_MM_TO_US");

  const block = (b: Json, where: string): unknown => {
    const prop = str(b.prop) ?? "";
    const tag = str(b.tag) ?? PROP_TAG[prop] ?? prop;
    const name = String(b.name ?? "");
    const source = str(b.source) ?? tagDefaults[tag] ?? "";
    const plain = entryKey(name, source);
    const gone = () => {
      ctx.report.problem(`${where}: the block ${prop || tag} ${name} (${source}) leads nowhere`);
      return `{@b ${name}}`;
    };
    if (prop.endsWith("Fluff")) {
      const text = lore(prop).get(plain);
      if (!text) return gone();
      const bare = asJson(asJson(b.data).renderCompact).isSkipRootName === true;
      const [first, ...rest] = texts(text.entries);
      const root = bare && first && typeof first === "object" ? Object.fromEntries(Object.entries(first).filter(([k]) => k !== "name")) : first;
      return { type: "entries", entries: first === undefined ? [] : [root, ...rest] };
    }
    if (tag === "vehupgrade") return upgrades.has(plain) ? upgradeText(upgrades.get(plain)!, upgradeTypes) : gone();
    if (tag === "sense") return senses.has(plain) ? { type: "entries", name, entries: senses.get(plain)!.entries } : gone();
    if (tag === "crochet") return patterns.has(plain) ? patternText(patterns.get(plain)!, levels, hookSizes) : gone();
    const category = tag === "subclass" ? "classes" : TAG_CATEGORY[tag];
    const key = tag === "subclass" ? subclasses.get(subclassId(b)) : tag === "deity" ? entryKey(`${name} (${str(b.pantheon) ?? "Forgotten Realms"})`, source) : plain;
    const target = !category || !key ? undefined : keys.get(category)?.has(key) ? key : redirects[category]?.[key];
    if (!target || !keys.get(category)?.has(target)) return gone();
    return { ...b, _category: category, _key: target };
  };

  const resolve = (v: unknown, where: string): unknown => {
    if (Array.isArray(v)) return v.map((x) => resolve(x, where));
    if (!v || typeof v !== "object") return v;
    const o = v as Json;
    return o.type === "statblock" ? block(o, where) : Object.fromEntries(Object.entries(o).map(([k, x]) => [k, x && typeof x === "object" ? resolve(x, where) : x]));
  };
  return (chapter: Json, where: string) => resolve(chapter, where) as Json;
}
