#!/usr/bin/env bash
# Move an existing nginx/server/dashboard/postgres/redis stack to the single
# container, keeping all data. The data directory itself is reused unchanged.
#
# Usage: bash scripts/migrate-to-single-container.sh --env=staging|prod|dev
set -euo pipefail

cd "$(dirname "$0")/.."
ENV=dev
for arg in "$@"; do case "$arg" in --env=*) ENV="${arg#--env=}" ;; esac; done

case "$ENV" in
  dev) PROJECT=$(basename "$PWD"); COMPOSE=(docker compose) ;;
  staging|prod) PROJECT=$ENV; COMPOSE=(docker compose -f "deploy/$ENV/docker-compose.yml" --env-file "deploy/$ENV/.env") ;;
  *) echo "Unknown environment: $ENV" >&2; exit 1 ;;
esac

OLD_DB=$(docker ps -q -f "label=com.docker.compose.project=$PROJECT" -f label=com.docker.compose.service=postgres)
if [ -z "$OLD_DB" ]; then
  echo "No running postgres container found for '$PROJECT'. Start the old stack first, or run ./scripts/manage.sh build --env=$ENV if there is nothing to migrate." >&2
  exit 1
fi

COUNTS='select (select count(*) from users), (select count(*) from projects), (select count(*) from annotations), (select count(*) from goals)'
old_sql() { docker exec "$OLD_DB" sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "$1"' _ "$1"; }

echo "==> Building the new image (the old stack keeps running)"
"${COMPOSE[@]}" build

echo "==> Writing a safety backup"
mkdir -p backups
BACKUP="backups/pre-migration_${ENV}_$(date +%Y%m%d_%H%M%S).dump"
docker exec "$OLD_DB" sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$BACKUP"
docker exec -i "$OLD_DB" pg_restore -l < "$BACKUP" | grep 'TABLE DATA public users' >/dev/null || { echo "Backup is not usable, nothing was changed" >&2; exit 1; }
echo "    $BACKUP ($(du -h "$BACKUP" | cut -f1))"

BEFORE=$(old_sql "$COUNTS")
EVENTS_BEFORE=$(old_sql 'select count(*) from events')

echo "==> Stopping the old stack (volumes and data are kept)"
"${COMPOSE[@]}" down --remove-orphans --timeout 60
if [ -n "$(docker ps -q -f "id=$OLD_DB")" ]; then
  echo "The old PostgreSQL is still running. Stopping here: two servers on one data directory would corrupt it." >&2
  exit 1
fi

echo "==> Starting the single container"
"${COMPOSE[@]}" up -d --wait --wait-timeout 180

AFTER=$("${COMPOSE[@]}" exec -T app ut psql -tAc "$COUNTS")
EVENTS_AFTER=$("${COMPOSE[@]}" exec -T app ut psql -tAc 'select count(*) from events')
echo "    users|projects|annotations|goals: $BEFORE -> $AFTER"
echo "    events: $EVENTS_BEFORE -> $EVENTS_AFTER"

# Buffered events are flushed during shutdown, so the count may grow but never shrink
if [ "$BEFORE" != "$AFTER" ] || [ "$EVENTS_AFTER" -lt "$EVENTS_BEFORE" ]; then
  echo "Row counts differ. Check before going further; the backup is in $BACKUP" >&2
  exit 1
fi
echo "Done. All data is in place."
