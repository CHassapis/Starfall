# Starfall — Claude notes

Starfall is an Aurora-compatible D&D 5e character builder and table companion (fork of swdriessen/starlights,
branch `aurora-server`, published to `mine` = github.com/CHassapis/Starfall; never push to `origin`). It runs in
Docker on the homelab server (`~/homelab/compose/starlights`, site :8093, public door :8098 via Tailscale Funnel).
v1.0.0 is out, and Starfall is in **maintenance mode**.

## Directive (binding; full text: [docs/ai/DEVELOPMENT_DIRECTIVE.md](docs/ai/DEVELOPMENT_DIRECTIVE.md))
- Maintenance: bugs, rules, content, security, dependencies, data, deployment, small fixes from actual play. Anything
  larger needs the owner's explicit go-ahead.
- One mission at a time: one objective, scope + exclusions, baseline commit, own short-lived branch, acceptance
  tests, completion report (format in `starlights-session-handoff`), then stop.
- Production (containers, DB, volumes, config, migrations), merge, push and deploy only with the owner's explicit
  approval for that operation. A finished feature is not approval to release it.
- Reuse first: existing Starfall → improve it → Borealis (github.com/TeamBorealis/borealis) → licensed code → small
  port → from scratch. No Rust/Tauri/Electron or new rules engine; keep attribution; flag licensing questions.
- One design system: the three themes and the shared components. No competing component or theme systems.

## Session start (in this order, stop when you know enough)
1. `git status`, `git branch --show-current`, `git worktree list` — other agents may work in parallel.
2. A wrong figure, a bug, content, an update, a deploy: skill `starfall-maintenance`. It leads to the few files and tests.
3. Where things are and how production runs: [docs/ai/FINAL_HANDOFF.md](docs/ai/FINAL_HANDOFF.md). Work in progress, if any:
   [docs/ai/CLAUDE_HANDOFF.md](docs/ai/CLAUDE_HANDOFF.md).
4. One subject: its skill (`.claude/skills/starlights-*`: homebrew, encounters, dnd-rules, database, deployment,
   architecture, campaign-ops, session-handoff) or map (`docs/ai/ARCHITECTURE.md`, `FRONTEND_GUIDE.md`, `DECISIONS.md`).
5. Search for the symbol you need (`grep -rn`), read that range. Don't reread whole directories or large files.
   Documents in `docs/ai/history/` answer only why something is as it is.

## Working next to others
- Work in a worktree on its own branch. Never reset, stash or overwrite another agent's changes.
- The `~/starlights` checkout, the test copy and the live deploy are shared: take the deploy lock (`starlights-deployment`).

## Build and test (Docker; the host has Node 18 and no dotnet)
- Server: `docker run --rm -v "$W:/src" -v starlights-nuget:/root/.nuget/packages -w /src mcr.microsoft.com/dotnet/sdk:10.0 dotnet test src/modules/characters/Modules.Characters.Tests`
  (also `Modules.Elements.Tests`; `dotnet build src/apps/Starlights.Application` compiles everything). Chown bin/obj back afterwards.
- Web: node:22-slim with `~/starlights/src/frontend/node_modules` mounted read-only — exact command in the
  `starlights-deployment` skill. `docker build -f deploy/frontend.Dockerfile <worktree>` is the real type check.
- Behaviour on real data: the test copy (`~/homelab/scripts/starlights-test-copy.sh`), never live.

## Protected
- Live database (`starlights` in container `starlights-db`), `~/homelab/config/starlights*`, `compose/starlights/.env`,
  backups in the mssql volume `backup/` folder and the off-site backup config in `~/.config/starlights-backup`.
- No push, merge or deploy without the user's go-ahead in this session. Push feature branches after the publish
  checks and open a pull request to `aurora-server` (rulesets block direct, force and deleting pushes there; CI must
  pass; see docs/ai/CI.md). Book text, character files and secrets never go into git.

## Decisions worth knowing (details in the skills)
- Tokens are signed over the current password; access checks go through `PlayerAccess` (`CanActAsAsync`, `IsDm…`).
- Inventory/combat writes take `ICharactersRepository.LockAsync`; trades and gifts also update open builder snapshots.
- A change to the importer reaches a server with `--update` imports + reprocess, only while nobody plays. When the same XML
  makes something new, raise `ImportVersion` in `AuroraImporter.cs`.
- What Starfall cannot check about a pick is never taken as met: the DM is asked (`RequirementTerms`, `PickRequirements`).
