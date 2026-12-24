# Mechanical index: who computes what

Paths are from the repository root. `WEB` = `src/frontend/apps/builder-app/src`, `CHR` =
`src/modules/characters/Modules.Characters`, `ELM` = `src/modules/elements/Modules.Elements`. Read the named symbol,
then its test; widen only if those do not explain the report.

## Figures (one character's numbers)

The server works out statistics from rules; the web app turns them into the figures every screen shows. **All
screens share one calculation** (`sheetFigures`): builder, play sheet, printed sheet, Battle view and the DM's view.

| Figure | Owner | Test |
|---|---|---|
| Statistics from rules (stacking, `bonus=` groups, setters) | `CHR/Services/Statistics/StatisticsCalculator.cs`, `StatisticsProcessorContext.cs` | `src/modules/characters/Modules.Characters.Tests/Statistics/` |
| Ability scores, saves, skills, proficiency/expertise | `CHR/Services/Statistics/Processors/`; web `WEB/lib/rules/proficiencies.ts`, `WEB/lib/api/sheet.ts` (`withProficiencies`) | `…Tests/Characters/AbilityScoreTests.cs`, `SavingThrowTests.cs`, `SkillTests.cs` |
| Armor Class | `WEB/lib/rules/items.ts` (`armorClass`), `WEB/lib/sheet-model.ts` (`sheetArmor`) | `WEB/lib/rules/items.test.ts` ("armor class") |
| Weapon attacks, grips, fighting styles, ability override | `WEB/lib/rules/items.ts` (`attacks`, `attackModes`, `weaponLine`) | `items.test.ts` ("attacks", "every way to attack") |
| Unarmed strikes (Martial Arts, Dance, items) | `WEB/lib/rules/unarmed.ts` (`unarmedStrike`, `unarmedBonus`) | `WEB/lib/rules/unarmed.test.ts` |
| HP, initiative, speeds, passive Perception | `WEB/lib/sheet-figures.ts` (`hitPointsFor*`, `initiativeOf`, `speedsOf`, `passivePerceptionOf`) | `WEB/lib/sheet-figures.test.ts` |
| Resistances, immunities | server damage conditions (`ELM/Services/BuiltIn/BuiltInContent.cs` `ConditionsDocument`); web `WEB/lib/rules/defenses.ts` | `WEB/lib/rules/defenses.test.ts` |
| Calculation traces ("Why this value?") | `CHR/Services/Calculation/`, web `WEB/lib/rules/trace.ts` | `…Tests/Statistics/CalculationTraceTests.cs` |

## Registrations (features, choices, replacements)

| Concern | Owner | Test |
|---|---|---|
| Grants, selections, requirements, feature replacement | `CHR/Services/Processing/RegistrationProcessor.cs`, `RequirementsExpression.cs`, `CharacterRequirementValues.cs` | `…Tests/Registrations/` |
| Items' rules attached while active (equipped, attuned) | `CHR/Services/Processing/AttachedRegistrations.cs`, `EquippedState.cs` | `AttachedRegistrationsTests.cs`, `EquippedConditionTests.cs` |
| Reprocess (after content changes) | admin endpoint `reprocess-characters`; `RegistrationProcessor` | `RegistrationProcessorTests.cs` |

## Legality

