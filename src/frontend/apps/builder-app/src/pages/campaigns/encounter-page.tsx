/**
 * Encounter mode: the DM runs a campaign's encounter as a fight (who is in it, initiative, rounds and turns, hit
 * points, conditions), and players follow it: the order, whose turn it is, how hurt the monsters look and their
 * conditions, never the monsters' hit points or what the DM keeps hidden (the server leaves those out). Players mark
 * conditions on creatures from their Battle Action Simulator, where the conditions then give advantage or
 * disadvantage on their attacks by themselves.
 */
import { ArrowLeftIcon, CopyIcon, DicesIcon, EyeIcon, EyeOffIcon, FlameIcon, HeartIcon, PlayIcon, PlusIcon, ShieldIcon, SkipForwardIcon, SquareIcon, SwordsIcon, TimerIcon, Trash2Icon, XIcon } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { CreaturePeek } from "@/components/creature-peek";
import { HomebrewStatBlock } from "@/components/homebrew-stat-block";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { CampaignLockedError, useCampaign, useCampaignActions } from "@/lib/api/campaigns";
import { partyEffectMessages, useChangeFight, useFight, usePartyDefenses, usePartyEffect, usePartyUndo, type PartyEffectResult, type PartyEffectTarget } from "@/lib/api/encounters";
import { applyDefense, DAMAGE_TYPES, DEFENSE_MODES, defenseFor, type Defenses, type DefenseMode } from "@/lib/rules/defenses";
import { useHomebrewMonsters } from "@/lib/api/homebrew";
import { creatureStats, type CompendiumLink } from "@/lib/lore/campaign-links";
import { useLoreMeta } from "@/lib/lore/data";
import { changeCreatures, changedSince, concentrationCheck, expiredOnNextTurn, expiredOnRemoval, movedLine, partyToUndo, partyUndone, savesDue, timerFor, undoCreatures, UNTIL_TAKEN_OFF, withHistory, withoutCombatant, type FightHistoryEntry, health, inOrder, isConcentrating, lapsedTimers, MARKS, nextTurn, timerLabel, withoutTimers, type Combatant, type DurationChoice, type Fight, type FightTimer } from "@/lib/rules/encounter";
import { ConditionDuration } from "./condition-duration";
import type { HomebrewMonster } from "@/lib/rules/homebrew";
import { areaDamage } from "@/lib/rules/monster-actions";
import { cn } from "@/lib/utils";
import { UnlockCampaign } from "./campaign-dialogs";
import { EncounterDifficulty } from "./encounter-difficulty";
import { newCombatantId, putInFight, withCompendiumCreatures, withHomebrewCreatures, withParty } from "./fight-adders";
import { MonsterPanel } from "./monster-panel";

const CompendiumPicker = lazy(() => import("@/components/lore/compendium-picker").then((m) => ({ default: m.CompendiumPicker })));

const d20 = () => 1 + Math.floor(Math.random() * 20);

