/**
 * The Encounter calculator: the DM's tools for a fight in one place, from the home page.
 * - Fight difficulty: the same panel as a campaign encounter's set-up. Pick a campaign and one of its encounters
 *   and the panel works on that fight: creatures put in from here are in the encounter's set-up, and in the
 *   party's Battle Action Simulators once the DM starts it. Without a campaign, plan freely.
 * - Monster CR: the 2014 Dungeon Master's Guide's method for a quick stat block or a homebrew monster.
 * - Magic items: any characters' levels with the magic items they carry (the estimate, not a book rule).
 */
import { ExternalLinkIcon, PlusIcon, SwordsIcon, UsersIcon } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { HomebrewCrCalculator } from "@/components/homebrew-cr-calculator";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCharacterList } from "@/lib/api/builder";
import { CampaignLockedError, useCampaign, useCampaignActions, useCampaigns, type CampaignView } from "@/lib/api/campaigns";
import { useHomebrewActions, useHomebrewMonsters } from "@/lib/api/homebrew";
import { BATTLE_BACKGROUND, ENCOUNTER_ART } from "@/lib/art";
import { useLoreMeta } from "@/lib/lore/data";
import type { LoreMeta } from "@/lib/lore/types";
import { EMPTY_MONSTER, type HomebrewMonster } from "@/lib/rules/homebrew";
import { isAdmin } from "@/lib/player";
import { UnlockCampaign } from "../campaigns/campaign-dialogs";
import { EncounterDifficulty } from "../campaigns/encounter-difficulty";
import { useFightAdders } from "../campaigns/fight-adders";
import { ItemEstimateList, ItemWeights } from "../campaigns/item-estimate";
import { ESTIMATE_NOTE, useItemEstimate } from "../campaigns/use-item-estimate";

const TABS = ["fight", "monster", "items"] as const;
const select = "h-9 max-w-full rounded-md border bg-background px-2 text-sm";

