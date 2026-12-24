---
name: starfall-maintenance
description: Maintain Starfall v1.0 (an Aurora-compatible D&D 5e builder and table companion) without rediscovering it. Use for any bug report, wrong figure on a sheet, missing or doubled feature, item or spell problem, content import or update failure, combat or campaign sync issue, security or dependency update, deploy, backup, restore or rollback, and for reviewing community contributions. It routes you to the few files and tests that own the problem.
---

# Starfall maintenance

Starfall is in **maintenance mode** since v1.0: bug fixes, mechanical corrections, content compatibility, security and
dependency updates, data integrity, deploy reliability, small usability fixes from real play. New features, redesigns
and new phases need the owner's explicit go-ahead. The permanent rules are in `docs/ai/DEVELOPMENT_DIRECTIVE.md`;
nothing here overrides them.

## Work in this order

1. **Name the subsystem** from the report (table below). Read only its row in
   [references/mechanical-index.md](references/mechanical-index.md) and the files it names.
2. **Reproduce** before changing anything: a failing test, or a copy / a disposable install with real data
   ([references/testing.md](references/testing.md)). Never on production.
3. **Establish the right answer** from the rules or the content, not from the code (`.claude/skills/starlights-dnd-rules`).
   An Aurora content mistake is fixed with a built-in correction, not in the engine
   ([references/troubleshooting.md](references/troubleshooting.md#content-or-engine)).
4. **Smallest fix**, with a regression test that failed before it. Never edit an expected value just to pass.
5. **Run the targeted tests**, then widen only as the change warrants (testing.md says when).
6. **Ship through the routine** in [references/operations.md](references/operations.md): branch, pull request, CI,
   owner approval, guarded deploy, verification. Push, merge, deploy and production changes need the owner's OK.

## Subsystem router

| Symptom | Start at |
|---|---|
| A figure is wrong (AC, saves, skills, attacks, HP, speeds, spell DC) | mechanical-index: *figures* |
| A feature, choice or spell is missing, doubled, or not replaced | mechanical-index: *registrations* |
| An item gives the wrong bonus, or none | mechanical-index: *items*; troubleshooting: *items* |
| Spell slots, preparation, free casts, Mystic Arcanum | mechanical-index: *spellcasting* |
| Uses, pools, rests | mechanical-index: *resources* |
| Battle view, DM encounter, damage, concentration, undo | mechanical-index: *combat* |
| Campaigns, players, permissions, spoilers | mechanical-index: *campaigns and access* |
| New content does not import, or works differently | mechanical-index: *content*; troubleshooting: *content* |
| A Compendium page is wrong, incomplete or shows code | mechanical-index: *content* (Compendium of Lore) |
| A pick, a page or an import is slow | troubleshooting: *slow* |
| Builder offers illegal picks, or refuses legal ones | mechanical-index: *legality* |
| Printed sheet differs from the play sheet | troubleshooting: *sheets* |
| Install, update, backup, restore, rollback | operations |

## Map and history

- Architecture in one page: [references/architecture-map.md](references/architecture-map.md).
- The programme that produced v1.0 and what was deliberately left manual: `docs/ai/DEVELOPMENT_PLAN.md`,
  `docs/content-compatibility.md`, the phase reports in `docs/ai/`. Read them only when a question is about *why*.
- Credits and licences: `THIRD_PARTY_NOTICES.md`. Community code keeps its author (cherry-pick `-x`, or an adaptation
  commit with a verified `Co-authored-by`).

## Never

Book text, character files, player names, secrets or private content in git; a runtime AI dependency; a second rules
engine; tests or expected values changed to hide a regression; destructive tests on production.
