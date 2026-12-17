---
name: starlights-encounters
description: Load before working on Starfall encounters — a campaign encounter run as a fight, adding party and monsters, monster stat blocks and actions, the battle simulator's link to fights, and encounter difficulty (2014/2024 XP maths and the optional magic-item estimate).
---

# Encounters

- Data: a campaign entry of kind encounter holds a `Fight` JSON (`lib/rules/encounter.ts`: `Fight`, `Combatant`
  kind pc/monster/npc, `characterId`, `link` {category bestiary|homebrew, key}). Server:
  `Modules.Characters.Endpoints/Campaigns/CampaignFightEndpoints.cs` (DM sees all; players get `FightView`
  without monster HP/notes/hidden). Party members' live HP/AC come from their simulators' combat state.
- Durations (Phase 2 mission 04): `fight.timers` (`lib/rules/encounter.ts` `FightTimer`, `countDown`, `lapsedTimers`,
  `withoutTimers`, `expiredOnNextTurn`); players get those on creatures they see (`FightView.ForPlayers`); a player's
  mark can last `whileConcentrating`. The duplicate resets them.
- Duplicate (Phase 2 mission 05): `POST /api/campaigns/{c}/entries/{e}/duplicate` (DM only, encounters only;
  `DuplicateEncounterEndpoint`) writes the copy and its fight in one save. `Services/Campaigns/EncounterCopy.cs`
  resets the run: revision 0, inactive, round 1, no turn, no initiative, conditions, uses, recharges, legendary
  actions or history; monsters and NPCs back to max HP; set-up kept. The copy is hidden, its status "planned", and
  its title gets "(copy)" or "(copy N)". An uploaded picture is copied under a new name, because deleting an entry
  deletes its picture. New fight or creature state fields (durations, history) must be added to its reset lists.
- Page: `pages/campaigns/encounter-page.tsx` (set-up `<details>`: add party, Compendium creatures via
  `creatureStats`, homebrew monsters, own creatures, initiative), `monster-panel.tsx` (actions, recharges,
  `lib/rules/monster-actions.ts`), area damage. Stat blocks come from the Compendium build's bestiary chunks
  (`lib/lore/data.ts` `chunkUrl`, query key `["lore", version, "chunk", "bestiary", source]`).
- Difficulty: rules `lib/rules/encounter-difficulty.ts` (+ test) — 2014 DMG thresholds × multiplier with the
  party-size step (`multiplier2014`), 2024 DMG budgets without multiplier; tables are copied from the 5etools book
  data (`~/5etools/5etools-src/data/book/book-dmg.json`, `book-xdmg.json`). The magic-item estimate
  (`itemLevels`/`itemBonus`, `effectiveLevel`, `DEFAULT_ITEM_WEIGHTS`) is not a book rule and is always shown
  separately; stored items and items needing attunement that aren't attuned never count. `CHALLENGE_RATINGS` is
  written out lowest first (`Object.keys` put 1/8–1/2 after 30).
  UI `pages/campaigns/encounter-difficulty.tsx` (DM only, inside set-up): characters (default: PCs in the fight,
  else the party; plus guests: another server character from `/api/characters`, or one by level only), creatures
  (CR via `useLinkedCrs` from Compendium/homebrew, else a CR picker), tried creatures (Compendium picker, homebrew
  or by CR; "put in the fight" calls the page's own `addCreature`/`addHomebrew`), an XP breakdown, weights
  kept in localStorage `starlights.encounter-item-weights`. Nothing is saved to the fight.
- Monster CR (distinct from encounter difficulty; don't conflate them): `lib/rules/monster-cr.ts` (+ test) — the
  2014 DMG "Creating a Monster" method (defensive CR from effective HP moved by effective AC, offensive CR from
  damage per round moved by attack bonus or save DC, average rounding halves up; resistances/immunities, flying,
  3+ saves, Magic/Legendary Resistance; `settledCr` = the CR that stays when it is the aim). Tables from
  book-dmg.json. `damageOptions`/`startingInput` read the homebrew stat block (`homebrewKit` plus "+N to hit",
  "DC N", "(N on average)", bare dice). UI `components/homebrew-cr-calculator.tsx` inside the homebrew monster
  form; only "Use CR …" changes the monster (its `cr`). The 2024 DMG has no CR method.
- Encounter calculator page `/encounters` (`pages/encounters/encounters-page.tsx`; home page tile, a link from each
  encounter's set-up; a battle-index link is requested from Codex in CLAUDE_HANDOFF.md): Fight difficulty = the same `EncounterDifficulty` panel, free or on a
  chosen campaign encounter (`?campaign=&encounter=`; `useFightAdders` in `pages/campaigns/fight-adders.ts` writes
  through `useChangeFight`, the same adders the encounter page uses; "New encounter" makes a hidden encounter entry);
  Monster CR = `HomebrewCrCalculator` on a quick stat block or a homebrew monster ("Save CR" needs the admin); Magic
  items = `useItemEstimate` (`pages/campaigns/use-item-estimate.ts`) for any ticked characters. Art: `ENCOUNTER_ART`
  `/art/encounters.webp` ships in `public/art` (the owner's picture, 2026-12-07; no grant on record, like the other
  bundled pictures); a group's art folder can replace it, and `BATTLE_BACKGROUND` stands in if it fails.
