/**
 * Vehicles and objects: what they carry and how fast they go, their defenses, their parts (helm, sails, weapons, crew
 * stations) and what each can do. Ships, spelljammers, airships and infernal war machines name these differently in
 * the data; here they read the same way.
 */
import { useUnits } from "@/components/units-provider";
import { paceNumber, tonsText } from "@/lib/lore/category-text";
import { valueText } from "@/lib/lore/item-text";
import { abilityModifier, conditionListText, damageListText, sizeText, speedText } from "@/lib/lore/monster-text";
import type { LoreEntry, LoreMeta } from "@/lib/lore/types";
import { formatMiles, type Units } from "@/lib/units";
import { Facts, Text, type Fact } from "./facts";
import { Entries, Entry, RichText } from "./render";
import { Abilities, Features, Line, Section, StatBlock } from "./stat-block";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);

/** "4 miles per hour (96 miles per day)"; a vessel with several ways of moving names each. */
function paceText(pace: unknown, units: Units): string {
  const one = (p: unknown) => {
    const n = paceNumber(p);
    return `${formatMiles(n, units)} per hour (${formatMiles(n * 24, units)} per day)`;
  };
  if (!isObj(pace)) return pace == null ? "" : one(pace);
  const modes = Object.entries(pace);
  return modes.map(([mode, p]) => `${modes.length > 1 && mode !== "walk" ? `${mode} ` : ""}${one(p)}`).join(", ");
}

/** "50 each (damage threshold 10)". */
function pointsText(hp: unknown, part: Obj, each = false): string {
  if (hp == null) return "";
  const notes = [part.dt != null ? `damage threshold ${String(part.dt)}` : "", part.mt != null ? `mishap threshold ${String(part.mt)}` : ""].filter(Boolean).join(", ");
  return `${String(isObj(hp) ? hp.special : hp)}${each ? " each" : ""}${notes ? ` (${notes})` : ""}${part.hpNote ? `; ${String(part.hpNote)}` : ""}`;
}

/** A helm, a set of oars, a weapon or a crew station, with its own numbers and actions. */
function Part({ kind, part }: { kind: string; part: Obj }) {
  const many = typeof part.count === "number" && part.count > 1;
  const costs = (asArray(part.costs) as Obj[]).map((c) => `${valueText(c.cost) || "—"}${c.note ? ` (${String(c.note)})` : ""}`).join(", ");
  const numbers: [string, string][] = [
    ["Size", part.size ? sizeText(asArray(part.size)) : ""],
    ["AC", part.ac != null ? String(part.ac) : ""],
    ["HP", pointsText(part.hp, part, many)],
    ["Crew", part.crew != null ? `${String(part.crew)}${many ? " each" : ""}` : ""],
    ["Cost", costs],
  ];
  const shown = numbers.filter(([, v]) => v);
  return (
    <Section title={[kind, `${String(part.name ?? "")}${part.count != null ? ` (${String(part.count)})` : ""}`].filter(Boolean).join(": ")}>
      {shown.length > 0 && (
        <p className="flex flex-wrap gap-x-4">
          {shown.map(([label, value]) => (
            <span key={label}>
              <span className="font-semibold">{label}</span> <RichText text={value} />
            </span>
          ))}
        </p>
      )}
      <Entries entries={part.entries} depth={3} />
      {(asArray(part.locomotion) as Obj[]).map((l, i) => (
        <Entry key={`l${i}`} entry={{ type: "entries", name: `Locomotion (${String(l.mode)})`, entries: l.entries }} depth={3} />
      ))}
      {(asArray(part.speed) as Obj[]).map((s, i) => (
        <Entry key={`s${i}`} entry={{ type: "entries", name: `Speed (${String(s.mode)})`, entries: s.entries }} depth={3} />
      ))}
      <Features list={part.action} />
    </Section>
  );
}

const parts = (list: unknown, kind: string | ((p: Obj) => string)) => (asArray(list) as Obj[]).map((p, i) => <Part key={i} kind={typeof kind === "string" ? kind : kind(p)} part={p} />);

function Defenses({ entry }: { entry: LoreEntry }) {
  const lines: [string, string][] = [
    ["Damage Vulnerabilities", entry.vulnerable ? damageListText(entry.vulnerable, "vulnerable") : ""],
    ["Damage Resistances", entry.resist ? damageListText(entry.resist, "resist") : ""],
    ["Damage Immunities", entry.immune ? damageListText(entry.immune, "immune") : ""],
    ["Condition Immunities", entry.conditionImmune ? conditionListText(entry.conditionImmune) : ""],
    ["Senses", asArray(entry.senses).join(", ")],
  ];
  return (
    <>
      {lines
        .filter(([, text]) => text)
        .map(([label, text]) => (
          <Line key={label} label={label}>
            <RichText text={text} />
          </Line>
        ))}
    </>
  );
}

function crewFacts(entry: LoreEntry): Fact[] {
  return [
    ["Crew", entry.capCrew != null ? `${String(entry.capCrew)}${entry.capCrewNote ? ` ${String(entry.capCrewNote)}` : ""}` : ""],
    ["Passengers", entry.capPassenger != null ? String(entry.capPassenger) : ""],
  ];
}

