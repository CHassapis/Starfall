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
| "+N bonus to ability checks", "… to ability checks and saving throws" | every skill, `initiative`, the saves |
| "+N bonus to Intelligence checks" | that ability's skills (and `initiative` for Dexterity) |
| "+N bonus to initiative" / "to your passive Perception" | `initiative` / `perception:passive` |
| "your hit point maximum increases by 10", "… by 1 for each level" | `hp` |
| "your Strength score is 21" | `strength:score:set` (never lowers a higher score) |
| "your Strength score increases by 2" (a stated maximum above 20 stays manual) | `strength` |
| "you have resistance (immunity, vulnerability) to fire damage" | the damage condition |
| "your walking speed increases by 10 feet", "a flying speed equal to your walking speed" | speeds |
| "you have darkvision (blindsight, tremorsense, truesight) out to 60 feet" | the sense and its range |
| "you can speak Draconic", "you know Abyssal and Infernal" | the languages |
| "you have proficiency in Arcana", "… in Wisdom saving throws", "… with thieves' tools (longswords, heavy armor)" | the proficiencies |

"You gain", "you have", "increases" and "is increased" are read alike, in the 2014 and the 2024 books' wording.

**Precision first.** Nothing is added when the sentence's subject is not the owner, when it is negated or
hypothetical, when it depends on a condition other than wearing or holding the item (against undead, for 1 minute,
as long as, checks made to climb…), after the text describes an activation, when the text gives the same effect
several values (an item that grows: "increases to +2"), or for items of chance and consumables. Those stay manual.
Homebrew is never changed.

