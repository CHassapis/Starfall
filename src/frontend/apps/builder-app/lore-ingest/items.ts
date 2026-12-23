/**
 * Items: the books' items and item groups, the mundane base items, the generic magic variants ("+1 Weapon") and
 * the specific items made from them ("+1 Longsword"), which many {@item} links point to. The specific items are
 * made at build time after 5etools' rules (Renderer.item in its render.js, MIT licence, © TheGiddyLimit and
 * contributors): which base items a variant applies to, and what it changes.
 */
import { join } from "node:path";
import { entryKey } from "../src/lib/lore/keys.ts";
import { damageListText } from "../src/lib/lore/monster-text.ts";
import { DAMAGE_TYPES } from "../src/lib/lore/names.ts";
import type { ItemRow, LoreEntry } from "../src/lib/lore/types.ts";
import { applyProperties, titleCase } from "../src/lib/lore/words.ts";
import { resolveCopies } from "./copy.ts";
import { baseRow, fluffByKey, readJson, str, withFluff, type Context, type Json } from "./common.ts";

const keyOf = (e: Json) => entryKey(str(e.name) ?? "", str(e.source) ?? "");
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const code = (v: unknown) => String(v ?? "").split("|")[0];

/** "[[baseItem.value]] + 10000": what a variant weighs or costs, from its base item; undefined when the base has no such number. */
export function fromBase(expression: unknown, base: Json, problem: (m: string) => void): number | undefined {
  const m = /^\s*\[\[baseItem\.(\w+)\]\]\s*([+*])\s*(\d+(?:\.\d+)?)\s*$/.exec(String(expression));
  if (!m) problem(`unknown expression ${String(expression)}`);
  const n = m ? base[m[1]] : undefined;
  if (!m || typeof n !== "number") return undefined;
  return m[2] === "+" ? n + Number(m[3]) : n * Number(m[3]);
}

/**
 * "{#itemEntry Ring of Resistance|DMG}" stands for a text that several items share, with {{item.detail1}} and
 * {{item.resist}} in it for what differs. Items keep their own lines around it.
 */
export function withSharedEntries(item: Json, shared: Map<string, Json>, problem: (m: string) => void): Json {
  if (!Array.isArray(item.entries) || !(item.entries as unknown[]).some((e) => typeof e === "string" && e.includes("{#itemEntry "))) return item;
  const fill = (v: unknown): unknown => {
    if (typeof v === "string")
      return v.replace(/\{\{\s*(?:getFullImmRes\s+)?item\.(\w+)\s*\}\}/g, (_whole, field: string) => {
        const value = item[field];
        if (value == null) problem(`${String(item.name)}: its shared text needs ${field}`);
        return Array.isArray(value) ? damageListText(value, "resist") : String(value ?? "");
      });
    if (Array.isArray(v)) return v.map(fill);
    return v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)])) : v;
  };
  const entries = (item.entries as unknown[]).flatMap((e) => {
    const ref = typeof e === "string" ? /^\{#itemEntry ([^|}]+)(?:\|([^}]+))?\}$/.exec(e) : null;
    if (!ref) return [e];
    const text = shared.get(entryKey(ref[1], ref[2] ?? "DMG"));
    if (!text) problem(`${String(item.name)}: shared text ${ref[1]} not found`);
    return ((text?.entriesTemplate as unknown[] | undefined) ?? []).map(fill);
  });
  return { ...item, entries };
}

function matches(candidate: Json, requirements: Json | undefined, every: boolean): boolean {
  if (!requirements) return false;
  for (const [k, req] of Object.entries(requirements)) {
    const val = candidate[k];
    let ok: boolean;
    if (Array.isArray(req)) ok = Array.isArray(val) ? val.some((x) => req.includes(x)) : req.includes(val);
    else if (req && typeof req === "object") ok = val && typeof val === "object" ? matches(val as Json, req as Json, every) : false;
    else ok = Array.isArray(val) ? val.includes(req) : val === req;
    if (every && !ok) return false;
    if (!every && ok) return true;
  }
  return every;
}

function editionMatch(base: Json, variant: Json): boolean {
  if (base.edition === variant.edition) return true;
  if (base.edition === "classic") return false;
  if (base.edition == null) return true;
  return variant.edition !== "classic";
}

/** A generic variant shows its own inherited fields (rarity, bonus, text). */
function inheritToSelf(v: Json): Json {
  const out = clone(v);
  const inh = (v.inherits ?? {}) as Json;
  for (const [k, val] of Object.entries(inh)) {
    if (["entries", "propertyAdd", "namePrefix", "nameSuffix", "propertyRemove"].includes(k)) continue;
    if (val == null) delete out[k];
    else if (Array.isArray(out[k]) && Array.isArray(val)) out[k] = [...(out[k] as unknown[]), ...val];
    else out[k] = val;
  }
  if (!out.entries && inh.entries) out.entries = applyProperties(inh.entries, inh);
  if (inh.propertyAdd) out.property = [...((out.property as unknown[]) ?? []), ...(inh.propertyAdd as unknown[])];
  return out;
}

