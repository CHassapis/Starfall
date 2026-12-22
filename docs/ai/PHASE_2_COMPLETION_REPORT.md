# Phase 2: live tabletop improvements and automatic content compatibility

Status (2026-12-22): **Part A (live tabletop) done and live; P2-L/P4-U merged (#90), live with the next deploy; P4-V deferred.** Part B (P2-C1–C3:
content interpretation, 5etools translation, update validation) moved to the Phase 1 session on 2026-12-22; its sections
come from that session. Baseline of the analysis: `aurora-server` 582fa39a. Phase 1 finished on 2026-12-17.

Mission numbers below are this report's; the tracker's ids: 01 = P2-A1, 03 = P2-A2, 04 = P2-A3, 02 = P2-A4, 05 = P2-A5.

## 1. Starting point

- Read: `docs/ai/CLAUDE_HANDOFF.md`, `DEVELOPMENT_DIRECTIVE.md`, `ARCHITECTURE.md`, `DECISIONS.md`, the Phase 1 report
  (branch `docs/phase-1-rules-fidelity`), the `starlights-encounters` skill, PR #55's diff.
- Code read (no application code changed): combat state and its endpoints, campaign fight endpoints and `FightView`,
  `PartyItemEffect`, `ICharactersRepository.LockAsync`, `lib/api/combat.ts`, `lib/api/encounters.ts`,
  `lib/rules/battle.ts`, `lib/rules/encounter.ts`, `pages/campaigns/encounter-page.tsx`, `pages/battle/battle-page.tsx`
  (damage, cast, turn); `AuroraImporter`, `BuiltInContent`, `Services/FiveETools/*`, `ImportEntryCounts`,
  `ContentSync`, the Content page, `~/homelab/scripts/starlights-nightly.sh` and the test-copy/compare scripts.
- One measurement: 5etools magic items with a rarity (no UA/PS; 1,745) that Aurora has no item for, by name.
  Against merged Aurora Legacy only, exact name match (parentheses dropped): **~530** missing, 95 of 230 magic
  variants. Against merged Aurora + its open pull requests, also counting a name inside the other (as
  `FiveEToolsAuroraIndex.Has` does): **~210** missing, ~50 variants. Approximate: the true number lies between and
  is settled in mission 07. Largest sources in the second run: ICC, WoW, TCE, BMT, XDMG, DMG, AI.
- Not done yet: a look at Borealis for reusable recognisers or reconciliation code (directive §4). It is the first
  step of mission 06.

## 2. Initial gap analysis

### Part A: live tabletop

