# Phase 4: regression gate, consolidation, community reconciliation, external references

Status: **in progress** (2026-12-17). Tracker: [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) (P4 rows). This report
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
- Outstanding: seeded generated/pairwise characters and differential checks against Aurora saves *(later)*.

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
| Aurora Borealis, Tome & Table, Aurora XML Helper, Priority C projects | — | — | *(later, only for specific open questions)* |

## 4. Remaining Phase 4 work *(later)*

Version grouping (P4-V), the unified selection interface with Phase 2's legality filtering (P4-U), code
consolidation (P4-C), asset licensing decisions (P4-A, the owner's), the maintenance skill, final integrated
verification and the v1.0 release notes.