/** An infernal war machine's armor class: the book's number, or 19 plus its Dexterity, all of 19 while it stands still. */
function warMachineArmor(entry: LoreEntry): string {
  if (entry.ac != null) return String(entry.ac);
  const mod = abilityModifier(Number(entry.dex ?? 10));
  return mod === 0 ? "19" : `${19 + mod} (19 while motionless)`;
}

function Vehicle({ entry }: { entry: LoreEntry }) {
  const u = useUnits();
  const hull = isObj(entry.hull) ? entry.hull : {};
  const war = entry.vehicleType === "INFWAR";
  const hp = isObj(entry.hp) ? entry.hp : {};
  const ship = (entry.vehicleType ?? "SHIP") === "SHIP";
  // the 2014 rules: a vehicle covers a mile an hour for every 10 feet of speed
  const pace = war && typeof entry.speed === "number" ? `${formatMiles(Math.floor(entry.speed / 10), u.units)} per hour (${formatMiles(Math.floor((entry.speed * 24) / 10), u.units)} per day)` : paceText(entry.pace, u.units);
  const speed = entry.speed != null ? speedText(entry.speed) : ship && typeof entry.pace === "number" ? `${entry.pace * 10} ft.` : "";
  const others = asArray(entry.other) as Obj[];
  return (
    <div className="@container space-y-3">
      <Facts
        facts={[
          ["Armor class", war ? warMachineArmor(entry) : hull.ac != null ? `${String(hull.ac)}${hull.acFrom ? ` (${asArray(hull.acFrom).join(", ")})` : ""}` : ""],
          ["Hit points", war ? pointsText(hp.hp, hp) : pointsText(hull.hp, hull)],
          ["Speed", speed ? u.label(speed) : ""],
          ["Travel pace", pace],
          ...crewFacts(entry),
          ["Creature capacity", entry.capCreature != null ? `${String(entry.capCreature)} Medium creatures` : ""],
          ["Cargo capacity", war && typeof entry.capCargo === "number" ? (u.units === "metric" ? u.weight(entry.capCargo) : `${entry.capCargo.toLocaleString("en-US")} lb.`) : tonsText(entry.capCargo)],
          [entry.vehicleType === "SPELLJAMMER" ? "Keel and beam" : "Dimensions", asArray(entry.dimensions).map((d) => u.label(String(d))).join(" by ")],
          ["Weight", typeof entry.weight === "number" ? (u.units === "metric" ? u.weight(entry.weight) : `${entry.weight.toLocaleString("en-US")} lb.`) : ""],
          ["Cost", valueText(entry.cost)],
          ["Initiative", entry.initiative != null ? `{@initiative ${String(entry.initiative)}}` : ""],
        ]}
      />
      <Text entries={entry.entries} />
      <div className="space-y-3 text-sm">
        <Abilities m={entry} modern={false} />
        <Defenses entry={entry} />
        {entry.trait ? (
          <Section title="Traits">
            <Features list={entry.trait} />
          </Section>
        ) : null}
        {others.filter((o) => o.name === "Actions").map((o, i) => <Part key={i} kind="" part={o} />)}
        {entry.action ? (
          <Section title="Actions">
            <Entries entries={entry.action} depth={3} />
          </Section>
        ) : null}
        {parts(entry.control, "Control")}
        {parts(entry.movement, (p) => (p.isControl ? "Control and movement" : "Movement"))}
        {parts(entry.weapon, "Weapon")}
        {parts(entry.station, "Station")}
        {others.filter((o) => o.name !== "Actions").map((o, i) => <Part key={i} kind="" part={o} />)}
        {entry.actionStation ? (
          <Section title="Action Stations">
            <Features list={entry.actionStation} />
          </Section>
        ) : null}
        {entry.reaction ? (
          <Section title="Reactions">
            <Features list={entry.reaction} />
          </Section>
        ) : null}
      </div>
    </div>
  );
}

/** A siege weapon, a statue or another thing with its own armor class and hit points. */
export function ObjectBlock({ entry }: { entry: LoreEntry }) {
  const u = useUnits();
  return (
    <div className="@container space-y-3">
      <Facts
        facts={[
          ["Armor class", entry.ac != null ? String(isObj(entry.ac) ? entry.ac.special : entry.ac) : ""],
          ["Hit points", pointsText(entry.hp, {})],
          ["Speed", entry.speed != null ? u.label(speedText(entry.speed)) : ""],
          ...crewFacts(entry),
          ["Cargo capacity", tonsText(entry.capCargo)],
          ["Dimensions", asArray(entry.dimensions).map((d) => u.label(String(d))).join(" by ")],
        ]}
      />
      <div className="space-y-3 text-sm">
        <Abilities m={entry} modern={false} />
        <Defenses entry={entry} />
      </div>
      <Text entries={entry.entries} />
      <Text entries={entry.actionEntries} />
    </div>
  );
}

export function VehicleBlock({ meta, entry }: { meta: LoreMeta; entry: LoreEntry }) {
  if (entry.vehicleType === "CREATURE") return <StatBlock meta={meta} m={entry} />;
  if (entry.vehicleType === "OBJECT") return <ObjectBlock entry={entry} />;
  return <Vehicle entry={entry} />;
}
