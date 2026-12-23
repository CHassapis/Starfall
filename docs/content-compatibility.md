# Content compatibility

How Starfall turns Aurora Legacy, its open pull requests, 5etools and homebrew into rules, what it does with new
content automatically, and what stays by hand. For administrators and maintainers.

## Which definition counts (precedence)

1. **Homebrew** (the owner's own content: deliberate, never changed by Starfall).
2. **Starfall corrections**: built-in appends and rule corrections for upstream mistakes
   (`Services/BuiltIn/BuiltInContent.cs`), applied only while upstream still lacks the fix.
3. **Aurora rules**: Aurora Legacy and its configured pull requests (the newest pull request wins over the merged
   content for the same id).
4. **5etools structured data**: what Aurora lacks, translated (`Services/FiveETools/`); Aurora's copy wins by name.
5. **Recognised text**: always-on effects a magic item states only in words (below).
6. **Manual**: everything else is shown as text and played by hand.

A lower level never adds a second copy of something a higher level already gives (no double bonuses), and a
recognised effect is only ever added where no rule of the element covers that statistic.

## Recognised text (magic items)

The importer (`Services/Mechanics/TextMechanics.cs`) reads familiar wording in magic item texts and adds the rule the
content's way, marked `starfall="recognised"`:

| Wording | Rule |
|---|---|
| "+N bonus to attack and damage rolls made with this weapon" | the weapon's enhancement |
| "+N bonus to AC" | `ac:misc` |
| "+N bonus to saving throws" / "to Wisdom saving throws" | `<ability>:save:misc` |
| "+N bonus to spell attack rolls" / "spell save DC" | `spellcasting:attack` / `spellcasting:dc` |
| "+N bonus to Charisma (Deception) checks" | `<skill>:misc` |
| "+N bonus to initiative" | `initiative` |
| "your Strength score is 21" | `strength:score:set` |
| "you have resistance (immunity) to fire damage" | the damage condition |
| "your walking speed increases by 10 feet", "a flying speed equal to your walking speed" | speeds |
| "you have darkvision out to 60 feet" | darkvision |

**Precision first.** Nothing is added when the sentence's subject is not the owner, when it is negated or
hypothetical, when it depends on a condition other than wearing or holding the item (against undead, for 1 minute,
as long as, checks made to climb…), after the text describes an activation, when the text gives the same effect
several values (an item that grows: "increases to +2"), or for items of chance and consumables. Those stay manual.
Homebrew is never changed.

**Measured** (2026-12-22, all Aurora and pull-request magic items, on a copy of the live database): 9 items get an
effect added, all reviewed as correct: Luck Blade (both editions) +1 to saving throws, Staff of the Ivory Claw +1 and
Staff of the Woodlands +2 to spell attacks, Ring of Fire Elemental Command fire resistance, Ruidium Armor, Shield and
Weapon and Ring of Red Fury a swimming speed equal to the walking speed. 0 conflicts. Without Starfall's hand-written
corrections, the recogniser also finds 10 of the 13 always-on text-only bonuses the #45 audit found by hand (the other
3 are worded unusually); those keep their hand-written correction, which comes first. The real-content test
`TextMechanicsTests.RealContent_CountsAndConflicts` repeats the measurement where the content is installed.

## 5etools magic items

Magic items 5etools has and Aurora lacks are translated with what 5etools records as data: type, category, rarity,
attunement (with "by a wizard" kept), charges, cursed, weight, the weapon, armor or shield they are made from, a
weapon's or armor's +N, AC / saving throw / spell attack / spell DC bonuses, ability scores set or raised, damage
resistances, immunities and vulnerabilities, speeds. Their text then goes through the recogniser like Aurora's.
Left out (and counted on the import report): mundane gear, treasure, vehicles, Unearthed Arcana, entries a later book
reprints, and anything Aurora has by name. When Aurora later adds an item 5etools gave, Aurora's version is used for
new choices; a character keeps the item it has.

## Content health (Content page)

The Content page's **Content health** section (admin only, `GET /api/admin/content-health`) classifies magic items,
feats, class and subclass features and species traits:

- **Structured**: rules cover what the text states.
- **Recognised**: a rule was added from the text.
- **Partial**: some effects automatic, others by hand.
- **Manual**: conditional, chance or unsupported: played by hand (and every non-item whose text states an always-on
  effect, since only magic items get recognised rules).
- **Conflict**: the text and the rules give different values; nothing is added. The section opens when there is one.

The import report lists each recognised effect (`mechanic-recognised`) and each conflict (`mechanic-conflict`).

## Content updates on the homelab: try first, hold when characters would change

The homelab's nightly job (`~/homelab/scripts/starlights-nightly.sh`) no longer imports new rules content straight
into the live database. It imports it into a fresh test copy of live first, re-runs every character and compares
them with live:

