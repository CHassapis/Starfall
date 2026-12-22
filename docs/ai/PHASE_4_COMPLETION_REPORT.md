# Phase 4: regression gate, consolidation, community reconciliation, external references

Status: **engineering done** (2026-12-22): 4B, the regression gate, external references, consolidation and
attribution. Final verification, the maintenance skill, the docs pass and v1.0 are the final deliverables (F-V, F-S,
F-D, F-R), done by the coordinating session. Tracker: [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) (P4 rows). This report
grows as missions finish; sections marked *(later)* are not done yet.

## 1. Phase 4B: community forks

Forks investigated: AutomaticPotato/Starfall (`aurora-server`, Jeroen Jonker) and giacomo-macrini/Starfall
(`dev/local-setup`, Giacomo Macrini). Both are forks of this repository (MIT). The French localisation fork is out of
scope by the owner's decision.

| Mission | Source commit | Decision | Result |
|---|---|---|---|
| 4B.1–4B.3 local Windows development, CORS before the access checks, Aspire starts only the app | `e3c271a0`, `a49443e7` (Giacomo Macrini) | cherry-picked with authorship; a build fix (unused parameter failing the strict type check) and CORS regression tests added | #70, live 0ead6a36 |
| 4B.4 ids on plain-http LAN addresses | `e2b1e2d7` (Jeroen Jonker) | adapted: Web Crypto fallback instead of `Math.random`, every id generator through `lib/id.ts`; co-authored | #65, live |
| 4B.5 stat-block-only bestiary printing | `2d23b751` (Jeroen Jonker) | cherry-picked with authorship | #67, live |
| 4B.6 backups when another Compose file runs the database | `4bbca02d` / `97fc4727` (Jeroen Jonker) | already in Starfall since #25 with the author's commit in history; Starfall's version also refuses restore/update/rollback in that case: no change | verified |
| 4B.7 Moon Druid / feature replacement | `d1d79716` (Jeroen Jonker) | engine change not taken (Starfall's #38 does the same and more); its missing test scenario adapted, co-authored | #69 |
| 4B.8 attribution | — | `THIRD_PARTY_NOTICES.md`; authorship checked on `aurora-server` (cherry-picks authored by the contributors, adaptations co-authored) | #72 |
| 4B.9 release awareness | — | Content page release check (once a day, anonymous, can be turned off; forks and local changes are never told an official release installs over them) + fork-sync docs | #71, live d7037d80 |

Verification: CORS tests (17 access tests), id tests (6) and a plain-http simulation in the browser (live with the old
code: `TypeError: crypto.randomUUID is not a function`; fixed build: no error), bestiary print on the test copy and
live (Goblin: 3 PDF pages in full, 1 with "Stat block only"), the removal test failing with Starfall's removal check
disabled. Not verified: building the Aspire AppHost here (needs Node inside the .NET container) and running on real
Windows.

## 2. Regression gate (P4-R)

- **Public half (CI)**: reference characters with hand-worked figures checked by the server and the web app;
  SQL Server suites fail rather than skip when `STARFALL_REQUIRE_SQLSERVER` is set (CI sets it).
- **Private half (homelab)**: `starlights-regression-gate.sh <ref> [--accept FILE]` builds the candidate on a fresh
  test copy, applies the content updates, reprocesses every character and compares each with live. Exit 0 pass,
  1 regression, 2 could not run; changes are accepted only by naming the characters in a file. Verified: a planted
  regression (the speed correction undone) failed with exactly the one affected character named; the current
  `aurora-server` passed (31 characters, 0 changes).
- **Aurora oracle** (`starlights-aurora-oracle.py`, homelab; the method of Incudo's ADR 0042): the players' Aurora
  files are frozen answers. For every character matched to a file by name *and* level, one check per thing both sides
  answer: each spellcasting's presence, attack/DC, slots, cantrips, spells, always-prepared spells, the spells outside
  any class, and the elements Aurora's `<sum>` granted that the character lacks (`element-missing`, the one place a
  regression shows up as *fewer* things). Check ids are a hash of the file plus the check: no names. The gate records
  the checks on live and on the candidate and fails only on what the candidate loses: a check that passed and now
  fails, a check or a save that disappeared, a newly missing element, a failing check whose difference changed, or a
  broken invariant (every spellcasting block in a matched file compared). Raw differences with Aurora (content moved
  on since the files were saved) are printed, never failed. Aurora-app markers (`ID_INTERNAL_MULTICLASS_LEVEL_n`) and
  carried equipment are not element checks; ids Starfall never imported are reported as `content-missing`.
- **Coverage, plainly:** 14 Aurora files, **6** match a character at the same level (the others were levelled in
  Starfall since), giving 38 checks; 6 of them differ from Aurora on live (reported). The oracle is thin, and it will
  stay thin as characters level: a re-saved file from Aurora brings a character back in.
- **Proof:** a planted regression (every spell save DC one too high, on a local branch never pushed) failed the gate with
  five `REGRESSED …:attack-dc` checks, one per spellcasting character. The existing every-character comparison passed
  that build unchanged (its snapshot has no spell DCs), so the oracle adds coverage the gate did not have.
- **One finding from the oracle (Low, not fixed):** Aurora appends `ID_INTERNAL_GRANTS_ABILITY_SCORE_MAXIMUM_OVER_20` to
  every character's base; Starfall doesn't register it. It matters only for scores above 20 through `:max:extra`
  stats. Reported to the content-compatibility track; it stays visible in every gate run as an unchanged difference.
- **Generated characters** (`starlights-generated-characters.py`, homelab; the method of Soul Forge's generated runs
  and Aurora Borealis's property tests): up to 20 characters built on the test copy from a seeded table: a seeded
  sample of the classes on offer, species from a seeded shuffle, a level from a rotation, then two-class pairs; every
  other choice a seeded random pick among the options the character may take. No golden figures, so content updates
  don't turn it red. Fails on: creation or levelling errors, any 5xx, a modifier that isn't ⌊(score − 10) / 2⌋, a
  proficiency bonus that doesn't match the level, a sheet part that can't be read, and two round trips that change the
  figures: level up one and back down, and export then import (every third row). Saves and skills off "modifier + 0,
  ½, 1 or 2 × proficiency + listed bonus" are warnings (auras and features add more). The gate uses the ISO week as the
  seed (every class comes up over a few weeks, a run stays reproducible with `--seed`) and a 15-minute budget, because
  it runs under the shared deploy lock. First run in the gate: 11 of 20 rows built within the budget (seed 202652; 31
  classes on offer), 0 failed, about 17 minutes.
- **Gate run on the Phase 4 changes** (#89 and #92 on `aurora-server`): **PASS**: 31 real characters, 0 changed; oracle 0 regressions (38 checks, the same 6
  differences with Aurora as live); generated 11 built, 0 failed. This was `aurora-server` at the time plus the two
  pull requests, not the final combined tip: the final integrated gate (F-V) runs once every parallel branch is merged.

## 3. External technical references (P4-X)

Reviewed by reading their tests and documentation; no code was copied. A disagreement starts an investigation against
the rules, never a change by itself.

| Project | Commit reviewed | Licence | Findings |
|---|---|---|---|
| Incudo (WCH-Softworks) | `802904a8` | MIT | 147 verification test files. Three edge cases Starfall's tests did not pin down: two items setting the same score, heavy armour with a negative Dexterity, armour carried but not worn. Starfall already behaved correctly; tests added (#75). Medium Armor Master's raised cap and a single setter were already covered. |
| DaybreakBuilder (SpikeTheDragon40k) | `10a29c48` | MIT | Engine tests for spellcasting, attacks, statistics, level-up and items: every case reviewed (multiclass slots, Archery ranged-only, Dueling, off-hand damage, bonus-type stacking, `:half`/`:half:up`, reference cycles, negative references) is already covered by Starfall's tests. No change. |
| Soul Forge (hrozno2) | `3ccf8b7` | MIT | Its Aurora-format parity checklist (requirement and supports expressions, appends, `{{stat}}` placeholders, bonus groups, AC calculations, innate speeds, `$(spellcasting:…)`) matches what Starfall's engine already supports. Its generated-character runs are a methodology note for the gate (Starfall already builds one test character per class on the test copy, `starlights-test-copy.sh battle-classes`); seeded generation is not added. No change. |
| Aurora Lights (Idle-Handz) | `3e4f4bb` | MIT, with source reconstructed from Aurora's assemblies (provenance documented there) | Used as a behavioural reference only; no code, assemblies or fixtures taken, because downstream reuse of reconstructed code is not established. Its differential method (legacy vs restored on a corpus of XML and `.dnd5e` files) matches what Starfall does on the homelab against players' Aurora files (`compare-magic`, `compare-sheet`). No change. |
| Heroquill (Mystikal91) | `12ae435` | MIT | Its content-pack format for conditional effects (conditions, effects with recipients, sheet conditions it accepts but cannot evaluate yet) is input for Phase 2's content-interpretation mission (P2-C1), handed to that session. No change here. |
| Aurora Borealis (alon-mini) | `a1291e08` | Apache-2.0 | Tests reviewed once: seeded property tests over random valid characters (save/load and level up/down give the same character; levels 1–20 hold the engine's invariants), an Aurora corpus sweep (every class 1–20 with first and last options; asserts no crash, counts are the audit), `.dnd5e` import-parity tests written from the format. Taken as method: the generated characters' round trips. Starfall already has an import-parity reference set (`reference-characters.test.ts`). No code taken. |
| Tome & Table | — | — | **Not reviewed**: no repository could be located from the name (GitHub searched; the references give no link). No open Starfall question depends on it: the permission model it was listed for is documented and tested in the Phase 3 access matrix. Reviewable if the owner gives a link. |
| Aurora XML Helper, Priority C projects | — | — | Closed: reviewed only on a specific open question, and none is open. |

## 4. Consolidation (P4-C)

Targets were chosen from a duplicate-block scan of `src/` (10-line windows), keeping to files no open branch touches.

| Change | Evidence of equivalence | State |
|---|---|---|
| The ability-score created/updated event handlers were two copies of the same ~80 lines (the updated one's warnings even named the created event); both now call `AbilityScoreSkillSync.ApplyAsync` | same reads, skill updates, single save and activity tags; `Modules.Characters.Tests` 463/463, statistics/ability/skill/save/reference integration tests 59/59 (+13 on SQL Server in CI), `-warnaserror`; the regression gate (every real character, the oracle, generated characters) | #89 **merged, live** 876a0cc6 (2026-12-22) |
| Six content-management lists answered 500 on any imported element (Phase 3 finding) | a test per list with an imported-style element: 7 of 8 failed before, 8/8 after; element integration tests 118/118 | #92 **merged, live** 876a0cc6 (2026-12-22) |

Not consolidated, with reasons: the `components/ui` copies in the web app and in `packages/ui` (generated shadcn
components the app has customised; merging them is a UI change across every page, not a refactor with a cheap proof);
the two modules' `DomainEventProcessingService` (each bound to its own database context; a shared base would touch the
event pipeline of both modules for no behaviour gain before v1.0).

## 5. Linked descriptions and combined features (P4-K, P4-F): deferred

Both are "only if small". Neither is: each changes how the builder and the sheet present content (description
rendering with element links; merging features from several sources into one entry), the builder page is on an open
branch, and both are new presentation rather than hardening. Deferred past v1.0 with this reason.

## 6. Attribution (P4-A)

The owner's decision of 2026-12-17: the upstream pictures, portraits and sheet-template logos stay as they are (the
README records it). `THIRD_PARTY_NOTICES.md` now also names the projects whose methods the regression gate uses
(Incudo, Aurora Borealis, Soul Forge, DaybreakBuilder, Aurora Lights, Heroquill) and summarises the licences of what
ships: the web app's 582 production packages (MIT, ISC, Apache-2.0, BSD and a few others; the bundled Inter and
Noto Sans fonts under the SIL Open Font License) and the server's packages (MIT/Apache-2.0; BSD-3-Clause only in
tests).

## 7. Remaining

Version grouping (P4-V) and the unified selection interface (P4-U) belong to the Phase 2 session's picker work. Final
integrated verification, the maintenance skill, the docs pass, release notes and v1.0 are the final deliverables.