export function EncountersPage() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS as readonly string[]).includes(params.get("tab") ?? "") ? params.get("tab")! : "fight";
  const [art, setArt] = useState(ENCOUNTER_ART);
  return (
    <div className="space-y-6 pb-16">
      <header className="relative overflow-hidden rounded-[0.7rem] border border-[var(--ornament-line)] bg-[#101827]">
        <img
          src={art}
          alt=""
          onError={(e) => (art !== BATTLE_BACKGROUND ? setArt(BATTLE_BACKGROUND) : (e.currentTarget.hidden = true))}
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-linear-to-r from-black/85 via-black/60 to-black/10" />
        <div className="relative max-w-2xl space-y-2 px-5 py-8 text-white sm:px-8 sm:py-12">
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-white/75">For the DM</p>
          <h1 className="font-heading text-3xl tracking-wide sm:text-4xl">Encounter calculator</h1>
          <p className="text-sm text-white/85 sm:text-base">
            How hard a fight is, by the 2014 and 2024 Dungeon Master's Guides; a monster's challenge rating; and how much the party's magic items add. A fight planned here goes
            straight into a campaign encounter, and from there into the party's Battle Action Simulators.
          </p>
        </div>
      </header>

      <Tabs
        value={tab}
        onValueChange={(t) =>
          setParams(
            (p) => {
              if (t === "fight") p.delete("tab");
              else p.set("tab", t);
              return p;
            },
            { replace: true },
          )
        }
      >
        <div className="max-w-full overflow-x-auto">
          <TabsList>
            <TabsTrigger value="fight">Fight difficulty</TabsTrigger>
            <TabsTrigger value="monster">Monster CR</TabsTrigger>
            <TabsTrigger value="items">Magic items</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="fight" className="mt-4">
          <FightTab />
        </TabsContent>
        <TabsContent value="monster" className="mt-4">
          <MonsterTab />
        </TabsContent>
        <TabsContent value="items" className="mt-4">
          <ItemsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ---- fight difficulty

function FightTab() {
  const [params, setParams] = useSearchParams();
  const campaignId = params.get("campaign") ?? "";
  const entryId = params.get("encounter") ?? "";
  const campaigns = useCampaigns();
  const lore = useLoreMeta();
  const choose = (campaign: string, encounter = "") =>
    setParams(
      (p) => {
        if (campaign) p.set("campaign", campaign);
        else p.delete("campaign");
        if (encounter) p.set("encounter", encounter);
        else p.delete("encounter");
        return p;
      },
      { replace: true },
    );
  const open = (campaigns.data?.campaigns ?? []).filter((c) => c.canOpen).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">Campaign</span>
          <select aria-label="Campaign" value={campaignId} onChange={(e) => choose(e.target.value)} className={select}>
            <option value="">None: plan freely</option>
            {open.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        {campaigns.isLoading && <Spinner className="size-4" />}
      </div>
      {campaignId ? (
        <CampaignFight key={campaignId} campaignId={campaignId} entryId={entryId} onEncounter={(e) => choose(campaignId, e)} meta={lore.data} />
      ) : (
        <FreeFight meta={lore.data} />
      )}
    </div>
  );
}

function FreeFight({ meta }: { meta?: LoreMeta }) {
  const homebrew = useHomebrewMonsters(true);
  return (
    <>
      <p className="text-sm text-muted-foreground">Count characters by level or pick any of the server's, and try creatures. Choose a campaign to work on one of its encounters instead.</p>
      <EncounterDifficulty party={[]} combatants={[]} homebrew={homebrew.data} meta={meta} />
    </>
  );
}

function CampaignFight({ campaignId, entryId, onEncounter, meta }: { campaignId: string; entryId: string; onEncounter: (entryId: string) => void; meta?: LoreMeta }) {
  const campaign = useCampaign(campaignId, false);
  const view = campaign.data;
  const homebrew = useHomebrewMonsters(!!view?.campaign.useHomebrew && !!view.dm);
  const actions = useCampaignActions(campaignId);
  const [naming, setNaming] = useState<string | null>(null);

  if (campaign.error instanceof CampaignLockedError) return <UnlockCampaign campaignId={campaignId} onUnlocked={() => void campaign.refetch()} />;
  if (campaign.error) return <p className="text-sm text-destructive">{campaign.error.message}</p>;
  if (!view) return <Spinner className="size-5" />;

  const encounters = view.entries.filter((e) => e.kind === "encounter").sort((a, b) => a.sort - b.sort || a.title.localeCompare(b.title));
  const entry = encounters.find((e) => e.id === entryId);
  const create = (title: string) =>
    actions.saveEntry.mutate(
      { kind: "encounter", title, visible: false, body: "", dmNotes: "", imageUrl: null, number: null, occurredOn: null, sort: 0, data: {} },
      {
        onSuccess: (made) => {
          toast.success(`${made.title} added to ${view.campaign.name}`);
          setNaming(null);
          onEncounter(made.id);
        },
        onError: (e) => toast.error("Could not add the encounter", { description: e.message }),
      },
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">Encounter</span>
          <select aria-label="Encounter" value={entry ? entryId : ""} onChange={(e) => onEncounter(e.target.value)} className={select} disabled={!view.dm}>
            <option value="">{view.dm ? "None yet: just the party" : "The party (only the DM opens its encounters)"}</option>
            {encounters.map((e) => (
              <option key={e.id} value={e.id}>
                {e.title}
              </option>
            ))}
          </select>
        </label>
        {view.dm &&
          (naming === null ? (
            <Button size="sm" variant="outline" className="h-9" onClick={() => setNaming("")}>
              <PlusIcon /> New encounter
            </Button>
          ) : (
            <form
              className="flex flex-wrap items-center gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (naming.trim()) create(naming.trim().slice(0, 200));
              }}
            >
              <Input aria-label="New encounter's name" autoFocus placeholder="Its name" value={naming} onChange={(e) => setNaming(e.target.value)} className="h-9 w-48" />
              <Button size="sm" className="h-9" type="submit" disabled={!naming.trim() || actions.saveEntry.isPending}>
                {actions.saveEntry.isPending && <Spinner />} Add
              </Button>
              <Button size="sm" variant="ghost" className="h-9" type="button" onClick={() => setNaming(null)}>
                Cancel
              </Button>
            </form>
          ))}
      </div>
      {entry && view.dm ? (
        <LinkedFight key={entry.id} view={view} entryId={entry.id} title={entry.title} homebrew={homebrew.data} meta={meta} />
      ) : (
        <EncounterDifficulty party={view.party} combatants={[]} homebrew={homebrew.data} meta={meta} />
      )}
    </div>
  );
}

