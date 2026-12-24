/**
 * A creature's stat block in the app's own style, laid out as its book prints it: 2014 books (Challenge, saving
 * throws and skills as lines, damage and condition immunities apart) or 2024 books (initiative, an ability table
 * with modifiers and saves, Immunities together, CR with XP and proficiency bonus). Lair actions and regional
 * effects (the creature's legendary group) come after its actions.
 */
import { Fragment, useContext, type ReactNode } from "react";
import { ABILITY_NAMES } from "@/lib/lore/tags";
import {
  abilityModifier,
  acText,
  conditionListText,
  crText,
  damageListText,
  hpText,
  initiativeText,
  passivePerception,
  signed,
  speedText,
} from "@/lib/lore/monster-text";
import { joinWords, titleCase } from "@/lib/lore/words";
import type { LoreEntry, LoreMeta } from "@/lib/lore/types";
import { cn } from "@/lib/utils";
import { Entries, Entry, RichText } from "./render";
import { HeadingLevel } from "./render-context";

import { useUnits } from "@/components/units-provider";
type Obj = Record<string, unknown>;
const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"] as const;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);

export function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <p className="leading-snug">
      <span className="font-semibold">{label}</span> {children}
    </p>
  );
}

/** A part of the stat block; `note` stands beside its name ("Actions (Requires Your Bonus Action)"). */
export function Section({ title, note, children }: { title: string; note?: unknown; children: ReactNode }) {
  const under = useContext(HeadingLevel);
  const Tag = `h${under === null ? 4 : Math.min(under + 1, 6)}` as "h3" | "h4" | "h5" | "h6";
  return (
    <section className="space-y-1">
      <Tag className="border-b border-primary/30 pb-0.5 font-heading text-base tracking-wide text-primary-text">
        {title}
        {typeof note === "string" && <span className="font-sans text-sm tracking-normal text-foreground"> (<RichText text={note} />)</span>}
      </Tag>
      {children}
    </section>
  );
}

/** Traits/actions: each a run-in name with its text. */
export function Features({ list }: { list: unknown }) {
  return (
    <>
      {asArray(list).map((f, i) => (
        <Entry key={i} entry={typeof f === "object" && f && !(f as Obj).type ? { ...(f as Obj), type: "entries" } : f} depth={3} />
      ))}
    </>
  );
}

const skillNames = (skills: Obj): string[] => Object.entries(skills).filter(([k]) => k !== "other" && k !== "special").map(([k, v]) => `${titleCase(k)} ${String(v)}`);

/** "Arcana +7, Stealth +5, plus one of the following: History +7 or Nature +7"; may contain {@tags}. */
function skillsText(skill: unknown): string {
  if (!skill || typeof skill !== "object") return "";
  const skills = skill as Obj;
  const choices = (asArray(skills.other) as Obj[]).filter((o) => o?.oneOf).map((o) => `plus one of the following: ${joinWords(skillNames(o.oneOf as Obj), "or")}`);
  return [...skillNames(skills), ...choices, typeof skills.special === "string" ? skills.special : ""].filter(Boolean).join(", ");
}

function savesText(save: unknown): string {
  if (!save || typeof save !== "object") return "";
  return Object.entries(save as Obj)
    .map(([k, v]) => (k === "special" ? String(v) : `${cap(k)} ${String(v)}`))
    .join(", ");
}

function legendaryIntro(m: LoreEntry, modern: boolean, short: string): string {
  const uses = typeof m.legendaryActions === "number" ? m.legendaryActions : 3;
  const inLair = typeof m.legendaryActionsLair === "number" && m.legendaryActionsLair !== uses ? m.legendaryActionsLair : null;
  const its = m.isNamedCreature ? "their" : "its";
  const when = typeof m.legendaryActionsLairCondition === "string" ? m.legendaryActionsLairCondition : null;
  if (modern) {
    return `Legendary Action Uses: ${uses}${inLair ? ` (${inLair} ${when ?? "in Lair"})` : ""}. Immediately after another creature's turn, ${short} can expend a use to take one of the following actions. ${cap(short)} regains all expended uses at the start of each of ${its} turns.`;
  }
  return `${cap(short)} can take ${uses} legendary action${uses === 1 ? "" : "s"}${inLair ? ` (or ${inLair} when ${when ?? `in ${its} lair`})` : ""}, choosing from the options below. Only one legendary action option can be used at a time and only at the end of another creature's turn. ${cap(short)} regains spent legendary actions at the start of ${its} turn.`;
}