function specificVariant(base: Json, generic: Json, problem: (m: string) => void): Json {
  const inh = (generic.inherits ?? {}) as Json;
  const out = clone(base);
  for (const k of ["value", "srd", "srd52", "basicRules", "basicRules2024", "page", "reprintedAs", "referenceSources", "hasFluff", "hasFluffImages"]) delete out[k];
  const props = { ...inh, baseName: base.name, dmgType: base.dmgType ? DAMAGE_TYPES[String(base.dmgType)] : null };
  const ordered = Object.entries(inh).sort(([a], [b]) => Number(b.includes("Remove")) - Number(a.includes("Remove")));
  for (const [k, val] of ordered) {
    switch (k) {
      case "namePrefix":
        out.name = `${String(val)}${String(out.name)}`;
        break;
      case "nameSuffix":
        out.name = `${String(out.name)}${String(val)}`;
        break;
      case "nameRemove":
        out.name = String(out.name).split(String(val)).join("");
        break;
      case "entries":
        out.entries = [...(applyProperties(val, props) as unknown[]), ...((base.entries as unknown[]) ?? [])];
        break;
      case "propertyAdd":
        out.property = [...((out.property as unknown[]) ?? []), ...(val as unknown[]).filter((p) => !((out.property as unknown[]) ?? []).includes(p))];
        break;
      case "propertyRemove":
        out.property = ((out.property as unknown[]) ?? []).filter((p) => !(val as unknown[]).includes(p));
        break;
      case "conditionImmune":
      case "vulnerable":
      case "resist":
      case "immune":
        out[k] = [...new Set([...((out[k] as unknown[]) ?? []), ...(val as unknown[])])];
        break;
      case "weightExpression":
      case "valueExpression": {
        const field = k === "weightExpression" ? "weight" : "value";
        const n = fromBase(val, base, problem);
        if (n !== undefined) out[field] = n;
        break;
      }
      case "barding":
        break;
      default:
        out[k] = val;
    }
  }
  out._baseItem = { name: base.name, source: base.source };
  out._genericVariant = { name: generic.name, source: generic.source };
  return out;
}

