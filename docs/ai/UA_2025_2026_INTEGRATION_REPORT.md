# Unearthed Arcana 2025–2026 integration report

Tracker rows UA-1, UA-2 and UA-3 in [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md). Public version: option names and
statuses only. The playtest documents, their conversion and the generator are private to the owner's server
(outside git, in the server's backed-up configuration) and are never published.

## 1. Sources

Nine Wizards of the Coast Unearthed Arcana documents were supplied, and every page was read, including tables,
stat blocks and design notes:

| Document | Contents |
|---|---|
| UA 2025: Subclasses Update | Path of the Spiritual Guardian, Path of the Storm Herald, Cavalier, Warrior of Intoxication, Oathbreaker (2024 revisions of 2014 subclasses) |
| UA 2025: Apocalyptic Subclasses | Circle of Preservation, Gladiator, Defiled Sorcery, Sorcerer-King Patron |
| UA 2026: Mystic Subclasses | Warrior of the Mystic Arts, Oath of the Spellguard, Magic Stealer, Vestige Patron |
| UA 2026: Villainous Options | Pestilence Domain, Circle of the Titan, Hell Knight, Demonic Sorcery; Path of the Death Knight (6 feats), Path of the Lich (5 feats) |
| UA 2026: Villainous Options 2 | Path of Lament, Warrior of Venom, Primordial Patron; 2 Eldritch Invocations |
| UA 2026: Villainous Options Update | revised Circle of the Titan, Hell Knight, Demonic Sorcery; 4 Origin feats, 4 Epic Boons |
| UA 2026: Underdark Options | Path of Unlight, House Agent, Imaskarcanist; Path of Ceremorphosis (5 feats); Mind Blast |
| UA 2026: Underdark Options 2 | Freedom Domain, Circle of Spores, Faerzress Sorcery; 5 species |
| UA 2026: Underdark Options 3 | Path of Irradiance, revised Freedom Domain, Circle of Spores, Imaskarcanist |

Quirks in the documents are kept, not "fixed". Underdark Options 3's design notes say Level 17 for two features
whose headings say Level 14 (the headings are used). Two save DCs in Villainous Options 2 are not stated. Some
footers carry the wrong year. One wording typo is kept as printed.

## 2. Revisions (verified from the documents)

Each revision is a separate book with its own element ids. Characters are never moved between revisions. A
character built on an earlier one keeps it, and the later one is offered beside it.

| Option | Chain |
|---|---|
| Circle of the Titan, Hell Knight, Demonic Sorcery | Villainous Options → Villainous Options Update |
| Path of Unlight → Path of Irradiance | Underdark Options → Underdark Options 3 (renamed) |
| Imaskarcanist | Underdark Options → Underdark Options 3 |
| Freedom Domain | Underdark Options 2 → Underdark Options 3 |
| Circle of Spores | Tasha's (2014) → Underdark Options 2 → Underdark Options 3 |
| Spiritual Guardian, Storm Herald, Cavalier, Warrior of Intoxication, Oathbreaker | Xanathar's / DMG (2014) → Subclasses Update |

Published successors are separate official books already installed. They are a different relationship from a
later playtest revision, and they are left alone:
- Path of the Spiritual Guardian → *World of Warcraft* (2026);
- Warrior of Intoxication → *World of Warcraft*, as Warrior of Mystic Brews;
- Warrior of the Mystic Arts and Vestige Patron → *Arcana Unleashed* (2026).

## 3. Upstream availability

- **Aurora Legacy** (merged content and open pull requests): none of the nine documents.
- **Installed Aurora pull requests:** only the published successors (Arcana Unleashed).
- **Installed 5etools data:** none of the nine; it has the published successors. Starfall's 5etools layer leaves
  Unearthed Arcana out by design.
- **5etools Unearthed Arcana repository:** all nine exist as 5etools JSON. They were used only as a structured text
  carrier: every passage was checked phrase by phrase against the documents, and every rule was written by hand
  from the documents.

## 4. How the content reaches players

- Private Aurora XML: one file per document, staged outside the live folder, tested on the test copy, then placed
  in the server's homebrew folder and imported (`import homebrew --update` + reprocess).
- Each document has its own Aurora Source element with `playtest=true`. With the Sources change below, the books
  are filed under **Unearthed Arcana** ("Playtest material, not final rules"), are off for new characters, and
  are switched off for every existing character when they are imported. A player opts in per character in Sources.
- **2024 rules:** the content is built on the 2024 classes and spells. Book names end in "(2024 rules)" so Starfall's
  edition check (book name containing "2024") treats their casters as 2024.
- Two earlier private conversions (Defiled Sorcery; the Path of the Lich feats) are replaced in place with the
  same element ids and choice rules, so the one character using them keeps its choices. Defiled Sorcery now grants
  the 2024 versions of its spells instead of the 2014 ones.

## 5. Engine support used and found

| Mechanic | Support |
|---|---|
| Subclass third-caster (Warrior of the Mystic Arts) | Existing Aurora pattern (Eldritch Knight / Arcane Trickster): slots, prepared spells, multiclass one-third. Verified on the test copy. |
| Always-prepared subclass spells; a chosen domain's list (Vestige Patron); element choice (Primordial Patron) | Existing grants and selections |
| Feat chains ("two Path feats") | Existing requirements: the path's initiate feat and any other path feat |
| Pools (Death Points, Psionic Energy Dice, Focus, Sorcery Points) and casts paid from them | Existing usage lines and Phase 1's pool casts |
| Uses scaling with a statistic (modifiers, Proficiency Bonus, Rage Damage dice in text) | Existing Aurora statistics |
| Companion stat block (Vestige) | Aurora Companion elements: AC, HP, speeds and proficiency computed; on the sheet and in the Battle Action Simulator since #102 |
| Transformation stat blocks (Titan forms, Vermin Form, Faerzress Form, Sorrow Form) | Manual: the stat blocks are in the feature text; no alternate-form mechanism exists (Wild Shape forms aren't modelled either). |
| Creature type changes | Descriptive (not modelled) |
| Reactions, auras, conditional riders | Manual (text with usage lines) |

Found while testing (not part of this content):
- **Caster edition for post-2024 official books:** a caster counted as 2024 only if its book's name contained "2024".
  Fixed in #103; since #110 the server decides once which rules a book follows.
- **Arcana Unleashed's Vestige companion** carries a "remove 2 from proficiency" statistic that Starfall applies
  literally, so its proficiency bonus is 2 too low. The playtest version here does not copy it.

## 6. Per-option status

Status words follow the development plan:
- **Structured rules:** applied by the engine.
- **Partial:** some parts structured, the rest shown as text with tracked uses.
- **Manual:** text only.
- **Superseded:** an earlier playtest revision, kept for characters built on it.

Every option is off by default and labelled as playtest.

| Document | Option | Kind | Status | Notes |
|---|---|---|---|---|
| Unearthed Arcana 2025: Apocalyptic Subclasses | Circle of Preservation | Subclass (Druid) | Partial | 4/6 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2025: Apocalyptic Subclasses | Gladiator | Subclass (Fighter) | Partial | 3/6 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2025: Apocalyptic Subclasses | Defiled Sorcery | Subclass (Sorcerer) | Partial | 2/5 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2025: Apocalyptic Subclasses | Sorcerer-King Patron | Subclass (Warlock) | Partial | 4/5 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2025: Subclasses Update | Path of the Spiritual Guardian | Subclass (Barbarian) | Partial | 2/4 features with rules or tracked uses; the rest as text; published successor: World of Warcraft (2026) (separate) |
| Unearthed Arcana 2025: Subclasses Update | Path of the Storm Herald | Subclass (Barbarian) | Manual | 0/4 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2025: Subclasses Update | Cavalier | Subclass (Fighter) | Partial | 2/7 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2025: Subclasses Update | Warrior of Intoxication | Subclass (Monk) | Partial | 2/6 features with rules or tracked uses; the rest as text; published successor: World of Warcraft (2026), as Warrior of Mystic Brews (separate) |
| Unearthed Arcana 2025: Subclasses Update | Oathbreaker | Subclass (Paladin) | Partial | 5/6 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2026: Mystic Subclasses | Warrior of the Mystic Arts | Subclass (Monk) | Partial | 1/5 features with rules or tracked uses; the rest as text; published successor: Arcana Unleashed (2026) (separate) |
| Unearthed Arcana 2026: Mystic Subclasses | Oath of the Spellguard | Subclass (Paladin) | Partial | 3/6 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2026: Mystic Subclasses | Magic Stealer | Subclass (Rogue) | Partial | 2/6 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2026: Mystic Subclasses | Vestige Patron | Subclass (Warlock) | Partial | 4/5 features with rules or tracked uses; the rest as text; published successor: Arcana Unleashed (2026) (separate) |
| Unearthed Arcana 2026: Mystic Subclasses | Celestial Vestige Companion | Companion | Structured rules | AC, HP, speeds, proficiency computed |
| Unearthed Arcana 2026: Mystic Subclasses | Fiend Vestige Companion | Companion | Structured rules | AC, HP, speeds, proficiency computed |
| Unearthed Arcana 2026: Mystic Subclasses | Undead Vestige Companion | Companion | Structured rules | AC, HP, speeds, proficiency computed |
| Unearthed Arcana 2026: Underdark Options 2 | Freedom Domain | Subclass (Cleric) | Superseded (Partial) | 5/5 features with rules or tracked uses; the rest as text; revised in Underdark Options 3 |
| Unearthed Arcana 2026: Underdark Options 2 | Circle of Spores | Subclass (Druid) | Superseded (Partial) | 3/6 features with rules or tracked uses; the rest as text; revised in Underdark Options 3 |
| Unearthed Arcana 2026: Underdark Options 2 | Faerzress Sorcery | Subclass (Sorcerer) | Partial | 6/8 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2026: Underdark Options 2 | Deep Imaskari | Species | Partial | size, speed, languages, darkvision; 2/4 traits with rules or tracked uses |
| Unearthed Arcana 2026: Underdark Options 2 | Drider | Species | Partial | size, speed, languages, darkvision; 2/5 traits with rules or tracked uses |
| Unearthed Arcana 2026: Underdark Options 2 | Illithidkin | Species | Partial | size, speed, languages, darkvision; 2/4 traits with rules or tracked uses |
| Unearthed Arcana 2026: Underdark Options 2 | Kuo-Toa | Species | Partial | size, speed, languages, darkvision; 2/3 traits with rules or tracked uses |
| Unearthed Arcana 2026: Underdark Options 2 | Myconid | Species | Partial | size, speed, languages, darkvision; 1/4 traits with rules or tracked uses |
| Unearthed Arcana 2026: Underdark Options 3 | Path of Irradiance | Subclass (Barbarian) | Partial | 1/4 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2026: Underdark Options 3 | Freedom Domain | Subclass (Cleric) | Partial | 5/5 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2026: Underdark Options 3 | Circle of Spores | Subclass (Druid) | Partial | 3/6 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2026: Underdark Options 3 | Imaskarcanist | Subclass (Wizard) | Partial | 4/5 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2026: Underdark Options | Path of Unlight | Subclass (Barbarian) | Superseded (Partial) | 3/5 features with rules or tracked uses; the rest as text; revised in Underdark Options 3 (Path of Irradiance) |
| Unearthed Arcana 2026: Underdark Options | House Agent | Subclass (Rogue) | Partial | 2/6 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2026: Underdark Options | Imaskarcanist | Subclass (Wizard) | Superseded (Partial) | 2/5 features with rules or tracked uses; the rest as text; revised in Underdark Options 3 |
| Unearthed Arcana 2026: Underdark Options | Mind Blast | Spell | Structured rules | spell element (level, school, casting, components) |
| Unearthed Arcana 2026: Underdark Options | Tadpole Host | Feat (Path of Ceremorphosis Feat) | Partial | prerequisites, ability score increase, spells, uses structured; other benefits as text |
| Unearthed Arcana 2026: Underdark Options | Illithid Thrallmaker | Feat (Path of Ceremorphosis Feat) | Partial | prerequisites, ability score increase, spells, uses structured; other benefits as text |
| Unearthed Arcana 2026: Underdark Options | Tadpole's Safeguard | Feat (Path of Ceremorphosis Feat) | Partial | prerequisites, ability score increase, spells, uses structured; other benefits as text |
| Unearthed Arcana 2026: Underdark Options | Ulitharid's Might | Feat (Path of Ceremorphosis Feat) | Partial | prerequisites, ability score increase structured; other benefits as text |
| Unearthed Arcana 2026: Underdark Options | Full Ceremorphosis | Feat (Path of Ceremorphosis Feat) | Partial | prerequisites, ability score increase, spells, uses structured; other benefits as text |
| Unearthed Arcana 2026: Villainous Options 2 | Path of Lament | Subclass (Barbarian) | Partial | 3/5 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2026: Villainous Options 2 | Warrior of Venom | Subclass (Monk) | Partial | 5/6 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2026: Villainous Options 2 | Primordial Patron | Subclass (Warlock) | Partial | 3/5 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2026: Villainous Options 2 | Elemental Overflow (Acid) | Eldritch Invocation | Manual | choice with prerequisites; effect as text |
| Unearthed Arcana 2026: Villainous Options 2 | Elemental Overflow (Cold) | Eldritch Invocation | Manual | choice with prerequisites; effect as text |
| Unearthed Arcana 2026: Villainous Options 2 | Elemental Overflow (Fire) | Eldritch Invocation | Manual | choice with prerequisites; effect as text |
| Unearthed Arcana 2026: Villainous Options 2 | Elemental Overflow (Lightning) | Eldritch Invocation | Manual | choice with prerequisites; effect as text |
| Unearthed Arcana 2026: Villainous Options 2 | Elemental Overflow (Thunder) | Eldritch Invocation | Manual | choice with prerequisites; effect as text |
| Unearthed Arcana 2026: Villainous Options 2 | Elemental Transmutation (Acid) | Eldritch Invocation | Manual | choice with prerequisites; effect as text |
| Unearthed Arcana 2026: Villainous Options 2 | Elemental Transmutation (Cold) | Eldritch Invocation | Manual | choice with prerequisites; effect as text |
| Unearthed Arcana 2026: Villainous Options 2 | Elemental Transmutation (Fire) | Eldritch Invocation | Manual | choice with prerequisites; effect as text |
| Unearthed Arcana 2026: Villainous Options 2 | Elemental Transmutation (Lightning) | Eldritch Invocation | Manual | choice with prerequisites; effect as text |
| Unearthed Arcana 2026: Villainous Options 2 | Elemental Transmutation (Thunder) | Eldritch Invocation | Manual | choice with prerequisites; effect as text |
| Unearthed Arcana 2026: Villainous Options Update | Circle of the Titan | Subclass (Druid) | Partial | 2/5 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2026: Villainous Options Update | Hell Knight | Subclass (Fighter) | Partial | 3/8 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2026: Villainous Options Update | Demonic Sorcery | Subclass (Sorcerer) | Partial | 3/5 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2026: Villainous Options Update | Atoner's Grace | Feat (Origin) | Manual | benefits as text |
| Unearthed Arcana 2026: Villainous Options Update | Raised by Cultists | Feat (Origin) | Manual | benefits as text |
| Unearthed Arcana 2026: Villainous Options Update | Trapper | Feat (Origin) | Manual | benefits as text |
| Unearthed Arcana 2026: Villainous Options Update | Underhanded | Feat (Origin) | Manual | benefits as text |
| Unearthed Arcana 2026: Villainous Options Update | Boon of the Bandit King | Feat (Epic Boon) | Partial | prerequisites, ability score increase, uses structured; other benefits as text |
| Unearthed Arcana 2026: Villainous Options Update | Boon of the Cleansed Heart | Feat (Epic Boon) | Partial | prerequisites, ability score increase, resistances/immunities structured; other benefits as text |
| Unearthed Arcana 2026: Villainous Options Update | Boon of the Hunter's Eye | Feat (Epic Boon) | Partial | prerequisites, ability score increase structured; other benefits as text |
| Unearthed Arcana 2026: Villainous Options Update | Boon of Unwavering Devotion | Feat (Epic Boon) | Partial | prerequisites, ability score increase structured; other benefits as text |
| Unearthed Arcana 2026: Villainous Options | Pestilence Domain | Subclass (Cleric) | Partial | 5/5 features with rules or tracked uses; the rest as text |
| Unearthed Arcana 2026: Villainous Options | Circle of the Titan | Subclass (Druid) | Superseded (Partial) | 2/5 features with rules or tracked uses; the rest as text; revised in Villainous Options Update |
| Unearthed Arcana 2026: Villainous Options | Hell Knight | Subclass (Fighter) | Superseded (Partial) | 2/9 features with rules or tracked uses; the rest as text; revised in Villainous Options Update |
| Unearthed Arcana 2026: Villainous Options | Demonic Sorcery | Subclass (Sorcerer) | Superseded (Partial) | 3/5 features with rules or tracked uses; the rest as text; revised in Villainous Options Update |
| Unearthed Arcana 2026: Villainous Options | Death Knight Initiate | Feat (Path of the Death Knight Feat) | Partial | prerequisites, ability score increase, spells, uses structured; other benefits as text |
| Unearthed Arcana 2026: Villainous Options | Dread Authority | Feat (Path of the Death Knight Feat) | Partial | prerequisites, ability score increase, spells, uses structured; other benefits as text |
| Unearthed Arcana 2026: Villainous Options | Harbinger of Doom | Feat (Path of the Death Knight Feat) | Partial | prerequisites, ability score increase, spells, uses structured; other benefits as text |
| Unearthed Arcana 2026: Villainous Options | Deathly Presence | Feat (Path of the Death Knight Feat) | Partial | prerequisites, ability score increase, spells, uses structured; other benefits as text |
| Unearthed Arcana 2026: Villainous Options | Unholy Steed | Feat (Path of the Death Knight Feat) | Partial | prerequisites, ability score increase, spells, uses structured; other benefits as text |
| Unearthed Arcana 2026: Villainous Options | Death Knight Ascension | Feat (Path of the Death Knight Feat) | Partial | prerequisites, ability score increase, resistances/immunities, uses structured; other benefits as text |
| Unearthed Arcana 2026: Villainous Options | Lich Initiate | Feat (Path of the Lich Feat) | Partial | prerequisites, ability score increase structured; other benefits as text |
| Unearthed Arcana 2026: Villainous Options | Arcane Restoration | Feat (Path of the Lich Feat) | Partial | prerequisites, ability score increase, uses structured; other benefits as text |
| Unearthed Arcana 2026: Villainous Options | Transfer Life | Feat (Path of the Lich Feat) | Partial | prerequisites, ability score increase structured; other benefits as text |
| Unearthed Arcana 2026: Villainous Options | Undead Grasp | Feat (Path of the Lich Feat) | Partial | prerequisites, ability score increase structured; other benefits as text |
| Unearthed Arcana 2026: Villainous Options | Lich Ascension | Feat (Path of the Lich Feat) | Partial | prerequisites, ability score increase, resistances/immunities, uses structured; other benefits as text |

## 7. Verification (test copy: a fresh copy of the live database, never live)

- **Import:** 331 elements from the nine documents, with 32 earlier private elements replaced in place. Every
  granted or chosen id exists (checked at build time), and every text passage matches the documents phrase by
  phrase (each passage ≥ 90 % of 5-word phrases; the rest is layout).
- **Existing characters:** all 31 reprocess without failure, and the snapshot comparison with live finds **no
  difference for any character**. The nine books were switched off for every existing character except where
  the character already uses content from them.
- **Subclasses:** one test character per subclass (all 33 entries, at levels where their spells and features
  apply). Every build has no open choices, the right always-prepared spells, 2024 casters and correct use counts
  (modifier, minimum 1). Warrior of the Mystic Arts: one-third-caster slots at levels 7 and 19 (4/2 and 4/3/3/1).
  Vestige companion: AC 13 + Charisma, HP 4 + 4 × Warlock level, and Proficiency Bonus equal to the warlock's.
- **Feat chains:**
  - Death Knight Initiate is open to a level-4 Weapon Mastery class but not to a wizard.
  - Lich Initiate is open to a level-4 caster but not to a fighter.
  - Lich Ascension opens at level 12 only after the Initiate and one more Path feat.
  - Epic Boons are open from level 19.
- **Species:** size, speed (climb and swim) and darkvision are as printed for all five.

The Sources list, the sheet and the Battle Action Simulator were looked at in a browser on 2026-12-22 and 23.

## 8. Limitations

- Transformation forms, reactions, auras and conditional riders are manual (text with tracked uses), by design.
- An option marked "Partial" is not automated in full: the table in section 6 says how much of it is.
- "Expertise instead" clauses (when a proficiency is already held) and "or a language instead" alternatives are
  left to the player in the builder's extras.

## 9. Pull requests and deployment

| Piece | Where |
|---|---|
| Playtest books filed under Unearthed Arcana wherever their files live (Sources) | #85, merged and deployed 2026-12-22 (de9173f4) |
| This report and the tracker rows | #88 |
| The nine private content files and the generator | the server only (outside git), in its backed-up configuration |
| New playtest/homebrew books start off for existing characters (admin import) | the server's private scripts |

**Live, 2026-12-22.**
- **Deploy:** the API was deployed with the guarded routine (verified backup, rollback images). Character
  snapshots were identical, the public door answered 401 and the API log had no errors.
- **Content import:** a second verified backup was taken first. The nine files replaced the two earlier ones in
  the homebrew folder: 331 elements imported and 32 replaced in place. All 31 characters reprocessed without
  failure, and snapshots before and after were identical.
- **Sources:** the nine books are listed under Unearthed Arcana and are off for every character. The one exception
  is the character on the earlier conversion: the two books it uses stay on, and its choices are intact.

**Follow-ups closed, 2026-12-22** (live 511d0d5d):
- **#103:** a caster under a 2024 class counts as 2024 whatever its subclass's book (Arcana Unleashed, Heroes of
  Faerûn, these playtest books).
- **#101:** reprocess retires grants and choices the content no longer has, instead of stopping. The character on
  the earlier Defiled Sorcery conversion now has the 2024 versions of its subclass spells.
- **#102:** the sheet has a Companions section and the Battle Action Simulator offers "From your build", for Aurora
  companions (this Vestige, Arcana Unleashed's, the 2024 Beast Master's beast and others). Checked in a browser at
  desktop and mobile sizes.

**Read again for v1.0.0 (2026-12-23).** The rules of every feature were compared with its words once more. Five rules were
missing and are in now: Toxin Refiner's immunity to poison damage (Warrior of Venom), Blight Weaver's resistances to necrotic
and poison damage (Pestilence Domain), Infernal from Diabolical Gift in both versions of the Hell Knight, with the choice of a
skill in the later one, and Summon Fiend always prepared from Abyssal Conduit (Demonic Sorcery, Villainous Options Update). They
were checked on a copy of the live database, in the browser. The nine books stand in the Sources list, all off for a new
character. The two sets of defences are on the play sheet and in the Battle Action Simulator, Summon Fiend on the play sheet.
Infernal is there for both Hell Knights; the later one offers the three skills, and the chosen one counts. They went live with v1.0.0.

Still open: Arcana Unleashed's own Vestige companion data lowers its proficiency bonus by 2 (upstream content).
