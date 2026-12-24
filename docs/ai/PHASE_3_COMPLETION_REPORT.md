# Phase 3: final hardening, verification and v1.0 release

Status: **complete** (2026-12-23). Sections 1 to 4 are the baseline and the gap analysis as they were written on 2026-12-16,
before anything was changed; what became of each finding is noted there in bold. Sections 5 to 13 are the results.

Not verified, and said so where it matters: Windows, and physical phones and tablets.

## 1. Repository baseline

| Item | State on 2026-12-16 |
|---|---|
| Branch / head | `aurora-server` 582fa39a (#54, handoff notes) on top of 1ed505ee (#53). Remote `mine` matches. |
| Live | API and web built from 1ed505ee (`STARLIGHTS_COMMIT` in the image), containers recreated 2026-12-16 10:28 local. SQL Server 2022 Express. |
| Releases | Tags v0.10.0, v0.11.0, v0.11.1. **142 commits / 41 merged pull requests (#21–#54) since v0.11.1 are unreleased.** |
| Open work | #55 (Phase 1 mission 1) in CI; worktrees for Phase 1 and 2 reports, free casts, and two older fix branches (`fix/export-summary-species`, `fix/sheet-feature-class-level`, both at fbea1764, not merged). |
| CI | `.github/workflows/ci.yml` on every PR and push to `aurora-server`. Last 200 runs: 100 success, 4 failure, 35 cancelled (superseded), rest running. Rulesets: PR + green CI required, no force push or deletion. |
| Size | 125 endpoint classes; OpenAPI 148 paths / 195 operations; ~718 .NET test methods in 119 files; 40 Vitest files. |
| Data (counts only) | 31 characters, 1 campaign, 1 player record, which has a password (inferred: players without a password have no record). Database 767 MB used (Express cap: 10 GB per database). |
| Docs read | `CLAUDE.md`, `AGENTS.md`, `docs/ai/` (CLAUDE_HANDOFF, FINAL_HANDOFF, PROJECT_STATUS, DECISIONS, CI, DEVELOPMENT_DIRECTIVE), README, `docs/installation.md`, the deployment skill, the Phase 1 and Phase 2 reports, homelab `starlights-*` scripts and compose file. |

## 2. Initial gap analysis

Severity: **Critical** (data loss or exposure now), **High** (likely to cause loss/exposure or blocks v1.0),
**Medium** (real defect or missing safety net with a workaround), **Low** (hygiene, docs, defence in depth).
"Confirmed" means reproduced or read directly from code/config/data; "hypothetical" means the code allows it but
it has not been reproduced.

### Mission 1: security hardening

**What exists (verified):**
- Content writes (`/api/elements` non-GET, `/initialize`) and `/api/admin` (except unlock) need the admin key or the
  admin token (`Program.cs` middleware, fixed-time compare). All homebrew writes, including the XML upload, sit under
  `/api/elements`, so the XML surface is admin-only. 15 HTTP-level access-control tests
  (`AccessControlEndpointTests`).
- Everything under `/api/characters/{id}` of a password-locked player needs that player's token (middleware, case- and
  GUID-format-insensitive, fails closed). Campaign endpoints check DM/campaign tokens in each endpoint; server-side
  filtering in `CampaignView.Entries` and `FightView.ForPlayers` (unit-tested).
- Passwords: PBKDF2-SHA256, 210,000 iterations, 16-byte salt. Tokens: HMAC-SHA256 over name, expiry and the current
  password hash, 180 days; changing a password ends its tokens (admin: changing the master password). A campaign
  needs a DM password unless the admin creates it; the one live campaign has one.
- Rate limits: nginx 6 requests/minute per visitor on every unlock route (any letter case), 20 r/s (burst 200) per
  visitor on the public door; `UnlockLimiter` 5 tries/minute per account in the API.
- Uploads: portraits/story/campaign images checked by magic bytes (JPEG/PNG/WebP), 3 MB, random 128-bit names, name
  regex on read; homebrew XML 5 MB; nginx body limit 8 MB. Content download (`GitHubArchive`): no redirects, size and
  file-count caps, rejects `..`, absolute paths, links and anything outside the target (tested).
- Exposure: public door answers **401** for `/` and `/api/...` (checked locally and end to end through the Funnel
  address); only `/manifest.webmanifest` and `/icons/` answer 200 without the password, by design (static branding
  for "Add to Home Screen", DECISIONS 2026-10-21); Tailscale passes the visitor's address in `X-Forwarded-For`, so per-visitor limits work. LAN door: admin
  routes 403. OpenAPI/Scalar only in development. Headers: nosniff, `X-Frame-Options`, referrer policy, HSTS.
  README and `docs/installation.md` say never to forward ports or use Funnel without a site password; the community
  compose file publishes only the LAN port and `installer.py` generates random SA/admin/master secrets.
- Dependencies (.NET): `dotnet list package --vulnerable --include-transitive` on the application (all modules
  transitively) and service defaults: **no vulnerable packages**. `System.Security.Cryptography.Pkcs` resolves to the
  pinned 10.0.13 (the old advisory is closed); SqlClient 6.1.1.

**Confirmed defects:**

| # | Finding | Severity |
|---|---|---|
| S1a | **The web server (nginx) image is behind upstream security releases.** Builds reuse cached `FROM` images (no `--pull`, no refresh since early October). Upstream nginx has published several security releases since the cached one, some in core HTTP request handling (others in TLS, HTTP/2–3 and modules this config doesn't use). nginx is the one component a visitor reaches *before* the site password on the public door. Exact versions and the per-CVE applicability check are kept out of this public file (owner's private notes). **Resolved 2026-12-16**: fresh base images pulled; the 15:07 deploy runs the current nginx and .NET. | High |
| S1b | The same applies to the .NET runtime image (several servicing releases behind), Node (in the API image, for the Compendium build) and the SQL Server image. The runtime is reached only after the site password (public door) or from the LAN/tailnet. **Resolved 2026-12-16** (SQL Server too: 2022 CU28 since 15:11; restoring the newest backup on the new image was rehearsed first). | Medium |
| S2 | **npm audit: 25 advisories** (1 critical, 7 high, 17 moderate), not 9 as the handoff says. By what ships in the browser bundle: dompurify 3.4.16 (advisories need SAFE_FOR_TEMPLATES, the XHTML parser or IN_PLACE; the app uses only `FORBID_ATTR`), react-router 7.18.4 (SSR / turbo-stream; the app is a client-side `createBrowserRouter`), zod 4.4.3 (memory use when validating in the user's own browser): **none applies**, all have non-major fixes. The rest is build tooling: vite dev server, shadcn CLI and its MCP SDK / hono / express / dotenvx tree (listed under `dependencies` of `packages/ui-framework`, so `--omit=dev` misreports them as runtime), eslint, cross-spawn (Windows). `@tailwindcss/typography` needs a major. | Low (bundle) / Low (tooling) |
| S3 | **No HTTP-level tests for campaign privacy.** Spoiler filtering is unit-tested on the view functions, but no test calls the campaign, fight, notes, export, trade or item-effect endpoints as a non-DM and checks hidden entries, DM notes and other players' hit points stay out. **Fixed in #59** (live 2026-12-16): 6 HTTP tests; all passed against the existing code, so the filtering held. | Medium |
| S4 | Comment in `HomebrewEndpoints.cs` says "XDocument.Parse refuses DTDs". It doesn't: probe on .NET 10 shows internal entities are expanded (capped at 10 million characters), external entities resolve to nothing. No XXE; bounded expansion on an admin-only route. The comment is wrong and the cap is implicit. **Fixed in #59**: uploads refuse any DTD (`HomebrewUploadXml.Parse`), with tests. | Low |
| S5 | .NET AppHost (Aspire 13.4.6) has a critical and a high advisory. Development launcher only; not in any image. | Low (dev-only) |

**Hypothetical concerns (to test, not reproduced):**
- `UnlockLimiter` counts per account across all visitors: anyone can make a player's (or the admin's) unlock wait a
  minute by trying wrong passwords. Inconvenience, not a bypass.
- Token key = `Players:TokenKey`, else the admin key. Without a separate token key, a leaked admin key lets
  someone forge any token; the admin key already grants admin, so this adds only player/DM impersonation.
- Story and portrait images are served outside the lock gate; their names are random 128-bit values, so only someone
  who already saw the story can fetch them.
- No Content-Security-Policy header. HTML from content is sanitised (DOMPurify, 3 sinks); a CSP would be defence in depth.
- The Compendium build (`node`) inherits the API's environment (connection string, admin key, master password). It runs
  only first-party code: `lore-ingest` reads 5etools' `parser.js`/`render.js` as text and never executes them. Keep it
  that way, or clear the environment.
- Character import (`/api/characters/import`, player-reachable): JSON with embedded images, each checked like an
  upload. Size relies on nginx 8 MB. Needs a malformed/oversized-file test.

**Intentional limits (owner's design):** no accounts; a player without a password, and their characters, are open
to anyone who reaches the site; anyone may start a campaign; the LAN door has no site password; tokens can't be
revoked one by one (change the password).

**Plan:** (a) security review of every endpoint against an access matrix (who may read/write), as HTTP integration
tests for S3: hidden entries, DM notes, fight HP, export, trade, item effect, notes scopes, a locked character via
every route family; (b) rebuild the web image with fresh base images as its own small deploy soon (S1a, owner's OK), the API image with the next deploy (S1b), `--pull` in the deploy routine and a monthly check; (c) npm bumps
without majors (dompurify, react-router, zod, vite, typescript-eslint) between missions, then re-audit; (d) explicit
`XmlReaderSettings` (DTD prohibited) for homebrew uploads and fix the comment; (e) a CSP trial on a disposable
install. **Starts now:** (a) for existing endpoints, (b) planning, (d), (e). **Waits:** authorisation tests for new
Phase 1/2 endpoints (free casts, combat operations, duplication) after they merge; dependency bumps between missions
(lockfiles are shared with open branches).

### Mission 2: data integrity and concurrency

**What exists (verified):** inventory, combat, trades, gifts, item effects, reprocess and Discard take
`ICharactersRepository.LockAsync` (database `UPDLOCK` row locks in key order, in one transaction). Inventory carries a
revision (stale PUTs get 409). Discard restores name, sources, story, extras, inventory and magic plus all
components/registrations from the snapshot; combat is not in it. Trades and DM gifts write into open builder
snapshots, so Discard neither returns a traded item nor removes a gift.

**Confirmed defects:** D1 and D2 (extras), reproduced on a throwaway restore of live data; both fixed in #66.

**Hypothetical (read from code, to reproduce on a disposable install):**

| # | Concern | Severity if real |
|---|---|---|
| D1 | **Battle-view inventory changes during an open builder session.** Using a potion, charges or ammunition writes inventory; only trades and gifts update the snapshot, so a later Discard in the builder would undo those uses. **Confirmed 2026-12-16** on a restored copy (an inventory change during an open builder was undone by Discard); **fixed in #66** (Battle-view saves `?play=true` also go into the snapshot). | Medium |
| D2 | Extras (add/remove), story, magic (prepared spells), sources and rename are read-modify-write with no lock and no revision (`Version = 1` on magic is a schema version). Two tabs: last writer wins; two quick extra adds could lose one. **Extras confirmed** (10 concurrent adds, 5 kept); **fixed in #66** (row lock). Story/magic/sources/rename are whole-document saves from one editor: not reproduced as a defect. | Low–Medium |
| D3 | Reprocess during an open builder: Discard restores the pre-reprocess registrations and inventory. An earlier reading found no defect, because Discard runs the character through the rules again after restoring it. **That was only half of it; found and fixed on 2026-12-23 (#113)**: a Discard or a deletion that arrived while a change was still being worked through met rows that run was changing. The deletion ended in an error and kept the character; a Discard could leave a saving throw with the modifier of the discarded score. Both wait for the run now. Tests on SQL Server; tried on the copy at ten moments after a level change. | Medium |
| D4 | Known limit still listed: an edit in the first seconds after levelling isn't undone by Discard. **Read again 2026-12-23**: the save point waits until nothing is being worked out for the character, a quarter of a second as a rule and 15 at most; an edit made before that belongs to it. Kept as a known limit. | Low |

**Historical contradictions to check:** "content updates need `--replace` + reprocess only while nobody plays"
(a replace during play broke a level-up): confirm whether the nightly `--update` imports and reprocess are safe during
play; homebrew save on a `--skip-content` install (two different descriptions in the handoffs, see mission 8).

**Plan:** a concurrency test set on a disposable install (parallel requests, two simulated tabs): D1–D4, trade vs Save,
gift vs Discard, two DMs ending a fight, reprocess during a builder session; controlled failures (API killed mid-import,
SQL stopped mid-request, disk full on uploads) with a before/after character snapshot. **Waits:** combat concurrency
on Phase 2 mission 01 (it adds a combat revision and server operations); content-update safety on Phase 2 mission 08
(validation on update). D1–D4 and the failure tests can start now.

### Mission 3: backup and disaster recovery

**What exists (verified on the server):**

| Layer | What | When | Kept |
|---|---|---|---|
| Off-site | Encrypted (gpg AES-256) database (event log left out), portraits, homebrew; ~86 MB; GitHub releases in a private repository | nightly 05:15; last run 2026-12-16 OK, verified before upload | 14 newest + newest of each of 12 months |
| Weekly | `weekly-starlights.bak` (verified) in the SQL volume; `.bak.gz` + portraits/homebrew tar on the backup drive | Sundays 03:30 (via the nightly job) | newest only |
| Pre-deploy | `starlights-*-pre-*.bak`, verified | each deploy | 7 days (owner, 2026-12-17; pruned nightly) |
| Rollback images | `starlights-backend/web:rollback-<sha>` | each deploy | 16 tags now; no pruning rule (cleaned by hand) |

**Unique data vs downloadable:** unique: the database (characters, campaigns, players, homebrew elements and the
imported rule ids characters point at), portraits/story/campaign pictures, homebrew files, `compose/starlights/.env`
and the htpasswd (passwords, admin key; in the owner's password manager, not in any backup by design), the off-site
passphrase and token. **Also unique and not in the off-site backup:** five home-page pictures in `config/starlights-art`
(`home-1..5.webp`, not bundled; the other four files there are identical to the bundled art). Downloadable again: Aurora
Legacy and its pull requests, 5etools and the Compendium build, images.

**Obsolete:** "the test copy's `refresh` deletes every older `starlights-*.bak`". Fixed in the homelab repository
(55c5a14, 2026-12-08): the test copy now writes `test-copy-*.bak` and prunes only those (seen today: two test-copy
backups made, the older removed, pre-deploy backups kept). **Changed by the owner on 2026-12-17:** until then the Sunday
weekly job deleted every pre-deploy `starlights-*.bak` older than the new weekly (so the 7–8 December pre-deploy
backups named in older notes are gone). Pre-deploy backups are now kept 7 days, pruned nightly (homelab repository).

**Confirmed gaps:**

| # | Finding | Severity |
|---|---|---|
| B1 | **No recent restore rehearsal from off-site into an isolated environment**: none in the off-site job's log, the last known check is the owner's note of 2026-10-14; no measured RTO. `restore-copy` restores into the *live* SQL instance as `starlights_copy` (the instance and SA login are shared with production). **Done 2026-12-16**: `starlights-dr-rehearsal.sh` (homelab), see §7. | High (for v1.0) |
| B2 | **RPO is 24 h and there is no point-in-time restore**: FULL recovery model, but all 214 recorded backups are `COPY_ONLY` and there are no log backups (the log is 647 MB allocated, 5 MB used). Because no ordinary full backup was ever taken, the log chain never started and the log truncates as under SIMPLE. One full backup without `COPY_ONLY` (a manual `BACKUP`, or a tool) would start the chain, and with no log backups the log would then grow until the disk fills. **Decided 2026-12-17**: the owner accepts an RPO of up to 24 h (no log backups); the live database was switched to SIMPLE recovery the same day, which matches how it already behaved and removes the log-growth trap. | Medium → done |
| B3 | **Backup failure visibility depends on the server**: alerts go to ntfy on the same host and only on failure. If cron or the server stops, nothing is sent. No dead-man's switch. **Partly done**: Uptime Kuma push monitors for both jobs (a missed run alerts after 25 h); a dead server still needs an outside heartbeat (owner). **Done (owner chose an outside alert on 2026-12-17)**: a scheduled workflow on GitHub, in the private backup repository, runs every 2 hours and fails (GitHub emails the owner) when the newest off-site backup is over 28 h old, so a dead server is noticed within about 30 hours. Its second check, that the public door answers 401, runs since 2026-12-22 (the owner OK'd storing the door's address as a repository secret; first run: both checks passed), so a dead site is noticed within about 2 hours. Cost: about 360 of the account's 2,000 free private-repository Actions minutes a month. Source in the homelab repository. | Medium → done |
| B4 | The `home-1..5.webp` pictures are outside every Starfall backup (probably in Duplicati's set with the rest of `homelab/config`; not verified). **Done**: `art/` is in the off-site backup since 2026-12-16. | Low |
| B5 | Rollback for migrations: images roll back, the schema doesn't. Every deploy's rollback is "restore the pre-deploy `.bak`", which used to disappear on Sunday. **Decided 2026-12-17**: pre-deploy backups are kept 7 days, so every deploy of the last week can be rolled back. | Medium → done |

**Plan (rehearsal, not run yet):** 1) on a disposable SQL container on its own Docker network (never the live
instance), `starlights-offsite-backup.sh restore <tag> <dir>` → restore the database → start an API/web from the
tag's commit against it → character snapshot and sheet checks against the test copy; 2) time each step (download,
decrypt, restore, first page) for RTO; RPO from the backup time; 3) the same from the weekly `.bak.gz` on the backup
drive (local path); 4) a clean-install inputs checklist (`.env` values, htpasswd, passphrase, token, the art folder,
Tailscale serve/funnel config, cron lines) tested by building from a fresh clone; 5) decide with the owner: keep one
pre-deploy backup beyond Sunday, log backups or not, a dead-man's check (e.g. Uptime Kuma push monitor or an external
heartbeat). **Starts now** (rehearsal is read-only for production). Needs the owner's OK to download a backup.