export function ingestItems(ctx: Context) {
  const problem = (m: string) => ctx.report.problem(`items ${m}`);
  const itemsFile = readJson(join(ctx.data, "items.json"));
  const baseFile = readJson(join(ctx.data, "items-base.json"));
  const variantsFile = readJson(join(ctx.data, "magicvariants.json"));
  const fluff = fluffByKey((readJson(join(ctx.data, "fluff-items.json")).itemFluff as Json[]) ?? [], ctx.report);

  // types and properties, some with rules every such item shares; each book has its own version ("F|PHB", "F|XPHB")
  const rules: Record<string, unknown[]> = {};
  const uid = (v: unknown) => {
    const [name, source = "PHB"] = String(typeof v === "object" && v ? (v as Json).uid : v).split("|");
    return `${name}|${source}`;
  };
  const typeNames = new Map<string, string>();
  for (const t of (baseFile.itemType as Json[]) ?? []) {
    typeNames.set(String(t.abbreviation), String(t.name));
    const id = `${String(t.abbreviation)}|${String(t.source)}`;
    const more = ((baseFile.itemTypeAdditionalEntries as Json[]) ?? []).filter((x) => x.appliesTo === id).flatMap((x) => (x.entries as unknown[]) ?? []);
    if (Array.isArray(t.entries) || more.length) rules[`type ${id}`] = [...((t.entries as unknown[] | undefined) ?? []), ...more];
  }
  const propertyNames = new Map<string, string>();
  for (const p of (baseFile.itemProperty as Json[]) ?? []) {
    const name = str(p.name) ?? str(((p.entries as Json[] | undefined)?.[0] ?? {}).name);
    if (name) propertyNames.set(String(p.abbreviation), titleCase(name));
    if (Array.isArray(p.entries)) rules[`property ${String(p.abbreviation)}|${String(p.source)}`] = p.entries as unknown[];
  }
  // a property named without its book ("RLD") when only another book has it
  const propertyRule = (id: string) => (rules[`property ${id}`] ? `property ${id}` : (Object.keys(rules).find((k) => k.startsWith(`property ${id.split("|")[0]}|`)) ?? ""));
  const shared = new Map(((baseFile.itemEntry as Json[]) ?? []).map((e) => [keyOf(e), e]));
  const masteries = new Map<string, Json>();
  for (const m of (baseFile.itemMastery as Json[]) ?? []) masteries.set(keyOf(m), m);

  const bases = (baseFile.baseitem as Json[]) ?? [];
  // items may copy generic variants, so both are resolved together
  const rawItems = [...((itemsFile.item as Json[]) ?? []), ...((itemsFile.itemGroup as Json[]) ?? [])];
  const rawGenerics = ((variantsFile.magicvariant as Json[]) ?? []).map((g) => ({ ...g, source: g.source ?? (g.inherits as Json | undefined)?.source }));
  const together = resolveCopies([...rawItems, ...rawGenerics.map((g) => inheritToSelf(g))], keyOf, { problem });
  const items = together.slice(0, rawItems.length);
  const generics = resolveCopies(rawGenerics, keyOf, { problem }).map((g) => ({
    ...inheritToSelf(g),
    source: g.source ?? (g.inherits as Json | undefined)?.source,
    page: g.page ?? (g.inherits as Json | undefined)?.page,
  }));

  const all: { e: Json; kind: ItemRow["kind"] }[] = [
    ...items.map((e) => ({ e, kind: "item" as const })),
    ...bases.map((e) => ({ e, kind: "base" as const })),
    ...generics.map((e) => ({ e, kind: "generic" as const })),
  ];
  const known = new Set(all.map((x) => keyOf(x.e)));
  const madeFrom = new Map<string, string[]>();
  for (const base of bases) {
    if (base.packContents) continue;
    for (const g of generics) {
      if (!editionMatch(base, g)) continue;
      if (!((g.requires as Json[] | undefined) ?? []).some((r) => matches(base, r, true))) continue;
      if (matches(base, g.excludes as Json | undefined, false)) continue;
      const s = specificVariant(base, g, problem);
      const k = keyOf(s);
      madeFrom.set(keyOf(g), [...(madeFrom.get(keyOf(g)) ?? []), String(s.name)]);
      if (known.has(k)) continue;
      known.add(k);
      all.push({ e: s, kind: "specific" });
    }
  }

  const rows: ItemRow[] = [];
  const chunks: Record<string, Record<string, LoreEntry>> = {};
  const seen = new Set<string>();
  for (const { e: plain, kind } of all) {
    if (!plain.name || !plain.source) continue;
    const e = withSharedEntries(plain, shared, problem);
    const base = baseRow(ctx, e);
    if (seen.has(base.k)) continue;
    seen.add(base.k);
    const rarity = str(e.rarity) ?? "none";
    const typeCode = code(e.type ?? e.bardingType);
    const type = typeNames.get(typeCode) ?? (e.wondrous ? "Wondrous Item" : e.poison ? "Poison" : typeCode || "Other");
    const props = ((e.property as unknown[]) ?? []).map((p) => propertyNames.get(code(typeof p === "object" && p ? (p as Json).uid : p)) ?? code(p));
    const mastery = ((e.mastery as unknown[]) ?? []).map((m) => code(typeof m === "object" && m ? (m as Json).uid : m));
    rows.push({
      ...base,
      type,
      rarity,
      ...(e.reqAttune ? { attune: true } : {}),
      ...(rarity !== "none" && rarity !== "unknown" ? { magic: true } : {}),
      kind,
      ...(e.weaponCategory ? { weapon: String(e.weaponCategory) } : {}),
      ...(props.length ? { props } : {}),
      ...(e.dmgType ? { dmgType: DAMAGE_TYPES[String(e.dmgType)] ?? String(e.dmgType) } : {}),
      ...(mastery.length ? { mastery } : {}),
    });
    const lore = fluff.get(base.k) ?? (e._genericVariant ? fluff.get(keyOf(e._genericVariant as Json)) : undefined);
    const entry = withFluff(e, lore);
    entry._type = type;
    // with what this item adds to a property: "Two-Handed (unless mounted)", "Reload (6 shots)"
    if (props.length)
      entry._props = ((e.property as unknown[]) ?? []).map((p, i) => {
        const note = typeof p === "object" && p ? str((p as Json).note) : code(p) === "RLD" && e.reload ? `${String(e.reload)} shots` : undefined;
        return note ? `${props[i]} (${note})` : props[i];
      });
    const own = [...(e.type ? [`type ${uid(e.type)}`] : []), ...((e.property as unknown[]) ?? []).map((p) => propertyRule(uid(p)))].filter((id) => rules[id]);
    if (own.length) entry._rules = own;
    const made = kind === "generic" ? madeFrom.get(base.k) : undefined;
    if (made?.length) entry._specific = [...new Set(made)].sort();
    if (mastery.length) {
      entry._mastery = ((e.mastery as unknown[]) ?? []).map((m) => {
        const [name, source = "XPHB"] = String(typeof m === "object" && m ? (m as Json).uid : m).split("|");
        const def = masteries.get(entryKey(name, source));
        return { name, entries: def?.entries ?? [] };
      });
    }
    entry._kind = kind;
    (chunks[base.src] ??= {})[base.k] = entry;
    ctx.report.count("items", base.src);
  }
  rows.sort((a, b) => a.name.localeCompare(b.name) || a.src.localeCompare(b.src));
  return { rows, chunks, rules };
}
