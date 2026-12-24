# Third-party notices and contributions

Starfall is released under the MIT licence ([LICENSE](LICENSE), © 2025 Bas Driessen). It is a fork of
[Project Starlights](https://github.com/swdriessen/starlights) by **Bas Driessen** (@swdriessen), whose application
architecture and Aurora-compatible rules engine it is built on; his copyright and licence notices are kept.

Content, sheet templates, fonts, branding and artwork are covered in the README's
[Licence and attribution](README.md#licence-and-attribution) section. This file records code that came from other
people's repositories, how it was taken, and where it is in Starfall.

## Community contributions

Each entry names the original commit. "Cherry-picked" commits keep their author in Starfall's history (`git
cherry-pick -x`, which also records the source commit); "adapted" commits credit the author with `Co-authored-by`.
Both forks are forks of this repository, so their code is under the same MIT licence.

| Contributor | Source commit | What | How | In Starfall |
|---|---|---|---|---|
| Jeroen Jonker (@AutomaticPotato) | [AutomaticPotato/Starfall `97fc4727`](https://github.com/AutomaticPotato/Starfall/commit/97fc4727) | Backups when another Compose file runs the install's database | taken as is, then extended (the other maintenance scripts refuse that case) | #25 (`97fc4727`, `0cd2b886`) |
| Jeroen Jonker (@AutomaticPotato) | [`e2b1e2d7ca7cc7e36d80836eaa2e21e131105b93`](https://github.com/AutomaticPotato/Starfall/commit/e2b1e2d7ca7cc7e36d80836eaa2e21e131105b93) | Ids on plain-http LAN addresses (no `crypto.randomUUID`) | adapted: a Web Crypto fallback instead of `Math.random`, every id generator routed through it | #65 (`d3c4e0d9`), `lib/id.ts` |
| Jeroen Jonker (@AutomaticPotato) | [`2d23b7518f89cc65ca739317abb3df8ad7962dc9`](https://github.com/AutomaticPotato/Starfall/commit/2d23b7518f89cc65ca739317abb3df8ad7962dc9) | Stat-block-only bestiary printing | cherry-picked | #67 (`a7cabfc3`) |
| Jeroen Jonker (@AutomaticPotato) | [`d1d797162fc1810e9dce5ef11acb19266f3a7370`](https://github.com/AutomaticPotato/Starfall/commit/d1d797162fc1810e9dce5ef11acb19266f3a7370) | Feature replacement (Moon Druid Wild Shape) | its test scenario adapted; the engine change not taken (Starfall's #38 covers it) | #69 (`cf2b1f6a`) |
| Giacomo Macrini (@giacomo-macrini) | [giacomo-macrini/Starfall `e3c271a0b07254297df8fad799d695e1a9f41825`](https://github.com/giacomo-macrini/Starfall/commit/e3c271a0b07254297df8fad799d695e1a9f41825) | Local Windows development (Aspire, an installed SQL Server, real content), CORS before the access checks | cherry-picked, with a build fix and CORS tests after it | #70 (`821f3e59`) |
| Giacomo Macrini (@giacomo-macrini) | [`a49443e782199f156ea26a6fbfe8c1c8d2d5b159`](https://github.com/giacomo-macrini/Starfall/commit/a49443e782199f156ea26a6fbfe8c1c8d2d5b159) | The AppHost starts only the Starfall app | cherry-picked | #70 (`d03802e1`) |

Some of these commits carry the contributors' own co-author trailers (for example a coding assistant they used);
they are kept as written.

## Rules written after another project's code

- **[5etools](https://github.com/5etools-mirror-3/5etools-src)**, MIT licence, © 2017 TheGiddyLimit and contributors
  (reviewed at v2.42.0). Its data is content and credited in the README; this is about its program. How 5etools' data is
  meant to be read is only written down in its code, so Starfall's Compendium and import were written after it: what each
  reference (`{@spell …}`) shows, how an entry that copies another is edited (`lore-ingest/copy.ts`), which plain items a
  magic variant applies to and what it changes (`lore-ingest/items.ts`), and how properties, prices, attunement and
  prerequisites are worded. The code is Starfall's own, in its own structure. 5etools' code also served as the judge:
  the text of every entry was compared with what 5etools makes of the same data.

## Technical references

Projects read or tried while building Starfall, with **no code copied**. They are acknowledged here; inspecting a project
does not make it a contributor. What each review found is in `docs/ai/PHASE_4_COMPLETION_REPORT.md`.

- [Aurora Builder](https://www.aurorabuilder.com) (Windows program): the model for the builder's tabs, choices and sheet, and
  its character files (`.dnd5e`), whose stored figures are the answers Starfall's private regression gate compares with.
- [Borealis](https://github.com/TeamBorealis/borealis) (MIT or Apache-2.0, © 2026 The Borealis authors; it was at
  `alon-mini/borealis`; tests read at `a1291e08`, the rest at `96d39161`). From it come the ideas of sorting an import's
  elements by how much of their mechanics came through (`ImportEntryCounts`), of property tests with random valid
  characters (level up then down, save then load, give the same character) in the generated-character checks, and of one
  row for the versions of a thing from several books.
- [Incudo](https://github.com/WCH-Softworks/Incudo) (MIT, `802904a8`): its verification suite suggested edge cases Starfall's
  tests did not pin down (two items setting the same score, heavy armour with a negative Dexterity, armour carried but not
  worn). Starfall's tests for them were written independently, with expected values from the rules. Its ADR 0042 (an oracle
  against the answers Aurora wrote into character files, where what fails is a difference between two engine versions on the
  same content, not an old difference with Aurora) is the method of the regression gate.
- [Heroquill](https://github.com/Mystikal91/heroquill) (MIT, `12ae435`), [DaybreakBuilder](https://github.com/SpikeTheDragon40k/DaybreakBuilder)
  (MIT, `10a29c48`) and [Soul Forge](https://github.com/hrozno2/SoulForge) (MIT, `3ccf8b7`): their tests, checklists and
  formats were compared with Starfall's.
- [Aurora Lights](https://github.com/Idle-Handz/Aurora-Lights) (MIT, `3e4f4bb`): a behavioural reference only, because its
  source is reconstructed from Aurora's assemblies.
- [Aurora XML Helper](https://github.com/Xellarant/AuroraXMLHelper) (MIT, `831e643b`),
  [Aurora Borealis](https://github.com/LukasSchwei/aurora-borealis) (no licence stated, `1f79eeb6`) and
  [Tome & Table](https://github.com/devdolmen/dnd-companion1) (no licence stated, `9dda168d`): read for gaps; nothing was
  taken from them. Without a licence their code could not have been.

## Third-party packages

Libraries are used under their own licences, as listed in `Directory.Packages.props` (server) and the
`package.json` files under `src/frontend` (web app). The PDF sheet's fonts (Carlito, Source Sans 3, SIL Open Font
License) ship with their licence files in `src/frontend/apps/builder-app/src/assets/sheet/`.

Checked on 2026-12-22 (the web app's production dependency tree, 582 packages, and the server's packages):

- **Web app:** MIT (476), ISC (36), Apache-2.0 (29), BSD-2/3-Clause (20), 0BSD and BlueOak-1.0.0 (4), MIT with Zlib
  or ISC (5); DOMPurify (MPL-2.0 or Apache-2.0); lightningcss (MPL-2.0, used while building the styles, not shipped);
  browser data `caniuse-lite` (CC-BY-4.0) and `argparse` (Python-2.0), both build-time only. The interface fonts
  **Inter** and **Noto Sans** (`@fontsource-variable/*`, SIL Open Font License 1.1) are bundled into the web app; their
  licence travels with the packages.
- **Server:** the .NET and Entity Framework packages are MIT (.NET Foundation); FastEndpoints and the others are MIT
  or Apache-2.0. Moq and Reqnroll (BSD-3-Clause) are used by the tests only and are not in the images.