- **No figure changes**: imported into live and characters re-run, as before.
- **Figures would change**: the update is **held**. Live keeps its content; the Content page shows what is held and
  each character's changed figure; a notice is sent. When the changes are right (an upstream correction), apply them
  with `~/homelab/scripts/starlights-nightly.sh --promote`. A held update is tried again every night until it is clean
  or promoted. `STARLIGHTS_NIGHTLY_STAGE=0` imports at once, as before.

Community-kit installs have no second copy to try on: the Content page's own update imports straight away, when the
administrator starts it. It notes every character first, and afterwards the page lists

- **what changed for whom**: figures, features and spells gained or lost, or replaced by another version of the same name;
- **characters it could not update**: they stay as they were, the others go on.

The update makes **no backup of its own**: run `deploy/maintenance/backup.sh` first (the page says so); that backup is the
way back (`deploy/maintenance/restore.sh`).

## What content refers to

A grant or a requirement names another element by its id. Some of these ids are defined nowhere in the content:

- **The Aurora app's own marks**: a creature's size, "counts as one size larger" and "doubled" for the carrying capacity,
  armor without a Stealth disadvantage (mithral), advantage on initiative. Starfall has them as elements too
  (`BuiltInContent.MarksDocument`). A grant of one attaches, a requirement that asks for one can hold (Squat Nimbleness
  is for Small species), and the sheet uses them: the carrying capacity, the armor's Stealth line, "with advantage" beside
  Initiative.
- **"Allow feats"** is a setting of the Aurora app. Starfall always allows feats, so the 2014 Human Variant and an
  Artificer's feats are open to everyone.
- **Ids written wrong** in the content are read as the element they mean: a short list (`BuiltInContent.MisspelledIds`) and
  ids that differ from an element's only in their capitals. This stops by itself once upstream has mended them.
- **Marks Starfall reads elsewhere**: how a class counts for multiclass spell slots, an armor's Stealth disadvantage, ritual
  casting, spellcasting focus groups. Nothing is lost, so nothing is reported.
- **Everything else** is reported (`grant-unresolved`, `requirement-unsupported`). Most of it names a book that is not
  installed. When the missing element arrives later, the next update imports the elements that name it once more, and the
  grant or requirement works from then on.

## Limits

- Only the wording above is recognised, and only on magic items. Feats, features and species traits keep Aurora's
  rules and are reported, never changed.
- A held update's content files are already on disk; only the live database is held. A manual import of that index
  applies them.
- 5etools copies of other entries (`_copy` that the loader cannot resolve) are left out, not guessed.
- An optional background feature (the Origin Feat option of a 2014 background) is given next to the background's own
  feature, which it should replace. Applying that would take a feature, and what was chosen for it, from characters that
  have both; for now players leave the replaced one unused. The import reports these options (`grant-unresolved`).

## Generated copies Aurora has since caught up with

The 5etools import fills gaps: once Aurora (or one of its pull requests) has an entry, the entry is no longer generated.
A copy imported earlier stays in the database. Measured on a copy of a real install on 2026-12-22: 4 of 521 stored
copies are superseded (three gods and one spell), and one of the four is in use by a character.

They are **not removed automatically**, on purpose:

- A character that uses one would lose it, and moving the character to Aurora's entry by name is a guess.
- "No longer generated" does not prove "superseded". The same measurement found five published elements that had
  stopped being generated only because a private playtest file used the same name. Automatic removal would have deleted
  them. (Fixed: entries from Unearthed Arcana no longer stand in for published ones.)

The cost of keeping them is a second entry of the same name in a picker, labelled with its book.

## Class and subclass features, feats and species traits

These keep Aurora's rules; effects recognised from their text are **not** applied, and that was checked rather than
assumed. Read sentence by sentence, 26 class and subclass features of the official and pull-request content state an
effect that looks always-on and has no rule. In context, 24 of them only hold in a form, a stance, an armor model or armor worn, a
mutagen or a choice (Bladesong, Wrath of the Sea, the Armorer's Infiltrator), or belong to a companion (the steel
defender's AC). Applying them from text would have been wrong for nearly all.

What the check found missing became reviewed corrections instead (`BuiltInContent`):

- Grants that write the id they grant as `name`, which were left out: resistance to radiant damage (2024 Celestial
  Patron), resistance to psychic damage (2024 Great Old One Patron) and the githyanki's and githzerai's innate spells.
- Superior darkvision of the Shadow Sorcery sorcerer in Ravenloft: The Horrors Within (its Blindsight stays text).
- The 5 feet of Speed of the feat Transmuted Anatomy (Arcana Unleashed).

Features 5etools has and Aurora lacks are translated from their structured fields (proficiencies, choices, spellcasting,
ability scores). In the Content health counts, "manual" for these types includes stated effects without a rule.
