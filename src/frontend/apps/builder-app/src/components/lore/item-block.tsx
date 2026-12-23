/** An item: its type and rarity, its numbers (damage, armor class, properties, mastery, weight, cost), its text and the rules of its type and properties. */
import { useUnits } from "@/components/units-provider";
import { paceNumber, tonsText } from "@/lib/lore/category-text";
import { valueText } from "@/lib/lore/item-text";
import { DAMAGE_TYPES } from "@/lib/lore/names";
import type { LoreEntry } from "@/lib/lore/types";
import { fraction, joinWords, titleCase } from "@/lib/lore/words";
import { formatMiles } from "@/lib/units";
import { Facts, SeeAlso, type Fact } from "./facts";
import { Entries, Entry, RichText } from "./render";
import { useLoreRender } from "./render-context";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);

/** Who can cast through a spellcasting focus of each kind, in the 2014 and the 2024 rules. */
const FOCUS_USERS: Record<string, { "2014": string[]; "2024": string[] }> = {
  arcane: { "2014": ["Sorcerer", "Warlock", "Wizard"], "2024": ["Sorcerer", "Warlock", "Wizard"] },
  druid: { "2014": ["Druid"], "2024": ["Druid", "Ranger"] },
  holy: { "2014": ["Cleric", "Paladin"], "2024": ["Cleric", "Paladin"] },
};

const itemLink = (uid: unknown): string => {
  if (isObj(uid)) return `{@item ${String(uid.name)}|${String(uid.source)}}`;
  const [name, source = "", shown] = String(uid).split("|");
  return `{@item ${name}|${source}${shown ? `|${shown}` : ""}}`;
};

/** A long list of links folds away under how many there are. */
function Links({ title, links }: { title: string; links: string[] }) {
  if (!links.length) return null;
  const list = (
    <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm">
      {links.map((l) => (
        <li key={l}>
          <RichText text={l} />
        </li>
      ))}
    </ul>
  );
  if (links.length <= 12)
    return (
      <div className="space-y-1">
        <p className="text-sm font-semibold">{title}</p>
        {list}
      </div>
    );
  return (
    <details className="rounded-md border px-3 py-2">
      <summary className="cursor-pointer text-sm font-semibold">
        {title} ({links.length})
      </summary>
      <div className="mt-2">{list}</div>
    </details>
  );
}

