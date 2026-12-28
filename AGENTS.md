# Project Starfall
Aurora-compatible character builder and tabletop companion for D&D 5e. v1.0.0 is out; Starfall is in **maintenance mode**. Local Git is the source of truth.

## Rules for every agent
- The owner's [directive](docs/ai/DEVELOPMENT_DIRECTIVE.md) is binding: small missions, production off limits, and no merge, push or deployment without the owner's approval. New features need the owner's explicit go-ahead.
- Inspect status, diffs, commits and all worktrees before editing. Work on an isolated branch/worktree. Never reset, stash or overwrite another agent's changes.
- Do not commit production data, player or character names, secrets, downloaded books or node_modules. Never run deployment scripts as a test.

## Start here
- A bug, a wrong figure, content, an update, a deployment: [the maintenance skill](.claude/skills/starfall-maintenance/SKILL.md) leads to the few files and tests that own it. It is plain Markdown and works for any agent.
- Where things are, how production runs, known limits: [handover](docs/ai/FINAL_HANDOFF.md).
- Maps: [architecture](docs/ai/ARCHITECTURE.md), [frontend](docs/ai/FRONTEND_GUIDE.md), [decisions](docs/ai/DECISIONS.md).
- Focused skills: `.claude/skills/starlights-*` (server, content, deployment) and `.agents/skills/` (web app). Load only the relevant subject. Documents in `docs/ai/history/` answer only why something is as it is.

## Stack and locations
- React 19, TypeScript, Vite, Tailwind 4, Radix, TanStack Query: `src/frontend/apps/builder-app/src`.
- Shared npm workspaces: `src/frontend/packages/{api-client,ui,ui-framework}`.
- .NET 10 / FastEndpoints / EF Core / SQL Server: `src/apps`, `src/modules`, `src/platform`.
- Docker/nginx packaging: `deploy/`.

## Commands
From `src/frontend`: `npm run build:packages`, `npm run build -w apps/builder-app`, `npm run test -w apps/builder-app`, `npm run lint`.
From repository root: `dotnet test` (SDK selected by `global.json`). Use a current Node version satisfying installed Vite's engines.

## Conventions
Reuse `lib/api` hooks and `lib/rules` functions; keep rules separate from presentation. Preserve builder Save/Discard snapshots, query invalidation, unlock headers and PDF exports. Use semantic theme tokens and keyboard-accessible controls.