/** A campaign encounter's fight: the panel works on it, and creatures tried here can go straight into it. */
function LinkedFight({ view, entryId, title, homebrew, meta }: { view: CampaignView; entryId: string; title: string; homebrew?: HomebrewMonster[]; meta?: LoreMeta }) {
  const adders = useFightAdders(view.campaign.id, entryId);
  if (adders.fightQuery.isLoading) return <Spinner className="size-5" />;
  const combatants = adders.fight?.combatants ?? [];
  const partyMissing = view.party.some((p) => !p.missing && !combatants.some((c) => c.characterId === p.characterId));
  const inFight = combatants.filter((c) => c.kind !== "pc").length;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm">
        <SwordsIcon className="size-4 text-muted-foreground" />
        <span>
          <strong>{title}</strong>: {inFight} {inFight === 1 ? "creature" : "creatures"} in its fight{adders.fight?.active ? ", running now" : ""}. What you put in here is in its set-up,
          and in the party's Battle Action Simulators once you start it.
        </span>
        <span className="flex-1" />
        {partyMissing && (
          <Button size="sm" variant="outline" className="h-8" onClick={() => adders.addParty(view.party)}>
            <UsersIcon /> Put the party in the fight
          </Button>
        )}
        <Button size="sm" variant="outline" className="h-8" asChild>
          <Link to={`/campaigns/${view.campaign.id}/fight/${entryId}`}>
            <ExternalLinkIcon /> Open the encounter
          </Link>
        </Button>
      </div>
      <EncounterDifficulty
        party={view.party}
        combatants={combatants}
        homebrew={homebrew}
        meta={meta}
        onAddCreature={(link, count) => void adders.addCreature(link, count)}
        onAddHomebrew={adders.addHomebrew}
      />
    </div>
  );
}

// ---- monster CR

const QUICK: HomebrewMonster = { ...EMPTY_MONSTER, name: "A quick monster", cr: "", hp: 60, ac: 13, actions: "" };

