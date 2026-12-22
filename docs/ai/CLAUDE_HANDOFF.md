# Claude handoff

Updated 2026-12-16 (#40–#53: unarmed strike bonuses and sheet row, calculator in the top bar, magic item audit and
verification, weapon ability choice; API + web live 1ed505ee, rollback images `rollback-73d3b143`, backup
`…-pre-sheet-unarmed-ability.bak`). Keep under ~80 lines; replace stale lines.

## Unearthed Arcana 2025–2026 (#85, #88; live 2026-12-22, API de9173f4, rollback `rollback-d01d7f73`)
All nine documents: [UA_2025_2026_INTEGRATION_REPORT.md](UA_2025_2026_INTEGRATION_REPORT.md).
- **#85:** a Source element with `playtest=true` files its book under Unearthed Arcana, even in the homebrew folder.
- **Content:** private Aurora XML in the server's homebrew folder (9 `ua-20*.xml`). The generator and the staging
  files live in the server's private configuration, outside git. Book names end "(2024 rules)", because the caster
  edition check reads "2024" in the book name.
- **Admin import (private script):** new UA and homebrew books start off for existing characters, except a
  character already using that book.
- Rule ids hash the element id, rule type, name and level. Since #101, reprocess retires a rule the content no longer
  has (with what it granted or picked) instead of throwing, so changing a used element's rules changes those characters.
- **Live 2026-12-22 at 511d0d5d:** #101, #102 (companions on the sheet and in the simulator) and #103 (casters under a
  2024 class are 2024); rollback `rollback-ef9f6239`.

## Earlier task (merged #33, live since 2026-10-23): warnings and errors (`fix/warnings-and-errors`)
Build 89 warnings → 0 (vulnerable Pkcs/MessagePack pinned, MSTest duplicates, EF1002, obsolete test helpers,
test cancellation tokens), frontend chunk-size warning (PDF sheet route lazy, chunk groups), API log WRN/ERR
(EF comparer + query splitting, HTTPS redirect, shutdown, removed registrations, "pending registrations" → debug),
failed-import cleanup SQL (`character_snapshot.character_id`), Aurora list picks (personality traits) on import.
Details in the PR. Chunk groups take whole packages, never `maxSize`: size splits made import cycles between chunks
and the app rendered blank ("bt is not a function") while vitest, eslint and the image build passed.

## Previous task (merged #29–#32; live cf3eb56 since 2026-10-23 06:40): calculation traces, import reports +
homebrew review, spell mechanics + own resources, PDF worker + favorite rolls. Checkpoint:
[CALCULATION_TRACES_CHECKPOINT.md](CALCULATION_TRACES_CHECKPOINT.md); deploy evidence + kit:
`~/.cache/starlights-test/deploy-cf3eb56/` (LEDGER.md, deploy.sh). Polish #22–#27 live since 2026-10-21.

## Earlier work
Visual fidelity ([VISUAL_FIDELITY_REPORT.md](VISUAL_FIDELITY_REPORT.md), 2026-10-21); Mk2 stabilization, v0.11.0 (2026-10-20, [MK2_VERIFICATION_REPORT.md](MK2_VERIFICATION_REPORT.md)); homebrew workshop
+ encounter difficulty, API compatibility / custom attacks, v0.10.0: details in git history and
[FINAL_HANDOFF.md](FINAL_HANDOFF.md).