| # | Mission | Already there | Missing | Risks |
|---|---|---|---|---|
| 01 | Unified player/DM combat state | Each character's fight state is one JSON column (`CharacterCombat`, adding fields needs no migration). The DM's board reads it through `FightView.WithParty` (HP, temp HP, death saves, AC, passive Perception, conditions, concentration) and never stores it. A party member's potion goes through `PartyItemEffect` under `LockAsync` (row `UPDLOCK`) and bumps `Received`; the player's next save is refused with 409 and replayed on top (`useSaveCombat`). The player's own damage takes temp HP first (`takeDamage`). Fight saves carry a `revision` (409 + 3 retries). Polling: fight 3 s, combat 20 s (no WebSockets). | **No DM write path to a player character**: the encounter page's damage box, area damage and selection all exclude `kind === "pc"`; `PartyHp` only displays. **Stale tabs**: `Received` counts only outside writes, so two tabs (or two in-flight PUTs of one tab) of the same player overwrite each other silently; there is no per-write revision. **Fight revision race**: `SaveFight` and `MarkFight` read, compare and write without a lock, transaction or row version (no concurrency tokens anywhere), so two concurrent writes can both pass. **No idempotency**: a retried `item-effect` POST heals twice. **No resistance/immunity/vulnerability** step (the data exists: the character's damage-condition grants, the bestiary's fields). **0 HP**: damage at 0 HP adds no death-save failure (2 on a critical), no massive-damage death, no automatic Unconscious, concentration doesn't end; `takeDamage`'s comment says death saves start over but the code doesn't. **Active effects carry resistance only in words**: `effectFor` gives Rage, Stoneskin, Petrified… a `summary`
string, no resistance field, so neither the web `takeDamage` nor a server operation can see a raging barbarian's
resistance (tied to 06's recogniser decision). Area damage across PCs and monsters would be several rows (fight +
each character) with no single transaction. Character files (portability) carry the `combat` column, so new fields
need an export/import rule (keep, or reset on import). **G6** (Phase 1): max HP, AC, passive Perception are cached only when the player opens the Battle view (`KeepStats`). | The biggest change of the phase and a sync change: directive §6 asks for its **own explicit approval**. Overlaps `lib/api/combat.ts` (#55 changes `update`) and `battle.ts` rests (Phase 1 mission 2). `battle-page.tsx` is Codex's file (coordination note). DM operations are applied on the server; the player's own optimistic damage path stays as it is (no rewrite). A
rule needed on both sides follows the `CharacterFavoriteRoll.IsDice` pattern (a C# mirror of the web's `parseDice`
with parity tests). DM access: new endpoints must check `IsDm` + party + fight membership, players never get monster HP. |
| 02 | Encounter history with safe undo | Nothing (no log; toasts only). | An encounter-scoped list of operations (who, what, before/after for the touched fields, the revision it produced) and undo that applies the inverse **only if nothing touched those fields since**, otherwise refuses or asks. | History spans two aggregates (fight JSON + each character's row); the fight JSON is capped at 100 KB, so either a small ring kept in the fight (no migration) or a table (migration). Players' view of history must be filtered like `FightView` (no monster HP). Undo after a player's own change must not clobber it. |
| 03 | Concentration save prompts | The player gets a toast after damaging themself in the Battle view: DC max(10, half), their CON save. | A prompt that reaches the concentrating creature whoever dealt the damage (DM board → player's simulator through a pending prompt in the combat state; monsters on the DM's board). Each instance of damage gives its own save. The outcome ends the spell and its effects. Concentration ends at 0 HP or on Incapacitated. | The 30 cap is 2024 only; today's toast caps both editions. A prompt the player never answers must not block play (expire at the next turn). Several hits in one area spell = several prompts. |
| 04 | Condition and effect durations | Conditions are names: strings on a character, `{name, by, fromSheet}` on a fight creature. The DM's `nextTurn` clears only Dodging and Reckless by name; the player's `nextTurn` ends `untilNextTurn` effects (Shield, Dodge). | A duration on a condition/effect: N rounds, start/end of a given creature's turn, until concentration on X ends. Expiry driven by the DM's `nextTurn`. **Two unlinked clocks**: the player's round/turn is browser state, the DM's `round`/`turn` is on the server. | Which clock wins outside a running encounter (a decision for the owner: the fight's clock when one runs, the player's own otherwise). Character conditions are `List<string>`: a richer shape must stay readable by older saves and exports. |
| 05 | Encounter duplication with state reset | Encounter entries and their fight JSON; the encounter calculator can create a hidden encounter entry. | A copy of an encounter with the fight reset (inactive, round 1, no turn, monsters at full HP, uses/recharges/legendary reset, conditions and durations cleared, revision 0, history empty), creatures, initiative bonuses, hidden flags and links kept. `SaveEntryRequest` has no fight field. | Copy and fight must be written together (one server endpoint, one transaction), not create-then-save from the browser. Campaign export includes each encounter's fight JSON (`CampaignExport.Entries`): new fight fields (durations,
history) travel with it and must stay readable by older exports. |

### Part B: content compatibility

| # | Mission | Already there | Missing | Risks |
|---|---|---|---|---|
| 06 | Interpretation audit, precedence, recognisers, classification | See section 3 for the inventory. Precedence exists piecewise: by id homebrew > open PR (newest) > merged Aurora; by name Aurora (any source) > 5etools translation; Starfall fixes as appends (applied once) and `CorrectRules` after them; at runtime structured statistic > enhancement > text (`unarmed.ts`). `ImportEntryCounts` already classifies imports as Complete / Partial / TextOnly / Skipped (after Borealis). Duplicate prevention in pieces: append de-dupe, `ItemStacking`, one item counted once for unarmed bonuses. | One written precedence (the brief's order; **where homebrew sits** is not stated: today it outranks everything by id). A per-element/per-feature support class **Structured / Recognised / Partial / Manual / Conflict**, extending `ImportEntryCounts`, not replacing it. One registry of recognisers with conditions kept ("while attuned", "against ranged attacks" → not always-on). Conflict detection: text recognised **and** a structured rule for the same thing → count once and flag. Positive and negative fixtures with measured precision and recall. | **Key decision: where recognisers run.** About 130 regex sites, all in the web app's TypeScript, run at render time (`itemUses`, `itemRiders`, `itemHealing`, `unarmedFromText`, `parseUsage`, `poolFromText`, `textSpellEffect`, `effectFor`, item spells, free casts in #55). A classification on the Content page at import time needs them on the server (C#): port them, or produce the report by running the TS on the content offline. The 32-statistic list is already duplicated in C# and TS. **Book text never goes into git**: fixtures must be element ids + expected results, read from the installed content at test time (skipped without it), plus short synthetic sentences. Must change no figure on any live character (audit first, behaviour later). |
| 07 | Expanded 5etools translation | Spells, feats, optional features, backgrounds, species (speed, darkvision, sizes), classes (proficiencies, ASIs, subclass choice, slots, multiclass) and subclasses (always-prepared and expanded spells). Ids from book + name. Aurora wins by name. | **Magic items: none translated** (~210–530 items, ~50 variants; see section 1). **Class/subclass features are text only**: no usage lines, no statistics, no resistances, no conditions (hidden `sheet`). **Reconciliation**: `import --update` re-creates only changed ids and never deletes a generated element the generator stops producing (`RemoveAsync` is only called for homebrew and by hand). When Aurora later adds the same thing, the 5etools copy lingers next to it and characters keep the old id. | Item rules must reuse `ItemCatalog`/`ItemClassifier` and the #45–#50 conventions (attunement, stacking, enhancement), or the 1,920 verified items' behaviour diverges. Reconciliation must never move a character's registration by name; the lingering copy should become hidden from pickers but stay resolvable for characters already on it. False name matches (containment) hide real items. |
| 08 | Automatic validation on update | Change detection: the Content page's GitHub check (commits, changed files) and the importer's stored-XML compare (only changed elements re-created, so the changed ids are known). `starlights-snapshot.py` + `starlights-test-copy.sh compare` diff every character between two APIs (homelab only). `starlights-battle-check.py` flags readouts the simulator did not understand. Imports run in a `TransactionScope`. The weekly backup runs before the nightly's imports. | Both update paths import and **reprocess every live character straight away** with no before/after comparison: the homelab `starlights-nightly.sh` (03:30, unattended; the Content page shows only its status file) and `ContentSync` for kit installs. Missing: the list of affected characters (registrations on changed ids), a per-character statistics diff, a compatibility report on the Content page, a hold-and-promote gate. | Changing the nightly from "apply" to "stage, compare, hold" changes live behaviour (owner decision: auto-promote when no character's figures change, hold otherwise?). Kit installs have no test copy: they need an in-app snapshot before reprocess and a diff after (rollback stays the backup). Character names in the report are visible only to the admin. |

## 3. Existing functionality discovered

| Area | What exists (reuse) |
|---|---|
| Combat persistence | `CharacterCombat` JSON column; `GET/PUT /api/characters/{id}/combat`; `Received` + 409 replay; `Resources`/`FavoriteRolls` null = keep stored. |
| Row locking | `ICharactersRepository.LockAsync(ids…)`: `UPDLOCK, ROWLOCK` in key order (no deadlock between two trades), commit or roll back. Used by trades, item effects, combat PUT. Campaign entries have no equivalent. |
| Party effects | `POST /api/campaigns/{id}/item-effect` (heal / temp HP to another party member), the pattern for DM writes to a character. |
| Fight | `CampaignEntry.Fight` JSON (`revision`, `active`, `round`, `turn`, `shareStats`, `combatants`); `FightView.ForPlayers` (no monster HP/notes/links/hidden), `WithParty`/`StripParty` (party figures shown, never stored); player marks through `fight/mark` (`Markable` list); `nextTurn` with monster recharges (`monster-actions.ts`); area damage with saves for monsters. |
| Player simulator | `takeDamage`, `heal`, `gainTemporary`, rests (`shortRest`/`longRest`/`newDay`/`newRage`/`newTurn`), `effectFor` (Shield, Bless, Rage…), `exhaustionEffect`, companions with their own HP, concentration (one spell, its effects end with it), death-save display. |
| Text recognisers (web) | `lib/rules/battle.ts` (`parseUsage`, `poolFromText`, `textSpellEffect`, `itemRiders`, `itemHealing`, `attackBonusOf`), `item-uses.ts` (`itemUses`, forOthers), `item-spells.ts`, `unarmed.ts` (`unarmedFromText` with statistic > enhancement > text), `free-casts.ts` (#55); each with a vitest file. |
| Content corrections (server) | `BuiltInContent.FixesDocument` (appends: `TextOnlyBonuses`, `TextOnlyResistances`, name typo), `CorrectRules` (`speed` → `innate speed`, `RuleCorrections`), `ConditionsDocument` (damage resistance/immunity/vulnerability elements). |
| Import report | `ImportDiagnostic` codes + `ImportEntryCounts` (Complete/Partial/TextOnly/Skipped), shown by `components/import-diagnostics` on the Content page (kit job) and the Aurora character import dialog. |
| 5etools bridge | `FiveEToolsContent` (+ `.Classes`, `.Options`, `.Rules`), `FiveEToolsAuroraIndex.Has` (word containment), `FiveEToolsRenderer`, deterministic ids, `Report` diagnostics for what is left out. |
| Update and validation tooling | `ContentSync` (kit: download, import, Lore build, reprocess), `starlights-nightly.sh` (homelab), `starlights-test-copy.sh` (refresh/up/web/admin/compare/compare-magic), `starlights-snapshot.py`, `starlights-battle-check.py`, `starlights-compare-sheet.py`/`-magic.py`. |

## 4. Proposed order (one mission and pull request each)

Phase 2 missions start once Phase 1 is finished, or earlier with the owner's go-ahead. 05 is the least entangled
(campaign entry endpoints and the encounter page; Phase 1 touches neither). 06's read-only audit could run alongside
Phase 1, but its recogniser registry touches `poolFromText` (Phase 1 mission 2), `free-casts.ts` (#55) and the
`BuiltInContent` appends (Phase 1 G5/G7), so that part waits.

1. **01 Unified combat state** *(needs its own approval under §6; after #55 and Phase 1 mission 2 are merged)*:
   a per-write revision on `CharacterCombat` (every write bumps it; the existing 409 replay covers stale tabs and
   out-of-order PUTs); a row lock for fight writes; a DM operation endpoint (damage with type, heal, temp HP,
   condition on/off) applied on the server under `LockAsync`, with a request id for idempotency, several targets in
   one transaction; resistance/immunity/vulnerability, temp HP, 0 HP (Unconscious, death-save failures, massive
   damage); **fold in G6** (figures written when the sheet/builder saves too, or computed for the fight view). Web:
   PCs selectable on the DM board, previews only.
2. **03 Concentration prompts**: a pending save in the combat state produced by any damage path, answered in the
   player's simulator, or on the DM board for monsters; concentration ends at 0 HP / Incapacitated; 2014 has no DC cap.
3. **04 Durations**: duration on conditions/effects for both creature kinds, expiry on the DM's `nextTurn`, "until
   concentration ends" tied to 03.
4. **02 History and safe undo**: logs the operations 01, 03 and 04 introduced. Undo applies only to unchanged
   fields. Storage decision (ring in the fight JSON vs a table) made at the start.
5. **05 Duplication**: one server endpoint, copy + reset of everything 01–04 added. It is small and independent, and
   could go first if wanted (its reset list then grows with later missions).
6. **06 Content audit and classification** *(no behaviour change)*: Borealis check, precedence written down, the
   recogniser registry and fixtures (ids + expected; seed set: Aurora elements that carry both rules and text, and
   the #45–#50 items), precision/recall per recogniser, Structured/Recognised/Partial/Manual/Conflict per element,
   conflict detection. Decide C# at import vs TS offline.
7. **07 5etools translation**: magic items Aurora lacks (through `ItemCatalog`/`ItemClassifier`), class and subclass
   feature usage/rules where 5etools has them as data, reconciliation (a superseded 5etools element hidden from
   pickers, kept for characters on it; never moved by name).
8. **08 Validation on update**: changed ids → affected characters → before/after figures diff, compatibility
   report on the Content page, hold-and-promote through the test copy (homelab) and a snapshot + diff (kit).

Then a **regression set and this report completed** (as in Phase 1).

### Decisions (made 2026-12-16)

The owner approved Phase 2 ("ship everything when they are completed", relayed from the Phase 1 session) and asked
for the recommended option on each open decision:

- **01 as a sync change**: approved as its own mission. It starts when the Phase 1 session reports Phase 1 finished
  (01 also absorbs Phase 1's G6).
- **Homebrew in the precedence**: first. Homebrew > Starfall corrections > Aurora rules (merged and open pull
  requests) > 5etools structured > recognised text > manual. This keeps today's by-id rule (the owner's own content
  is deliberate).
- **Where recognisers run**: the web app's TypeScript stays the one implementation. The classification report runs
  it in Node on the content (the API image already runs Node for the Compendium build), so nothing is ported to C#.
- **Nightly content update**: applied at once when no character's figures change. Otherwise it is staged and held,
  and the Content page shows the comparison until the admin promotes it.
- **History storage**: a small ring of recent operations inside the fight JSON (no migration, within the 100 KB cap).

- Mission 08's hold-and-promote means changing `~/homelab/scripts/starlights-nightly.sh`, which is live production
  configuration. Implementing it needs its own explicit OK when 08 starts.

Order in practice: 05 first, and 06's read-only audit alongside, since neither touches Phase 1's files. 01 starts
after Phase 1.

## 5. Missions completed

| Mission | Branch / commit | What it does | State |
|---|---|---|---|
| 05 Encounter duplication | #61, `feature/encounter-duplicate` 1c1752e5 (from 5f948af3), merged 0f3a5c8f | DM-only `POST …/entries/{e}/duplicate`, one save for entry + fight. `EncounterCopy` resets the run (revision 0, inactive, round 1, no turn or initiative, no conditions/uses/recharges/legendary actions/history; monsters and NPCs at max HP) and keeps the set-up. The copy is hidden and planned, titled "(copy)" or the first free "(copy N)"; an uploaded picture is copied. Buttons on the encounter list and in the fight's header. | **live** since 2026-12-16 15:11 (local): CI green; deployed under the shared lock from a clean worktree at 0f3a5c8f (live was 4339d84f); verified backup `starlights-20261216-151037-pre-m05.bak`, rollback images `rollback-4339d84f`; `--update` imports changed nothing (0 replaced) and reprocess ran (31, 0 failed); 31 character snapshots identical; status commit 0f3a5c8f; public door 401; 0 API errors; read-only browser check (non-GET aborted): duplicate buttons on the list and in the fight's header, 0 page errors |
| 01a Concurrency (P2-A1) | #77, merged 8e8da42f | `CharacterCombat.Revision` moved on by every write; a save from an older revision gets 409 + the current state (none sent: `Received` as before); the web app saves one change at a time per character, applied to the server's last state and remade after a 409 (`lib/api/combat-save.ts`); fight saves and marks hold the encounter row (`RowLocks`, no-op on the in-memory test provider); request ids make party effects idempotent | live 2026-12-17 03:28 (local) |
| 01b DM party effects (P2-A1) | #78, merged f12ee3d5 | `POST …/party-effect` (DM; damage, heal, temp HP, conditions; all-or-nothing under the characters' locks; refused when a maximum is unknown); one damage rule on both sides (`CharacterCombat.Damaged` / `takeDamageWithOutcome`, shared cases in `lib/rules/fixtures/damage-cases.json`): temp HP first, 0 HP, death saves, massive damage, concentration DC; `GET …/party-defenses` suggests resistance modes the DM confirms; party members in area damage (the DM sets their saves) | live 2026-12-17 03:51 |
| 01c Fresh figures (P2-A1, Phase 1 G6) | #79, merged 650fafc0 | the play sheet keeps the DM's max HP / AC / passive Perception current as the Battle view does (`KeepFightFigures`; same functions, no ping-pong) | live 2026-12-22 (with #81) |
| 03 Concentration prompts (P2-A2) | #81, merged 3005dfa5 | every hit on a concentrating character adds a pending save (both rules); the Battle view and play sheet prompt it (roll / kept / lost); incapacitating conditions end concentration (`withCondition` / `WithCondition`, shared cases); concentrating monsters roll on the DM's board | live 2026-12-22 10:32 (local) |
| 04 Durations (P2-A3) | #83, merged d01d7f73 | `fight.timers`: until the start/end of a creature's turn (×N) or while a creature concentrates; Next turn ends run-out conditions (party members through party effects); concentration-linked ones lapse; player marks from concentration spells carry the link; players see timers on creatures they see | live 2026-12-22 11:02 |
| 02 History and undo (P2-A4) | #87, merged 308062e4 | `fight.history` (last 30) of the DM's changes; creature undo only while unchanged; party undo through `POST …/party-effect/undo` only at the revision the effect left (409 otherwise) | live 2026-12-22 11:16 |
| P2-L + P4-U Legality and pickers | #90 | server enforcement on register and multiclass (400 with "needs …"; `allowIneligible` for imports and explicit exceptions), warnings for existing picks; pickers: eligible by default, "Show all options (N)", reasons, explicit "Take it anyway (your DM agreed)" with confirmation, rules/book filters with counts | merged 50c8d635; gate PASS (31 unchanged); live with the next deploy (it carries the Phase 1 session's content work, deployed under its import routine) |

## 6. Tests and measured precision/recall

| Mission | Added | Server | Web | Build | End to end |
|---|---|---|---|---|---|
| 05 | `EncounterCopyTests` (12) | 420 passed (characters), OpenAPI check 3/3 (regenerated: +1 path) | 466 passed, 5 skipped | backend + frontend images built | Disposable SQL + API + web from the branch (no live, no test copy): 14/14 API checks (403 without DM token, reset, set-up kept, hidden archer back at full HP and still hidden, original untouched, players get 404 for the copy's fight, the copy's picture survives deleting the original, non-encounter 404). Browser at 1440 × 900 and 390 × 844: both buttons, copy opens not running at full HP, 0 page errors. |

| 01a | `CombatConcurrencyEndpointTests` (4, SQL Server), `combat-save.test.ts` (8), party effect ids | 425 | 481 | images | test copy: two stale tabs' damage both counted; 3 quick hits counted; gate PASS (31 unchanged) |
| 01b | shared damage cases ×15 (C# + TS), `PartyCombatTests`, defenses tests, party-effect integration test | 453 + integration 5/5 | 510 | images | test copy (DM in the browser): hit on a party member, their Battle view followed within 6 s, Prone in their state, area damage on a party member + monster; gate PASS |
| 01c | (component move) | — | 510 | images | test copy: stale figures corrected by the play sheet in one write, no further writes with the Battle view also open |
| 03 | damage cases ×17, condition cases ×4, save resolution, monster check | 459 + integration 20/20 | 521 | images | test copy: the DM's hit asks for the save, the DM's board shows it waiting, the player's prompt (kept / lost), a monster's save rolled |
| 04 | 6 timer tests (TS), 3 C# (players' view, check, marks while concentrating) | 462 | 527 | images | test copy: a timed Prone ended at the wolf's turn; a concentration-linked Restrained ended with the concentration |
| 02 | history tests (TS), `Undo` (C#), undo in the integration test | 463 + integration 14/14 | 530 | images | test copy: undo of a party member's and a monster's hit; undo refused after a later change |

Every deploy: verified backup (`BACKUP … WITH CHECKSUM` + `RESTORE VERIFYONLY`), rollback images, `compose build`, `up -d --no-deps
--force-recreate starlights-api starlights-web` (the database container untouched since 2026-12-16, see the #61 defect), 31 character
snapshots identical before/after, status commit, public door 401, 0 API errors, read-only browser check (writes aborted), 0 page errors.

Precision/recall: Part B (Phase 1 session).

## 7. Character regression comparison

The private regression gate (`starlights-regression-gate.sh`, fresh copy of live, candidate built, `--update` imports, reprocess,
every character's figures compared with live) passed for every Part A candidate: 31 characters, 0 changed, 0 failed
reprocesses. None of the combat missions touch the rules engine; the fight state is a JSON column.

## 8. Outstanding defects and manual adjudication (Part A)

- Resistance from effects in play (Rage, Stoneskin) is the DM's choice on the page, not computed (no new rules engine).
- The concentration DC is capped at 30 for both editions; War Caster's advantage and Bladesong's bonus are the player's
  ("Kept it" / "Lost it" after rolling at the table).
- Damage to a party member whose simulator never worked out their maximum is refused until they open the Battle view or play
  sheet once; builder changes reach the DM's figures when the player next opens one of them (no server-side figures).
- Turns are in the history but not undone; a history entry after a party effect is a second save (if it fails, the effect
  stands without an entry).
- A tab running JavaScript from before #77 shows an error on a conflicting save instead of overwriting; a reload fixes it.
## 9. Pull requests

- #61 mission 05 (encounter duplication), merged and live.
- #63 gap analysis, decisions, mission 05 report.
- #77 01a, #78 01b, #79 01c, #81 03, #83 04, #87 02: merged and live.
- #90 P2-L + P4-U (legality and pickers), merged.

## 10. Recommendation (Part A)

Part A is complete and live. Watch the first real session's fight for: the DM's party effects and their history, players'
concentration prompts, and condition timers. P4-V (grouping duplicate versions in pickers) needs a per-character edition
preference and a grouped-list design for every picker; it should be its own mission after an owner decision, not a filter.