function MonsterTab() {
  const homebrew = useHomebrewMonsters(true);
  const { saveMonster } = useHomebrewActions();
  const [source, setSource] = useState("quick");
  const [quick, setQuick] = useState<HomebrewMonster>(QUICK);
  const chosen = homebrew.data?.find((m) => m.id === source);
  const m = chosen ?? quick;
  const set = (patch: Partial<HomebrewMonster>) => setQuick((q) => ({ ...q, ...patch }));
  const field = (key: "speed" | "saves" | "defenses", label: string, hint: string) => (
    <label className="block space-y-1 text-sm">
      <span className="font-medium">{label}</span>
      <Input value={quick[key] ?? ""} onChange={(e) => set({ [key]: e.target.value })} placeholder={hint} maxLength={300} />
    </label>
  );
  const number = (key: "hp" | "ac", label: string) => (
    <label className="block space-y-1 text-sm">
      <span className="font-medium">{label}</span>
      <Input inputMode="numeric" value={quick[key]} onChange={(e) => set({ [key]: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
    </label>
  );

  return (
    <div className="space-y-4">
      <label className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">Monster</span>
        <select aria-label="Monster" value={chosen ? source : "quick"} onChange={(e) => setSource(e.target.value)} className={select}>
          <option value="quick">A quick stat block, written here</option>
          {[...(homebrew.data ?? [])]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((h) => (
              <option key={h.id} value={h.id ?? ""}>
                Homebrew: {h.name}
                {h.cr ? ` (CR ${h.cr})` : ""}
              </option>
            ))}
        </select>
      </label>

      {chosen ? (
        <p className="text-sm text-muted-foreground">
          {chosen.name}: {chosen.kind}, {chosen.hp} hit points, armor class {chosen.ac}, CR {chosen.cr || "not set"}. Its stat block is edited on the{" "}
          <Link to="/homebrew?tab=monsters" className="underline underline-offset-2">
            Homebrew page
          </Link>
          {isAdmin() ? "; the CR worked out here can be saved with it." : "; only the admin can save a CR to it."}
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-4">
          {number("hp", "Hit points")}
          {number("ac", "Armor class")}
          <label className="block space-y-1 text-sm">
            <span className="font-medium">CR you aim for</span>
            <Input value={quick.cr} onChange={(e) => set({ cr: e.target.value })} placeholder="e.g. 5 or 1/2" maxLength={6} />
          </label>
          {field("speed", "Speed", "30 ft., fly 60 ft.")}
          <div className="sm:col-span-2">{field("saves", "Saving throws", "Dex +5, Wis +3")}</div>
          <div className="sm:col-span-2">{field("defenses", "Resistances and immunities", "Resistances: cold, fire, lightning")}</div>
          <label className="block space-y-1 text-sm sm:col-span-2">
            <span className="font-medium">Traits</span>
            <textarea rows={3} value={quick.traits ?? ""} onChange={(e) => set({ traits: e.target.value })} maxLength={8000} placeholder="Magic Resistance. …" className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="block space-y-1 text-sm sm:col-span-2">
            <span className="font-medium">Actions</span>
            <textarea
              rows={3}
              value={quick.actions ?? ""}
              onChange={(e) => set({ actions: e.target.value })}
              maxLength={8000}
              placeholder={"Multiattack. Two Claw attacks.\nClaw. +6 to hit. Hit: 2d6 + 4 slashing."}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
            />
          </label>
        </div>
      )}

      <HomebrewCrCalculator
        key={chosen?.id ?? "quick"}
        monster={m}
        defaultOpen
        useLabel={chosen ? "Save CR" : "Aim for CR"}
        onUse={
          chosen
            ? isAdmin()
              ? (cr) =>
                  saveMonster.mutate(
                    { ...chosen, cr },
                    { onSuccess: () => toast.success(`${chosen.name} saved with CR ${cr}`), onError: (e) => toast.error("Could not save it", { description: e.message }) },
                  )
              : undefined
            : (cr) => set({ cr })
        }
      />
    </div>
  );
}

// ---- magic items

function ItemsTab() {
  const list = useCharacterList(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState("");
  const all = [...(list.data?.characters ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  const shown = all.filter((c) => `${c.name} ${c.playerName}`.toLowerCase().includes(filter.trim().toLowerCase()));
  const team = all.filter((c) => chosen.has(c.characterId)).map((c) => ({ characterId: c.characterId, name: c.name, level: c.level, real: true }));
  const estimate = useItemEstimate(team, team.length > 0);
  const levels = estimate.held.filter((h) => !h.loading);
  const average = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : 0);
  const toggle = (id: string, on: boolean) =>
    setChosen((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{ESTIMATE_NOTE}</p>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Input aria-label="Find a character" placeholder="Find a character or player" value={filter} onChange={(e) => setFilter(e.target.value)} className="h-9 w-64 max-w-full" />
          {chosen.size > 0 && (
            <Button size="sm" variant="ghost" className="h-9" onClick={() => setChosen(new Set())}>
              Clear ({chosen.size})
            </Button>
          )}
          {list.isLoading && <Spinner className="size-4" />}
        </div>
        <div className="flex max-h-64 flex-wrap gap-1.5 overflow-y-auto">
          {shown.map((c) => (
            <label
              key={c.characterId}
              className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md border px-2.5 text-sm sm:min-h-8 ${chosen.has(c.characterId) ? "border-primary/60 bg-primary/10" : "text-muted-foreground"}`}
            >
              <input type="checkbox" checked={chosen.has(c.characterId)} onChange={(e) => toggle(c.characterId, e.target.checked)} className="size-4 accent-current" />
              {c.name} <span className="text-muted-foreground">lvl {c.level}</span>
              <span className="hidden text-xs text-muted-foreground sm:inline">{c.playerName}</span>
            </label>
          ))}
          {!list.isLoading && shown.length === 0 && <span className="text-sm text-muted-foreground">No characters found.</span>}
        </div>
      </div>
      <ItemWeights estimate={estimate} />
      {team.length === 0 ? (
        <p className="text-sm text-muted-foreground">Tick characters to see what their magic items add.</p>
      ) : (
        <div className="space-y-2 rounded-md border p-3">
          <ItemEstimateList estimate={estimate} />
          {levels.length > 1 && (
            <p className="text-sm tabular-nums">
              Together: average level {average(levels.map((h) => h.member.level ?? 0))} → <strong>{average(levels.map((h) => h.effective))}</strong> with their items
            </p>
          )}
        </div>
      )}
    </div>
  );
}
