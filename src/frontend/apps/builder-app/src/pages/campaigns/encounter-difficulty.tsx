/**
 * The DM's difficulty check for an encounter: tick the characters and creatures that take part, try more before
 * adding them (Compendium or homebrew creatures by name, or any creature by challenge rating; other characters, or
 * a character of a given level), and see how hard it is by the 2014 and the 2024 Dungeon Master's Guide. Apart from
 * those, an optional estimate that also weighs the magic items the characters carry; it is not from either book.
 */
import { useQueries, useQuery } from "@tanstack/react-query";
import { BookOpenIcon, ChevronDownIcon, PlusIcon, ScaleIcon, SwordsIcon, XIcon } from "lucide-react";
import { Fragment, lazy, Suspense, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import type { CharacterListItem } from "@/lib/api/builder";
import type { PartyMember } from "@/lib/api/campaigns";
import { useItemCatalog } from "@/lib/api/items";
import type { CompendiumLink } from "@/lib/lore/campaign-links";
import { chunkUrl, sourceOfKey } from "@/lib/lore/data";
import type { LoreMeta } from "@/lib/lore/types";
import type { Combatant } from "@/lib/rules/encounter";
import {
  CHALLENGE_RATINGS,
  crXp,
  DEFAULT_ITEM_WEIGHTS,
  difficulty2014,
  difficulty2024,
  effectiveLevel,
  itemBonus,
  itemLevels,
  normalizeCr,
  RARITIES,
  type HeldItem,
  type Rarity,
  type Result2014,
  type Result2024,
} from "@/lib/rules/encounter-difficulty";
import type { HomebrewMonster } from "@/lib/rules/homebrew";
import type { Inventory } from "@/lib/rules/items";
import { cn } from "@/lib/utils";

const CompendiumPicker = lazy(() => import("@/components/lore/compendium-picker").then((m) => ({ default: m.CompendiumPicker })));

const WEIGHTS_KEY = "starlights.encounter-item-weights";

/** A creature tried before it is in the fight: a Compendium or homebrew one by name, or any creature by challenge rating. */
interface Tried {
  id: string;
  count: number;
  cr?: string;
  link?: { category: "bestiary" | "homebrew"; key: string; name: string };
}

/** A character counted who isn't in the campaign's party: another of the server's characters, or one by level only. */
interface Guest {
  id: string;
  name: string;
  level: number;
  characterId?: string;
}

const newKey = () => Math.random().toString(36).slice(2);
const clampCount = (text: string) => Math.min(30, Math.max(1, Number(text.replace(/\D/g, "")) || 1));
const CONSUMABLE = /^(potions?|scrolls?|spell scrolls?|ammunition|poisons?|explosives?)$/i;

function storedWeights(): Record<Rarity, number> {
  try {
    const saved = JSON.parse(localStorage.getItem(WEIGHTS_KEY) ?? "null") as Partial<Record<Rarity, number>> | null;
    return { ...DEFAULT_ITEM_WEIGHTS, ...(saved ?? {}) };
  } catch {
    return { ...DEFAULT_ITEM_WEIGHTS };
  }
}

/**
 * The challenge rating of each linked creature that has one (in the fight or tried): from its Compendium entry, or
 * its homebrew stat block. Keyed by the item's id.
 */
function useLinkedCrs(
  meta: LoreMeta | undefined,
  monsters: { id: string; link?: { category: string; key: string } | null }[],
  homebrew: HomebrewMonster[] | undefined,
): { crs: Map<string, string>; reading: Set<string> } {
  const sources = [...new Set(monsters.filter((c) => c.link?.category === "bestiary").map((c) => sourceOfKey(c.link!.key)))];
  const chunks = useQueries({
    queries: sources.map((source) => ({
      // the same cache entry the stat blocks use
      queryKey: ["lore", meta?.version, "chunk", "bestiary", source],
      queryFn: async () => {
        const response = await fetch(chunkUrl(meta!, "bestiary", source));
        if (!response.ok) throw new Error(`The Compendium's ${source} creatures did not load.`);
        return (await response.json()) as { entries: Record<string, Record<string, unknown>> };
      },
      enabled: !!meta,
      staleTime: Infinity,
    })),
  });
  // a handful of creatures: worked out on every render, no memo needed
  {
    const crs = new Map<string, string>();
    // the creatures whose book is still loading: their CR shows soon, no picker meanwhile
    const reading = new Set<string>();
    for (const c of monsters) {
      let cr: string | null = null;
      if (c.link?.category === "bestiary") {
        const chunk = chunks[sources.indexOf(sourceOfKey(c.link.key))];
        cr = normalizeCr(chunk?.data?.entries[c.link.key]?.cr);
        if (meta && !chunk?.data && !chunk?.error) reading.add(c.id);
      } else if (c.link?.category === "homebrew") {
        cr = normalizeCr(homebrew?.find((m) => m.id === c.link?.key)?.cr);
      }
      if (cr) crs.set(c.id, cr);
    }
    return { crs, reading };
  }
}

function Tick({ on, onChange, children, title }: { on: boolean; onChange: (on: boolean) => void; children: React.ReactNode; title?: string }) {
  return (
    <label
      title={title}
      className={cn(
        "inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md border px-2.5 text-sm sm:min-h-8",
        on ? "border-primary/60 bg-primary/10" : "text-muted-foreground",
      )}
    >
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-current" />
      {children}
    </label>
  );
}

function CrSelect({ value, onChange, label, placeholder = "CR…" }: { value: string; onChange: (cr: string) => void; label: string; placeholder?: string }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-9 rounded-md border bg-background px-1.5 text-sm sm:h-8">
      <option value="">{placeholder}</option>
      {CHALLENGE_RATINGS.map((cr) => (
        <option key={cr} value={cr}>
          CR {cr}
        </option>
      ))}
    </select>
  );
}