export function EncounterPage() {
  const { id = "", entryId = "" } = useParams();
  const campaign = useCampaign(id, false);
  const fightQuery = useFight(id, entryId);
  const change = useChangeFight(id, entryId);
  const partyEffect = usePartyEffect(id, entryId);
  const partyUndo = usePartyUndo(id, entryId);
  const { duplicateEncounter } = useCampaignActions(id);
  const navigate = useNavigate();
  const lore = useLoreMeta();
  const [picking, setPicking] = useState(false);
  const [adding, setAdding] = useState(false);
  // creatures the DM ticked, for damage to several at once (a fireball on the goblins)
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const homebrew = useHomebrewMonsters(!!campaign.data?.campaign.useHomebrew && !!campaign.data.dm);
  const defenses = usePartyDefenses(id, !!campaign.data?.dm);
  // conditions that lasted while someone concentrated end with the concentration (the DM's page does it, once each)
  const lapsedSent = useRef("");
  useEffect(() => {
    const fight = fightQuery.data?.fight;
    if (!fightQuery.data?.dm || !fight) return;
    // a change still on its way shows here before the server answered: a party member's condition, which their own
    // state holds, isn't in it yet, and its new timer would look lapsed
    if (change.isPending || partyEffect.isPending || partyUndo.isPending) return;
    const gone = lapsedTimers(fight);
    const key = gone.map((t) => t.id).join(",");
    if (gone.length === 0 || lapsedSent.current === key) return;
    lapsedSent.current = key;
    const off = gone
      .map((t) => ({ t, c: fight.combatants.find((x) => x.id === t.target) }))
      .filter(({ t, c }) => c?.kind === "pc" && c.characterId && c.conditions.some((k) => k.name === t.condition))
      .map(({ t, c }) => ({ characterId: c!.characterId!, kind: "condition" as const, condition: t.condition, on: false }));
    if (off.length) partyEffect.mutate(off, { onSuccess: ({ results }) => announce(results), onError: (e) => toast.error(e.message) });
    change.mutate({ change: (x) => withoutTimers(x, lapsedTimers(x)), base: fight }, { onError: (e) => toast.error(e.message) });
  }, [fightQuery.data, change, partyEffect, partyUndo]);

  if (campaign.error instanceof CampaignLockedError) {
    return (
      <div className="py-10">
        <UnlockCampaign campaignId={id} onUnlocked={() => void campaign.refetch()} />
      </div>
    );
  }
  if (campaign.error) return <p className="py-10 text-center text-sm text-destructive">{campaign.error.message}</p>;
  if (!campaign.data || fightQuery.isLoading) return <Spinner className="mx-auto my-10 size-5" />;

  const view = campaign.data;
  const dm = fightQuery.data?.dm ?? view.dm;
  const entry = view.entries.find((e) => e.id === entryId);
  const fight = fightQuery.data?.fight ?? null;
  const title = fightQuery.data?.title ?? entry?.title ?? "Encounter";
  const back = (
    <Link to={`/campaigns/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeftIcon className="size-4" /> {view.campaign.name}
    </Link>
  );

  if (!dm && !fight) {
    return (
      <div className="container mx-auto max-w-4xl space-y-4 px-4 py-6">
        {back}
        <p className="text-sm text-muted-foreground">This encounter is not running right now. When the DM starts it, the order of play shows here and in your Battle Action Simulator.</p>
      </div>
    );
  }

  const f = fight ?? { revision: 0, active: false, round: 1, turn: null, shareStats: false, combatants: [] };
  // the change applies to the fight as shown now (read before the change itself shows)
  const apply = (fn: (x: Fight) => Fight) => change.mutate({ change: fn, base: fightQuery.data?.fight ?? f }, { onError: (e) => toast.error(e.message) });
  const order = inOrder(f.combatants);
  const links = ((entry?.data.links as CompendiumLink[] | undefined) ?? []).filter((l) => l.category === "bestiary");

  async function addCreature(link: CompendiumLink, count: number) {
    if (!lore.data) return toast.error("The Compendium is not available.");
    const stats = await creatureStats(lore.data, link).catch(() => null);
    if (!stats) return toast.error(`${link.name}: no stat block found.`);
    apply((x) => withCompendiumCreatures(x, link, stats, count));
  }

  function addHomebrew(m: HomebrewMonster, count: number) {
    apply((x) => withHomebrewCreatures(x, m, count));
  }

  const homebrewOf = (c: Combatant) => (c.link?.category === "homebrew" ? homebrew.data?.find((m) => m.id === c.link?.key) : undefined);
  const addParty = () => apply((x) => withParty(x, view.party));

  const update = (cid: string, patch: Partial<Combatant>) => apply((x) => ({ ...x, combatants: x.combatants.map((c) => (c.id === cid ? { ...c, ...patch } : c)) }));
  // a party member's damage, healing, temporary hit points or conditions go into their own fight state (the server's
  // party-effect), which their simulator shows; the fight shows them again on its next read
  // `timer`: how long the condition it puts on lasts; written once the character has the condition
  const onParty = (targets: PartyEffectTarget[], timer?: FightTimer) =>
    partyEffect.mutate(targets, {
      onSuccess: ({ results }) => {
        announce(results);
        // the history keeps what it was before, for an undo while nothing else changed them
        const done = results.filter((r) => !r.repeated && r.before && r.revision != null);
        if (done.length === 0 && !timer) return;
        apply((x) => {
          const timed = timer ? { ...x, timers: [...(x.timers ?? []), timer] } : x;
          if (done.length === 0) return timed;
          const values = partyValues(done);
          return withHistory(timed, {
            ...stamp(),
            text: describeParty(targets, results),
            ...(values.length ? { values } : {}),
            party: done.map((r) => {
              const timers = timersTakenOff(x, r.characterId, targets);
              return { characterId: r.characterId, revision: r.revision!, before: r.before, ...(timers.length ? { timers } : {}) };
            }),
          });
        });
      },
      onError: (e) => toast.error(e.message),
    });
  // a change to monsters or NPCs, kept in the history with what it was before
  const changeMonsters = (patches: { target: string; patch: Partial<Pick<Combatant, "hp" | "conditions">> }[], text: string, extra?: (x: Fight) => Fight) =>
    apply((x) => changeCreatures(extra ? extra(x) : x, patches, { ...stamp(), text }));
  // each part is marked as it is put back, so a party member who changed since leaves the rest undone and the
  // entry open for a retry of what is left; the request id is the entry's, so a retry never applies an undo twice
  const undo = (entry: FightHistoryEntry) => {
    if (entry.creatures?.length && !entry.creaturesUndone) {
      const changed = changedSince(f, entry);
      if (changed.length) return toast.error(`Can't undo: ${changed.join(", ")} changed since.`);
      apply((x) => undoCreatures(x, entry.id));
    }
    for (const p of partyToUndo(entry))
      partyUndo.mutate(
        { ...p, requestId: `undo-${entry.id}`.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64) },
        {
          onSuccess: () => apply((x) => partyUndone(x, entry.id, p.characterId)),
          onError: (e) => toast.error(e.message.includes("409") ? "Can't undo for one of them: they changed since (their own simulator, or another change)." : e.message),
        },
      );
  };
  // a party member's conditions whose time ran out come off their own state
  const endForParty = (timers: FightTimer[]) => {
    const off = timers
      .map((t) => ({ t, c: f.combatants.find((x) => x.id === t.target) }))
      .filter(({ t, c }) => c?.kind === "pc" && c.characterId && c.conditions.some((k) => k.name === t.condition))
      .map(({ t, c }) => ({ characterId: c!.characterId!, kind: "condition" as const, condition: t.condition, on: false }));
    if (off.length) onParty(off);
  };
  // a condition the DM takes off one creature (its save at the end of its turn), whoever it is
  const takeOff = (target: string, condition: string) => {
    const c = f.combatants.find((x) => x.id === target);
    if (!c) return;
    if (c.kind === "pc" && c.characterId && !c.conditions.some((k) => k.name === condition && !k.fromSheet)) onParty([{ characterId: c.characterId, kind: "condition", condition, on: false }]);
    else apply((x) => changeCreatures(x, [{ target, patch: { conditions: (x.combatants.find((y) => y.id === target)?.conditions ?? []).filter((k) => k.name !== condition) } }], { ...stamp(), text: `${condition} off ${c.name}` }));
  };
  const next = () => {
    const ending = f.combatants.find((c) => c.id === f.turn);
    const out = expiredOnNextTurn(f);
    // a save due at the end of this turn: said once more as the turn passes, unless the condition ends now anyway
    for (const t of savesDue(f).filter((t) => !out.some((o) => o.id === t.id)))
      toast.message(`${ending?.name}: ${t.condition}`, {
        description: "A saving throw at the end of its turn ends it.",
        duration: 20000,
        action: { label: "It saved", onClick: () => takeOff(t.target, t.condition) },
      });
    endForParty(out);
    apply((x) => {
      const n = nextTurn(x);
      return withHistory(n, { ...stamp(), text: `Round ${n.round}: ${n.combatants.find((c) => c.id === n.turn)?.name ?? "?"}'s turn` });
    });
  };
  // a creature leaves the fight: on its own turn the turn passes on, and what that ends ends
  const removeCreature = (c: Combatant) => {
    if (f.active) endForParty(expiredOnRemoval(f, c.id));
    apply((x) => (x.active ? withoutCombatant(x, c.id) : { ...x, combatants: x.combatants.filter((y) => y.id !== c.id), turn: x.turn === c.id ? null : x.turn }));
  };
  // a condition put on a creature, for as long as the DM chose
  const addCondition = (c: Combatant, name: string, timer: Omit<FightTimer, "id" | "target" | "condition"> | null) => {
    const t = timer ? { ...timer, id: newCombatantId(), target: c.id, condition: name } : null;
    if (c.kind === "pc" && c.characterId) {
      onParty([{ characterId: c.characterId, kind: "condition", condition: name, on: true }], t ?? undefined);
    } else {
      changeMonsters([{ target: c.id, patch: { conditions: [...c.conditions, { name, by: "DM" }] } }], `${name} on ${c.name}`, (x) => ({ ...x, timers: t ? [...(x.timers ?? []), t] : x.timers }));
    }
  };

  return (
    <div className="container mx-auto max-w-5xl space-y-5 px-4 py-6 pb-24 3xl:max-w-7xl">
      {back}
      <header className="flex flex-wrap items-center gap-3">
        <SwordsIcon className="size-6 text-amber-500" />
        <div className="min-w-0 flex-1">
          <h1 className="font-heading text-xl font-semibold sm:text-2xl">{title}</h1>
          <p className="text-sm text-muted-foreground">
            {f.active ? `Round ${f.round}${f.turn ? ` · ${f.combatants.find((c) => c.id === f.turn)?.name ?? ""}'s turn` : ""}` : dm ? "Set up the fight, then start it: players see it in their simulators." : "Not running."}
          </p>
        </div>
        {dm && (
          <div className="flex flex-wrap gap-2">
            {f.active ? (
              <>
                <Button onClick={next} className="bg-amber-500 text-black hover:bg-amber-400">
                  <SkipForwardIcon /> Next turn
                </Button>
                <Button variant="outline" onClick={() => apply((x) => ({ ...x, active: false, turn: null }))}>
                  <SquareIcon /> End the fight
                </Button>
              </>
            ) : (
              <Button disabled={f.combatants.length === 0} onClick={() => apply((x) => nextTurn({ ...x, active: true, round: 1, turn: null }))} className="bg-amber-500 text-black hover:bg-amber-400">
                <PlayIcon /> Start the fight
              </Button>
            )}
            <Button
              variant="outline"
              disabled={duplicateEncounter.isPending}
              title="A copy to run again: hidden from players, the fight as it was set up"
              onClick={() =>
                duplicateEncounter.mutate(entryId, {
                  onSuccess: (copy) => {
                    toast.success(`${copy.title}: hidden from players until you reveal it`);
                    navigate(`/campaigns/${id}/fight/${copy.id}`);
                  },
                  onError: (e) => toast.error(e.message),
                })
              }
            >
              <CopyIcon /> Duplicate
            </Button>
          </div>
        )}
      </header>

      {dm && (
        <details open={!f.active} className="group rounded-lg border p-3 [&[open]>summary]:mb-3">
          <summary className="cursor-pointer select-none text-sm font-medium text-muted-foreground">Set up: add the party, creatures, initiative</summary>
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={addParty} disabled={view.party.every((p) => p.missing || f.combatants.some((c) => c.characterId === p.characterId))}>
              <PlusIcon /> The party
            </Button>
            {links.map((l) => (
              <AddLinked key={l.key} link={l} onAdd={(n) => void addCreature(l, n)} />
            ))}
            <Button size="sm" variant="outline" onClick={() => setPicking(true)}>
              <PlusIcon /> A creature from the Compendium
            </Button>
            {view.campaign.useHomebrew && homebrew.data && homebrew.data.length > 0 && <AddHomebrew monsters={homebrew.data} onAdd={addHomebrew} />}
            <Button size="sm" variant="outline" onClick={() => setAdding((a) => !a)}>
              <PlusIcon /> Your own
            </Button>
            <span className="flex-1" />
            <Button
              size="sm"
              variant="outline"
              disabled={!f.combatants.some((c) => c.kind !== "pc")}
              onClick={() => apply((x) => ({ ...x, combatants: x.combatants.map((c) => (c.kind !== "pc" && (c.initiative ?? null) === null ? { ...c, initiative: d20() + (c.initiativeBonus ?? 0) } : c)) }))}
            >
              <DicesIcon /> Roll initiative for the creatures
            </Button>
            <label className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" checked={f.shareStats} onChange={(e) => apply((x) => ({ ...x, shareStats: e.target.checked }))} />
              Players see armor class and saves
            </label>
          </div>
          {adding && (
            <OwnCreature
              onAdd={(c) => {
                apply((x) => ({ ...x, combatants: [...x.combatants, c] }));
                setAdding(false);
              }}
            />
          )}
          <p className="text-xs text-muted-foreground">
            Type the players' initiative rolls in the order below. Players never see a monster's hit points, its notes or what it really is; hide a creature (the eye) until it shows itself.
            Point at (or tap) a creature's name for its stat block, and open its Actions to roll them; tick creatures to damage several at once.
          </p>
          <p className="text-xs">
            <Link to={`/encounters?campaign=${id}&encounter=${entryId}`} className="text-muted-foreground underline underline-offset-2 hover:text-foreground">
              Open this fight in the Encounter calculator
            </Link>
            <span className="text-muted-foreground"> (a monster's CR and the party's magic items too)</span>
          </p>
          <EncounterDifficulty
            party={view.party}
            combatants={f.combatants}
            homebrew={homebrew.data}
            meta={lore.data}
            onAdd={(list) => putInFight(lore.data, list, (fn) => change.mutateAsync({ change: fn, base: fightQuery.data?.fight ?? f }))}
          />
        </section>
        </details>
      )}

      {order.length === 0 ? (
        <p className="text-sm text-muted-foreground">No one in this fight yet.</p>
      ) : (
        <ol className="space-y-2">
          {order.map((c) => (
            <Row
              key={c.id}
              c={c}
              stats={dm ? homebrewOf(c) : undefined}
              dm={dm}
              defenses={c.characterId ? defenses.data?.get(c.characterId) : undefined}
              onParty={onParty}
              timers={(f.timers ?? []).filter((t) => t.target === c.id)}
              log={(patch, text) => changeMonsters([{ target: c.id, patch }], text)}
              addCondition={(name, timer) => addCondition(c, name, timer)}
              party={f.combatants}
              current={f.active && f.turn === c.id}
              shareStats={f.shareStats}
              selected={selected.has(c.id)}
              onSelect={(on) => setSelected((s) => { const n = new Set(s); if (on) n.add(c.id); else n.delete(c.id); return n; })}
              update={(patch) => update(c.id, patch)}
              remove={() => removeCreature(c)}
              saves={f.active && f.turn === c.id ? savesDue(f) : []}
              onSaved={(condition) => takeOff(c.id, condition)}
            />
          ))}
        </ol>
      )}
      {!dm && <p className="text-xs text-muted-foreground">Mark conditions on creatures from your Battle Action Simulator: pick the creature as your target there.</p>}
      {dm && <FightHistory history={f.history ?? []} onUndo={undo} />}
      {dm && selected.size > 0 && (
        <AreaDamage
          targets={f.combatants.filter((c) => selected.has(c.id))}
          defenses={defenses.data}
          onClear={() => setSelected(new Set())}
          onApply={(hits, party) => {
            if (hits.size) {
              // concentrating monsters roll their saves now (the same roll for the page and the fight)
              const lost = new Set(f.combatants.filter((c) => hits.get(c.id) && concentrating(c, hits.get(c.id)!)).map((c) => c.id));
              const hit = f.combatants.filter((c) => hits.has(c.id) && c.hp !== undefined);
              changeMonsters(
                hit.map((c) => ({ target: c.id, patch: { hp: Math.max(0, c.hp! - hits.get(c.id)!), ...(lost.has(c.id) ? { conditions: c.conditions.filter((k) => k.name !== "Concentrating") } : {}) } })),
                `Area damage: ${hit.map((c) => `${c.name} ${hits.get(c.id)}`).join(", ")}`,
              );
            }
            if (party.length) onParty(party);
          }}
        />
      )}

      {picking && (
        <Suspense fallback={null}>
          <CompendiumPicker
            open
            mode="creatures"
            onOpenChange={(o) => !o && setPicking(false)}
            onPick={(link) => {
              setPicking(false);
              void addCreature(link, 1);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

function AddLinked({ link, onAdd }: { link: CompendiumLink; onAdd: (count: number) => void }) {
  const [count, setCount] = useState(1);
  return (
    <span className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-sm">
      <Input aria-label={`How many ${link.name}`} inputMode="numeric" value={count} onChange={(e) => setCount(Math.min(20, Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1)))} className="h-7 w-10 px-1 text-center" />
      <Button size="sm" variant="ghost" className="h-7" onClick={() => onAdd(count)}>
        <PlusIcon /> {link.name}
      </Button>
    </span>
  );
}

/** A homebrew monster (Homebrew page), when the campaign uses homebrew: its HP, AC, saves and initiative filled in. */
function AddHomebrew({ monsters, onAdd }: { monsters: HomebrewMonster[]; onAdd: (m: HomebrewMonster, count: number) => void }) {
  const [id, setId] = useState("");
  const [count, setCount] = useState(1);
  const sorted = [...monsters].sort((a, b) => a.name.localeCompare(b.name));
  const chosen = sorted.find((m) => m.id === id);
  return (
    <span className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-sm">
      <select aria-label="A homebrew monster" value={id} onChange={(e) => setId(e.target.value)} className="h-9 max-w-44 rounded-md bg-transparent px-1 text-sm sm:h-7">
        <option value="">A homebrew monster…</option>
        {sorted.map((m) => (
          <option key={m.id} value={m.id ?? ""}>
            {m.name}
            {m.cr ? ` (CR ${m.cr})` : ""}
          </option>
        ))}
      </select>
      <Input aria-label="How many" inputMode="numeric" value={count} onChange={(e) => setCount(Math.min(20, Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1)))} className="h-7 w-10 px-1 text-center" />
      <Button size="sm" variant="ghost" className="h-7" disabled={!chosen} onClick={() => chosen && onAdd(chosen, count)}>
        <PlusIcon /> Add
      </Button>
    </span>
  );
}

function OwnCreature({ onAdd }: { onAdd: (c: Combatant) => void }) {
  const [name, setName] = useState("");
  const [hp, setHp] = useState("10");
  const [ac, setAc] = useState("12");
  const [init, setInit] = useState("0");
  const n = (s: string) => Number(s.replace(/[^\d-]/g, "")) || 0;
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        onAdd({ id: newCombatantId(), kind: "npc", name: name.trim().slice(0, 100), hp: n(hp), maxHp: n(hp), ac: n(ac), initiativeBonus: n(init), initiative: null, conditions: [] });
      }}
    >
      <label className="text-xs">
        Name
        <Input value={name} onChange={(e) => setName(e.target.value)} className="h-8 w-48" />
      </label>
      <label className="text-xs">
        Hit points
        <Input value={hp} onChange={(e) => setHp(e.target.value)} className="h-8 w-20" />
      </label>
      <label className="text-xs">
        AC
        <Input value={ac} onChange={(e) => setAc(e.target.value)} className="h-8 w-16" />
      </label>
      <label className="text-xs">
        Initiative bonus
        <Input value={init} onChange={(e) => setInit(e.target.value)} className="h-8 w-16" />
      </label>
      <Button size="sm" type="submit">
        Add
      </Button>
    </form>
  );
}

const HEALTH_TONE: Record<string, string> = { unhurt: "text-[var(--success)]", hurt: "text-[var(--warning)]", bloodied: "text-destructive", down: "text-muted-foreground line-through" };

function Row({ c, stats, dm, defenses, onParty, timers, addCondition, log, party, current, shareStats, selected, onSelect, update, remove, saves, onSaved }: { c: Combatant; stats?: HomebrewMonster; dm: boolean; defenses?: Defenses; onParty: (targets: PartyEffectTarget[]) => void; timers: FightTimer[]; addCondition: (name: string, timer: Omit<FightTimer, "id" | "target" | "condition"> | null) => void; log: (patch: Partial<Pick<Combatant, "hp" | "conditions">>, text: string) => void; party: Combatant[]; current: boolean; shareStats: boolean; selected: boolean; onSelect: (on: boolean) => void; update: (p: Partial<Combatant>) => void; remove: () => void; saves: FightTimer[]; onSaved: (condition: string) => void }) {
  const [amount, setAmount] = useState("");
  const [lasts, setLasts] = useState<DurationChoice>(UNTIL_TAKEN_OFF);
  const [showStats, setShowStats] = useState(false);
  const [showActions, setShowActions] = useState(false);
  const runnable = dm && c.kind !== "pc" && (c.link?.category === "bestiary" || !!stats);
  const looks = c.kind === "pc" ? null : dm && c.hp !== undefined && c.maxHp !== undefined ? health(c.hp, c.maxHp) : c.health;
  const n = Number(amount) || 0;
  return (
    <li className={cn("rounded-lg border p-2.5", current && "border-amber-500 bg-amber-500/5 ring-1 ring-amber-500", c.hidden && "border-dashed bg-muted/60")}>
      <div className="flex flex-wrap items-center gap-2">
        {dm && (c.kind !== "pc" || c.characterId) && (
          <input type="checkbox" aria-label={`Select ${c.name} for damage to several`} checked={selected} onChange={(e) => onSelect(e.target.checked)} className="size-5 accent-amber-500" />
        )}
        {dm ? (
          <Input aria-label={`${c.name}'s initiative`} inputMode="numeric" value={c.initiative ?? ""} placeholder="init" onChange={(e) => update({ initiative: e.target.value === "" ? null : Number(e.target.value.replace(/[^\d-]/g, "")) || 0 })} className="h-8 w-14 text-center" />
        ) : (
          <span className="w-10 text-center font-mono text-sm">{c.initiative ?? "–"}</span>
        )}
        {dm && c.kind !== "pc" ? (
          // the DM points at (or taps) a creature's name for its stat block; players never get what it really is
          <CreaturePeek bestiaryKey={c.link?.category === "bestiary" ? c.link.key : null} homebrew={stats} className="font-medium">
            {c.name}
          </CreaturePeek>
        ) : (
          <span className={cn("font-medium", c.kind === "pc" && "text-sky-700 dark:text-sky-300")}>{c.name}</span>
        )}
        {current && <Badge className="bg-amber-500 text-black">Their turn</Badge>}
        {looks && <span className={cn("text-xs font-medium", HEALTH_TONE[looks])}>{looks}</span>}
        {(dm || shareStats) && c.ac != null && (
          <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground" title={c.kind === "pc" ? "From their simulator: armor, magic items and active effects" : undefined}>
            <ShieldIcon className="size-3" /> AC {c.ac}
          </span>
        )}
        {dm && c.kind === "pc" && c.passive != null && <span className="text-xs text-muted-foreground" title="Passive Perception">PP {c.passive}</span>}
        <span className="flex-1" />
        {dm && c.kind === "pc" && <PartyHp c={c} />}
        {dm && c.kind === "pc" && c.characterId && <PartyControls c={c} characterId={c.characterId} defenses={defenses} onParty={onParty} />}
        {dm && c.kind !== "pc" && c.hp !== undefined && (
          <span className="inline-flex items-center gap-1 text-sm">
            <HeartIcon className="size-3.5 text-red-500" />
            <span className="font-mono">
              {c.hp}/{c.maxHp}
            </span>
            <Input aria-label={`Damage or healing for ${c.name}`} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} className="h-7 w-14 text-center" />
            <Button size="sm" variant="outline" className="h-7" disabled={!n} onClick={() => {
                const lost = concentrating(c, n);
                log({ hp: Math.max(0, (c.hp ?? 0) - n), ...(lost ? { conditions: c.conditions.filter((k) => k.name !== "Concentrating") } : {}) }, `${c.name} takes ${n}`);
                setAmount("");
              }}>
              Hit
            </Button>
            <Button size="sm" variant="outline" className="h-7" disabled={!n} onClick={() => {
                log({ hp: Math.min(c.maxHp ?? 0, (c.hp ?? 0) + n) }, `${c.name} heals ${n}`);
                setAmount("");
              }}>
              Heal
            </Button>
          </span>
        )}
        {runnable && (
          <Button size="sm" variant={showActions ? "default" : "outline"} className="h-8" onClick={() => setShowActions((v) => !v)} aria-expanded={showActions}>
            <SwordsIcon /> Actions
          </Button>
        )}
        {stats && (
          <Button size="sm" variant="ghost" className="h-7" onClick={() => setShowStats((v) => !v)}>
            {showStats ? "Hide stats" : "Stats"}
          </Button>
        )}
        {dm && (
          <>
            <Button size="icon" variant="ghost" className="size-7" aria-label={c.hidden ? `Show ${c.name} to players` : `Hide ${c.name} from players`} onClick={() => update({ hidden: !c.hidden })}>
              {c.hidden ? <EyeOffIcon /> : <EyeIcon />}
            </Button>
            <Button size="icon" variant="ghost" className="size-7" aria-label={`Remove ${c.name}`} onClick={remove}>
              <Trash2Icon />
            </Button>
          </>
        )}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {c.conditions.map((k) => (
          <span key={k.name} title={[timers.find((t) => t.condition === k.name) && timerLabel(timers.find((t) => t.condition === k.name)!, (id) => party.find((p) => p.id === id)?.name ?? "?"), MARKS.find((m) => m.name === k.name)?.note, k.fromSheet ? (k.name === "Concentrating" ? `concentrating ${k.by}` : "set by the player in their simulator") : k.by && `marked by ${k.by}`].filter(Boolean).join(" · ")} className={cn("inline-flex items-center gap-1 rounded-full border border-violet-400/50 bg-violet-500/10 px-2 py-0.5 text-xs", k.fromSheet && "border-dashed")}>
            {k.name}
            {timers.some((t) => t.condition === k.name) && <TimerIcon className="size-3 text-violet-600 dark:text-violet-300" aria-label={timerLabel(timers.find((t) => t.condition === k.name)!, (id) => party.find((p) => p.id === id)?.name ?? "?")} />}
            {dm && !k.fromSheet && (
              <button type="button" aria-label={`Take ${k.name} off ${c.name}`} onClick={() => log({ conditions: c.conditions.filter((x) => x.name !== k.name) }, `${k.name} off ${c.name}`)}>
                <XIcon className="size-3" />
              </button>
            )}
            {dm && k.fromSheet && c.characterId && MARKS.some((m) => m.name === k.name) && k.name !== "Concentrating" && (
              <button type="button" aria-label={`Take ${k.name} off ${c.name}`} onClick={() => onParty([{ characterId: c.characterId!, kind: "condition", condition: k.name, on: false }])}>
                <XIcon className="size-3" />
              </button>
            )}
          </span>
        ))}
        {dm && (
          <select
            aria-label={`Add a condition to ${c.name}`}
            value=""
            onChange={(e) => {
              if (!e.target.value) return;
              // on a party member it goes into their own state (their simulator applies it); the timer stays in the fight
              addCondition(e.target.value, timerFor(lasts, c.id));
              setLasts(UNTIL_TAKEN_OFF); // chosen for this condition, not for the next one
            }}
            className="h-9 rounded-md border bg-transparent px-1 text-xs text-muted-foreground sm:h-7"
          >
            <option value="">+ condition</option>
            {MARKS.filter((m) => !c.conditions.some((k) => k.name === m.name)).map((m) => (
              <option key={m.name} value={m.name}>
                {m.name}
              </option>
            ))}
          </select>
        )}
        {dm && <ConditionDuration on={c} creatures={party} value={lasts} onChange={setLasts} />}
        {dm && c.notes !== undefined && <span className="text-xs text-muted-foreground">{c.notes}</span>}
      </div>
      {dm && saves.length > 0 && (
        <p role="status" className="mt-1.5 flex flex-wrap items-center gap-1.5 rounded-md bg-violet-500/10 px-2 py-1 text-xs">
          <TimerIcon className="size-3.5 text-violet-600 dark:text-violet-300" /> Save at the end of this turn:
          {saves.map((t) => (
            <Button key={t.id} size="sm" variant="outline" className="h-8 text-xs sm:h-6" onClick={() => onSaved(t.condition)}>
              {t.condition}: it saved
            </Button>
          ))}
        </p>
      )}
      {runnable && showActions && <MonsterPanel c={c} homebrew={stats} party={party} update={update} />}
      {stats && showStats && (
        <div className="mt-2 rounded-md border bg-background/60 p-2">
          <HomebrewStatBlock monster={stats} />
        </div>
      )}
    </li>
  );
}

