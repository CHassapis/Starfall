# Phase 4: regression gate, consolidation and final refinement

Status (2026-12-24): **complete.** Two missions are deferred with their reasons (§5). The release's own checks are in
[V1_0_FINAL_VERIFICATION.md](V1_0_FINAL_VERIFICATION.md), what to know before updating in the
[release notes](../releases/v1.0.0.md), and the community contributions (Phase 4B) in
[PHASE_4B_COMMUNITY_RECONCILIATION_REPORT.md](PHASE_4B_COMMUNITY_RECONCILIATION_REPORT.md).

Words used below: **verified** means a test or a check shows it; **manual** means the players or the DM do it, on purpose;
**deferred** means decided against for v1.0; **open** means known and not solved.

## 1. Gap analysis: what was there

Compared by implementation, not by feature lists, with Borealis (§6) and the brief's missions. Phase 4 started on
2026-12-16 on top of v0.11.1 and Phase 1, beside Phases 2 and 3.

| Mission | Found | Class | Result |
|---|---|---|---|
| 4.1 Regression gate | reference characters with hand-worked figures (since October), a hand-run comparison of every real character before a deploy; no single pass or fail, no judge outside Starfall, SQL Server suites that could be skipped without failing | partly there | one gate, two halves (§3) |
| 4.2 Content diagnostics | import diagnostics with typed codes (since October); nothing said which mechanics are automatic and which are not | partly there | Content health, more codes, reasons for what is left out (§8) |
| 4.3 Prerequisites | expressions checked for rules; for choices only the page left options out, the server took any pick | partly there | the server judges, with four answers (§9) |
| 4.4 Versions of one thing | a row for each book's version, told apart by the book's name | missing | one row with its versions (#110) |
| 4.5 Selection interface | one search list for most choices, filters for spells only | partly there | one list everywhere (§11) |
| 4.6 Import preview and impact | a preview for homebrew; for content updates a comparison by hand | partly there | updates are tried first and held (§10) |
| 4.7 Linked descriptions, 4.8 combined features | — | missing, not small | deferred (§5) |
| 4.9 Consolidation | two copies of the ability score handlers, lists that failed on imported content, unused components | to do | §12 |
| 4.10 Attribution | README, headers in the files concerned | partly there | [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) (§7) |
| 4.11 Final verification | — | to do | V1_0_FINAL_VERIFICATION.md |

**Already satisfied before Phase 4, and left alone:** metric units (#24), backups of an install that another Compose file
runs (#25), feature replacement (#38), the trace behind every figure, the import's transaction (a failed import changes
nothing), homebrew preview with ids that stay.

## 2. Phase 4B and external references

What came from the two community forks, what was already there and what was not needed is in the 4B report; commits and
authors are in THIRD_PARTY_NOTICES.md.

Other projects, reviewed by reading their tests and documentation. A disagreement starts an investigation against the rules;
no engine is right by itself. **No code was copied from any of them.**

| Project | Commit | Licence | Result |
|---|---|---|---|
| [Incudo](https://github.com/WCH-Softworks/Incudo) | `802904a8` | MIT | 147 verification files read. Three cases Starfall had no test for: two items that set the same score, heavy armor with a negative Dexterity, armor carried and not worn. Starfall was right; tests added (#75). Its ADR 0042 is the method of the Aurora oracle (§3). |
| [Borealis](https://github.com/TeamBorealis/borealis) | tests `a1291e08`, the rest `96d39161` | MIT or Apache-2.0 | §6. Its property tests over random valid characters are the method of the generated characters. A test: a spell picked as "always prepared" is, though it stands on another class's list (#109). |
| [Heroquill](https://github.com/Mystikal91/heroquill) | `12ae435` | MIT | Its format for conditional effects was input for Phase 2's reading of item text. |
| [DaybreakBuilder](https://github.com/SpikeTheDragon40k/DaybreakBuilder) | `10a29c48` | MIT | Every engine case is covered by Starfall's tests. No change. |
| [Soul Forge](https://github.com/hrozno2/SoulForge) | `3ccf8b7` | MIT | Its checklist of Aurora's format matches what Starfall reads. No change. |
| [Aurora Lights](https://github.com/Idle-Handz/Aurora-Lights) | `3e4f4bb` | MIT, source reconstructed from Aurora's assemblies | Behaviour only; nothing taken. No change. |
| [Aurora XML Helper](https://github.com/Xellarant/AuroraXMLHelper) | `831e643b` | MIT | An editor for Aurora files. No change. |
| [Aurora Borealis](https://github.com/LukasSchwei/aurora-borealis) | `1f79eeb6` | none stated | Read for gaps. No change. |
| [Tome & Table](https://github.com/devdolmen/dnd-companion1) | `9dda168d` | none stated | Its permissions compared with Starfall's access tests. No gap. |
| [5etools](https://github.com/5etools-mirror-3/5etools-src) | v2.42.0 | MIT | Its program is the judge of the Compendium and of the 5etools import (§4). |

THIRD_PARTY_NOTICES.md says which project gave a method and which was only read.

## 3. The regression gate (4.1)

**Public half, in CI on every pull request.** Eleven invented characters whose figures were worked out by hand, each with its
arithmetic: built through the API on a real SQL Server, then checked on the server and in the web app's calculations, sheet
and traces. They cover ability scores, armor class, saves, skills and expertise, proficiency, weapon attacks, spell attacks and
DCs, slots of one and of two casting classes in both editions, feats, equipment and attunement, item bonuses, speeds, hit
points and feature replacement. A twelfth comes from an invented book: a content update that brings a class, a subclass, a
species, a feat and items Starfall has never seen, next to a character that must not change (#112). Mystic Arcanum,
resistances, conditions, unarmed strikes, resources and prerequisites have tests of their own. The suites that need a SQL
Server fail when it is missing.

**Private half, on the owner's server** (`starlights-regression-gate.sh`), because it needs the installed books and real
characters:

| Step | Fails on |
|---|---|
| a fresh copy of the live database, the candidate's API and web app on it | anything that does not start (exit 2, "could not run", never a pass) |
| every content index imported again, every character worked out again | one character that cannot be |
| every character's figures, live against candidate | any difference, unless that character is named in an accept file with the reason written down |
| the Aurora oracle: the answers Aurora wrote into the players' own files | a check that passed and no longer does, or is gone |
| up to 20 characters built from a seed: other classes each week | an error, a modifier or proficiency bonus that is not the rule's, a level up and down again or an export and import that changes a figure |

**Does it find faults?** The speed correction undone: found, with the one character concerned named. Every spell save DC one too
high: found by the oracle, five checks. The comparison passed that build, because its snapshot had no spell DCs; the
oracle is there for exactly that.

**What it cannot say.** The oracle is thin: of the 14 character files the group still has, 6 belong to a character of today, with 38 checks. Two checks differ from Aurora on both sides; both are content that moved
on since the files were saved. One gap stood until the last day: the generated characters were built before their ability
scores had arrived, so all of them had 10 everywhere. They wait now.

**Changed results are never accepted by themselves.** The accept file of this release and the reason for each kind of change
are in V1_0_FINAL_VERIFICATION.md.

## 4. Mechanical verification

| Suite | On the final code |
|---|---|
| Server, unit: Characters / Elements (with the installed content) | 519 / 523 passed |
| Server, integration, on a real SQL Server | 251 passed |
| Web | 702 passed; 5 more need a complete 5etools checkout, and pass with one |
| Planted faults: one at a time, does a test notice? | 86: 27 in the 5etools import, 51 in prerequisites and picks, 5 in what waits for background work, 3 in the undo of a fight. Each is noticed now; where one was not at first, the test was completed |
| Magic items | every catalogue item's own bonus against its text (Phase 1); the words recogniser agrees with Aurora's authors in 292 of 293 effects, and finds 284 of 702: a missed effect stays visible as text |
| Private gate, every index, all generated characters | passed on the final code: every character worked out again, every change explained (§15); the Aurora oracle's 38 checks lose nothing; 20 of 20 generated characters built, 0 failed |

**The 5etools side, checked against 5etools itself (2026-12-23).** Until the last audit nobody had compared Starfall's reading
of 5etools' data with what 5etools makes of it. Its own program drew every entry it can draw, and the words were compared:

- **The Compendium**: 19,019 entries, 472 book chapters and 778 adventure chapters. Three pages crashed, six showed "NaN", 392
  entries showed parts of the data's code, and of 45,984 different references 1,395 showed the wrong words. After the
  correction: no crash, no code, and 48 references that differ from 5etools' plain text and agree with its page.
- **What the import makes for the builder** from the same data: 529 entries, of which 327 have a text to compare word by word. The
  whole catalogue was compared before and after the correction: 15,238 elements, none lost, 29 new, 173 changed, and with the
  prerequisites (§9) 58 more. Each kind of change is named in its commit.

## 5. Deferred, with reasons

| Mission | Why |
|---|---|
| 4.7 Descriptions linked to the elements they name | It changes how the builder and the sheet draw every description. The brief allows the deferral when it needs that. The Compendium's entries are linked already |
| 4.8 A feature and its upgrades under one heading | It changes the sheet's engine and its page breaks for presentation only |
| Merging the copies of the interface components in `packages/ui` and the app | generated components, customised in the app; every page would change for no gain |
| One base class for the two modules' event services | each is bound to its own database context; it would touch both event pipelines |

## 6. Borealis: what was examined

At [TeamBorealis/borealis](https://github.com/TeamBorealis/borealis) `96d39161`. Rust and Tauri with a TypeScript interface; the
TypeScript is bound to its engine's own types, so ideas were taken, and written anew.

| Files | What Borealis does | Starfall |
|---|---|---|
| `tools/regression-gate/gate.py`, `outcome.rs`, `docs/regression-gate.md` | a ratchet per check; a check that disappears is a regression; new failures fail; a suite without its input is shown as skipped and keeps its baseline; accepting is a command of its own; private results stay outside the repository | the same rules in the gate of §3, which compares with the live site instead of a stored baseline |
| `crates/borealis-import-5etools/src/report.rs` | per kind of content: total, converted, partial, skipped; reason codes taken from the text of the messages | `ImportEntryCounts` counts the same way (the idea is Borealis's); Starfall's codes are typed where the finding is made, so a reworded message cannot change a code |
| `…/convert/prereq.rs`, `prereq_index.rs` and their tests | the same reading of "or" and "and"; what it cannot check gets "(not checked)" and counts as met; spell filters become the spells they mean | the brief forbids the second. Unknown is an answer of its own, for the DM (§9). "A Warlock cantrip that deals damage" becomes the spells too |
| `ui/src/lib/versions.ts`, `VersionMenu.tsx` and tests | one row for each name, the character's edition first; "always use this copy" | #110, by name, kind, class and rules; it remembers the books one chose from. Gear and a weapon of one name stay apart |
| `PickerFilterBar.tsx`, `PickerRow.tsx`, `usePickerRows.ts`, `PrereqMark.tsx` | search, edition (when there are two), sources, count, clear; a mark "prerequisites not met" | §11 |
| `ImportPreviewDialog.tsx` | counts by kind, unresolved references and who uses them, content that is missing, the characters who would lose a choice, a 30-day bin | not a dialog: an update runs on a copy first and is held (§10). An import never deletes, so nobody loses a choice |

## 7. Code reused, licences

No file of Borealis, or of the projects in §2, was copied or adapted. From the two community forks four commits were taken with
their authors' names and two adapted. 5etools' program told how its data is meant to be read; `lore-ingest/copy.ts` and `items.ts` say so
in their headers. The licences of what ships are listed in THIRD_PARTY_NOTICES.md.

**Not settled, and known:** the sheet templates' artwork and logos, and the pictures that came with Project Starlights. The MIT
licence says nothing about them. The owner decided on 2026-12-17 to leave them as they are; the README says so and how a
group uses its own pictures.

## 8. Content diagnostics (4.2)

The Content page has a **Content health** section, closed by default and for the admin only. It sorts magic items, feats,
features and traits into structured, recognised, partial, manual and conflict, and lists the exceptions with book and reason.
The import's report has a code for each finding. The brief's examples and Starfall's codes:

| Brief | Starfall |
|---|---|
| `ENGINE_UNKNOWN_PREREQUISITE`, `ENGINE_UNSUPPORTED_CONDITION` | `requirement-unsupported`; `rule-unsupported` for a rule that cannot be applied as written |
| `DATA_MISSING_REFERENCE` | `grant-unresolved`, `class-feature-missing`, `subclass-class-missing`, `append-target-missing`, `index-entry-missing` |
| `DATA_DUPLICATE_EFFECT`, `SOURCE_VERSION_CONFLICT` | `duplicate-id` (which file's copy is used, and which not), `mechanic-conflict` |
| `DATA_UNKNOWN_PROGRESSION` | `rule-unsupported` (a level that is not a number) |
| `MANUAL_DM_ADJUDICATION` | "manual" in Content health; "Ask your DM" at a choice |
| Description only | `text-only` |
| Left out on purpose | `entries-skipped`, with one of eight reasons |

On the installed content: 1,703 entries have rules or a text that asks for them: 597 structured, 10 recognised, 20 partial, 1,076 manual, no
conflict; 6,122 more have none. "Imported" is not "correct": the report counts what came through, Content health says
what is automatic, and both pages say that they are not the same.

## 9. Character eligibility (4.3)

The server judges every pick, the same way for the list and for the pick itself, so a request past the page gets the same
answer. Four answers: met, not met, **Starfall cannot tell**, and allowed by the DM, with the date
([how it works](../content-compatibility.md#what-an-entry-asks-for-prerequisites)). Nothing a character has is taken away.

The last audit found that the first version (#90) was not enough. These were wrong until #113:

| Found | Effect |
|---|---|
| What Starfall cannot check counted as met | feats of a campaign, or with a condition only in words, were offered to everybody |
| "3rd level" of a class's option counted the character's level | a Monk 3 / Fighter 8 got disciplines of the 11th level |
| Another class asked only for its own scores | the rules ask for those of the classes one has, too |
| An exception looked like an illegal pick for ever | now it says that the DM allowed it, and when |
| "No other Dragonmark feat" counted the pick that is about to be given back | one could not be changed for another |
| Words beyond the expression were ignored | "hex spell or a warlock feature that curses", "a Warlock cantrip that deals damage" |
| Aurora's switches for optional rules | firearms and Bladesinging were unavailable, where the DM should be asked |
| 5etools' lists read as "all of" where they mean "one of" | wrong refusals |

Kinds of prerequisite that are checked: character and class level, class, subclass, species and lineage, background, scores, feats
and feats of a kind, features, invocations, fighting styles, being a spellcaster, single spells and Warlock cantrips by what
they do, proficiencies, earlier picks, "not together with", repeatable picks, "and" and "or" in any depth. Books that are
switched off are not offered, playtest is off by default, and the edition comes with the book.

**For the DM on purpose:** campaigns, renown, deeds, optional rules, and any kind of condition the data starts to use later.

## 10. Import safety (4.6)

- **On the owner's server** the nightly job tries an update on a copy, works every character out again and compares. No
  difference: it goes live. A difference, or a character that cannot be worked out: it is held, the Content page shows what would
  change for whom, and the owner promotes it. 19 checks in a sandbox, including a failed copy, an unreadable snapshot and a
  live import that fails after a good trial.
- **On a community install** the Content page's update names afterwards what changed for whom, before and after, and every
  character that could not be worked out (#107). It does not hold: that would need a second database. The page says to make a
  backup first, and the kit's `backup.sh` makes one and checks it.
- **An import is one transaction and never deletes.** What upstream renames stays beside its successor. The content that worked
  before stays in the backup and, on the owner's server, in the clone's history.
- Tried for the release: the version before, on the migrated database with the newly imported books, gives the same 31 characters, also after
  it has worked them out itself; then the new version again, the same.

## 11. Interface (4.4, 4.5)

One list for every choice, the item picker and the spells: search, rules and book filters that appear when there is
something to filter, counts, what the character cannot take behind "Show all", with the reason, versions behind one row, the
chosen option marked, "Clear". The list is a combobox with a grid, so a keyboard and a screen reader can use it. The text
one was reading and the place in the list stay when the character is worked out again. No request was added: the server sends
a choice's options once, as before.

The final audit's other findings (controls that did nothing on a phone, missing names, contrast, the error page, tabs left
open during an update) are in the Phase 3 report, §9.

## 12. Consolidation (4.9)

| Change | Why it is the same | |
|---|---|---|
| One handler for ability scores created and changed, in place of two copies of 80 lines | the same reads and writes; all tests; the gate | #89 |
| Six content lists that answered 500 on an install with imported content | a test per list | #92 |
| One service recalculates characters, for the content page and for the admin's request, in place of two that differed | tests on SQL Server; the gate | #107 |
| Which rules a book follows is decided once, on the server. The web app, the trace, the export summary and spellcasting had each looked for "2024" in its name | tests per book; the gate | #110 |
| Background work that changed nothing is left out: 59 passes over a character for one pick became 5 to 7 | every reference character is worked out again after it settled, and nothing changes | #108 |
| What the character meets is judged in one place for the list, the pick, the marks and multiclassing | tests through the API; planted faults (§4) | #113 |
| Upstream's trial pages are no part of the published app | they have no link | #113 |

Size in lines that are not empty, v0.11.1 to v1.0.0:

| | v0.11.1 | v1.0.0 |
|---|---|---|
| Server | 32,527 (636 files) | 39,839 (671) |
| Web app | 55,331 (444) | 64,735 (499) |
| Tests, server | 17,925 (206) | 25,800 (245) |
| Tests, web app | 2,656 (30) | 6,280 (66) |
| Generated (migrations, API types) | 24,946 (111) | 26,077 (121) |

There is more code, because Phases 1 to 4 brought functions. The aim was one place for each rule, not a number; no test was removed
to make it smaller.

## 13. The maintenance skill

`.claude/skills/starfall-maintenance` leads from a report ("the monk's AC is wrong") to the files and tests that own it, and says
which tests are enough, how to ship, and what not to look into again. It was written in #100 and follows the code of v1.0.0.

**Tried on 2026-12-24 in six new Claude Code sessions** with no earlier conversation, a smaller model, this repository and reading
tools only. Four got a report whose answer was known (a weight counted twice, a mark after the DM agreed, `rule-unsupported` in
an import report, a monk with a shield), one an invented one (a condition that ends at the wrong turn after an undo), one the order
to put a merged correction live. Each loaded the skill by itself, came to the right files and tests in 5 to 13 steps, and said what
needs the owner's approval; the last one named the backup, the lock and the look for players, and wanted to ask before
touching the server. The invented fault turned out to be a real one, corrected in #114.

What the trial does not show: nothing was changed or run in those sessions, and no other tool than Claude Code was tried. Every path
the skill names exists, and every command in it was run once.

## 14. Dependencies

Within their major versions: .NET packages 10.0.9 to 10.0.16, OpenTelemetry 1.16 to 1.17, DOMPurify, React Router, Zod, Vite and
es-toolkit; Aspire 13.4.6 to 13.6.5 (the development host, never in an image). Four packages that others bring in are held at a
version without a known hole; `Directory.Packages.props` says which and why. No dependency, service, language or database was
added.

## 15. Before and after, for the characters

All 31 characters of the owner's server gain a size, which carrying capacity needs. Two carry as one size larger (Powerful Build),
two lose a Stealth disadvantage (mithral armor), one gains advantage on initiative (a shield's own rule). Nothing else changed in
what the server works out, and nothing is gone. On the 31 printed sheets and in the 31 battle views the consequences show, and one
weight that had been counted twice. V1_0_FINAL_VERIFICATION.md, §5, has the table.

## 16. Security and recovery

- Access: the matrix of the Phase 3 report, with its tests over HTTP. The Content-Security-Policy and the other headers are the
  same on the copy and on the live site.
- Advisories: none in the server's packages. Four medium ones in two build tools of the web app, which only read files of this
  repository; upstream has no version for them yet.
- **The publish check had never been able to refuse.** It looks for private data before a push, and a shell setting made its answer
  always "fine". It was written anew, tried on planted secrets, and run over every version of every file (about 28,900 objects) and the 20
  PDFs in the history: no password or key, no player's name, no character file, backup or book data, no font that may not be
  passed on.
- Passwords no longer stand on command lines (Phase 3 report, §6).
- Recovery: the off-site backup restored in 19 seconds with every character (2026-12-23). The community kit's update from v0.11.1,
  backup, verify, restore and rollback: every count as before (V1_0_FINAL_VERIFICATION.md, §7).

## 17. Remaining limits

| | |
|---|---|
| Manual on purpose | conditions on a bonus, choices at the table, effects that last a while, a species' spells without an ability, everything Content health lists as manual |
| Supported, not tested in full | combinations of three or more classes; homebrew that uses rare parts of Aurora's format; a long evening with many players on a slow computer |
| Not verified | Windows; physical phones and tablets; Safari itself (its engine passes) |
| Open, small | an optional background feature is given beside the background's own; 38 older findings of the web app's linter, which CI does not run |
| Upstream | two parts of a DM screen that the 5etools release lacks; 26 grants of the Aurora files that name nothing |

This report does not say that every combination of rules is right. It says what was checked, and how a wrong one shows itself.

## 18. Readiness

**Ready for v1.0.0.** The release criteria of the programme:

| Criterion | |
|---|---|
| Phases 1 to 4 complete, or exceptions documented | complete. Deferred with reasons: missions 4.7 and 4.8 and two mergers of code (§5). Not verified: Windows, physical devices |
| Playtest books verified | the nine documents: UA report, and once more on the final code |
| No open critical defect in data integrity or security | none known, and none of high severity |
| No unintended change to a character | every difference is explained (§15) |
| Eligibility enforced for what Starfall can check | by the server, with four answers (§9) |
| What is not automatic is said | Content health (§8) |
| Characters and campaigns as they were | compared on a copy: before, after, and back on the old version |
| Content updates can be taken back | tried on a copy first and held when a character would change (§10); a backup before each |
| Restoring shown, going back documented and tried | [maintenance.md](../maintenance.md); V1_0_FINAL_VERIFICATION.md, §5 and §7 |
| Licences | code: THIRD_PARTY_NOTICES.md. The rights to some artwork and logos are not established; the owner decided on 2026-12-17 to keep them, and the README says so |
| All mandatory suites passed | §4 |
| The owner's approval | 2026-12-22: release once the audit passes and everything it finds is fixed. Both are so |