const TONE: Record<string, string> = {
  Trivial: "bg-muted text-muted-foreground",
  Easy: "bg-emerald-600/15 text-emerald-700 dark:text-emerald-300",
  Low: "bg-emerald-600/15 text-emerald-700 dark:text-emerald-300",
  Medium: "bg-amber-500/20 text-amber-800 dark:text-amber-300",
  Moderate: "bg-amber-500/20 text-amber-800 dark:text-amber-300",
  Hard: "bg-orange-600/20 text-orange-800 dark:text-orange-300",
  High: "bg-orange-600/20 text-orange-800 dark:text-orange-300",
  Deadly: "bg-red-600/20 text-red-800 dark:text-red-300",
  "Beyond High": "bg-red-600/20 text-red-800 dark:text-red-300",
};

const fmt = (n: number) => n.toLocaleString("en-US");

function Results({ r14, r24, heading }: { r14: Result2014 | null; r24: Result2024 | null; heading?: string }) {
  if (!r14 || !r24) return null;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <div className="rounded-md border p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{heading ? `${heading} · ` : ""}2014 rules</span>
          <span className={cn("rounded-full px-2 py-0.5 text-sm font-semibold", TONE[r14.rating])}>{r14.rating}</span>
        </div>
        <p className="mt-1 text-sm tabular-nums">
          {fmt(r14.xp)} XP × {r14.multiplier} = <strong>{fmt(r14.adjusted)}</strong> adjusted XP
        </p>
        <p className="text-xs text-muted-foreground tabular-nums">
          Easy {fmt(r14.thresholds.easy)} · Medium {fmt(r14.thresholds.medium)} · Hard {fmt(r14.thresholds.hard)} · Deadly {fmt(r14.thresholds.deadly)}
        </p>
      </div>
      <div className="rounded-md border p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{heading ? `${heading} · ` : ""}2024 rules</span>
          <span className={cn("rounded-full px-2 py-0.5 text-sm font-semibold", TONE[r24.rating])}>{r24.rating}</span>
        </div>
        <p className="mt-1 text-sm tabular-nums">
          <strong>{fmt(r24.xp)}</strong> XP (no multiplier)
        </p>
        <p className="text-xs text-muted-foreground tabular-nums">
          Budgets: Low {fmt(r24.budgets.low)} · Moderate {fmt(r24.budgets.moderate)} · High {fmt(r24.budgets.high)}
        </p>
      </div>
    </div>
  );
}