## Not done / known limits
- Feature replacement (#38, live 2026-12-08, every character reprocessed): a grant honours the granted element's own
  `<requirements>` (Aurora's "… Feature Replacement" pattern, ~900 elements). Requirements that name an Aurora Option
  (Firearms, customized origin) never take a grant away, since Starfall has no switch for Options (owner's decision).
- Windows (Docker Desktop, WSL2, `setup.ps1`) never run on real Windows.
- PWA install checked by emulation (iPhone 13, Pixel 7) and Chrome's installability check, not on real devices.
- Builder: an edit made in the first seconds after levelling, while the save snapshot waits for processing, is not
  undone by Discard (kept, not lost).
- Resistance order can differ from Aurora's; battle page violet chip contrast 3.3–3.9:1; Characters cards nest
  their export/delete buttons in the card's control (axe `nested-interactive`).
- 9 npm advisories left after #16, all in build tooling, each needing a shadcn CLI or `@tailwindcss/typography`
  major.
- `--skip-content` install + manual `./admin.sh import` needs `/api/elements/initialize` first (the Content page /
  content update does it). Homebrew Mystic Arcanum/third-casters: not built.
- Character files exported before #18 can't move between servers; export again (#18 is live since 2026-10-20).
- Magic item audit (#45–#48, live 63a5ec42, 2026-12-15): text-only bonuses are built-in appends in
  `BuiltInContent.FixesDocument` (appends may add setters); firearms martial ranged (ItemClassifier); attunement items
  count only equipped + attuned (server `AttachedRegistrations.ShouldRegister`, web `isActive`); same item doesn't stack
  (`StatisticsProcessorContext.ItemStacking`); magic ammunition lines; 2014 Dueling applied in the web app (Aurora's
  server rule is commented out); homebrew Magic bonus field; custom items carry `bonuses` (32 statistics, both C# and
  TS lists). Situational bonuses stay text. New content fixes need `import <index> --update` for every index that holds
  the item (pull-requests too) + reprocess.
- Item verification (#50, live 73d3b143, 2026-12-16): all 1,920 items checked (rules, defenses, scores, weapons, AC).
  `BuiltInContent.CorrectRules` runs after appends (stat `speed` → `innate speed`, Watchful Helm, Hammer of
  Thunderbolts belt requirement); ItemCatalog reads PHB 2024 weapon-property ids and `|` name lists; reprocess drops a
  statistic rule whose element no longer has it instead of failing.
- Unarmed Strike row (#52): `lib/rules/unarmed.ts` `unarmedStrike` is the one calculation (sheets and Battle view);
  `withUnarmedStrike` in `lib/api/sheet.ts` puts it first for monks / Unarmed Fighting / unarmed items, else last
  (the printed sheet has 4 attack rows). Rows carry `unarmed: true`; the Battle view skips them as weapons.
- Weapon ability choice (#53): `InventoryEntry.ability` / `InventoryItem.Ability` (STR..CHA or null = the rules),
  chosen under each weapon on the Equipment tab; `weaponLine` uses it for every attack mode.

## Coordination (shared files touched)
- Combat state (Phase 2 mission 01a/01b): saves go one at a time per character with a revision, applied to the
  server's last state (`lib/api/combat-save.ts`); the DM's party effects (`/api/campaigns/{id}/party-effect`) write the
  same state. `pages/battle/battle-page.tsx` (Codex's): the player's damage uses `takeDamageWithOutcome` for its
  messages (0 hit points, death saves, death, concentration DC); the main Heal passes `maxHp` (healing at 0 wakes).
  `pages/characters/sheet/interactive-sheet.tsx` (Codex's): Heal passes `maxHp`. Damage rule: one set of cases
  (`lib/rules/fixtures/damage-cases.json`) for the web and the server (`CharacterCombat.Damaged`).
- Concentration prompts (Phase 2 mission 03): each hit while concentrating adds `pendingSaves` (both rules);
  `components/concentration-prompt.tsx` shows them in `battle-page.tsx` and `interactive-sheet.tsx` (Codex's: one
  component each; the damage toasts for concentration went). The Battle view's condition toggle uses `withCondition`
  (incapacitating conditions end concentration). DM board: concentrating monsters roll their save when hit.
- Condition durations (Phase 2 mission 04): `Fight.timers` (`FightTimer`: start/end of a creature's turn × turns, or
  while a creature concentrates) in the fight JSON; `nextTurn` ends monsters' run-out conditions, the DM's page ends
  party members' through party effects and lapses concentration timers. `battle-page.tsx` (Codex's): `offerMark`
  passes `whileConcentrating` for concentration spells (the server adds the timer).
- Encounter history (Phase 2 mission 02): `fight.history` (last 30, `FightHistoryEntry`) records the DM's monster
  changes (with before/after) and party effects (with the server's `before` + `revision`); undo puts creatures back
  while unchanged, party members through `POST …/party-effect/undo` (409 when anything changed them since).
- Free casts + Mystic Arcanum (Phase 1 mission 1): `pages/battle/battle-page.tsx` (Codex's): the spell card's "Cast
  with" menu offers "Free (n/m left)" / "Arcanum (n/m left)" (arcanum: no slot options), `cast(…, free)` spends
  `spell:<name>` uses, `RestDialog` rests `restablesOf(model)` (features + `model.spellUses`).
  `pages/characters/sheet/interactive-sheet.tsx` (Codex's): Resources & rests lists `restablesOf(model)`.
  `lib/api/combat.ts`: `update` puts the change in the cache at once (two changes in a row lost the first).
- Encounter calculator (`feature/encounter-calculator-page`). **Request for Codex:** a link from the battle
  simulator's start page (`pages/battle/battle-index.tsx`, under the intro) to `/encounters`, e.g. "Setting up the
  fight? The Encounter calculator works out its difficulty and puts the creatures in your campaign's encounter →"
  (not edited here: Codex's file). Touched: `pages/landing/Index.tsx`: a sixth, full-width tile below the grid, and
  `LandingTile` takes `fallbackImage` and an `object-[50%_28%]` position; `lib/art.ts` `ENCOUNTER_ART` and
  `public/art/encounters.webp` (the owner's picture; no grant on record, like the other bundled pictures); `main.tsx`
  route `encounters` (lazy). Nothing else of the battle simulator changed: it already shows a party its campaign's
  running fights, which is where the calculator's creatures go.
  #41 (owner's choice: too prominent for a small tool): the home tile is removed again; `pages/layouts/default-layout.tsx`
  has a calculator icon in the top bar (lg and up) and an "Encounter calculator" entry in the phone menu.
- Unarmed strike bonuses (#40): new `lib/rules/unarmed.ts` (server statistics `unarmed:*` / `unarmed-strike:*`, else an
  item's `enhancement`, else its text; each active item once); `lib/api/sheet.ts` `unarmedBonus`, `unarmedFightingDie`;
  `lib/battle-model.ts` adds them to Unarmed Strike (notes name the sources) and `bonusStrikes`;
  `pages/battle/battle-page.tsx` (Codex's) Bonus action tab: an "Unarmed strikes" panel for Martial Arts and Flurry
  of Blows (2, or 3 with Heightened Focus).
- Sheet Dueling (`fix/sheet-dueling-2024`): `lib/rules/items.ts` `attacks()` adds 2024 Dueling's +2 to the sheet's
  row of a one-handed melee weapon held alone (the Equipment tab's attack modes already did); `otherHeldWeapons` shared.
- Monk weapons (#37): `lib/rules/items.ts` `weaponLine` takes the Martial Arts die and the
  better of STR/DEX for a monk weapon (edition from the Martial Arts element's id; no armor, no shield, only monk
  weapons in hand); `attacks()` and `attackModes()` pass it, attack modes add a "Martial Arts: dN …" note.
- Warnings: `main.tsx` (the printable sheet route `/characters/:id/sheet` is `lazy`, like `:id/play`),
  `vite.config.ts` of builder-app (whole-package chunk groups, ES worker) and showcase,
  `lib/aurora-character-import.ts`.
- Calculation traces: `pages/characters/sheet/interactive-sheet.tsx` (Codex's): "Why this value?" buttons
  (`components/why-value.tsx`) beside figures, a "Why these values" row under `Vitals` (Vitals itself unchanged),
  and the spellcasting's attack and DC above the Magic tab. `tools/frontend/fixtures.mjs`: answers
  `…/calculation/trace` (synthetic). `lib/api/sheet.ts`: pure figures moved to `lib/sheet-figures.ts`; spell attack/DC
  now the server's. `lib/rules/items.ts`, `lib/sheet-model.ts`: optional trace recorder (figures unchanged).
- #15: `pages/battle/battle-page.tsx` (`UsePips`: `role="img"`), `pages/compendium/Index.tsx` (two `aria-label`s).
- Docs PR: `tools/frontend/custom-attacks.mjs` (builder route `/characters/:id`), `workflows.mjs` (waits for the
  builder session before editing), `accessibility.mjs` (`FRONTEND_URL` override). Codex's other tools unchanged.
- Stage 3 (spell mechanics, own resources): `pages/battle/battle-page.tsx` (Codex's): one `spellEffect` call with the
  damage bonus (`withBonus` gone) and a "Why?" beside a spell's dice; "Dawn" beside the rests and a dawn branch in
  `RestDialog` (`RestKind`); the model takes `state.resources`; uses go through `usesKeyOf`; resource controls from the
  new `pages/battle/custom-resources.tsx`. `pages/characters/sheet/interactive-sheet.tsx`: the same model input, a
  "Dawn" button, resource counts by `usesKeyOf` with "Why?" for a resource's maximum. `pages/homebrew/workshop-tabs.tsx`:
  "What it rolls" section. `lib/api/sheet.ts`: `SheetSpell.mechanics`, `SheetData.classLevels`. Tools:
  `spell-mechanics.mjs`, `custom-resources.mjs` (new); fixtures unchanged.
- Stage 4 (PDF worker, favorite rolls): `pages/characters/sheet/sheet-page.tsx` makes the PDF with `makeSheetPdf`
  (`lib/aurora-sheet-client.ts`: a module worker, `lib/aurora-sheet.worker.ts`, with the page as fallback);
  `lib/aurora-sheet.ts` takes pre-read HTML paragraphs and draws pictures through `newCanvas`/`canvasJpeg` in
  `lib/portrait-render.ts`; `spellLevelLine` moved to `lib/spell-level-line.ts` (`lib/api/sheet.ts` re-exports it).
  `pages/battle/battle-page.tsx` (Codex's): a "Favorite rolls" panel below the target panel.
  `pages/characters/sheet/interactive-sheet.tsx`: the same list under "Resources & rests". Both use the new
  `pages/battle/favorite-rolls.tsx`; the compendium's dice toast is now `components/lore/dice-toast.ts`. Tools:
  `fixtures.mjs` has `fixture({ large: true })` (the default is unchanged); `sheet-performance.mjs`,
  `sheet-pdf-worker.mjs`, `favorite-rolls.mjs` (new).
- Visual fidelity, polish and Mk2 (merged 2026-10-20/21): themes, ornaments, layout, landing and `tools/frontend`
  contracts; per-file details in those PRs and VISUAL_FIDELITY_REPORT.md.
## How to verify things here (reusable)
- Throwaway copy of live data (no test copy, nothing live touched): `~/homelab/scripts/starlights-dr-rehearsal.sh --keep`
  restores the newest off-site backup on its own SQL Server + API (network `starfall-dr`, random passwords), prints the
  127.0.0.1 port and leaves an admin token in its folder (mode 600). `API_IMAGE=starlights-backend:<tag>` runs a build
  of a worktree (`docker build -f deploy/backend.Dockerfile -t starlights-backend:<tag> <worktree>`) on that data.
  Remove afterwards: `docker rm -f starfall-dr-api starfall-dr-sql; docker network rm starfall-dr`, then the folder
  (its files belong to the container user: delete them from a container). The old `~/.cache/starlights-test/mk2`
  and `pw/` kits were deleted on 2026-11-23.
- Community kit: `deploy/installer-tests/docker_smoke.py --run` (isolated project, random 127.0.0.1 port).
  For `update.sh`, clone from GitHub and bind 127.0.0.1 with a local test commit (default port 8093 = live).
- Lore data for a disposable web: run `lore-ingest/ingest.ts` with `--out` in a scratch folder, never
  `~/homelab/config/starlights-lore`.

## Next
Maintenance mode: bug fixes, one mission per branch, merged through pull requests once CI passes.

## Blockers
None in the code. Merges and deploys need the owner's go-ahead in the session; `deploy-cf3eb56/deploy.sh` is the
latest guarded deploy (finish2.sh method + restore-tested backup).
