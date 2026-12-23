#!/usr/bin/env bash
# Applies every migration in supabase/migrations/ to an empty Postgres, then
# supabase/seed.sql, then runs each test in supabase/tests/db/*.test.sql.
#
#   bash supabase/tests/db/run.sh                 # throwaway local cluster
#   DATABASE_URL=postgres://… bash supabase/tests/db/run.sh   # CI service
#   KEEP=1 bash supabase/tests/db/run.sh          # leave the cluster running
#
# Locally it needs the Postgres 15+ server binaries (initdb, pg_ctl) with the
# contrib extensions (pgcrypto, pg_trgm). bootstrap.sql stands in for what a
# Supabase project already has (auth, storage, pg_net, API roles).
#
# Each test file runs in its own transaction that is rolled back, so tests
# never see each other's rows. A test fails by raising an exception (a plain
# `assert` in a DO block is enough); the runner stops at the first failure.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
MIGRATIONS="$ROOT/supabase/migrations"

cleanup() { :; }
trap 'cleanup' EXIT

if [[ ( "${RESTORE_DRILL:-0}" == 1 || "${DISCOVERY_SCALE:-0}" == 1 ) && ( -n "${DATABASE_URL:-}" || -n "${KEEP:-}" ) ]]; then
  echo "RESTORE_DRILL and DISCOVERY_SCALE require a new disposable local database" >&2
  exit 2
fi
if [[ -z "${DATABASE_URL:-}" ]]; then
  PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
  [[ -x "$PGBIN/initdb" ]] || { echo "initdb not found (set PGBIN)" >&2; exit 2; }
  DATA="$(mktemp -d)"
  PORT="${PGPORT:-54331}"
  as_pg() {
    if [[ "$(id -u)" == 0 ]]; then runuser -u postgres -- "$@"; else "$@"; fi
  }
  [[ "$(id -u)" == 0 ]] && chown postgres "$DATA"
  # UTF8 like Supabase and the CI image: with the shell's empty locale initdb
  # would pick SQL_ASCII, where ILIKE's `_` matches one BYTE, not one letter.
  as_pg "$PGBIN/initdb" -D "$DATA" -U postgres -A trust -E UTF8 --locale=C >/dev/null
  as_pg "$PGBIN/pg_ctl" -D "$DATA" -o "-p $PORT -k /tmp -c listen_addresses='' -c wal_level=logical" \
    -l "$DATA/log" -w start >/dev/null
  if [[ -z "${KEEP:-}" ]]; then
    cleanup() { as_pg "$PGBIN/pg_ctl" -D "$DATA" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DATA"; }
  fi
  ADMIN_URL="postgresql://postgres@/postgres?host=/tmp&port=$PORT"
  psql "$ADMIN_URL" -qc "create database yolla_test" >/dev/null
  DATABASE_URL="postgresql://postgres@/yolla_test?host=/tmp&port=$PORT"
fi

PSQL=(psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1 --no-psqlrc)
DBNAME="$("${PSQL[@]}" -At -c 'select current_database()')"

echo "▸ bootstrap (Supabase stand-ins)"
sed "s/current_database_placeholder/\"$DBNAME\"/" "$HERE/bootstrap.sql" | "${PSQL[@]}" >/dev/null

echo "▸ migrations"
count=0
for f in "$MIGRATIONS"/*.sql; do
  # pg_net is a Supabase extension; bootstrap.sql provides its net schema.
  # Applied as the server applies them: not as a superuser (bootstrap.sql).
  if ! { echo 'set role yolla_migrator;'; sed '/create extension if not exists pg_net/d' "$f"; } |
    "${PSQL[@]}" --single-transaction -f - >/dev/null 2>"$HERE/.last-error"; then
    echo "  ✗ $(basename "$f")" >&2
    cat "$HERE/.last-error" >&2
    rm -f "$HERE/.last-error"
    exit 1
  fi
  count=$((count + 1))
done
rm -f "$HERE/.last-error"
echo "  ✓ $count migrations applied"

echo "▸ seed"
"${PSQL[@]}" -c 'set role yolla_migrator' -f "$ROOT/supabase/seed.sql" >/dev/null
echo "  ✓ seed.sql"

echo "▸ tests"
failed=0
for t in "$HERE"/*.test.sql; do
  [[ -e "$t" ]] || continue
  name="$(basename "$t" .test.sql)"
  if out=$({ echo "begin;"; cat "$HERE/helpers.sql" "$t"; echo; echo "rollback;"; } |
    "${PSQL[@]}" -f - 2>&1); then
    echo "  ✓ $name"
  else
    echo "  ✗ $name" >&2
    echo "$out" | sed 's/^/      /' >&2
    failed=$((failed + 1))
  fi
done

if [[ "$failed" -gt 0 ]]; then
  echo "$failed test file(s) failed" >&2
  exit 1
fi
echo "all database tests passed"
if [[ -n "${KEEP:-}" ]]; then echo "database left running: $DATABASE_URL"; fi

# Restore synthetic fixtures inside this runner's own temporary cluster.
# Never take a dump of an externally supplied DATABASE_URL.
if [[ "${RESTORE_DRILL:-0}" == 1 ]]; then
  echo "▸ disposable backup, restore and 10k job search"
  "${PSQL[@]}" -f "$HERE/helpers.sql" -f "$HERE/restore-seed.sql" >/dev/null
  psql "$ADMIN_URL" -X -q -v ON_ERROR_STOP=1 -c 'create database yolla_recovered'
  RECOVERED="postgresql://postgres@/yolla_recovered?host=/tmp&port=$PORT"
  "$PGBIN/pg_dump" -Fc -d "$DATABASE_URL" |
    "$PGBIN/pg_restore" --exit-on-error --single-transaction -d "$RECOVERED"
  psql "$RECOVERED" -X -q -v ON_ERROR_STOP=1 -f "$HERE/restore-check.sql"
  echo "  ✓ recovery and search checks"
fi
if [[ "${DISCOVERY_SCALE:-0}" == 1 ]]; then
  echo "▸ 100k listings and 1M standalone index records"
  if [[ "${RESTORE_DRILL:-0}" != 1 ]]; then
    "${PSQL[@]}" -f "$HERE/helpers.sql" >/dev/null
  fi
  "${PSQL[@]}" -f "$HERE/discovery-scale.sql" >/dev/null
fi