| Concern | Owner | Test |
|---|---|---|
| Which options a choice offers, whether the character meets one (met, not met, only the DM can tell), refusing it, the DM's exceptions (`dmAgreed`, `Registration.ExceptionAllowedAt`) | `src/modules/characters/Modules.Characters.Endpoints/Generation/Registrations/SelectionOptions.cs`, `PickRequirements.cs`, `RegisterSelectionRuleEndpoint.cs`; whose level counts `CHR/Services/Processing/CharacterRequirementValues.cs`; multiclass `MulticlassEndpoints.cs` | `src/tests/integration/Starlights.Integration.Tests/Tests/Calculation/ReferenceCharacterTests.Legality.cs`, `…Tests/Registrations/RequirementsExpressionTests.cs`, `CharacterRequirementValuesTests.cs` |
| What an entry asks for: terms Starfall can check, words beyond the expression, Aurora's optional rules, 5etools' prerequisites | `src/modules/elements/Modules.Elements.Integration.Abstractions/RequirementTerms.cs`, `ELM/Services/BuiltIn/RequirementWords.cs`, `ELM/Services/AuroraImporter.cs` (`OptionalRules`), `ELM/Services/FiveETools/FiveEToolsContent.Prerequisites.cs` | `RequirementWordsTests.cs`, `FiveEToolsRulesTests.cs`, `AuroraImporterReferenceTests.cs` |
| The builder's marks and the question about the DM | `src/frontend/apps/builder-app/src/pages/characters/builder/dm-exception.tsx`, `WEB/lib/rules/option-filters.ts` (`notMet`, `exceptionFor`) | `dm-exception.test.tsx`, `WEB/lib/rules/option-filters.test.ts` |
| Pickers: filters, sources, "Show all options", rules version of a book | `WEB/lib/rules/option-filters.ts` (`pickerOptions`, `rulesOf`) | `WEB/lib/rules/option-filters.test.ts` |

## Items

| Concern | Owner | Test |
|---|---|---|
| Catalogue, bases, enhancement, attunement, categories | `ELM/Services/Items/ItemCatalog.cs`, `ItemClassifier.cs` | `src/modules/elements/Modules.Elements.Tests/` |
| Inventory rules on the web (active, stacking, ammunition) | `WEB/lib/rules/items.ts` (`isActive`, `resolve`) | `items.test.ts` |
| Corrections to upstream items (text-only bonuses) | `ELM/Services/BuiltIn/BuiltInContent.cs` (`FixesDocument`, `CorrectRules`) | `AuroraImporterAppendTests.cs` |
| Upstream rules written in a way Starfall reads differently (a grant with its id in `name`, "speed" as a value) | `BuiltInContent.cs` (`CorrectRules`) | `AuroraImporterAppendTests.cs` |
| Effects recognised from item text (magic items only; features are deliberately not) | `ELM/Services/Mechanics/TextMechanics.cs` | `TextMechanicsTests.cs` |
| Custom item bonuses | `src/modules/characters/Modules.Characters.Domain/Characters/CharacterInventory.cs` (`CustomItemBonuses`), `WEB/lib/rules/custom-bonuses.ts` | `CustomItemBonusesTests.cs`, `custom-bonuses.test.ts` |
| Item uses, spells from items | `WEB/lib/rules/item-uses.ts`, `item-spells.ts` | their `.test.ts` |

## Spellcasting

| Concern | Owner | Test |
|---|---|---|
| Slots (multiclass table, half/third casters, Pact Magic) | `WEB/lib/rules/magic.ts` (`spellSlots`, `pactSlots`); `CHR/Services/Magic/SpellcastingFacts.cs` | `magic.test.ts`, `SpellcastingFactsTests.cs` |
| Free casts (species/feat spells), Mystic Arcanum, pool casts | `WEB/lib/rules/free-casts.ts`; set on spells in `WEB/lib/api/sheet.ts` | `free-casts.test.ts` |
| Spell effects, damage, upcasting | `WEB/lib/rules/battle.ts` (`spellEffect`) | `battle.test.ts` |

## Resources and rests

| Concern | Owner | Test |
|---|---|---|
| Usage lines, pools, recharge | `WEB/lib/rules/battle.ts` (`parseUsage`, `findPool`, `poolFromText`, `restOfRegain`) | `battle.test.ts` |
| Rests (short, long, dawn) | `battle.ts` (`shortRest`, `longRest`, `newDay`); `WEB/lib/battle-model.ts` (`restablesOf`) | `battle.test.ts` |
| Player-made resources | `battle.ts` (`resourceMax`, custom resources) | `battle.test.ts` |
| Usage lines missing upstream | `BuiltInContent.cs` (`CorrectUsage`, `UsageCorrections`) | `AuroraImporterAppendTests.cs` |

## Combat

