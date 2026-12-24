# Commands

```bash
# secrets: never printed, never on a command line (`ps` shows those to every process of the machine)
ENV=~/homelab/compose/starlights/.env
SA=$(grep -E '^STARLIGHTS_SA_PASSWORD=' $ENV | cut -d= -f2-); MASTER=$(grep -E '^STARLIGHTS_MASTER_PASSWORD=' $ENV | cut -d= -f2-)
sql() { SQLCMDPASSWORD="$SA" docker exec -e SQLCMDPASSWORD starlights-db /opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -b -h -1 -W -Q "$1"; }

# backup before a deploy
bak="/var/opt/mssql/backup/starlights-$(date +%Y%m%d-%H%M%S)-pre-<what>.bak"
sql "BACKUP DATABASE starlights TO DISK = N'$bak' WITH COPY_ONLY, INIT, CHECKSUM"; sql "RESTORE VERIFYONLY FROM DISK = N'$bak' WITH CHECKSUM"
docker tag starlights-web:latest starlights-web:rollback-<old>; docker tag starlights-backend:latest starlights-backend:rollback-<old>

# admin token and status
TOKEN=$(printf '{"password":"%s"}' "$MASTER" | curl -fsS -X POST -H 'Content-Type: application/json' -d @- http://127.0.0.1:8093/api/admin/unlock | python3 -c 'import json,sys;print(json.load(sys.stdin)["token"])')
curl -fsS -H @<(printf 'X-Player-Token: %s\n' "$TOKEN") http://127.0.0.1:8093/api/admin/status   # commit, migrations, counts

# re-import (after an importer change): --update re-creates only the elements whose stored XML differs
cd ~/homelab/scripts; for i in AuroraLegacy.index pull-requests homebrew starlights 5etools; do ./starlights-admin.sh import $i --update; done; ./starlights-admin.sh reprocess

# character snapshot (before/after must match)
STARLIGHTS_MASTER_PASSWORD="$MASTER" python3 ~/homelab/scripts/starlights-snapshot.py http://localhost:8093/api > before.json

# the printed sheets the test copy's web app makes, against the form values of Aurora's own PDFs
~/homelab/scripts/starlights-test-copy.sh compare-sheet

# web tests from a worktree $W (packages and the built API client from the main checkout, read-only)
M=~/starlights/src/frontend; F=/w/src/frontend; A=apps/builder-app; C=packages/api-client
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -e CI=1 -v "$W:/w" -v "$M/node_modules:$F/node_modules:ro" \
  -v "$M/$A/node_modules:$F/$A/node_modules:ro" -v "$M/$C/node_modules:$F/$C/node_modules:ro" -v "$M/$C/dist:$F/$C/dist:ro" \
  --tmpfs $F/$A/node_modules/.vite:mode=1777 --tmpfs $F/$A/node_modules/.vite-temp:mode=1777 --tmpfs $F/$A/.tmp:mode=1777 \
  -w $F/$A node:22-slim npx vitest run   # one file: … vitest run src/lib/rules/battle.test.ts
# then remove the empty mount points Docker made in the worktree
docker run --rm -v "$W/src/frontend:/f" -w /f alpine rmdir $A/node_modules $A/.tmp node_modules $C/node_modules $C/dist

# rollback (before cleanup)
git -C ~/starlights checkout <old>; docker tag starlights-backend:rollback-<old> starlights-backend; docker tag starlights-web:rollback-<old> starlights-web
docker compose up -d --no-deps --force-recreate starlights-api starlights-web   # database: restore the .bak only if needed
```
Nightly at 03:30 (`starlights-nightly.sh`: pulls and imports content) and off-site backup at 05:15 run from cron:
don't deploy or import across them.

```bash
# a throwaway copy of live data beside everything else (no test copy, nothing live touched): the newest off-site backup on a
# SQL Server and API of its own; prints a 127.0.0.1 port, leaves an admin token in its folder (mode 600).
# API_IMAGE=starlights-backend:<tag> runs another build on that data.
~/homelab/scripts/starlights-dr-rehearsal.sh --keep
docker rm -f starfall-dr-api starfall-dr-sql; docker network rm starfall-dr   # afterwards; its folder belongs to the container's user

# the community kit on a disposable install (own project, random 127.0.0.1 port). To try update.sh: clone from GitHub and set
# another port first, 8093 is live
python3 deploy/installer-tests/docker_smoke.py --run
```
