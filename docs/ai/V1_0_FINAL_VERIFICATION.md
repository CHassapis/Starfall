# v1.0.0: the final verification

What was checked on the code that became v1.0.0, how, and with what result; and what was not. The phases' own results are in the
reports of [Phase 2](PHASE_2_COMPLETION_REPORT.md), [Phase 3](PHASE_3_COMPLETION_REPORT.md) and
[Phase 4](PHASE_4_COMPLETION_REPORT.md); this document does not repeat them.

Everything that writes was done on copies: a restored copy of the owner's database, throwaway SQL Servers, and two
disposable installs of the community kit. The live site was only read until the release was put on it (§9), with one
exception: when the pages of the characters were compared, opening the battle view there stored hit point maximum, armor class and
passive perception for the DM's fight board, as every opening of that page does. The scripts that read pages cannot write any more.

## 1. The version

| | |
|---|---|
| Code | `8682d0f2` (#114), tree `c019b98c`. What was merged after it changes documents only |
| Before | release v0.11.1 (`79610c31`); on the owner's server `01b12f59` (#108) |
| Database | one migration: an empty column for the date on which the DM allowed a pick |
| Books | Aurora Legacy with its open pull requests, 5etools v2.42.0, nine playtest documents, the group's homebrew |
| Order | all fixes merged, the gate on that code, documents only after that, one deploy, live checks, then the tag |

## 2. Test suites

On the final code, with the installed Aurora and 5etools content where a suite can use it:

| Suite | Result |
|---|---|
| Server, unit: Elements | 523 passed |
| Server, unit: Characters | 519 passed |
| Server, integration, on a real SQL Server | 251 passed |
| Web app | 702 passed; 5 need a complete 5etools checkout, are skipped without one, and pass with one |
| Installer (contract tests) | 40 passed |
| Installer (Docker) | 4 passed: clean start, images whose files the servers can read, repeated setup, recovery with a stopped API |
| Type check, server build | no error, no warning |
| Lint | 38 older findings, none new |
| CI on the last pull request with code | passed (#114): both builds, the web tests, all server tests on a real SQL Server |

**Do the tests notice a fault?** 86 were planted, one at a time: 27 in the 5etools import, 51 in prerequisites and picks, 5 in what
waits for background work, 3 in the undo of a fight. Some stayed unnoticed at first; the tests were completed until each one was found.

## 3. What the programme asked to be checked

| Asked for | How | Result |
|---|---|---|
| Content import | the whole catalogue before and after the last fixes, element by element | 15,238 → 15,267 elements, none gone, 29 new, every kind of change explained |
| Magic items | each item's own bonus against its text (Phase 1); what the 5etools import reads against 5etools' own figures | faults corrected (§8); what stays by hand is listed in Content health |
| Prerequisites | tests over HTTP; every pick of every real character on the copy; the way from "Ask your DM" to a dated exception in the browser | no real character has a pick that is not legal or that the DM must decide |
| Class and subclass progression, spellcasting, multiclassing | reference characters with hand-worked figures; characters built from a seed (§5); a Wizard 3 / Cleric 2 on the pages | right slots (4 / 3 / 2), a spell page for each class, hit dice of both; without the scores the server refuses the second class |
| Playtest books (UA) | the nine documents in the browser, and the five subclasses whose rules were corrected for this release | listed under Unearthed Arcana, off for a new character; the corrected rules are on the play sheet, resistances and immunities also in the simulator |
| Homebrew | an item created, given to a character, then changed in the file and imported again | the figures follow (+6 to hit, then +7), the inventory stays |
| Portability | a character exported and imported again, a campaign as a zip file, an Aurora file | the same figures, inventory, slots and damage |
| Campaigns and fights | §4, and the tests of #77 to #94 | — |
| Two writers at once | tests on SQL Server; in the browser, deletions and "Discard" at ten moments between 0 and 0.7 seconds after a pick | no lost or doubled change, no error |
| Access | the matrix of the Phase 3 report, over HTTP | — |
| Backup and restore | §7 | — |
| Browsers | §6 | — |
| Printed sheet | a PDF of all 31 characters, 308 pages | no error, nothing the PDF tools object to; name, armor class and hit points in the text of each |
| Content update, going back | §5 and §7 | — |

## 4. The life of a character

Run in the real web app on the copy, and again on a self-hosted install. Every figure was worked out by hand first.

1. Created with a class, a species and a background, then raised to level 5.
2. A feat without its prerequisites is refused by the server, also past the page.
3. Scores with background and feat 14 / 14 / 18, 43 hit points, nothing left to choose.
4. Chain mail and shield: armor class 18; with a ring, 18 before and 19 after attunement. A +1 mace: +6 to hit, 1d6 + 3.
5. Spell save DC 15, two spells prepared, a 3rd-level slot spent, concentration on the spell.
6. A use of Channel Divinity counted.
7. Joined to a campaign.
8. A fight: the DM's hit arrives, the player is asked for the save (DC 12, half of 24), the failed save ends the concentration, the turn
   passes, the player's page says so.
9. The mace's file changes to +2: +7 to hit, 1d6 + 4 after the import.
10. All characters are worked out again: armor class, hit points, the fight, slots and inventory stay.
11. Exported, imported as a new character: the same figures, inventory, slots and damage. The campaign exported as a zip file.

**All 34 checks pass on both.**

## 5. The characters that exist

**The gate** (every index imported again, every character worked out again, live against candidate): **passed** on the final code.
15,232 elements were made again; all 31 characters were worked out, none failed, none is missing. The Aurora oracle's 38 checks lose
nothing. 20 of 20 characters built from a seed, over 31 classes, 0 failed.

**Every difference is an addition.** The gate asks for a written reason for each character that changes; these are the reasons:

| Characters | What is new | Why |
|---|---|---|
| 31 of 31 | a size | the books' species state it; Starfall takes it over now, because carrying capacity needs it (#99) |
| 2 | carries as one size larger | the species' own trait, Powerful Build (#99) |
| 2 | worn armor without a Stealth disadvantage | mithral armor (#99, #111) |
| 1 | advantage on initiative | a shield's own rule (#99, #111) |

No figure changed, and nothing is gone. The same comparison of every field of all 31 printed sheets and of everything the battle view
works from shows the consequences and nothing else: the Stealth line on two sheets, what two can carry and drag, and the weight
of one staff, which had been counted twice.

**The same figure in every place.** For all 31 characters, the builder, the play sheet, the printed sheet, the battle view and the DM's
fight board were read in the browser and compared: scores, modifiers, saves, 18 skills, armor class, hit points, initiative, speed,
proficiency, passive perception, spell attack and save DC, attacks with their damage, resistances. 3,137 comparisons, no difference.

**Back and forward again.** The version before was started on the migrated database with the newly imported books: the same 31
characters to the last figure, also after it had worked them out itself; one was created, raised, equipped, exported and deleted
with it. Then the new version again: the same.

## 6. Browsers, devices, accessibility

- Chromium, Firefox and WebKit (Safari's engine): all 46 pages at 1440 and 390 pixels, and the main interactions. No error, nothing
  empty, no sideways scrolling.
- A slow server (seven seconds for a level): the page says that it is working, and shows the new choices by itself.
- axe on the 46 pages and on 82 opened states at both sizes, and the contrast of every text in the three themes: two findings stay
  on purpose (Phase 3 report, §9).
- The Compendium: 19,019 entries and 1,250 chapters drawn without an error or a piece of raw data; 200 pages looked at in the browser.
- The repository's own browser checks (`tools/frontend`): 18 of 18 pass, 15 on the final code as it is built for the server, and the
  three that write on a fresh install (§7).

## 7. Installing, updating, going back, restoring

| Check | Result |
|---|---|
| A fresh install of the kit, with books | done in 2 min 6 s with a warm build cache. On it: the life of a character (§4), a portrait and a homebrew file stored and removed, 30 page views without an error, and the three browser checks of the repository that write |
| An install of v0.11.1 with books, characters, a campaign and homebrew, updated with `maintenance/update.sh` | it announces the database change; 2 min 18 s; nothing lost |
| `verify.sh --deep`, `rollback.sh --after-restore`, `restore.sh` | all pass; 20, 39 and 46 seconds; every count as before |
| The books' update with the group's homebrew and the Compendium | passes; two faults found here were corrected (§8) |
| The owner's off-site backup, restored on a separate server (2026-12-23) | 19 seconds, 31 characters, 620 campaign entries |
| The nightly content update, in a sandbox | 19 checks |

## 8. What the last audit found

40 faults, all corrected before the release in [#113](https://github.com/CHassapis/Starfall/pull/113) and
[#114](https://github.com/CHassapis/Starfall/pull/114). The serious ones:

- What Starfall cannot check about a pick counted as met; options of a class asked for the character's level; another class did not ask
  for the scores of the classes one has.
- 1,395 references in the Compendium showed the wrong words, and some entries of the 5etools import lacked choices, figures,
  resistances or subclass spells.
- Deleting a character while the server was working on it failed, and discarding changes could mix figures.
- An install updated with the kit's script since October could not read some of its own files, and could not build the Compendium
  again.

The others were small: a figure shown for a moment before everything was loaded, a line missing on the play sheet, a condition
that lasted too long after an undo, controls without a name, checks and commands that no longer fitted. The pull requests list them.

The publish check, which looks for private data before a push, had never been able to refuse one. It was written anew and run over
the whole history: nothing private.

## 9. On the live site

This document is part of the tagged version, so it was written before that version went live. The steps of the deploy were rehearsed
with everything above: a verified backup, the images of the version before kept, the migration, both apps, every book, every
character worked out again, and the same comparison with the state before. **What the live site showed afterwards stands in the
[GitHub release](https://github.com/CHassapis/Starfall/releases/tag/v1.0.0).** The tag was set only after that.

## 10. What this says, and what it does not

**Verified**: what the sections above name.

**Supported, not tested in full**: three or more classes on one character; homebrew that uses rare parts of Aurora's format; a long
evening with many players on a slow computer.

**By hand, on purpose**: what depends on the situation or lasts a while, choices at the table, a species' spells without an ability, and
everything that Content health lists as manual ([content-compatibility.md](../content-compatibility.md)).

**Deferred**: descriptions linked to the elements they name, a feature and its upgrades under one heading, and two mergers of code
(Phase 4 report, §5).

**Open, small**: a background's optional feature is given beside the background's own; what a book renames stays beside its new name;
four advisories of medium severity in tools that only build the web app; 38 older findings of the web app's linter, which CI does not
run.

**Not verified**: Windows; phones and tablets in the hand; Safari itself.

This does not say that every combination of rules is right. It says what was checked, and Content health says where Starfall leaves a
rule to the table.