export function ItemBlock({ entry }: { entry: LoreEntry }) {
  const u = useUnits();
  const { meta } = useLoreRender();
  const metric = u.units === "metric";
  const feet = (v: unknown) => (metric ? u.range(String(v)) : `${String(v)} ft.`);
  const pounds = (v: unknown) => (metric ? u.weight(Number(v)) : `${Number(v).toLocaleString("en-US")} lb.`);
  const type = String(entry.type ?? "").split("|")[0];
  const edition = meta.sources[entry.source]?.edition === "2024" ? "2024" : "2014";
  const focus = FOCUS_USERS[String(entry.scfType)];
  const crew = entry.crew ?? (entry.crewMin != null && entry.crewMax != null ? `${String(entry.crewMin)}–${String(entry.crewMax)}` : "");
  const bar = isObj(entry.barDimensions) ? entry.barDimensions : null;
  const dexterity = type === "LA" ? " + Dex" : type === "MA" ? (entry.dexterityMax === null ? " + Dex" : ` + Dex (max ${String(entry.dexterityMax ?? 2)})`) : "";
  const facts: Fact[] = [
    ["Damage", entry.dmg1 ? `{@damage ${String(entry.dmg1)}} ${DAMAGE_TYPES[String(entry.dmgType)] ?? ""}${entry.dmg2 ? ` (versatile {@damage ${String(entry.dmg2)}})` : ""}` : ""],
    ["Range", entry.range ? feet(entry.range) : ""],
    ["Ammunition", entry.ammoType ? itemLink(`${String(entry.ammoType)}|${titleCase(String(entry.ammoType).split("|")[0])}`) : ""],
    ["Armor class", entry.ac != null ? `${type === "S" ? "+" : ""}${String(entry.ac)}${dexterity}${entry.bonusAc ? ` (${String(entry.bonusAc)})` : ""}` : entry.acSpecial ? String(entry.acSpecial) : entry.bonusAc ? String(entry.bonusAc) : ""],
    ["Strength", entry.strength ? `${String(entry.strength)} (or ${feet(10)} less speed)` : ""],
    ["Stealth", entry.stealth ? "Disadvantage" : ""],
    ["Bonus", entry.bonusWeapon ? `${String(entry.bonusWeapon)} to attack and damage` : ""],
    ["Properties", asArray(entry._props).join(", ")],
    ["Spellcasting focus", focus ? `For a ${joinWords(focus[edition], "or")}` : ""],
    ["Speed", entry.vehSpeed ? `${formatMiles(paceNumber(entry.vehSpeed), u.units)} per hour` : entry.speed != null && typeof entry.speed !== "object" ? feet(entry.speed) : ""],
    ["Carrying capacity", entry.carryingCapacity ? pounds(entry.carryingCapacity) : ""],
    ["Crew", String(crew)],
    ["Passengers", entry.capPassenger != null ? String(entry.capPassenger) : ""],
    ["Cargo", tonsText(entry.capCargo)],
    ["Vehicle", [entry.vehAc ? `AC ${String(entry.vehAc)}` : "", entry.vehHp ? `HP ${String(entry.vehHp)}` : "", entry.vehDmgThresh ? `damage threshold ${String(entry.vehDmgThresh)}` : ""].filter(Boolean).join(", ")],
    ["Passage", entry.travelCost ? `${valueText(entry.travelCost)} a mile for each passenger` : ""],
    ["Shipping", entry.shippingCost ? `${valueText(entry.shippingCost)} a mile for every 100 lb.` : ""],
    ["Size", bar ? `${String(bar.l)} in. long, ${String(bar.w)} in. wide, ${fraction(Number(bar.h))} in. thick` : ""],
    ["Weight", entry.weight ? `${pounds(entry.weight)}${entry.weightNote ? ` ${String(entry.weightNote)}` : ""}` : ""],
    ["Cost", valueText(entry.value)],
  ];
  const mastery = (entry._mastery as { name: string; entries: unknown[] }[] | undefined) ?? [];
  const rules = asArray(entry._rules).flatMap((id) => meta.itemRules?.[String(id)] ?? []);
  const base = entry._baseItem as Obj | undefined;
  const generic = entry._genericVariant as Obj | undefined;
  return (
    <>
      <Facts facts={facts} />
      <div className="text-[0.95rem]">
        <Entries entries={entry.entries} depth={3} />
        {Boolean(entry.additionalEntries) && <Entries entries={entry.additionalEntries} depth={3} />}
      </div>
      {!entry.itemsHidden && <Links title="Forms of this item" links={asArray(entry.items).map(itemLink)} />}
      <Links title="Made from" links={asArray(entry._specific).map((name) => itemLink({ name, source: entry.source }))} />
      {(mastery.length > 0 || rules.length > 0) && (
        <div className="space-y-1 rounded-md border px-3 py-2 text-sm">
          {mastery.map((m) => (
            <Entry key={m.name} entry={{ type: "entries", name: `Mastery: ${m.name}`, entries: m.entries }} depth={3} />
          ))}
          <Entries entries={rules} depth={3} />
        </div>
      )}
      {(base || generic) && (
        <p className="text-sm text-muted-foreground">
          {generic && (
            <>
              A form of <RichText text={itemLink(generic)} />
            </>
          )}
          {base && (
            <>
              {generic ? ", made from " : "Made from "}
              <RichText text={itemLink(base)} />
            </>
          )}
          .
        </p>
      )}
      <SeeAlso entry={entry} />
      {asArray(entry.lootTables).length > 0 && (
        <p className="text-sm text-muted-foreground">
          Found on: <RichText text={asArray(entry.lootTables).map((t) => `{@table ${String(t)}}`).sort().join(", ")} />
        </p>
      )}
    </>
  );
}