| Concern | Owner | Test |
|---|---|---|
| A character's combat state, revisions, request ids | `src/modules/characters/Modules.Characters.Domain/Characters/CharacterCombat.cs`; web `WEB/lib/api/combat.ts` (`useSaveCombat`), `combat-save.ts` | `…Tests/Combat/`, `WEB/lib/api/combat-save.test.ts` |
| DM changes to party members, damage rule | `CHR/Services/Campaigns/PartyCombat.cs`, `Modules.Characters.Endpoints/Campaigns/CampaignPartyEffectEndpoint.cs` | `PartyCombatTests.cs` |
| Turns, condition timers, history and undo rules on the DM's page | `WEB/lib/rules/encounter.ts` (`nextTurn`, `countDown`, `changeCreatures`, `undoCreatures`, `partyUndone`) | `WEB/lib/rules/encounter.test.ts` |
| Fights (player view, DM view, history/undo, duplication) | `CHR/Services/Campaigns/FightView.cs`, `EncounterCopy.cs`, `CampaignFightEndpoints.cs` | `FightViewTests.cs`, `EncounterCopyTests.cs` |
| Battle view model | `WEB/lib/battle-model.ts`; page `WEB/pages/battle/battle-page.tsx` | `battle-model.test.ts` |

## Campaigns and access

| Concern | Owner | Test |
|---|---|---|
| Who may act (player tokens, DM, admin) | `CHR/Services/Players/PlayerAccess.cs`, `UnlockLimiter.cs`; admin gate in `src/apps/Starlights.Application/Program.cs` | `src/tests/integration/Starlights.Integration.Tests/Tests/Security/` |
| Spoiler filtering (DM-only parts) | `CHR/Services/Campaigns/CampaignView.cs`, `FightView.cs` | `CampaignViewTests.cs`, `FightViewTests.cs` |
| Trades, gifts, stash | `InventoryTrade.cs`, `PartyItemEffect.cs`, `BuilderSnapshotInventory.cs` | `InventoryTradeTests.cs`, `PartyItemEffectTests.cs` |

## Content

| Concern | Owner | Test |
|---|---|---|
| Aurora import (indexes, appends, precedence, update/replace) | `ELM/Services/AuroraImporter.cs`; raise its `ImportVersion` when the same XML now makes something else, or `--update` leaves the old elements | `AuroraImporterAppendTests.cs` and the importer tests |
| 5etools translation | `ELM/Services/FiveETools/` | `FiveEToolsContentTests.cs` (real data with `FIVETOOLS_DATA`, `AURORA_ELEMENTS`) |
| Content health, status, update check; the update of an install from the kit | `src/apps/Starlights.Application/Content/` (`ContentHealthEndpoint.cs`, `ContentSync.cs`) | `src/tests/integration/…/Tests/Content/` |
| Which rules a book follows (2014 or 2024) | `src/modules/elements/Modules.Elements.Integration.Abstractions/BookRules.cs` | `BookRulesTests.cs` |
| Compendium of Lore: how its data is built | `src/frontend/apps/builder-app/lore-ingest/ingest.ts` (raise `FORMAT` when the same data gives other files) | the `.test.ts` beside it |
| Compendium of Lore: what a page shows (tags, facts, embedded entries) | `WEB/lib/lore/` (`tags.ts`, `words.ts`, `category-text.ts`), `WEB/components/lore/` | `WEB/lib/lore/words.test.ts`, `WEB/components/lore/render.test.tsx` |
| Homebrew workshop | `src/modules/elements/Modules.Elements.Domain/Homebrew/HomebrewWorkshopXml.cs`; page `WEB/pages/homebrew/` | `HomebrewWorkshopXmlTests.cs` |

## Sheets

| Concern | Owner |
|---|---|
| Sheet data for every screen | `WEB/lib/api/sheet.ts` (`useSheetData`) |
| Printed PDF (Aurora layout) | `WEB/lib/aurora-sheet.ts` (`buildAuroraSheet`), worker `aurora-sheet.worker.ts`, templates `WEB/assets/sheet/` |
| Play sheet | `WEB/pages/characters/sheet/interactive-sheet.tsx` |
| Character export/import | `CHR/Services/Portability/`, `Modules.Characters.Endpoints/Characters/Portability/` |