export function EncounterDifficulty({
  party,
  combatants,
  homebrew,
  meta,
  onAddCreature,
  onAddHomebrew,
}: {
  party: PartyMember[];
  combatants: Combatant[];
  homebrew?: HomebrewMonster[];
  meta?: LoreMeta;
  /** puts tried creatures into the fight, the same way the set-up's own buttons do */
  onAddCreature?: (link: CompendiumLink, count: number) => void;
  onAddHomebrew?: (monster: HomebrewMonster, count: number) => void;
}) {
  const members = party.filter((p) => !p.missing);
  const inFight = new Set(combatants.filter((c) => c.kind === "pc" && c.characterId).map((c) => c.characterId!));
  const monsters = combatants.filter((c) => c.kind !== "pc");
  // who counts: the characters in the fight, or the whole party before anyone is added
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const chosen = picked ?? (inFight.size > 0 ? inFight : new Set(members.map((m) => m.characterId)));
  const [levels, setLevels] = useState<Record<string, number>>({});
  const [guests, setGuests] = useState<Guest[]>([]);
  const [left, setLeft] = useState<Set<string>>(new Set());
  const [crs, setCrs] = useState<Record<string, string>>({});
  const [tried, setTried] = useState<Tried[]>([]);
  const [plan, setPlan] = useState({ cr: "", count: 1, homebrew: "" });
  const [picking, setPicking] = useState(false);
  const [estimate, setEstimate] = useState(false);
  const [weights, setWeights] = useState<Record<Rarity, number>>(storedWeights);
  const [consumables, setConsumables] = useState(false);
  const known = useLinkedCrs(meta, [...monsters, ...tried.filter((t) => t.link)], homebrew);

  const team = [
    ...members.filter((m) => chosen.has(m.characterId)).map((m) => ({ characterId: m.characterId, name: m.name, level: m.level ?? levels[m.characterId] ?? null, real: true })),
    ...guests.map((g) => ({ characterId: g.characterId ?? `guest:${g.id}`, name: g.name, level: g.level || null, real: !!g.characterId })),
  ];
  const crOf = (id: string) => known.crs.get(id) ?? normalizeCr(crs[id]);
  const foes = [
    ...monsters.filter((c) => !left.has(c.id)).map((c) => ({ id: c.id, name: c.name, label: c.link?.name ?? c.name, cr: crOf(c.id), count: 1 })),
    ...tried.map((t) => ({ id: t.id, name: t.link?.name ?? `CR ${t.cr}`, label: t.link?.name ?? "creature", cr: t.link ? crOf(t.id) : normalizeCr(t.cr), count: t.count })),
  ];
  const foeCrs = foes.flatMap((f) => (f.cr ? Array<string>(f.count).fill(f.cr) : []));
  const missingCr = foes.filter((f) => !f.cr);
  const missingLevel = team.filter((m) => !m.level);
  const teamLevels = team.map((m) => m.level ?? 0).filter((l) => l > 0);
  const ready = missingCr.length === 0 && missingLevel.length === 0 && teamLevels.length > 0 && foeCrs.length > 0;
  const triedMonster = (t: Tried) => (t.link?.category === "homebrew" ? homebrew?.find((m) => m.id === t.link?.key) : undefined);
  const canAdd = (t: Tried) => (t.link?.category === "bestiary" ? !!onAddCreature : !!onAddHomebrew && !!triedMonster(t));
  const addToFight = (list: Tried[]) => {
    for (const t of list) {
      if (t.link?.category === "bestiary") onAddCreature?.({ category: "bestiary", key: t.link.key, name: t.link.name }, t.count);
      else if (triedMonster(t)) onAddHomebrew?.(triedMonster(t)!, t.count);
    }
    const added = new Set(list.map((t) => t.id));
    setTried((all) => all.filter((t) => !added.has(t.id)));
  };
  const tryCreature = (link: Tried["link"]) => {
    setTried((all) => [...all, { id: newKey(), count: plan.count, link }]);
    setPlan((p) => ({ ...p, count: 1, homebrew: "" }));
  };

  // the estimate reads what each ticked character carries (only while it is open)
  const catalog = useItemCatalog();
  const inventories = useQueries({
    queries: team.map((m) => ({
      queryKey: ["inventory", m.characterId],
      queryFn: () => apiClient.get<Inventory>(`/api/characters/${m.characterId}/inventory`),
      enabled: estimate && m.real,
    })),
  });
  const byId = useMemo(() => new Map((catalog.data?.items ?? []).map((i) => [i.id, i])), [catalog.data]);
  const held = team.map((m, i) => {
    const inv = inventories[i]?.data;
    const items: HeldItem[] = (inv?.items ?? []).flatMap((e) => {
      const info = e.elementId ? byId.get(e.elementId) : undefined;
      const rarity = info?.magic?.rarity ?? e.custom?.rarity ?? null;
      if (!rarity || rarity.toLowerCase() === "none") return [];
      const consumable = (info?.categories ?? []).some((c) => CONSUMABLE.test(c)) || /^(potion|scroll)\b/i.test(info?.name ?? e.name ?? "");
      const unattuned = (!!info?.magic?.attunement || !!e.custom?.attunement) && !e.attuned;
      return [{ name: e.name ?? info?.name ?? "an item", rarity, stored: !!e.stored, consumable, unattuned }];
    });
    const bonus = itemBonus(items, weights, consumables);
    return { member: m, items, bonus, effective: effectiveLevel(m.level ?? 0, bonus), loading: estimate && !!inventories[i]?.isLoading };
  });

  const setWeight = (rarity: Rarity, value: number) => {
    const next = { ...weights, [rarity]: Math.max(0, Math.min(5, value)) };
    setWeights(next);
    try {
      localStorage.setItem(WEIGHTS_KEY, JSON.stringify(next));
    } catch {
      // private window: the weights last for this page only
    }
  };

  return (
    <section aria-labelledby="difficulty-heading" className="space-y-3 rounded-lg border p-3">
      <h3 id="difficulty-heading" className="flex items-center gap-2 text-sm font-semibold">
        <ScaleIcon className="size-4 text-muted-foreground" /> Difficulty
      </h3>

      <div className="space-y-1.5">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Characters</p>
        <div className="flex flex-wrap gap-1.5">
          {members.map((m) => (
            <Tick
              key={m.characterId}
              on={chosen.has(m.characterId)}
              onChange={(on) => {
                const next = new Set(chosen);
                if (on) next.add(m.characterId);
                else next.delete(m.characterId);
                setPicked(next);
              }}
            >
              {m.name}
              {m.level ? (
                <span className="text-muted-foreground">lvl {m.level}</span>
              ) : (
                <Input
                  aria-label={`${m.name}'s level`}
                  inputMode="numeric"
                  placeholder="lvl"
                  value={levels[m.characterId] ?? ""}
                  onClick={(e) => e.preventDefault()}
                  onChange={(e) => setLevels({ ...levels, [m.characterId]: Math.min(20, Math.max(0, Number(e.target.value.replace(/\D/g, "")) || 0)) })}
                  className="h-7 w-12 px-1 text-center"
                />
              )}
            </Tick>
          ))}
          {guests.map((g) => (
            <Badge key={g.id} variant="outline" className="min-h-9 gap-1.5 text-sm font-normal sm:min-h-8">
              {g.name} <span className="text-muted-foreground">lvl {g.level}</span>
              <button type="button" aria-label={`Leave out ${g.name}`} onClick={() => setGuests(guests.filter((x) => x.id !== g.id))} className="-me-1 rounded p-0.5 hover:bg-muted">
                <XIcon className="size-3.5" />
              </button>
            </Badge>
          ))}
          {members.length === 0 && guests.length === 0 && <span className="text-sm text-muted-foreground">The campaign has no party yet.</span>}
        </div>
        <AddGuest
          exclude={new Set([...members.map((m) => m.characterId), ...guests.flatMap((g) => (g.characterId ? [g.characterId] : []))])}
          onAdd={(g) => setGuests([...guests, { ...g, id: newKey() }])}
        />
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Creatures</p>
        <div className="flex flex-wrap gap-1.5">
          {monsters.map((c) => (
            <Tick key={c.id} on={!left.has(c.id)} onChange={(on) => setLeft((s) => {
              const next = new Set(s);
              if (on) next.delete(c.id);
              else next.add(c.id);
              return next;
            })}>
              {c.name}
              <CrOf id={c.id} name={c.name} known={known} crs={crs} setCrs={setCrs} />
            </Tick>
          ))}
          {tried.map((t) => (
            <Badge key={t.id} variant="outline" className="min-h-9 max-w-full gap-1.5 whitespace-normal border-dashed text-sm font-normal sm:min-h-8">
              {t.count} × {t.link ? t.link.name : `CR ${t.cr}`}
              {t.link && <CrOf id={t.id} name={t.link.name} known={known} crs={crs} setCrs={setCrs} />}
              <span className="text-muted-foreground">(trying)</span>
              {t.link && canAdd(t) && (
                <button type="button" title="Put them in the fight" aria-label={`Put ${t.count} ${t.link.name} in the fight`} onClick={() => addToFight([t])} className="rounded p-0.5 hover:bg-muted">
                  <SwordsIcon className="size-3.5" />
                </button>
              )}
              <button type="button" aria-label={`Stop trying ${t.link?.name ?? `CR ${t.cr}`}`} onClick={() => setTried(tried.filter((x) => x.id !== t.id))} className="-me-1 rounded p-0.5 hover:bg-muted">
                <XIcon className="size-3.5" />
              </button>
            </Badge>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Try more before adding them:</span>
          <Input
            aria-label="How many creatures to try"
            inputMode="numeric"
            value={plan.count}
            onChange={(e) => setPlan({ ...plan, count: clampCount(e.target.value) })}
            className="h-9 w-12 px-1 text-center sm:h-8"
          />
          <Button size="sm" variant="outline" className="h-9 sm:h-8" disabled={!meta} onClick={() => setPicking(true)}>
            <BookOpenIcon /> From the Compendium
          </Button>
          {homebrew && homebrew.length > 0 && (
            <span className="inline-flex items-center gap-1">
              <select
                aria-label="A homebrew monster to try"
                value={plan.homebrew}
                onChange={(e) => setPlan({ ...plan, homebrew: e.target.value })}
                className="h-9 max-w-44 rounded-md border bg-background px-1.5 text-sm sm:h-8"
              >
                <option value="">Homebrew…</option>
                {[...homebrew]
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((m) => (
                    <option key={m.id} value={m.id ?? ""}>
                      {m.name}
                      {m.cr ? ` (CR ${m.cr})` : ""}
                    </option>
                  ))}
              </select>
              <Button
                size="sm"
                variant="outline"
                className="h-9 sm:h-8"
                disabled={!plan.homebrew}
                onClick={() => {
                  const m = homebrew.find((x) => x.id === plan.homebrew);
                  if (m?.id) tryCreature({ category: "homebrew", key: m.id, name: m.name });
                }}
              >
                <PlusIcon /> Try
              </Button>
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <CrSelect label="Challenge rating of creatures to try" value={plan.cr} onChange={(cr) => setPlan({ ...plan, cr })} placeholder="Any, by CR…" />
            <Button
              size="sm"
              variant="outline"
              className="h-9 sm:h-8"
              disabled={!plan.cr}
              onClick={() => {
                setTried([...tried, { id: newKey(), cr: plan.cr, count: plan.count }]);
                setPlan({ ...plan, cr: "", count: 1 });
              }}
            >
              <PlusIcon /> Try
            </Button>
          </span>
        </div>
        {tried.filter(canAdd).length > 1 && (
          <Button size="sm" variant="outline" className="h-9 sm:h-8" onClick={() => addToFight(tried.filter(canAdd))}>
            <SwordsIcon /> Put all the tried creatures in the fight
          </Button>
        )}
      </div>

      {ready ? (
        <>
          <Results r14={difficulty2014(teamLevels, foeCrs)} r24={difficulty2024(teamLevels, foeCrs)} />
          <Breakdown foes={foes} levels={team.map((m) => ({ name: m.name, level: m.level ?? 0 }))} />
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          {teamLevels.length === 0 || missingLevel.length > 0
            ? missingLevel.length > 0
              ? `Give a level for ${missingLevel.map((m) => m.name).join(", ")}.`
              : "Tick the characters who take part, or add one."
            : foeCrs.length === 0 && missingCr.length === 0
              ? "Add creatures to the encounter, or try some from the Compendium, your homebrew or by challenge rating."
              : missingCr.some((f) => known.reading.has(f.id))
                ? "Reading the creatures' challenge ratings from the Compendium…"
                : `Choose a challenge rating for ${missingCr.map((f) => f.name).join(", ")}.`}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        By the Dungeon Master's Guide: 2014, the creatures' XP times a multiplier for how many there are (a step up for fewer than three characters, down for six or more) against each
        character's thresholds; 2024, their XP added up against each character's budget. The 2014 guide also says to leave out creatures far weaker than the rest unless they matter: untick them.
      </p>

      <details open={estimate} onToggle={(e) => setEstimate((e.target as HTMLDetailsElement).open)} className="group rounded-md border border-dashed p-2.5">
        <summary className="flex cursor-pointer select-none list-none items-center gap-2 text-sm font-medium">
          <ChevronDownIcon className="size-4 transition-transform group-open:rotate-180" /> Estimate with the party's magic items
          <span className="text-xs font-normal text-muted-foreground">(not a rule from either guide)</span>
        </summary>
        {estimate && (
          <div className="mt-3 space-y-3">
            <p className="text-xs text-muted-foreground">
              Each magic item a character carries counts as part of a level, by rarity. Stored items, and items that need attunement they haven't attuned to, never count. The
              levels go into the same tables. It is a rough guide for well-equipped parties, set by you; the official result above doesn't change.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {RARITIES.map((r) => (
                <label key={r} className="inline-flex items-center gap-1 text-sm capitalize">
                  {r}
                  <Input
                    aria-label={`Levels for a ${r} item`}
                    inputMode="decimal"
                    value={weights[r]}
                    onChange={(e) => setWeight(r, Number(e.target.value.replace(/[^\d.]/g, "")) || 0)}
                    className="h-9 w-14 px-1 text-center sm:h-8"
                  />
                </label>
              ))}
              <Tick on={consumables} onChange={setConsumables}>
                Count potions and scrolls
              </Tick>
            </div>
            <ul className="space-y-1 text-sm">
              {held.map((h) => (
                <li key={h.member.characterId} className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-medium">{h.member.name}</span>
                  {h.loading ? (
                    <span className="text-muted-foreground">reading their items…</span>
                  ) : (
                    <>
                      <span className="tabular-nums">
                        level {h.member.level ?? "?"}
                        {h.bonus > 0 ? ` + ${h.bonus} for items` : ""} → <strong>{h.effective}</strong>
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {h.items.length === 0
                          ? h.member.real
                            ? "no magic items"
                            : "added by level: no items to read"
                          : h.items.map((i, n) => {
                              const counted = itemLevels(i, weights, consumables);
                              return (
                                <Fragment key={n}>
                                  {n > 0 && ", "}
                                  <span className={cn(counted?.skipped && "line-through decoration-muted-foreground/60")}>
                                    {i.name} ({i.rarity}
                                    {counted?.skipped ? `, ${counted.skipped}` : `, +${counted?.levels ?? 0}`})
                                  </span>
                                </Fragment>
                              );
                            })}
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ul>
            {ready && (
              <Results
                heading="Estimate"
                r14={difficulty2014(held.map((h) => h.effective), foeCrs)}
                r24={difficulty2024(held.map((h) => h.effective), foeCrs)}
              />
            )}
          </div>
        )}
      </details>

      {picking && (
        <Suspense fallback={null}>
          <CompendiumPicker
            open
            mode="creatures"
            onOpenChange={(o) => !o && setPicking(false)}
            onPick={(link) => {
              setPicking(false);
              tryCreature({ category: "bestiary", key: link.key, name: link.name });
            }}
          />
        </Suspense>
      )}
    </section>
  );
}

/** A creature's challenge rating: from its stat block, "…" while the book loads, else a picker for the DM. */
function CrOf({
  id,
  name,
  known,
  crs,
  setCrs,
}: {
  id: string;
  name: string;
  known: { crs: Map<string, string>; reading: Set<string> };
  crs: Record<string, string>;
  setCrs: (crs: Record<string, string>) => void;
}) {
  const cr = known.crs.get(id);
  if (cr) return <span className="text-muted-foreground">CR {cr}</span>;
  if (known.reading.has(id)) return <span className="text-muted-foreground">CR …</span>;
  return (
    <span onClick={(e) => e.preventDefault()}>
      <CrSelect label={`${name}'s challenge rating`} value={crs[id] ?? ""} onChange={(value) => setCrs({ ...crs, [id]: value })} />
    </span>
  );
}

/** Count another of the server's characters (their level from their sheet), or a character of a level you choose. */
function AddGuest({ exclude, onAdd }: { exclude: Set<string>; onAdd: (guest: Omit<Guest, "id">) => void }) {
  const [wanted, setWanted] = useState(false);
  const [level, setLevel] = useState("");
  // the same list (and cache entry) as the Characters page, read only once the DM opens the list
  const list = useQuery({
    queryKey: ["characters", "by-player", "*"],
    queryFn: () => apiClient.get<{ characters: CharacterListItem[] }>("/api/characters"),
    enabled: wanted,
  });
  const others = (list.data?.characters ?? []).filter((c) => !exclude.has(c.characterId)).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-muted-foreground">Count someone else:</span>
      <select
        aria-label="Another character"
        value=""
        onFocus={() => setWanted(true)}
        onPointerDown={() => setWanted(true)}
        onChange={(e) => {
          const c = others.find((x) => x.characterId === e.target.value);
          if (c) onAdd({ name: c.name, level: c.level, characterId: c.characterId });
        }}
        className="h-9 max-w-56 rounded-md border bg-background px-1.5 text-sm sm:h-8"
      >
        <option value="">{list.isLoading ? "Reading the characters…" : "Another character…"}</option>
        {others.map((c) => (
          <option key={c.characterId} value={c.characterId}>
            {c.name} (lvl {c.level}){c.playerName ? ` · ${c.playerName}` : ""}
          </option>
        ))}
      </select>
      <span className="inline-flex items-center gap-1">
        <Input
          aria-label="Level of a character to count"
          inputMode="numeric"
          placeholder="lvl"
          value={level}
          onChange={(e) => setLevel(e.target.value.replace(/\D/g, "").slice(0, 2))}
          className="h-9 w-12 px-1 text-center sm:h-8"
        />
        <Button
          size="sm"
          variant="outline"
          className="h-9 sm:h-8"
          disabled={!(Number(level) >= 1 && Number(level) <= 20)}
          onClick={() => {
            onAdd({ name: "Extra character", level: Number(level) });
            setLevel("");
          }}
        >
          <PlusIcon /> Add a character of this level
        </Button>
      </span>
    </div>
  );
}

/** Where the XP comes from: each kind of creature, how many, its CR and XP; and the levels counted. */
function Breakdown({ foes, levels }: { foes: { label: string; cr: string | null; count: number }[]; levels: { name: string; level: number }[] }) {
  const groups = new Map<string, { label: string; cr: string; count: number }>();
  for (const f of foes) {
    if (!f.cr) continue;
    const key = `${f.label}|${f.cr}`;
    const g = groups.get(key) ?? { label: f.label, cr: f.cr, count: 0 };
    g.count += f.count;
    groups.set(key, g);
  }
  return (
    <div className="space-y-0.5 text-xs text-muted-foreground tabular-nums">
      <p>
        {levels.length} {levels.length === 1 ? "character" : "characters"}: {levels.map((l) => `${l.name} ${l.level}`).join(", ")}
      </p>
      <ul>
        {[...groups.values()].map((g) => {
          const xp = crXp(g.cr) ?? 0;
          return (
            <li key={`${g.label}|${g.cr}`}>
              {g.count} × {g.label} (CR {g.cr}): {fmt(xp)} XP{g.count > 1 ? ` each, ${fmt(xp * g.count)} XP` : ""}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