**Measured** (2026-12-23, all Aurora and pull-request magic items, without Starfall's hand-written corrections):

- **Precision** against the rules Aurora's authors wrote for the same items: 292 of 293 effects agree (99.7 %). The one that
  differs is an item whose own text and rule disagree. `TextMechanicsTests.RealContent_AgreesWithAurorasOwnRules` fails
  when a second one appears.
- **Recall**: 284 of the 702 rules those items have (40.5 %). The rest is what precision leaves out on purpose (conditions,
  choices, items that grow, bonuses for one class's spells) and unusual wording. Those keep Aurora's rule; only an item
  that has *no* rule for something it states can gain one.
- **What it adds**: a rule to 24 entries, each read and right: languages for the five dragon masks, Demon Armor and Efreeti
  Chain; fire or cold resistance for Staff of Fire, Staff of Frost, Frost Brand, Mistral Mantle and Ring of Fire Elemental
  Command; +N to spell attacks for Radiance, Staff of the Ivory Claw and Staff of the Woodlands; saving throws for Luck Blade
  and an Ioun Stone; checks for Ring of Candor, Eyes of Deceit and an Ioun Stone; Shield of the Cavalier's +2 AC; Stone of
  Creation's tool proficiency. No conflicts. `TextMechanicsTests.RealContent_CountsAndConflicts` lists them again wherever the
  content is installed.

### Where each kind of mechanic is handled

The recogniser is one of four places. What is not in its table is not missing: most of it is structured data already.

| Mechanic | Where |
|---|---|
| AC, saves, checks, skills, initiative, passive Perception, hit points, speeds, senses, spell attack and DC, weapon and armor +N | Aurora's rules; 5etools' fields for what Aurora lacks; else the text of a magic item |
| Unarmed strikes, expertise, bonuses for one class's spells, burrowing, scores that may pass 20, amounts taken from an ability modifier | Aurora's rules only |
| Proficiencies, languages, damage resistance, immunity and vulnerability | as the first row |
| Immunity to a condition (poisoned, charmed…) | text: Aurora's format has no rule for it, in any of its files |
| Extra damage dice, another damage type, attacking with another ability, weapon mastery | the weapon and attack facts (`ItemClassifier`, `lib/rules/items.ts`) and the attacks a player adds |
| Granted, always prepared and free spells, and the rest that brings them back | Aurora's grants (`SpellcastingFacts.cs`); the feature's own text (`lib/rules/free-casts.ts`) |
| Charges and the spells an item casts | the item's own text and tables, in both books' layouts (`lib/rules/item-spells.ts`) |
| Uses per rest, by proficiency bonus, ability modifier or level; pools and dice | the feature's usage line and Aurora's statistics (`parseUsage` and what follows it in `lib/rules/battle.ts`) |

## What Aurora lacks, from 5etools

Species, backgrounds, feats, spells, class options, classes and subclasses, gods and magic items that 5etools has and
Aurora lacks are written in Aurora's own format (`Services/FiveETools/`) and imported like any other content.

- **Choices** offer every alternative the data gives: a feat or any of its kind, a size, a resistance, a skill list. A
  species' lineages are a choice, each with rules of its own. What gives a spell without saying which ability it is cast
  with stays without one, as in Aurora's own 2024 lineages: the text says "Intelligence, Wisdom, or Charisma".
- **References in the text** show the words 5etools' own pages show for them. `tag-cases.json` lists the cases; the
  importer and the Compendium are both tested against it.
- **Copies.** What 5etools writes as another entry with edits gets those edits the way 5etools applies them.
- **Magic items** get what 5etools records as data: type, category, rarity, attunement (with "by a wizard" kept; not when
  one may leave it out), charges, cursed, weight, price, the weapon, armor or shield they are made from, a weapon's or
  armor's +N, bonuses to AC, saving throws, spell attacks and DCs, ability scores set or raised, damage resistances,
  immunities and vulnerabilities (not those that last a while or belong to one of several forms), speeds. A weapon's own
  damage, range and weight count over those of the plain one it is made from, and one made from none has figures of its
  own. Their text then goes through the recogniser like Aurora's.
- **What the data records and no rule here can say** is reported (`rule-unsupported`), and stays in the text.

**Left out**, counted by reason on the import report (`entries-skipped`; the figures are those of 2026-12-23):

| Reason | What | Entries |
|---|---|---|
| `aurora-has-it` | Aurora has it, also under another word order or spelling ("+1 Moon Sickle" is its "Moon Sickle, +1") | 2,671 |
| `reprinted` | a later book has it again; that printing is used | 1,410 |
| `not-a-magic-item` | mundane gear, treasure, vehicles | 473 |
| `unearthed-arcana` | Unearthed Arcana and Plane Shift | 114 |
| `copied-entry` | another entry with edits; the original is used (a 2014 subclass that 5etools puts under the 2024 class, a species' variant). Not magic items: those are made | 42 |
| `generic-variant` | "Gambler's Blade": a magic version of any weapon. The Compendium has it; make the one you want as homebrew | 23 |
| `not-for-players` | sidekicks, species for the DM's people | 18 |
| `reskin` | a class under another name (World of Warcraft's Mage is the Wizard); its class is used | 13 |

When Aurora later adds something 5etools gave, Aurora's version is used for new choices; a character keeps what it has.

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
A rule Starfall cannot apply as it is written (a kind it does not know, a level that is not a number) is left out and
reported too (`rule-unsupported`), never applied some other way; the rest of the element works.

## A book Starfall has never seen

`reference-characters/new-book` is an invented book in Aurora's format, with its own 5etools copy. One test
(`ReferenceCharacterTests.NewBook.cs`, on a real SQL Server) imports it as an update, next to a character that already
exists, with no code written for it:

- a weapon whose +2 is only in its words, bracers with a rule and its condition, a belt that sets a score, a cloak whose
  words depend on something, an item whose words and rule disagree, one with a mechanic nobody can read, an item only
  5etools has, a species, a feat, a class with a growing resource, and a subclass with always-prepared spells;
- every figure of the character that uses them was worked out by hand first; what cannot be automated has to show up as
  manual or conflict, never as a made-up number;
- the update keeps the existing character exactly as it was, doubles nothing, takes a corrected printing in the place of the
  old one, changes nothing when repeated, and loses nothing when a file arrives broken.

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

## What an entry asks for (prerequisites)

Aurora's files give a prerequisite twice: as an expression and as words ("Prerequisite: Strength 13, Planescape Campaign").
Starfall reads both, and the server gives each option of a choice one of four answers. The builder shows them, and the
server refuses a pick by the same judgement, whoever asks:

| Answer | In the builder |
|---|---|
| The character meets it | offered |
| The character does not | left out; **Show all options** lists it, with what it needs |
| Starfall cannot tell | listed and marked **Ask your DM**, with what is asked; the player takes it only after saying the DM agreed |
| The DM agreed to one of the last two | taken, with a note of it and its date on the character |

- **What Starfall cannot check is never taken as met.** A campaign, renown, a deed in the story, "a warlock feature that
  curses", a kind of condition 5etools starts to use tomorrow: the DM decides. Where the content can answer, it does: "a
  Warlock cantrip that deals damage" is worked out from the spells that are installed, "any non-good alignment" from the
  alignments.
- **Words alone.** Home-made content often gives no expression. Ability scores and levels written the way the books write
  them ("Strength 13", "Level 4+, Strength or Dexterity 13+", "4th level") are then checked, and the DM is asked the rest; the
  whole of it where a comma may mean "or" ("Strength 13, Dexterity 13 or a shield").
- **Aurora's optional rules** (the Dungeon Master's Guide's firearms, Bladesinging for someone who is neither elf nor half-elf) are switches in
  the Aurora app. Which of them a table uses is the DM's to say, so here they are such a question.
- **Levels.** In an option of a class ("3rd level" of an invocation) it is the level in that class; in a feat it is the
  character's level.
- **A choice's current pick counts for nothing** when its alternatives are judged: it is given back first, with everything
  it brought (one Dragonmark feat can be changed for another; a score it raised does not qualify for its successor).
- **Another class** asks for the ability scores of the new class and of the classes the character has, as both Player's
  Handbooks say.
- **What a character already has is never taken away.** A pick whose prerequisites are not met any more, or that came with an
  Aurora file, is marked under the choice; the player can note that the DM agreed. A rule inside an entry with a condition
  Starfall cannot check does not apply; something granted that asks for one stays.

The import lists what is left to the DM as a note and an id that is not installed as a warning (`requirement-unsupported`).
`RequirementTerms` says which terms Starfall can check and reads plain words; `Services/BuiltIn/RequirementWords.cs`
completes the expressions from words that need the installed content.

## Limits

- Only the wording above is recognised, and only on magic items. Feats, features and species traits keep Aurora's
  rules and are reported, never changed.
- A book is one book however a file spells it: every element gets the name its book's own `Source` element has
  ("Van Richten's Guide to/To Ravenloft"). A name that belongs to no such element stays as it is.
- A held update's content files are already on disk; only the live database is held. A manual import of that index
  applies them.
- A class under another name (`reskin`) is left out and its class is used. Two of World of Warcraft's thirteen, the Death
  Knight and the Demon Hunter, change a few features and have a subclass of their own: those are not translated.
- A species from another book with the name of one Aurora has is left out: Aurora's is used.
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

Ten magic items were generated although Aurora has them in the same book as ordinary equipment (a "Barking Box"), and 39
because Aurora writes their name in another order or spelling ("+1 Moon Sickle"). They are no longer made;
copies in a database that already has them stay, for the same reasons, and are kept up to date.

**Entries upstream renames or drops** stay too: an import adds and updates, it never deletes. When upstream gives an entry
another id, the database has the old one beside its successor. Measured on a real install on 2026-12-23: about 40 features,
feats and items of books that were still being written when they were first imported. No character uses any of them. A
database made today does not have them.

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