/** What its own text calls it: "Strahd", "the dragon" (of an adult red dragon), "the goblin boss". */
function shortNameOf(m: LoreEntry): string {
  const the = m.isNamedCreature ? "" : "the ";
  if (m.shortName === true) return `${the}${String(m.name)}`;
  if (typeof m.shortName === "string") return `${the}${m.isNamedCreature ? m.shortName : m.shortName.toLowerCase()}`;
  const name = String(m.name).split(",")[0].replace(/(?:adult|ancient|young) \w+ (dragon|dracolich)/i, "$1");
  return `${the}${m.isNamedCreature ? name.split(" ")[0] : name.toLowerCase()}`;
}

/** The six scores; one without a number (a form that keeps its owner's) says so under the table. */
export function Abilities({ m, modern }: { m: LoreEntry; modern: boolean }) {
  const saves = (m.save ?? {}) as Obj;
  const score = (a: string) => (typeof m[a] === "number" ? (m[a] as number) : null);
  const notes = [...new Set(ABILITIES.map((a) => (m[a] && typeof m[a] === "object" ? String((m[a] as Obj).special ?? "") : "")).filter(Boolean))];
  if (ABILITIES.every((a) => m[a] == null)) return null;
  return (
    <>
      {ABILITIES.some((a) => score(a) !== null) &&
        (modern ? (
          <div className="grid grid-cols-3 gap-1 text-center text-xs @lg:grid-cols-6">
            {ABILITIES.map((a) => {
              const n = score(a);
              const mod = n === null ? "—" : signed(abilityModifier(n));
              return (
                <div key={a} className="rounded-md bg-muted/60 px-1 py-1">
                  <div className="font-semibold uppercase">{a}</div>
                  <div className="text-sm">{n ?? "—"}</div>
                  <div className="text-muted-foreground">
                    mod {mod} · save {String(saves[a] ?? mod).replace("-", "−")}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-6 gap-1 text-center text-xs">
            {ABILITIES.map((a) => {
              const n = score(a);
              return (
                <div key={a} className="rounded-md bg-muted/60 px-0.5 py-1" title={ABILITY_NAMES[a]}>
                  <div className="font-semibold uppercase">{a}</div>
                  <div>{n === null ? "—" : `${n} (${signed(abilityModifier(n))})`}</div>
                </div>
              );
            })}
          </div>
        ))}
      {notes.map((note) => (
        <p key={note}>
          <RichText text={note} />
        </p>
      ))}
    </>
  );
}

export function StatBlock({ meta, m }: { meta: LoreMeta; m: LoreEntry }) {
  const u = useUnits();
  const modern = meta.sources[m.source]?.edition === "2024";
  const short = shortNameOf(m);
  const spellcasting = asArray(m.spellcasting) as Obj[];
  const castingAs = (where: string) => spellcasting.filter((s) => (s.displayAs ?? "trait") === where);
  const group = m._legendaryGroup as Obj | undefined;
  const gear = asArray(m.gear).map((g) => (typeof g === "string" ? `{@item ${g}}` : typeof g === "object" && g ? `${(g as Obj).quantity ?? ""} {@item ${(g as Obj).item}}`.trim() : ""));
  const immunities = modern ? [damageListText(m.immune, "immune"), conditionListText(m.conditionImmune)].filter(Boolean).join("; ") : "";

  return (
    <div className="@container space-y-3 rounded-lg border border-t-4 border-t-primary/60 bg-card/60 p-3 text-sm sm:p-4">
      <div className="grid gap-x-4 gap-y-0.5 @md:grid-cols-[auto_1fr]">
        {m.ac != null && (
          <Line label="AC">
            <RichText text={acText(m.ac)} />
          </Line>
        )}
        {modern && <Line label="Initiative">{initiativeText(m)}</Line>}
        {m.hp != null && (
          <Line label="HP">
            <RichText text={hpText(m.hp)} />
          </Line>
        )}
        {m.speed != null && (
          <Line label="Speed">
            <RichText text={u.label(speedText(m.speed))} />
          </Line>
        )}
      </div>

      <Abilities m={m} modern={modern} />

      <div className="space-y-0.5">
        {m.save && (!modern || (m.save as Obj).special) ? (
          <Line label="Saving Throws">
            <RichText text={modern ? String((m.save as Obj).special) : savesText(m.save)} />
          </Line>
        ) : null}
        {m.skill ? <Line label="Skills"><RichText text={skillsText(m.skill)} /></Line> : null}
        {m.vulnerable ? <Line label={modern ? "Vulnerabilities" : "Damage Vulnerabilities"}><RichText text={damageListText(m.vulnerable, "vulnerable")} /></Line> : null}
        {m.resist ? <Line label={modern ? "Resistances" : "Damage Resistances"}><RichText text={damageListText(m.resist, "resist")} /></Line> : null}
        {modern ? (
          immunities ? <Line label="Immunities"><RichText text={immunities} /></Line> : null
        ) : (
          <>
            {m.immune ? <Line label="Damage Immunities"><RichText text={damageListText(m.immune, "immune")} /></Line> : null}
            {m.conditionImmune ? <Line label="Condition Immunities"><RichText text={conditionListText(m.conditionImmune)} /></Line> : null}
          </>
        )}
        {modern && gear.length > 0 && (
          <Line label="Gear">
            {gear.map((g, i) => (
              <Fragment key={i}>
                {i > 0 && ", "}
                <RichText text={g} />
              </Fragment>
            ))}
          </Line>
        )}
        <Line label="Senses">
          <RichText text={[...asArray(m.senses).map((s) => u.label(String(s))), `${modern ? "Passive Perception" : "passive Perception"} ${passivePerception(m)}`].join(modern ? "; " : ", ")} />
        </Line>
        <Line label="Languages">
          <RichText text={asArray(m.languages).map(String).join(", ") || "—"} />
        </Line>
        <Line label={modern ? "CR" : "Challenge"}>{crText(m, modern)}</Line>
        {!modern && typeof m.pbNote === "string" ? <Line label="Proficiency Bonus">{m.pbNote}</Line> : null}
      </div>

      {(m.trait || castingAs("trait").length > 0) && (
        <Section title="Traits" note={m.traitNote}>
          <Features list={[...asArray(m.trait), ...castingAs("trait")]} />
        </Section>
      )}
      {(m.action || castingAs("action").length > 0) && (
        <Section title="Actions" note={m.actionNote}>
          {Boolean(m.actionHeader) && <Entries entries={m.actionHeader} depth={3} />}
          <Features list={[...asArray(m.action), ...castingAs("action")]} />
        </Section>
      )}
      {(m.bonus || castingAs("bonus").length > 0) && (
        <Section title="Bonus Actions" note={m.bonusNote}>
          {Boolean(m.bonusHeader) && <Entries entries={m.bonusHeader} depth={3} />}
          <Features list={[...asArray(m.bonus), ...castingAs("bonus")]} />
        </Section>
      )}
      {(m.reaction || castingAs("reaction").length > 0) && (
        <Section title="Reactions" note={m.reactionNote}>
          {Boolean(m.reactionHeader) && <Entries entries={m.reactionHeader} depth={3} />}
          <Features list={[...asArray(m.reaction), ...castingAs("reaction")]} />
        </Section>
      )}
      {(m.legendary || castingAs("legendary").length > 0) && (
        <Section title="Legendary Actions">
          {m.legendaryHeader ? <Entries entries={m.legendaryHeader} depth={3} /> : <p className="my-1"><RichText text={legendaryIntro(m, modern, short)} /></p>}
          <Features list={[...asArray(m.legendary), ...castingAs("legendary")]} />
        </Section>
      )}
      {Boolean(m.mythic) && (
        <Section title="Mythic Actions">
          {Boolean(m.mythicHeader) && <Entries entries={m.mythicHeader} depth={3} />}
          <Features list={m.mythic} />
        </Section>
      )}
      {group && (group.lairActions || group.regionalEffects || group.mythicEncounter) ? (
        <>
          {Boolean(group.lairActions) && (
            <Section title="Lair Actions">
              <Entries entries={group.lairActions} depth={3} />
            </Section>
          )}
          {Boolean(group.regionalEffects) && (
            <Section title="Regional Effects">
              <Entries entries={group.regionalEffects} depth={3} />
            </Section>
          )}
          {Boolean(group.mythicEncounter) && (
            <Section title="Mythic Encounter">
              <Entries entries={group.mythicEncounter} depth={3} />
            </Section>
          )}
        </>
      ) : null}
      {Boolean(m.variant) && (
        <div className={cn("space-y-2")}>
          <Entries entries={(asArray(m.variant) as Obj[]).map((v) => ({ ...v, type: v.type ?? "variant" }))} depth={3} />
        </div>
      )}
    </div>
  );
}