/** A history entry's id and time. */
const stamp = () => ({ id: newCombatantId(), at: new Date().toISOString(), by: "DM" });

/** What a party effect moved, from and to: "Ash: 27 → 15 HP", "Ash: 5 → 0 temporary HP". */
function partyValues(results: PartyEffectResult[]): string[] {
  return results.flatMap((r) => {
    const before = r.before as { damage?: number; temporaryHitPoints?: number } | undefined;
    const was = r.maxHitPoints == null || before?.damage == null ? null : Math.max(0, r.maxHitPoints - before.damage);
    return [movedLine(r.name, "HP", was, r.hitPoints), movedLine(r.name, "temporary HP", before?.temporaryHitPoints, r.temporaryHitPoints)].filter((l): l is string => !!l);
  });
}

/** The timers of the conditions these changes take off a party member: kept with the history entry for an undo. */
function timersTakenOff(fight: Fight, characterId: string, targets: PartyEffectTarget[]): FightTimer[] {
  const target = fight.combatants.find((c) => c.characterId === characterId)?.id;
  const off = targets.filter((t) => t.characterId === characterId && t.kind === "condition" && t.on === false).map((t) => t.condition);
  return (fight.timers ?? []).filter((t) => t.target === target && off.includes(t.condition));
}

/** A party effect in words, for the history ("Ash takes 12", "Prone on Ash"). */
function describeParty(targets: PartyEffectTarget[], results: PartyEffectResult[]): string {
  const name = (id: string) => results.find((r) => r.characterId === id)?.name ?? "?";
  return targets
    .map((t) =>
      t.kind === "damage" ? `${name(t.characterId)} takes ${t.amount}${t.critical ? " (critical)" : ""}`
      : t.kind === "heal" ? `${name(t.characterId)} heals ${t.amount}`
      : t.kind === "tempHp" ? `${name(t.characterId)} gets ${t.amount} temporary HP`
      : `${t.condition} ${t.on ? "on" : "off"} ${name(t.characterId)}`,
    )
    .join(", ");
}

