#!/usr/bin/env bash
# Prove that an image converts a PostgreSQL 15 data directory: once cleanly,
# once after being killed halfway. CI runs this on every pull request.
#
# Usage: scripts/test-db-upgrade.sh <image>
set -euo pipefail

image=${1:?Usage: test-db-upgrade.sh <image>}
name=theoros-upgrade-test-$$
env=(-e POSTGRES_USER=owner -e POSTGRES_PASSWORD=pw -e POSTGRES_DB=tracker)
trap 'docker rm -f "$name" >/dev/null 2>&1 || true; docker volume rm -f "$name" >/dev/null 2>&1 || true' EXIT

fail() { echo "FAILED: $*" >&2; docker logs --tail 40 "$name" >&2 || true; exit 1; }
start() { docker rm -f "$name" >/dev/null 2>&1 || true; docker run -d --name "$name" -v "$name:/var/lib/postgresql/data" "${env[@]}" "$@" >/dev/null; }
query() { docker exec "$name" psql -h 127.0.0.1 -U owner -d "${2:-tracker}" -tAc "$1"; }
wait_healthy() {
  for _ in $(seq 120); do
    [ "$(docker inspect -f '{{.State.Running}}' "$name")" = true ] || fail 'the container stopped'
    docker exec "$name" wget -q --spider http://127.0.0.1:3000/health 2>/dev/null && return
    sleep 0.5
  done
  fail 'not healthy within a minute'
}
app=(-e JWT_SECRET=upgrade-test-secret-0123456789abcdef -e TOTP_ENCRYPTION_KEY=00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff
     -e ADMIN_EMAIL=admin@example.com -e ADMIN_PASSWORD=upgrade-Test-1 "$image")

echo '==> Filling a PostgreSQL 15 database'
start postgres:15-alpine
until docker exec "$name" pg_isready -q -h 127.0.0.1 -U owner -d tracker; do sleep 0.5; done
docker exec -i "$name" psql -h 127.0.0.1 -U owner -d tracker -q -v ON_ERROR_STOP=1 <<'SQL'
CREATE ROLE reader LOGIN PASSWORD 'reader-password';
CREATE TABLE "Odd ""name" (id serial PRIMARY KEY, note text);
INSERT INTO "Odd ""name" (note) SELECT 'row ' || n || E'\nCREATE ROLE owner;\n' FROM generate_series(1, 200000) n;
CREATE TABLE parts (at date, n int) PARTITION BY RANGE (at);
CREATE TABLE parts_a PARTITION OF parts FOR VALUES FROM ('2026-01-01') TO ('2027-01-01');
INSERT INTO parts SELECT '2026-06-01', n FROM generate_series(1, 5000) n;
GRANT SELECT ON parts TO reader;
CREATE DATABASE second;
\connect second
CREATE TABLE kept AS SELECT 1 AS n;
SQL
checksum='SELECT md5(string_agg(id || note, $$|$$ ORDER BY id)) FROM "Odd ""name"'
before=$(query "$checksum")
docker kill "$name" >/dev/null # no clean shutdown: the conversion has to cope with that too

echo '==> Killing the conversion halfway'
start "${app[@]}"
until [[ "$(docker logs "$name" 2>&1)" == *'Backup written'* ]]; do
  [ "$(docker inspect -f '{{.State.Running}}' "$name")" = true ] || fail 'stopped before the backup'
  sleep 0.05
done
docker kill "$name" >/dev/null
docker run --rm --entrypoint sh -v "$name:/d" "$image" -c 'test -s /d/PG_VERSION && test ! -e /d/18' || fail 'the old data was not left in place'

echo '==> Converting'
start "${app[@]}"
wait_healthy
[ "$(query 'SHOW server_version_num' | cut -c1-2)" = 18 ] || fail 'not PostgreSQL 18'
[ "$(query "$checksum")" = "$before" ] || fail 'the rows differ'
[ "$(query 'SELECT count(*) FROM parts')" = 5000 ] || fail 'the partitions differ'
# A crash may skip a few numbers, but never hands one out twice
[ "$(query "SELECT nextval('\"Odd \"\"name_id_seq\"')")" -gt 200000 ] || fail 'the sequence restarted'
[ "$(query 'SELECT n FROM kept' second)" = 1 ] || fail 'the second database is missing'
[ "$(query "SELECT has_table_privilege('reader', 'parts', 'SELECT')")" = t ] || fail 'the role or its rights are missing'
docker exec "$name" sh -c 'test -s "$PGDATA/../15/PG_VERSION" && test -s "$PGDATA/../15/before-18.sql.gz" && test ! -e "$PGDATA/../PG_VERSION"' || fail 'the old files were not kept in 15/'

echo '==> Starting again'
docker restart -t 60 "$name" >/dev/null
wait_healthy
[ "$(docker logs "$name" 2>&1 | grep -c 'Converting the database')" = 1 ] || fail 'it converted twice'
[ "$(query "$checksum")" = "$before" ] || fail 'the rows differ after a restart'
echo 'OK'
