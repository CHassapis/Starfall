# Starfall development plan to v1.0 (closed)

**Closed with v1.0.0 (2026-12).** This is the record of what the programme asked for and what became of it. Nothing in it is a
work order any more: Starfall is in maintenance mode ([directive](DEVELOPMENT_DIRECTIVE.md#maintenance-mode)).

Created 2026-12-16. This file was the single plan and progress tracker for the owner's programme to v1.0: Phase 1
(rules fidelity), Phase 2 (live tabletop and content compatibility, with the legality addendum), the Unearthed Arcana
2025–2026 integration, Phase 3 (hardening), Phase 4 (regression gate, consolidation, final refinement) with 4B
(community forks) and its external-reference addenda, and the final deliverables (maintenance skill, v1.0). The
owner's briefs are the source; overlapping instructions are merged into one requirement each below.

**The scope was frozen.** Nothing outside this file was authorised. A new idea became a "deferred" row, not work.

## 1. Order of authority

1. [DEVELOPMENT_DIRECTIVE.md](DEVELOPMENT_DIRECTIVE.md): permanent rules (one mission and branch at a time, owner
   approval, reuse first, no new stack). It wins over everything here.
2. This plan: what is authorised, in what order, and its status.
3. Phase reports (evidence, filled as missions finish): `PHASE_1_RULES_FIDELITY_REPORT.md`,
   `PHASE_2_COMPLETION_REPORT.md`, `PHASE_3_COMPLETION_REPORT.md`, `UA_2025_2026_INTEGRATION_REPORT.md`,
   `PHASE_4_COMPLETION_REPORT.md`, `PHASE_4B_COMMUNITY_RECONCILIATION_REPORT.md`; the release notes are
   [v1.0.0.md](../releases/v1.0.0.md), the release's checks [V1_0_FINAL_VERIFICATION.md](V1_0_FINAL_VERIFICATION.md).

## 2. Rules that apply to every requirement (stated once)

- **Approval.** Push, merge, deploy, production data changes and tags need the owner's go-ahead in the session doing
  them. Standing go-ahead given 2026-12-16 ("ship everything when they are completed"): a finished, CI-green pull
  request may be merged and deployed with the guarded routine (snapshot, verified backup, rollback images, build,
  imports/reprocess only when content changed, snapshot compare, status, public door, error log, read-only browser
  check). **v1.0.0 is tagged only after the owner reviews the final report and release notes** (the Phase 4 release
  gate supersedes earlier release wording).
- **Shared resources.** One repository checkout, one test copy and one live deploy are shared by all sessions: any
  step that moves the main checkout, uses the test copy or deploys runs under the shared deploy lock (see the
  deployment skill). Never test on production; real data only on the test copy or disposable installs.
- **Stack.** Keep .NET / React / SQL Server / Docker Compose, the modular monolith, the Aurora rules engine, Aurora and
  5etools compatibility, existing data, themes, sheets, units and access control. No new rules engine, database,
  language, service, runtime AI, telemetry, native app or major dependency.
- **Accuracy.** Deterministic logic only; an unsupported mechanic is shown as manual, never guessed. Expected values
  are established independently of the code under test; a failing test is never fixed by accepting its new output.
  Missing fixtures or skipped mandatory suites are failures, not passes.
- **Privacy and licensing.** No book text, private content (UA PDFs and their conversions), character data, player
  names, credentials or server details in git. Reused code keeps its licence notice, original author and source
  commit (cherry-pick `-x`, or an adaptation commit with verified `Co-authored-by`); inspection alone earns an
  acknowledgement, never a fabricated commit. No contact with other projects on the owner's behalf.
- **External projects** (Starlights, Borealis, DaybreakBuilder, Incudo, Soul Forge, Aurora Lights, Heroquill, Aurora
  Borealis, Tome & Table, Aurora XML Helper, 5e SRD API, community forks) are references, not checklists. A
  disagreement between engines starts an investigation against the rules; no engine is authoritative. Each subject
  is reviewed once and closed.

## 3. Requirements and tracker

Status: **done** (merged and live), **review** (pull request open), **active**, **next**, **outstanding**,
**deferred**, **superseded**, **rejected**. "→" names the requirement that absorbed a duplicate.

### Phase 1: rules fidelity (this programme's first phase)

| Id | Requirement | Status |
|---|---|---|
| P1-G1/G2 | Free casts of species/feat/background spells; Mystic Arcanum | done (#55) |
| P1-G3 | Focus/Ki and superiority dice recover on a short rest | done (#56) |
| P1-G4/G5 | College of Dance Bardic Damage; Shadow Arts' Darkness; spells cast with pool points | done (#57) |
| P1-G6 | DM view shows stale max HP / AC / passive Perception | superseded → P2-A1 |
| P1-G7 | Official features with missing or broken usage lines (content corrections) | done (#60) |
| P1-G8 | Homebrew third-casters and arcanum-style picks | done (#62) |
| P1-R | Reference characters at thresholds, all-character comparison, Phase 1 report | done (PHASE_1_RULES_FIDELITY_REPORT.md) |

### Phase 2: live tabletop, content compatibility, legality

| Id | Requirement (merged sources) | Status |
|---|---|---|
| P2-A1 | Unified player/DM combat state: DM damage/heal/temp HP/conditions on PCs, resistances, 0 HP, per-write revision, fight row lock, idempotent operations, stale-tab protection (+ P1-G6, + Heroquill shared-state review, + P3 D-items for combat) | done (#77, #78, #79; live) |
| P2-A2 | Concentration prompts from any damage path | done (#81, live 3005dfa5) |
| P2-A3 | Condition/effect durations | done (#83, live d01d7f73); **reopened** by review R1 (timers longer than one turn never counted down: `nextTurn` dropped `countDown().left`); fixed with multi-round tests in #94 |
| P2-A4 | Small encounter history with safe undo | done (#87, live 308062e4); **reopened** by reviews R2/R4 (undo lost a removed condition's timer; pending concentration saves survived an undo; a partial multi-member undo closed the entry); fixed in #94 |
| P2-A5 | Encounter duplication with state reset | done (#61, live 0f3a5c8f) |
| P2-L | Character legality: eligible options by default, "Show all options" with reasons, selection disabled when ineligible, server-side enforcement, warnings (not removal) for existing invalid choices, DM-approved exceptions explicit (+ P4.3 advanced prerequisites, + Borealis prereq review, + Incudo ADR 0071) | done (#90); **reopened** by the final audit: what Starfall cannot check counted as met, class levels, multiclassing, exceptions without a mark; completed in #113 |
| P2-C1 | Content interpretation audit, written source precedence, deterministic recognisers with conditions kept, Structured/Recognised/Partial/Manual/Conflict classification, duplicate-effect prevention, reason codes and Content Health section (+ P4.2 diagnostics, + Aurora XML Helper, + Heroquill conditional effects) | done (#91; more wordings and measured precision in #112): importer recogniser for always-on magic item effects (precision first; 9 items, 0 conflicts on all content), Content health section, mechanic-recognised/-conflict diagnostics; docs/content-compatibility.md |
| P2-C2 | 5etools translation: magic items Aurora lacks, class/subclass feature mechanics, Aurora reconciliation without moving characters by name (+ Soul Forge 5etools review) | done: 220 magic items Aurora lacks (#91, #95), live; class/subclass mechanics and old generated copies closed with evidence in review R5 (#99) |
| P2-C3 | Validation on content update: changed ids, affected characters, before/after figures, compatibility report, hold-and-promote, known-good recovery (+ P4.6 import preview) | done (#91 + homelab 27c7408): nightly tries updates on the test copy, holds them when characters would change, --promote applies; Content page shows a held update. Kit installs import directly: the page says to make a backup first and lists afterwards what changed for whom (#107) |

### Unearthed Arcana 2025–2026

| Id | Requirement | Status |
|---|---|---|
| UA-1 | Inventory of the supplied documents, upstream availability, revision map | done (all 9 documents supplied and read; [report](UA_2025_2026_INTEGRATION_REPORT.md)) |
| UA-2 | Private content (outside git) through the homebrew/local pipeline, off by default, revisions distinct; reusable engine support where a pattern recurs | done: live 2026-12-22 (#85 deployed as de9173f4; content imported, 31 characters reprocessed, snapshots identical) |
| UA-3 | Integration report and verification | done ([report](UA_2025_2026_INTEGRATION_REPORT.md); test copy and live verified) |

### Phase 3: hardening

| Id | Requirement | Status |
|---|---|---|
| P3-S | Security: dependency advisories (incl. Pkcs), web image/nginx refresh, access-matrix tests, XML/upload safety, deployment exposure (+ 4B.2 CORS review) | **done**: base images refreshed (live 2026-12-16); #59 live (upload DTD refusal, campaign privacy tests); #84 Phase 2 endpoint access tests; #86 CSP live; 4B.2 CORS reviewed (no change); #92 content lists live; advisories re-checked 2026-12-22, web updates #97 (Aspire AppHost bump separate, dev-only) |
| P3-D | Data integrity and failure tests outside combat (builder, trades, gifts, Save/Discard, content updates) | **done**: #66 live 2026-12-17 (extras lock, Battle-view changes survive Discard; both reproduced on a restored copy, fixed and re-tested); combat items with P2-A1 |
| P3-B | Backup and recovery: isolated off-site restore rehearsal with measured RTO/RPO, clean-install inputs, failure visibility, rollback matrix | **done**: DR rehearsal script + measured data RTO 27–105 s, RPO ≤ 24 h; Kuma heartbeats; art in off-site backup; test-copy retention fix done 2026-12-08; pre-deploy backups kept 7 days (owner, 2026-12-17); RPO 24 h accepted + SIMPLE recovery, outside check on GitHub every 2 h (owner, 2026-12-17) |
| P3-P | Performance baseline and storage rules (measured, no speculative work) | **done** 2026-12-16 (PHASE_3_COMPLETION_REPORT §8); storage pruning rule = owner housekeeping |
| P3-I | Linux kit on a disposable install; browsers/devices (physical vs emulated); Windows unverified unless really run (+ 4B.1 local development) | **done** (Linux kit PASS 2026-12-16); Firefox and WebKit pass (2026-12-23); physical devices, Safari itself and Windows **unverified**, recorded (PHASE_3_COMPLETION_REPORT §9) |

### Phase 4: regression gate, consolidation, final refinement (with 4B and external references)

| Id | Requirement (merged sources) | Status |
|---|---|---|
| P4-R | One mechanical regression gate: stable check ids, recorded outcomes, missing/disappeared checks fail, regressions block promotion, baseline changes need approval; public synthetic fixtures + private content-dependent data; differential checks against Aurora saves; bounded seeded generated and pairwise characters (Borealis gate, Incudo oracle and ADR 0042, Soul Forge, DaybreakBuilder and Aurora Borealis tests, Aurora Lights behaviours: reviewed once each) | **done**: CI gate + homelab gate (every real character; Aurora oracle, Incudo ADR 0042 method; ≤20 seeded generated characters with invariants and round trips, Borealis method); planted DC+1 caught by the oracle only; PASS on #89/#92 and before every deploy since (PHASE_4_COMPLETION_REPORT §3) |
| P4-V | Content version grouping and preferred copies in pickers, never changing a character's selection | **done** (#110): one row with its versions in every list; display only |
| P4-U | Unified selection interface (search, edition/source filters, counts, version marks, Show all options with reasons) on the existing pickers (UI half of P2-L) | done (#90, with P2-L), live ef9f6239 |
| P4-K | Linked element descriptions (only if small) | **deferred** past v1.0: not small (PHASE_4_COMPLETION_REPORT §5) |
| P4-F | Combined feature presentation (only if small) | **deferred** past v1.0: not small (PHASE_4_COMPLETION_REPORT §5) |
| P4-C | Code consolidation with demonstrated equivalence (+ P3 technical debt) | **done**: #89 (ability-score handlers), #92 (content lists), live 876a0cc6; other duplicates kept with reasons (PHASE_4_COMPLETION_REPORT §12) |
| P4-A | Attribution and licensing: third-party notices, bundled art/logos/sheet templates options for the owner (+ P3 licensing, + 4B.8) | **done**: THIRD_PARTY_NOTICES.md (#72; methods and licence summary added); assets kept as they are (owner, 2026-12-17) |
| P4-B1..B3 | Local/Windows development setup, CORS ordering, Aspire simplification (Giacomo Macrini's fork) | done (#70, cherry-picked; CORS tests; Windows runtime not verified) |
| P4-B4 | Identifier generation without `crypto.randomUUID()` on plain-HTTP LAN origins (AutomaticPotato) | done (#65, adapted, co-authored) |
| P4-B5 | Bestiary stat-block-only printing (AutomaticPotato) | done (#67, cherry-picked) |
| P4-B6 | Deployment maintenance reconciliation (AutomaticPotato's custom-Compose backup) | done earlier (#25; the author's commit is in history); verified, no change |
| P4-B7 | Moon Druid / feature replacement reconciliation | done (#38 engine; #69 the missing removal test, adapted) |
| P4-B9 | Community update awareness: release check in Server Status (opt-out, cached, no telemetry), fork/provenance awareness, safe fork-sync docs | done (#71) |
| P4-M12 | Metric units (DaybreakBuilder addendum) | done earlier (#24, Imperial/Metric display) |
| P4-X | Remaining external-reference findings not covered above (Tome & Table permissions, Priority C repositories only on a specific question) | **done**: each reviewed once, Tome & Table and Aurora XML Helper on 2026-12-23 (PHASE_4_COMPLETION_REPORT §2) |

### Independent review findings (Codex, 2026-12-22)

Each is verified independently before it is fixed; existing characters and production data are preserved.

| Id | Finding | Status |
|---|---|---|
| R1 | P2-A3: `nextTurn()` discards `countDown().left`, so multi-turn conditions never end | confirmed (new tests fail on the old code); fixed in #94, live |
| R2 | P2-A4: undo of a removed timed monster condition after timer clean-up restores it without its timer | confirmed; the change keeps the timers of the conditions it removes and the undo puts them back (expiry after undo tested); fixed in #94, live |
| R3 | PR #90 `rulesOf()` classifies "(2024 rules)" as 2014 | fixed in #96 |
| R4 | Pending concentration saves survive an undo when the snapshot had no list; multi-member undo partial failures | confirmed; none before now means none, each party member is marked as it is put back, a retry skips those done and cannot apply twice; fixed in #94, live |
| R5 | P2-C2 reconciliation: class/subclass feature mechanics and obsolete generated copies | closed with evidence (#99). Features: 26 stated always-on effects without a rule, 24 of them situational in context, so text is not applied to features; the real gaps became corrections (grants that write their id as `name`: 2024 Radiant Soul and Thought Shield, gith psionics; Power of Shadow; Transmuted Anatomy). Copies: 4 of 521 stored are superseded, one in use; not removed automatically. Also fixed: playtest homebrew hid published entries. Reasons: `docs/content-compatibility.md` |
| R6 | Homelab commit 27c7408 (staged nightly updates) backed up; staging, hold, promote and recovery work | done: pushed to the private repository; two recovery faults fixed (a failed live import was lost; unreadable snapshots passed as clean); sandbox test (19 scenarios) |
| R7 | Current dependency advisory position (Pkcs recorded as resolved) | done (#97, #109, #113): 27 open alerts down to 4 medium, build tools; none in the server's packages |
| R8 | Integrated CI and the full regression gate after all parallel branches merge | done, and again for the release (V1_0_FINAL_VERIFICATION.md) |

### Final deliverables

| Id | Requirement | Status |
|---|---|---|
| F-V | Final integrated verification (full lifecycle, all suites, live-copy comparison) (+ P3 M7, + P4.11) | done: V1_0_FINAL_VERIFICATION.md. The full audit before the release (2026-12-22 to 24) led to #106 to #114 |
| F-S | `.claude/skills/starfall-maintenance/` (SKILL.md + references: architecture map, mechanical index, troubleshooting, testing, operations), every path and command verified, public-safe; CLAUDE.md / AGENTS.md / directive reconciled | done (#100, #104) |
| F-D | README, installation and maintenance docs, handover, architecture, OpenAPI accuracy, CHANGELOG, `V1_0_RELEASE_NOTES.md` | done (#100, #104, #113): README, release notes (`docs/releases/v1.0.0.md`; `docs/releases/` is the changelog), [handover](FINAL_HANDOFF.md), architecture; older documents are marked as history |
| F-R | v1.0.0 tag and GitHub release after the owner's final review; directive updated to maintenance mode | the owner's go-ahead of 2026-12-22: release once the audit passes and what it finds is fixed |

## 4. Execution order

Dependencies decide it; sessions may work in parallel only on disjoint files and under the shared lock.

1. Phase 1 to the end (P1-G4/G5 → G7 → G8 → R).
2. In parallel, no shared files: P2-A5, the read-only part of P2-C1, UA-1/UA-2 content work, P3-B rehearsal,
   P3-S web image refresh, P3-P baseline.
3. After Phase 1: P2-A1 → A2 → A3 → A4; P2-L with P4-U; P2-C1 → C2 → C3 (with P4-V, P4-R groundwork).
4. Phase 3 items that wait on Phase 2 (new endpoints' access tests, combat concurrency verification).
5. Phase 4: P4-R gate, 4B items, P4-C, P4-A, then P4-K/P4-F only if small.
6. Final: F-V, F-S, F-D, owner review, F-R. Then maintenance mode.

## 5. Owner decisions

- Decided 2026-12-17: an outside check on GitHub (backup age, public door); a loss of up to 24 hours accepted, no log backups,
  SIMPLE recovery; pre-deploy backups kept 7 days; upstream pictures, portraits and sheet-template logos kept as they are; no
  separate player token key until the admin key is rotated (Phase 3 report §6).
- Content updates: applied by themselves when no character's figures change, held otherwise
  (`STARLIGHTS_NIGHTLY_STAGE=0` goes back to every night).
- Open, none of them needed for v1.0: lint in CI; "branch must be up to date" before a merge; the two fix branches of 2026-10
  (`fix/export-summary-species`, `fix/sheet-feature-class-level`); whether an optional background feature should take the
  place of the background's own; removing library entries that upstream renamed.