/**
 * What the DM did lately in this fight, newest first (the last 30), with an undo for each change: creatures put back
 * while they still look as the change left them, party members while nothing else changed them (the server checks).
 * Turns are listed but not undone. Players never see it.
 */
function FightHistory({ history, onUndo }: { history: FightHistoryEntry[]; onUndo: (e: FightHistoryEntry) => void }) {
  if (history.length === 0) return null;
  return (
    <details className="rounded-lg border p-3 text-sm">
      <summary className="cursor-pointer select-none font-medium text-muted-foreground">History ({history.length})</summary>
      <ol className="mt-2 space-y-1">
        {[...history].reverse().map((e) => (
          <li key={e.id} className="flex flex-wrap items-center gap-2">
            <span className="w-16 shrink-0 whitespace-nowrap font-mono text-xs text-muted-foreground">{new Date(e.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
            <span className={cn("min-w-0 flex-1", e.undone && "text-muted-foreground line-through")}>
              {e.text}
              {e.values?.length ? <span className="text-xs text-muted-foreground"> · {e.values.join(", ")}</span> : null}
              {e.by && e.by !== "DM" ? <span className="text-xs text-muted-foreground"> · by {e.by}</span> : null}
            </span>
            {!e.undone && (e.creatures?.length || e.party?.length) ? (
              <Button size="sm" variant="ghost" className="h-7" onClick={() => onUndo(e)}>
                {e.creaturesUndone || e.partyUndone?.length ? "Undo the rest" : "Undo"}
              </Button>
            ) : null}
          </li>
        ))}
      </ol>
    </details>
  );
}

/**
 * A concentrating monster hit for `damage`: its Constitution save is rolled (its own bonus) and said; true when it
 * lost concentration (the caller takes "Concentrating" off). A monster at 0 hit points loses it anyway.
 */
function concentrating(c: Combatant, damage: number): boolean {
  if (!isConcentrating(c) || damage <= 0) return false;
  if (c.hp !== undefined && c.hp - damage <= 0) {
    toast.info(`${c.name} drops: concentration ends.`);
    return true;
  }
  const check = concentrationCheck(damage, c.saves?.con ?? 0);
  const message = `${c.name}'s concentration: Constitution save DC ${check.dc}, rolled ${check.d20} ${(c.saves?.con ?? 0) >= 0 ? "+" : ""}${c.saves?.con ?? 0} = ${check.total}`;
  if (check.kept) toast.success(`${message}: kept`);
  else toast.warning(`${message}: lost`);
  return !check.kept;
}

/** What the DM's change to party members did: 0 hit points, death saves, death, concentration saves. */
function announce(results: PartyEffectResult[]) {
  const lines = partyEffectMessages(results);
  if (results.length > 0 && results.every((r) => r.repeated)) toast.info("Already applied.");
  else if (lines.length) toast.warning(lines[0], { description: lines.slice(1).join(" ") || undefined, duration: 12000 });
  else toast.success(results.length === 1 ? `${results[0].name}: done` : `Done for ${results.length} characters`);
}

/**
 * The DM's damage, healing and temporary hit points for a party member: into their own fight state (the server
 * applies temporary hit points first, 0 hit points, death saves). With a damage type the character's resistance,
 * immunity or vulnerability from their sheet is suggested; the DM confirms it (effects in play such as Rage count
 * only when the DM says so). A critical hit matters at 0 hit points (two failed death saves).
 */
function PartyControls({ c, characterId, defenses, onParty }: { c: Combatant; characterId: string; defenses?: Defenses; onParty: (targets: PartyEffectTarget[]) => void }) {
  const [amount, setAmount] = useState("");
  const [type, setType] = useState("");
  const [mode, setMode] = useState<DefenseMode | null>(null);
  const [critical, setCritical] = useState(false);
  const n = Number(amount) || 0;
  const suggested = defenseFor(type, defenses);
  const chosen = mode ?? suggested;
  const final = applyDefense(n, chosen);
  const down = c.hp !== undefined && c.hp <= 0;
  const done = () => {
    setAmount("");
    setMode(null);
    setCritical(false);
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-sm">
      <Input aria-label={`Damage or healing for ${c.name}`} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} className="h-7 w-14 text-center" />
      <select aria-label={`Damage type for ${c.name}`} value={type} onChange={(e) => { setType(e.target.value); setMode(null); }} className="h-9 rounded-md border bg-transparent px-1 text-xs sm:h-7">
        <option value="">type…</option>
        {DAMAGE_TYPES.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
      {type && (
        <select aria-label={`How ${type.toLowerCase()} damage applies to ${c.name}`} value={chosen} onChange={(e) => setMode(e.target.value as DefenseMode)} className={cn("h-9 rounded-md border bg-transparent px-1 text-xs sm:h-7", chosen !== "full" && "border-violet-400 text-violet-700 dark:text-violet-300")} title={suggested !== "full" ? "From their sheet" : undefined}>
          {DEFENSE_MODES.map((m) => (
            <option key={m.mode} value={m.mode}>
              {m.label}
            </option>
          ))}
        </select>
      )}
      {down && (
        <label className="flex items-center gap-1 text-xs" title="At 0 hit points a critical hit is two failed death saves">
          <input type="checkbox" checked={critical} onChange={(e) => setCritical(e.target.checked)} className="size-4" /> crit
        </label>
      )}
      <Button size="sm" variant="outline" className="h-7" disabled={!n} title={n && final !== n ? `${final} after ${chosen === "none" ? "immunity" : chosen === "half" ? "resistance" : "vulnerability"}` : undefined} onClick={() => {
          onParty([{ characterId, kind: "damage", amount: final, critical }]);
          done();
        }}>
        Hit{n && final !== n ? ` ${final}` : ""}
      </Button>
      <Button size="sm" variant="outline" className="h-7" disabled={!n} onClick={() => {
          onParty([{ characterId, kind: "heal", amount: n }]);
          done();
        }}>
        Heal
      </Button>
      <Button size="sm" variant="outline" className="h-7" disabled={!n} onClick={() => {
          onParty([{ characterId, kind: "tempHp", amount: n }]);
          done();
        }}>
        Temp
      </Button>
    </span>
  );
}

/**
 * A player character's hit points as their own simulator has them (refreshed every few seconds): current of
 * maximum, temporary hit points, and death saves at 0. Unknown until the player opens their Battle view or play sheet once.
 */
function PartyHp({ c }: { c: Combatant }) {
  if (c.hp === undefined || c.maxHp === undefined) {
    return <span className="text-xs text-muted-foreground">HP shows once they open their Battle view or play sheet</span>;
  }
  const share = c.maxHp > 0 ? c.hp / c.maxHp : 0;
  const tone = c.hp <= 0 ? "bg-zinc-500" : share <= 0.5 ? "bg-red-500" : share < 1 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <span className="inline-flex items-center gap-1.5 text-sm" title="From the player's simulator">
      <HeartIcon className="size-3.5 text-red-500" />
      <span className="font-mono">
        {c.hp}/{c.maxHp}
      </span>
      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-muted" aria-hidden>
        <span className={cn("block h-full", tone)} style={{ width: `${Math.round(Math.min(1, share) * 100)}%` }} />
      </span>
      {!!c.tempHp && <span className="rounded bg-sky-500/15 px-1 text-xs text-sky-700 dark:text-sky-300">+{c.tempHp} temp</span>}
      {c.hp <= 0 && c.deathSaves && (
        <span className="text-xs text-muted-foreground">
          death saves {c.deathSaves.successes}✓ {c.deathSaves.failures}✗
        </span>
      )}
    </span>
  );
}

/**
 * Damage to several creatures at once (a fireball): the DM types the damage, and with a save DC each monster rolls
 * its save with its own bonus (full damage on a failure, half or none on a success). Party members roll their own
 * saves at the table: the DM sets saved or failed for each. With a damage type, a party member's resistance, immunity
 * or vulnerability from their sheet is suggested and can be changed. The results show before the DM applies them;
 * monsters' hit points change in the fight, party members' in their own fight states.
 */
function AreaDamage({ targets, defenses, onClear, onApply }: { targets: Combatant[]; defenses?: Map<string, Defenses>; onClear: () => void; onApply: (hits: Map<string, number>, party: PartyEffectTarget[]) => void }) {
  const [amount, setAmount] = useState("");
  const [dc, setDc] = useState("");
  const [ability, setAbility] = useState("dex");
  const [half, setHalf] = useState(true);
  const [type, setType] = useState("");
  const [rolled, setRolled] = useState<ReturnType<typeof areaDamage> | null>(null);
  // party members: whether they saved (they roll themselves) and how the damage applies to them
  const [pcs, setPcs] = useState<Map<string, { saved: boolean; mode: DefenseMode | null }>>(new Map());
  const n = Number(amount) || 0;
  const monsters = targets.filter((t) => t.kind !== "pc");
  const party = targets.filter((t) => t.kind === "pc" && t.characterId);
  const reset = () => {
    setRolled(null);
    setPcs(new Map());
  };
  const roll = () =>
    setRolled(areaDamage(monsters.map((t) => ({ id: t.id, name: t.name, bonus: t.saves?.[ability] ?? 0 })), n, dc ? { dc: Number(dc), halfOnSuccess: half } : null));
  const pcState = (t: Combatant) => pcs.get(t.id) ?? { saved: false, mode: null };
  const pcDamage = (t: Combatant) => {
    const p = pcState(t);
    const base = dc && p.saved ? (half ? Math.floor(n / 2) : 0) : n;
    return applyDefense(base, p.mode ?? defenseFor(type, t.characterId ? defenses?.get(t.characterId) : undefined));
  };
  const setPc = (t: Combatant, patch: Partial<{ saved: boolean; mode: DefenseMode | null }>) => setPcs((m) => new Map(m).set(t.id, { ...pcState(t), ...patch }));
  return (
    <section className="sticky bottom-2 z-10 space-y-2 rounded-lg border border-amber-500/60 bg-background/95 p-3 shadow-lg backdrop-blur" aria-label="Damage to several creatures">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <FlameIcon className="size-4 text-amber-500" />
        <span className="font-medium">{targets.length} selected</span>
        <label className="flex flex-col text-[11px] text-muted-foreground">
          Damage
          <Input aria-label="Damage" inputMode="numeric" placeholder="20" value={amount} onChange={(e) => { setAmount(e.target.value.replace(/\D/g, "")); setRolled(null); }} className="h-9 w-20 text-sm text-foreground" />
        </label>
        <label className="flex flex-col text-[11px] text-muted-foreground">
          Type
          <select aria-label="Damage type" value={type} onChange={(e) => { setType(e.target.value); reset(); }} className="h-9 rounded-md border bg-transparent px-2 text-sm text-foreground">
            <option value="">any</option>
            {DAMAGE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col text-[11px] text-muted-foreground">
          Save DC (or none)
          <Input aria-label="Save DC (empty: no save)" inputMode="numeric" placeholder="none" value={dc} onChange={(e) => { setDc(e.target.value.replace(/\D/g, "")); setRolled(null); }} className="h-9 w-24 text-sm text-foreground" />
        </label>
        {dc && (
          <>
            <select aria-label="Saving throw" value={ability} onChange={(e) => { setAbility(e.target.value); setRolled(null); }} className="h-9 rounded-md border bg-transparent px-2 text-sm">
              {["str", "dex", "con", "int", "wis", "cha"].map((a) => (
                <option key={a} value={a}>
                  {a.toUpperCase()}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1.5 text-xs">
              <input type="checkbox" checked={half} onChange={(e) => { setHalf(e.target.checked); setRolled(null); }} className="size-4" /> half on a success
            </label>
          </>
        )}
        <Button size="sm" variant="outline" className="h-9" disabled={!n} onClick={roll}>
          <DicesIcon /> {dc && monsters.length ? "Roll their saves" : "Work it out"}
        </Button>
        <Button size="sm" variant="ghost" className="h-9" onClick={onClear}>
          Clear
        </Button>
      </div>
      {rolled && (
        <div className="space-y-2">
          <ul className="grid gap-1 text-xs sm:grid-cols-2">
            {rolled.map((r) => (
              <li key={r.id} className="flex justify-between gap-2 rounded bg-muted/60 px-2 py-1">
                <span>{r.name}</span>
                <span>
                  {r.roll !== null ? `${r.saved ? "saved" : "failed"} (${r.roll}) · ` : ""}
                  <span className="font-semibold">{r.damage}</span>
                </span>
              </li>
            ))}
            {party.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-sky-500/10 px-2 py-1">
                <span className="text-sky-700 dark:text-sky-300">{t.name}</span>
                <span className="flex flex-wrap items-center gap-1">
                  {dc && (
                    <select aria-label={`${t.name}'s save`} value={pcState(t).saved ? "saved" : "failed"} onChange={(e) => setPc(t, { saved: e.target.value === "saved" })} className="h-8 rounded border bg-transparent px-1 text-xs">
                      <option value="failed">failed</option>
                      <option value="saved">saved</option>
                    </select>
                  )}
                  {type && (
                    <select aria-label={`How the damage applies to ${t.name}`} value={pcState(t).mode ?? defenseFor(type, t.characterId ? defenses?.get(t.characterId) : undefined)} onChange={(e) => setPc(t, { mode: e.target.value as DefenseMode })} className="h-8 rounded border bg-transparent px-1 text-xs">
                      {DEFENSE_MODES.map((m) => (
                        <option key={m.mode} value={m.mode}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  )}
                  <span className="font-semibold">{pcDamage(t)}</span>
                </span>
              </li>
            ))}
          </ul>
          <Button
            size="sm"
            className="h-9 bg-amber-500 text-black hover:bg-amber-400"
            onClick={() => {
              const hits = new Map(rolled.map((r) => [r.id, r.damage]));
              const toParty: PartyEffectTarget[] = party.map((t) => ({ characterId: t.characterId!, kind: "damage" as const, amount: pcDamage(t) })).filter((t) => t.amount > 0);
              onApply(hits, toParty);
              if (!toParty.length) toast.success(`Damage applied to ${rolled.length} creatures`);
              reset();
            }}
          >
            Apply the damage
          </Button>
        </div>
      )}
    </section>
  );
}