### Mission 4: performance baseline and storage maintenance

**Measured 2026-12-16** (§8). An earlier `docker stats` snapshot was contaminated by another session's work and is not reported. Storage, measured: root filesystem 70% used (137 GB free); SQL backup folder 4.5 GB (6 `.bak` + the
off-site staging folder); database files 776 MB data + 648 MB log, the same again for the test copy while it exists;
Docker (whole server) 61.8 GB images, build cache 16.9 GB (12.9 GB reclaimable); 23 `starlights-*` image tags.

**Plan:** at a quiet time, on the test copy (never live): p50/p95 of character list, sheet data, builder choices, item
catalog, spell index, campaign page, PDF generation (Playwright), cold start after restart; SQL waits and top queries
(read-only DMVs); web bundle sizes from the build. Storage: rollback-image and build-cache pruning rule (keep last N),
log file size decision (B2), Express 10 GB headroom trend. **Starts now.**

### Mission 5: technical debt and maintainability

**Confirmed:** CI merge skew: the 15 Dec red `aurora-server` run was a Vitest failure (`items.test.ts`, a homebrew
weapon's +3) from two PRs that were each green; the next merge fixed it. Lint (38 errors + 1 warning per PROJECT_STATUS) is not
in CI. Two stale fix branches with worktrees (fbea1764) are neither merged nor closed.
**Unconfirmed:** the intermittent `ReorderElementRulesEndpointTests` failure; none of the readable failed runs showed
it, which neither confirms nor clears it.
**Plan:** confirmed defects only: require branches to be up to date before merging (or re-run CI on the merge result),
decide on lint in CI, close or merge the two old branches (owner). **Waits:** review of the Phase 2 recognisers
(mission 06) after it lands.

### Mission 6: installation and devices

**What exists:** `deploy/setup.sh` + `installer.py`, maintenance scripts (backup/verify/restore/update/rollback),
`deploy/installer-tests/docker_smoke.py`; all verified on disposable Linux installs on 2026-10-20, 142 commits ago.
**Unverified:** Windows/WSL2 and `setup.ps1` (never run on Windows); PWA install only in emulation (iPhone 13, Pixel 7).
**Plan:** Linux kit from a fresh clone of the release candidate on a disposable install (`docker_smoke.py --run`,
then update from v0.11.1, backup/verify/restore/rollback); a device matrix that says physical vs emulated per row
(desktop Chrome/Firefox/Safari, iPhone Safari + installed PWA, Android Chrome + PWA, tablet); Windows stays
"unverified" unless really run. **Starts now** for the kit; device runs need the owner's devices.

### Mission 7: final integrated regression *(plan only)*

After Phases 1–2 and Phase 3 missions 1–6 merge: test copy of live, every character before/after (snapshot, sheets,
battle check, compare-magic/compare-sheet), the access matrix, the concurrency set, a full content `--replace` +
reprocess, the community kit install/update, then a release candidate tag only with the owner's OK. **Waits** on all.

### Mission 8: documentation and v1.0 preparation

**Obsolete or contradictory statements (confirmed):**

| Where | Statement | Now |
|---|---|---|
| FINAL_HANDOFF, PROJECT_STATUS | v0.11.1 live as `24fd60b`; "maintenance mode"; "Parallel work: none" | live 1ed505ee, 142 commits unreleased; Phases 1–3 running |
| FINAL_HANDOFF | "No CI runs were returned for the verified remote baseline" | CI runs on every PR (100 of 104 finished runs green) |
| CLAUDE_HANDOFF | "Task (open): warnings and errors" | merged as #33 long ago |
| CLAUDE_HANDOFF, PROJECT_STATUS | "9 npm advisories" | 25 by npm's count (S2) |
| CLAUDE_HANDOFF "How to verify", deployment skill | `~/.cache/starlights-test/mk2/e2e-setup.sh`, `pw/mk2-e2e.mjs`, `pw/sheet-pdfs.mjs`, `deploy-cf3eb56/deploy.sh` | deleted (2026-11-23 clean-up); the disposable-install and PDF-check recipes need rewriting before missions 2, 3, 6, 7 |
| FINAL_HANDOFF vs CLAUDE_HANDOFF | homebrew on a `--skip-content` install "errors" vs "needs `/api/elements/initialize` first" | one limit, two descriptions: test and keep one |
| HomebrewEndpoints.cs | "XDocument.Parse refuses DTDs" | wrong (S4) |
| nginx.conf, Program.cs comments | "the Cloudflare address", "Cloudflare Access" | the public door is Tailscale Funnel; check and reword |
| Mission brief | test copy refresh deletes older `starlights-*.bak` | fixed 2026-12-08 (mission 3) |

**OpenAPI:** structurally accurate by construction: an integration test fails when `docs/api/openapi.json` differs
from the endpoints. It doesn't describe security: no scheme for `X-Player-Token` / `X-Admin-Key`, no per-operation
"who may call this" (only `docs/api/README.md` explains the headers). **Waits** for Phase 1/2 endpoints.

**Licensing and attribution (owner decides):** MIT © Bas Driessen kept; README has a licence/credits section; sheet
fonts are OFL 1.1 with licence files and renamed as the OFL requires. Open: `public/images` (5 upstream pictures,
one with an artist's name in its file name: `spiritdragon_olivierbernard_full.jpg`), `public/portraits` (20 upstream
portraits), the 27 Aurora sheet-template PDFs with D&D logos, and the bundled background art: README records "no grant
on record; the owner chose to publish them". For v1.0: confirm or replace each, and add a third-party notice
listing them.

**Plan:** reconcile the handoffs into one current status doc; README pass; OpenAPI security description; licensing
table + NOTICE; `docs/releases/V1_0_RELEASE_NOTES.md` draft *(later)*. **Starts now** for docs and licensing;
OpenAPI and release notes wait.

## 3. What starts now and what waits

| Can start now (no Phase 1/2 dependency) | Waits on Phase 1/2 |
|---|---|
| Security review + HTTP access tests for existing endpoints (S3); XML settings (S4); CSP trial | Authorisation tests for new endpoints (free casts, combat operations, duplication) |
| Web image refresh (S1a, deploy needs OK); base-image refresh routine (S1b); npm bumps *between* missions (S2) | Combat concurrency (Phase 2 mission 01) |
| Backup retention decision, DR rehearsal on an isolated SQL container (B1–B5) | Content-update safety (Phase 2 mission 08) |
| Performance baseline on the test copy; storage pruning rules | Recogniser review (Phase 2 mission 06) |
| D1–D4 reproduction, failure tests | OpenAPI security description, release notes, final regression |
| Linux kit on a disposable install; device matrix; docs and licensing | |

## 4. Proposed order (one mission and pull request each)

1. **Verification recipes** (docs only): rewrite the disposable-install and sheet-PDF recipes that no longer exist;
   every later mission depends on them.
2. **DR rehearsal** (homelab scripts only, no app change): isolated restore from off-site and from the weekly copy,
   measured RTO/RPO, clean-install checklist, owner decisions on retention, log backups and a dead-man's switch.
3. **Security tests + small fixes**: HTTP access matrix tests (S3), XML settings (S4), CSP if the trial is clean.
4. **Concurrency reproduction** (D1–D4) and controlled failures; fixes as separate missions if confirmed.
5. **Performance baseline + storage rules.**
6. **Dependency and base-image refresh** (between Phase 1/2 merges; deploy only with the owner's OK).
7. **Install and devices** on the release candidate.
8. **Docs, OpenAPI, licensing, v1.0 notes**, then **final regression** and the release decision.

### Decisions for the owner

- ~~Pre-deploy backups~~ **decided 2026-12-17**: kept 7 days.
- ~~RPO and recovery model~~ **decided 2026-12-17**: up to 24 h is accepted, no log backups; the database is on SIMPLE recovery.
- ~~Web server refresh (S1a)~~ done 2026-12-16.
- ~~Outside alert~~ **decided 2026-12-17**: yes; a GitHub-hosted check every 2 hours (B3). Its door check runs since 2026-12-22
  (owner's OK).
- ~~Licensing~~ **decided 2026-12-17**: keep the upstream pictures, portraits and sheet-template logos as they are.
- **Lint in CI.** About 40 findings, nearly all from upstream (21 are `react-refresh/only-export-components`, which only
  affects hot reload in development; the 3 `rules-of-hooks` errors are in a trial page that only the development build
  has). The files changed for v1.0 add none. *Recommendation:* a maintenance task of its own, then `npm run lint` in CI.
- **"Branch must be up to date" before merge.** The 15 Dec red run was two green pull requests that broke together.
  *Recommendation:* turn it on in the ruleset (each merge then re-runs CI on the latest base; costs a CI run when
  branches race).
- **The two 2026-10 fix branches** (`fix/export-summary-species`, `fix/sheet-feature-class-level`): neither has a
  commit that `aurora-server` lacks. *Recommendation:* delete both branches and their worktrees.
- **Rollback images.** Each deploy tags `rollback-<sha>` images with no pruning rule. *Recommendation:* keep the newest
  five rollback tags per image and prune the rest with the Sunday backup job.

## 5. Missions completed

Owner's go-ahead for Phase 3 ("ship it all") given in this session on 2026-12-16. Every deploy used the guarded routine
under the shared deploy lock.

| Item | What | Where | State |
|---|---|---|---|
| P3-S S1a/S1b | Fresh base images (web server, .NET runtime, Node, SDK) and SQL Server 2022 CU28 | pulled 15:10; picked up by the 15:07/15:11 deploys | **live** |
| P3-S S3/S4 | Homebrew uploads refuse a DTD; 6 HTTP campaign-privacy tests | #59 (d5b23e31) | **merged, live** 15:14 (snapshot identical, door 401, 0 API errors) |
| P3-D D1/D2 | Extras under the row lock; Battle-view inventory changes survive the builder's Discard | #66 (79d6f4bf) | **merged, live** 2026-12-17 02:16 |
| P3-S S5 | HTTP access tests for Phase 2's endpoints: party effects, party defenses, fight marks | #84 | **merged** (tests only; the endpoints were already correct; mutation-checked) |
| P3-S CSP | Content-Security-Policy header; inline theme script moved to a file; Zod without `new Function` | #86 | **merged, live** since 2026-12-22 (live pass: 30 pages, 0 violations, 0 page errors) |
| P3-S 4B.2 | CORS review | §6 | **done**, no change needed |
| P3-S debt | Content-management list endpoints answered 500 on imported content | #92 | **merged, live** 876a0cc6 |
| P3-S deps | Dependency advisories re-checked on 2026-12-22 and 23 (Dependabot, npm audit, `dotnet list package --vulnerable`) | #97, #109, #113 | see §6 |
| P3-S passwords | No password on a command line any more, in the kit and in the homelab's scripts (they were readable in the process list) | #109, #113; homelab repository | see §6 |
| P3-D content update | A community install's content update left out items' rules and hid the characters it could not process | #107 | **merged, live** 2026-12-23 |
| P3-P slow picks | Event logs that were never emptied; a character's rules run up to 59 times for one pick | #108 | **merged, live** 2026-12-23; see §8 |
| P3-I browsers, accessibility | Every page in three browser engines, at two sizes; keyboard, names, contrast; an error page; tabs open during an update | #110, #113 | see §9 |
| P3-B B1 | `starlights-dr-rehearsal.sh`: newest off-site backup → throwaway SQL + API, timed, removed afterwards; `--keep`, `API_IMAGE=` | homelab c4deae3, eae8a1f, e296700 | **done** |
| P3-B B3/B4 | Uptime Kuma push monitors "Starfall off-site backup" and "Starfall nightly content job" (25 h); `art/` in the off-site backup | homelab a05284e | **live** (both monitors green; local encrypted test backup verified with `art/`, 9 files) |
| P3-P | Performance baseline on an isolated restored copy | §8 | **done** |
| P3-I | Linux kit on a disposable install; devices and Windows recorded as unverified | §9 | **done** (Linux); physical devices and Windows **unverified**, recorded |
| P3-B decisions | Pre-deploy backups kept 7 days; RPO 24 h accepted, database on SIMPLE recovery (live; the test copy follows on its next refresh); outside check on GitHub | homelab 21d3435, 63e08e1 | **done** (the door check runs since 2026-12-22) |
| Docs | Handoff verification recipe, deployment skill (`--no-deps`, deleted kits), stale Cloudflare comments, this report | #68, #80, #82, this pull request | merged |

## 6. Security review results and access matrix

| Route family | Who may read | Who may write | Enforced by | Tested |
|---|---|---|---|---|
| `/api/elements` (content) | anyone who reaches the site | admin key or admin token | `Program.cs` middleware | AccessControl (8) |
| `/api/admin/*` | admin | admin | middleware (`unlock` excepted, rate-limited) | AccessControl |
| `/api/characters/{id}/…` | anyone; a password-locked player's: that player or admin | same | middleware (`LockedCharacterId`, fails closed) | AccessControl (5) |
| `/api/campaigns/{id}` | open campaign: anyone, filtered; protected: campaign token; DM view: DM token or admin | entries, fights, notebook, archive, password, DM: DM only | per endpoint (`CampaignAccess`) | **CampaignPrivacy (8), new** |
| Party effects, party defenses (Phase 2) | this campaign's DM | this campaign's DM, only on its own party | per endpoint (`IsDmAsync`, `PartyCombat.Validate`) | CampaignPrivacy (#84) |
| Fight marks, trades, item effects | party members acting for their own character, or the DM | same | per endpoint + `CanEditCharacter` | unit tests; fight marks over HTTP (#84) |
| `/api/story-images`, `/api/portraits` | anyone with the 128-bit random name | upload: the character's gate | name regex | — |

New endpoints from Phases 1–2 (#55–#62): one, `POST …/entries/{entryId}/duplicate` (#61). It is DM-only (`IsDmAsync` → 403).
Phase 2's #77–#81 added `POST …/party-effect` and `GET …/party-defenses` (DM-only) and changed fight marks; all three
are tested over HTTP (#84): no token and another campaign's DM token get 403, a DM can't reach a character outside
their own party (400), a fight mark for a character outside the party is refused. The new test fails with the DM
check removed.

**Content-Security-Policy (#86):** `script-src 'self'` (the theme bootstrap moved out of `index.html`), styles inline
and from Google Fonts, images also from https and blobs, workers and frames from the site and blobs, `object-src
'self' blob:` (the View PDF tab), `base-uri`/`form-action`/`frame-ancestors 'self'`. Zod runs `jitless`, so its
one-time `new Function` check is not reported. Tried first on a disposable web container against the test copy: 30
pages anonymously, then with an admin token (DM campaign view, homebrew, content, sheet Download PDF and View PDF):
0 violations, 0 page errors.

**Dependency advisories, re-checked 2026-12-22 (independent review R7):** GitHub Dependabot had 27 open alerts, all
in the web app's lockfile. What ships in the browser bundle: DOMPurify (Starfall only calls `sanitize` with
`FORBID_ATTR: ['style']`, outside every advisory's preconditions), Zod and React Router (its advisories concern
server rendering; Starfall is a browser-only app). All three updated in #97, with Vite (the dev-server advisories,
including the critical one) and the `shadcn` CLI's dependencies (hono, express/body-parser, systeminformation,
cross-spawn, semver; never bundled). Left, build/dev only: minimatch under the `shadcn` CLI and the lint tools
(patched only in a major version they don't accept) and postcss-selector-parser under `@tailwindcss/typography`
(npm's only fix is a downgrade). Server: `dotnet list package --vulnerable --include-transitive` finds nothing in the
deployed application; System.Security.Cryptography.Pkcs is 10.0.13, so the old Pkcs advisory is resolved. The Aspire AppHost
(the local development launcher, never in an image) had advisories in packages it brings along; 13.6.5 has none (#109).

*2026-12-23:* two advisories were published on the evening of the 22nd. es-toolkit, which the chart component uses, is
updated (#113). postcss-selector-parser has a second one, and stays with minimatch for the reason above: both run only
when the web app is built or checked, on files of this repository. Four alerts of these two packages stay open, all
medium.

**Passwords on command lines (2026-12-22/23).** The health check of the kit's database, its admin script and several homelab
scripts passed a password or key as an argument. Every program on the computer can read the arguments of the others. They
now go through the environment, standard input or a private file. An update of the kit recreates the database container once.

**CORS (4B.2):** outside development the API allows no other origin (an empty default policy; the Vite dev server is
the only exception), and CORS runs before the access checks (#70, 17 tests). Checked on live: a preflight and a GET
from a foreign origin get no `Access-Control-Allow-Origin`. No change.
Free casts and short-rest pools reuse the character's combat write, which is behind the character gate.

Not done (Low, deferred with reasons):
- **Separate token key (`Players:TokenKey`).** The owner left it to us (2026-12-17); **decision: not set now.** Both keys
  live in the same `.env`, so a separate key adds no protection against a leaked `.env`, and setting it now would sign
  every player out for no gain. It matters only when the admin key changes: **when the admin key is ever rotated, set
  `Players__TokenKey` to the old admin key in the same change**, so player tokens stay valid. Never add the setting with
  an empty value: an empty key falls back to a random per-process key, which signs everyone out on every restart.
- **Per-visitor rather than per-account unlock limiter.**
- ~~`GET /api/elements/feats` answers 500.~~ Six content-management lists (classes, class features, sub-classes,
  feats, languages, spells) failed on any imported element; fixed in #92 (they skip elements without the parts they
  show; a test with an imported-style element per list fails 7 of 8 without the fix).

## 7. Disaster recovery rehearsal: RTO/RPO measured

`~/homelab/scripts/starlights-dr-rehearsal.sh [tag]` runs these steps:
1. `restore` the off-site backup (download, decrypt, checksum every file).
2. Start a new SQL Server 2022 container in network `starfall-dr` with random passwords, then RESTORE and DBCC CHECKDB.
3. Check the counts against the manifest.
4. Start the API image on the restored database, with the restored pictures and homebrew.
5. Read every character through the API.
6. Remove everything.

Production and the test copy are never touched.

| Run (2026-12-16) | Backup | Engine | Download+decrypt | SQL up | Restore | CHECKDB | API up | Reads | **Total (data RTO)** |
|---|---|---|---|---|---|---|---|---|---|
| 14:48 | 05:15 (9 h old) | CU27 image | 7 s | 11 s | 8 s | 3 s | 5 s | 14 s | **48 s** |
| 15:02 | same | CU27 image | — | — | — | — | — | — | **105 s** (host busy: other sessions building) |
| 15:12 | same | **CU28 image** | — | — | — | — | — | 2 s | **27 s** |

Each run restored 31 characters, 1 campaign and 620 campaign entries, matching the manifest. CHECKDB was clean and the API listed every character.

Run again for the release on 2026-12-23 with the backup of the day before: **19 s**, the same counts, CHECKDB clean, every
character read. The off-site job itself is tested with `--local` (makes, encrypts, decrypts and checks a backup without uploading).

**RPO:** up to 24 h, accepted by the owner (2026-12-17). The off-site job runs nightly at 05:15. The weekly and pre-deploy copies are local only. Point-in-time restore isn't possible; the database is on SIMPLE recovery (B2).

**Clean-install RTO** (a new machine) was not measured. It adds the build: the kit's install took 2 min with a warm Docker cache (§9); a cold build takes longer.

Clean-install inputs:
- the four `.env` values and the htpasswd (owner's password manager);
- the off-site passphrase and the GitHub token (password manager);
- a clone of `CHassapis/Starfall` at the live commit;
- the Aurora Legacy / 5etools clones (downloaded again);
- the Tailscale serve/funnel lines (homelab README);
- the cron lines (nightly 03:30, off-site 05:15);
- the two Kuma push monitors (`~/.config/starfall-heartbeats`).

Rollback matrix:

| Change | Way back | Verified |
|---|---|---|
| Web / API code | `starlights-web/backend:rollback-<sha>` images (tagged at each deploy) + `up -d --no-deps --force-recreate` | used in earlier deploys |
| Database migration / data | the deploy's verified `…-pre-<what>.bak`, kept 7 days; after that the off-site history (14 daily + 12 monthly) | off-site path: 2026-12-16 and 2026-12-23 |
| Content import | the pre-deploy `.bak` | earlier deploys |
| SQL Server engine | image tag `mcr.microsoft.com/mssql/server:rollback-cu27`; database files stay 2022-format within CUs (not tried) | not tried |

## 8. Performance baseline

**Measured again on 2026-12-23** on a copy of live with the release's code and books, same host, load 3 to 4 (p50 / p95):

| Request | 16 December | 23 December |
|---|---|---|
| Character list | 45 / 77 ms | 32 / 39 ms |
| Character details, inventory, magic | 11–12 / 12–14 ms | 8–9 / 9–11 ms |
| Statistics | 48 / 60 ms | 28 / 31 ms |
| Features | 34 / 44 ms | 26 / 29 ms |
| Spellcasting | 51 / 63 ms | 37 / 41 ms |
| Builder choices | 68 / 87 ms | 67 / 73 ms |
| Item catalog, spell index | 2–3 / 2–12 ms | 2–4 / 2–7 ms |
| Compendium list | 111 / 197 ms | 99 / 177 ms |
| Campaign page | 67 / 85 ms | 58 / 75 ms |
| All 31 characters, details and statistics | 1.4 s | 1.1 s |
| 10 readers at once | 94 requests/s | 148 requests/s |

**What was slow was not in the first table: a pick.** On 22 December one took 27 to 62 seconds on the live server. Its event
logs had never been emptied (734,000 rows), so the database read 5,456 times a second from a disk that was 93 % busy, and the
rules ran up to 59 times for one pick. #108 empties the logs and runs the rules 5 to 7 times. Now, from the click until
the server has nothing left to do: a new character 1.7 to 2.2 s, a species 0.9 to 1.5 s, a class 1.1 s (2014 Wizard) to 5.6 s (2024
Fighter, which brings 156 entries, worked through one by one). The page shows the choices as they arrive.

The first measurement, 2026-12-16 15:05 on an isolated restored copy of live: 31 characters, the API image of that time, SQL Server
in its own container. The host's 1-minute load was ~5 on 12 threads, because other sessions were building. Each request
was sent sequentially, 30 times after the first; times are the client's wall clock.

| Request | First | p50 | p95 | Size |
|---|---|---|---|---|
| Character list | 60 ms | 45 ms | 77 ms | 6 KB |
| Character details / inventory / magic | 11 ms | 11–12 ms | 12–14 ms | ≤ 4 KB |
| Statistics | 49 ms | 48 ms | 60 ms | 9 KB |
| Features | 38 ms | 34 ms | 44 ms | 3 KB |
| Spellcasting | 876 ms | 51 ms | 63 ms | 5 KB |
| Builder choices | **13.6 s** (cold database) / 1.9 s (after an API restart) | 68 ms | 87 ms | 13 KB |
| Item catalog | 683 ms | 3 ms | 12 ms | 1.1 MB |
| Spell index | 8 ms | 2 ms | 2 ms | 427 KB |
| Compendium list | 132 ms | 111 ms | 197 ms | 2.3 MB |
| Campaign page | 138 ms | 67 ms | 85 ms | 1.7 MB |

- All 31 characters, details + statistics, sequentially: 1.4 s.
- 10 parallel readers × 20 statistics requests: 94 req/s, p50 92 ms, p95 145 ms.
- API restart to `/alive`: 3.0 s.
- Memory: API 337 MB, SQL Server 988 MB.

Findings, none of which needs work now:
- The first builder open after a *database* restart or restore is slow (~14 s) while SQL Server warms its cache. After an API-only restart it takes 1.9 s.
- The campaign page is 1.7 MB of JSON for one campaign with 620 entries, and it grows with the campaign. Watch it; consider paging when it passes ~5 MB.

Storage (2026-12-16):
- root filesystem 70% used;
- SQL backup folder 4.5 GB, pruned weekly;
- 23 `starlights-*` image tags, of which 16 are rollback tags, with no pruning rule;
- Docker build cache 16.9 GB (12.9 GB reclaimable, all projects).

Recommended rule: keep the rollback tags of the last 3 deploys, and prune the build cache monthly. Both are owner housekeeping and were not done here.

## 9. Installation and device matrix

| Target | How | Result |
|---|---|---|
| Linux, community kit | `deploy/installer-tests/docker_smoke.py --run`: isolated Compose project, random 127.0.0.1 port, `aurora-server` 5f948af3, warm build cache | **PASS** ×3: clean start + health; repeated setup keeps credentials and data; recovery with a stopped API keeps data. 2 min 5 s. Content download and browser flows not covered (`--skip-content`) |
| Windows / WSL2 / `setup.ps1` | PowerShell on Linux with a stand-in for WSL: the launcher parses, and hands over the right command | **unverified on Windows**: never run there (no Windows machine here) |
| Phones, PWA | earlier emulation (iPhone 13, Pixel 7) | **unverified on physical devices**: emulated only; a physical run needs the owner's phones |
| Desktop browsers | Playwright's Chromium, Firefox and WebKit (Safari's engine), 2026-12-23: all 46 pages at 1440 and 390 px, and the main interactions | **PASS** in all three: no errors, nothing empty, no sideways scrolling. Safari itself, on a Mac or an iPhone, is **unverified** |
| Linux, community kit, release code (2026-12-23 and 24) | the same test on the code of #113; a fresh install with books; an install of v0.11.1 with books and characters, updated, taken back, restored and updated again | **PASS**: 4 of 4; 2 min 6 s with a warm build cache; no data lost (V1_0_FINAL_VERIFICATION.md, §7) |

**Interface audit (2026-12-23, #113).** A static scan for controls without an action, then axe over the 46 pages and 82 opened
states (tabs, dialogs, guided steps) at both sizes, and a check of every text and background pair in the three themes.

| Found | Now |
|---|---|
| Build and Sheet in a character card's menu did nothing on a phone | they open the builder and the play sheet |
| Export, Delete and portrait buttons appeared only under a mouse pointer | always there on touch screens, and with the keyboard's focus |
| Controls without a name, pages without a main heading, skipped heading levels, also inside the books' texts | named; one main heading per page; the texts' headings follow the title above them |
| 26 kinds of text and background pairs under 4.5:1 (2.9 to 4.4) | none left |
| An unknown address or an error ended in the router's developer page | a page in Starfall's words, with a way on |
| A tab open during an update asked for files that were gone, and got `index.html` with status 200 | 404; the tab loads the site again at the page that was asked for |
| Upstream trial pages were reachable in the published app | development build only |

Two findings stay on purpose. Wide tables in campaign text can be scrolled on a phone; axe asks for a keyboard way in, which
browsers give by themselves (checked). And the battle bar shortens "Reaction" to "React" at phone width, while its name for
a screen reader is the full word.

## 10. Final integrated regression

The release's checks are in [V1_0_FINAL_VERIFICATION.md](V1_0_FINAL_VERIFICATION.md): all suites on the combined code, the private
gate with every real character, the life of a character from creation to a restored export, three browsers, the community kit,
the restore rehearsal and the live checks after the deploy.

## 11. Documentation, OpenAPI and licensing

Docs fixed in this pass:
- the handoff's verification recipe now uses the rehearsal script, replacing the deleted `mk2`/`pw` kits;
- the deployment skill now says `--no-deps` (without it the database container is recreated too) and notes the deleted PDF script;
- two stale Cloudflare comments.

OpenAPI: drift is enforced by CI. Which header opens what (`X-Player-Token`, `X-Admin-Key`) is described in `docs/api/README.md`;
the generated description does not repeat it.

**Owner decision, 2026-12-17: keep everything below as it is.** Nothing is removed or replaced for v1.0; the README's
licence and credits section stays the record. The options are kept for reference:

| Asset | In the repository | Options |
|---|---|---|
| `public/images` (5 upstream pictures, one with an artist's name in its file name) | from upstream Starlights | keep as now (README states no grant on record) · replace with the group's own or CC0 pictures · remove (pages fall back to the theme colours) |
| `public/portraits` (20 upstream portrait choices) | from upstream | keep · replace with CC0/own portraits · remove the gallery (players upload their own) |
| Sheet templates (27 Aurora PDFs, D&D logos in headers) | built in since 2026-10-14 | keep · blank the logo areas (field positions unchanged; the sheet comparison scripts still work) · make the logos optional per install |
| `public/art` background pictures | owner-approved 2026-10-16 | keep (approved) |

## 12. Pull requests

- #59: Phase 3 security. **Merged and live** (d5b23e31, 2026-12-16 15:14).
- #66: Phase 3 data integrity (D1, D2). **Merged and live** (79d6f4bf, 2026-12-17 02:16).
- #68: this report and the docs fixes. **Merged and live** with #66.
- #80, #82: the owner's decisions of 2026-12-17 (backup retention, licensing, token key, RPO, outside check). Merged.
- #84: HTTP access tests for Phase 2's DM tools and fight marks. Merged.
- #86: Content-Security-Policy. Merged, live 2026-12-22.
- #92: content-management lists answer on a real install. Merged, live 876a0cc6 (2026-12-22; verified backup first,
  character snapshot identical, `/api/elements/feats` 200, door 401, 0 API errors).
- #97: web dependency security updates (§6). Merged, live 2026-12-22.
- #98, #100: Phase 3 completed, the maintenance skill, README limitations. Merged.
- #107: the content update of community installs. #108: event logs and slow picks. Merged, live 2026-12-23.
- #109: the kit's health check, the development host's packages. Merged.
- #113: the final audit (§6, §9). Merged.

## 13. v1.0 recommendation

Phase 3 is complete. No critical or high finding is open. What is open is listed, with its reason: Windows and physical
devices are not verified, four medium advisories in build tools wait for upstream, and the owner's decisions of section 4.
