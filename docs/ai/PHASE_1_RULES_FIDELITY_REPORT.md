# Phase 1: rules fidelity and mechanical completion

Status: **mission 1 of 7 done, in review (#55)** (2026-12-16). Baseline `aurora-server` 1ed505ee (live).
This file grows into the final report; sections marked *(later)* are filled in as missions finish.

## 1. Starting point

- Repository: `aurora-server` at 1ed505ee, CI green on every merged pull request (#40–#53); the only open pull
  request is #54 (handoff notes). Live API and web run 1ed505ee.
- Read: `docs/ai/CLAUDE_HANDOFF.md`, `DEVELOPMENT_DIRECTIVE.md`, `ARCHITECTURE.md`, the `starlights-dnd-rules` skill,
  the magic item audit and verification notes (#45–#50), the unarmed and weapon-ability work (#40, #52, #53).
- How the investigation was done (no repeat of the item audit):
  - a content-wide scan of every class, subclass, species, feat and background feature's usage line (Aurora
    `<sheet usage>` and per-level `<description usage>`), filled and parsed the way the app does
    (`lib/api/sheet.ts` `fill`, `lib/rules/battle.ts` `parseUsage`): 1,329 usage lines, and 140 features whose text
    describes limited uses but which carry no usage line;
  - a read-only probe of all 31 characters on the test copy (registrations, statistics, filled usage lines,
    spells by origin);
  - code reading of the resource, rest, spellcasting and figure paths named below.

## 2. Gap analysis

### Already correct (verified, no work planned)

| Area | Evidence |
|---|---|
| Class resource counts | The 31 characters' filled usage lines match the rules at their levels: Rage (2/3), Bardic Inspiration (CHA mod, short rest from level 5), Channel Divinity (2024 cleric 2→3 at 6, paladin 2→3 at 11), Lay on Hands (5 × level), Wild Shape 2, Second Wind (2→3 at 4), Action Surge 1, Psionic Energy Dice 4d6, Bladesong, Arcane Recovery (2024), Hexblade's Curse, Uncanny Metabolism, species traits by proficiency bonus (Hill's Tumble, Blessing of the Raven Queen 3/Long Rest: the gap noted on 8 December is gone). |
| Usage parsing | 1,000 of the official usage lines parse to a count (long 756, short 155, turn 86, dawn 1, rage 2); pools (Channel Divinity, Ki/Focus, Sorcery Points, Superiority Dice, Psionic Energy, Wild Shape, Bardic Inspiration…) resolve to their counting feature or to "You have N …" text. The unparsed ones are action words ("Reaction") or Unearthed Arcana. |
| Rests | `lib/rules/battle.ts`: short, long, dawn, per-turn and per-Rage recovery; one-use-back on a short rest (2024 Second Wind, Channel Divinity); hit dice by edition. |
| Player resources | Custom resources with fixed, proficiency, level, class-level and ability maximums, shared pools and costs (`CustomResource`, Stage 3). |
| Spell slots | Multiclass table, half and third casters (`SLOTS_THIRD`), Pact Magic kept apart (`lib/rules/magic.ts`); 2014 Wizard multiclass fix (#14). |
| Feat / species spell ability | `lib/api/sheet.ts` takes the ability chosen for the feat or species, with item spell bonuses (#47). |
| Figure consistency | Builder Equipment tab, play sheet, PDF and Battle view use the same functions (`armorClass`, `attacks`/`attackModes`, `sheetFigures`, `unarmedStrike`); weapon ability override (#53) and unarmed row (#52) flow through all of them. |
| Magic items | #45–#50 (1,920 items); still covered by their tests. |

### Confirmed gaps

| # | Gap | Kind | Who it affects now |
|---|---|---|---|
| G1 | **Free casts of species, feat and background spells.** Leveled spells from a species, feat or background (Drow/Tiefling/Fey/Shadar-kai magic, Magic Initiate, Fey/Shadow Touched, 2024 species) can be cast once per long rest without a slot. The Battle view always spends a slot (`battle-page.tsx` `cast`), so a character with no slot of that level can't cast them without "Cast anyway", and the free use isn't tracked. | Starfall defect | **17 of 31 characters** (e.g. Faerie Fire, Darkness, Misty Step, Hellish Rebuke, Shield, Bless) |
| G2 | **Mystic Arcanum** (warlock 11/13/15/17). Aurora grants the 6th–9th level spells as Warlock spells and one "1/Long Rest" for the whole feature. Starfall has no arcanum handling: the spells look like ordinary known spells, pact slots can't cast them, and there is no per-spell use. Homebrew Pact classes get the same spell picks. | Missing feature | none at warlock level 11 yet (the highest is warlock 5) |
| G3 | **Pools sized from their text recover only on a long rest.** `poolFromText` reads "You have N Focus Points / superiority dice" from the sheet text and calls them long-rest unless that text says "short rest"; Aurora's short sheet texts for Monk's Focus (2024) and Combat Superiority don't. By the rules both come back on a short or long rest. | Starfall defect | the 3 monk characters; any Battle Master |
| G4 | **College of Dance, Bardic Damage** (2024 Dazzling Footwork): unarmed strikes may use DEX and deal Bardic Inspiration die + DEX bludgeoning. Not in `unarmedStrike`; the AC part works. | Starfall gap (documented 8 Dec) | 1 Dance bard (uses a custom attack as a workaround) |
| G5 | **Shadow Arts 2024: Darkness** (spend 1 Focus Point) is not granted by the content; only Minor Illusion and darkvision are. | Upstream content | 1 Shadow monk |
| G6 | **The DM's encounter view uses stale figures.** Max HP, AC and passive Perception in a fight come from `combat` values only the Battle view writes (`battle-page.tsx`). An equipment or level change shows to the DM only after the player opens the Battle view. | Consistency defect | every player in a running fight |
| G7 | **Usage lines that don't resolve.** Official features with a usage the app can't fill or none at all: `{{level:druid}}` (XGE Balm of the Summer Court), 2014 Arcane Recovery (no usage), and features whose count is only in their text (e.g. Cavalier Unwavering Mark, Forge Blessing, Gloom Stalker 2024 Dread Ambusher, Stars Star Map, Genie's Vessel, Archdruid). Each needs checking; real ones get a built-in sheet-usage correction (the append/correction mechanism, no hardcoding). | Upstream content | few current characters (none of the listed features is on a live character except Eldritch Cannon, already counted through its pool) |
| G8 | **Homebrew third-casters** (and arcanum-style picks for homebrew Pact classes, with G2). The workshop offers None/Full/Half/Pact only. | Missing (documented) | no current homebrew class |

### Left to manual adjudication (by design)

Situational item and feature effects (conditional damage, "until the end of your next turn", environmental or
DM-ruled effects), reaction triggers, summoned creatures' full stat blocks, and features with no fixed count.
They stay as text, with custom resources and custom attacks for the table's own tracking.

## 3. Proposed order (one mission and pull request each)

1. **G1 + G2: free casts and Mystic Arcanum** (one mechanism: a per-spell use that comes back on a long rest,
   kept in the combat state next to feature uses; the cast dialog offers "free cast" before slots; arcanum spells
   cast only that way; sheet and play sheet show the uses). Biggest effect on play: 17 characters.
2. **G3: short-rest pools** (Focus/Ki, superiority dice): the recharge from the rules for these pools, not the
   sheet text alone. Small.
3. **G4 + G5: College of Dance and Shadow Arts** (Bardic Damage in the shared `unarmedStrike`; Darkness granted
   through a built-in append).
4. **G6: fresh figures for the DM** (the play sheet and builder saves write the same cached figures, or the fight
   view asks for them).
5. **G7: usage corrections** for the official features found to be wrong, checked one by one against the books.
6. **G8: homebrew third-casters and arcanum** (only if straightforward after 1).
7. **Regression set and final report**: reference characters at thresholds (levels 1, 2, 3, 5, 11, 20 where the
   mechanics change; a warlock 11+, a Battle Master, a Dance bard, a multiclass caster), before/after comparison of
   all live characters on the test copy, and this report completed.

Each mission: reproduce, expected behaviour from the book, smallest fix, tests, copy comparison, pull request for
approval. Nothing is merged or deployed without the owner's go-ahead.

## 4. Corrections completed

| Mission | Gap | Pull request | State |
|---|---|---|---|
| 1 | G1 free casts of species/feat/background spells; G2 Mystic Arcanum; plus a combat-save defect found while testing (two changes in a row lost the first) | #55 | in review |

## 5. Tests

| Mission | Added | Web | Server | Build | Browser (test copy) |
|---|---|---|---|---|---|
| 1 | `free-casts.test.ts` (9) | 466 passed, 5 skipped, 0 failed | no change | passed | 31 characters' Battle views; level 11 warlock arcanum cast + long rest; free concentration cast |

## 6. Character regression comparison

- Mission 1 changes only the web app (no statistics, no stored data): server snapshots unaffected. In the Battle view
  the 17 characters with species/feat/background spells gain a free cast (1/Long Rest; a 2024 Forest Gnome 3); no
  other spell card changed its slot options; 0 page errors.

## 7. Remaining upstream content deficiencies *(later)*
## 8. Outstanding defects *(later)*
## 9. Pull requests

- #55 mission 1 (free casts, Mystic Arcanum, combat save fix).

## 10. Recommendation *(later)*
