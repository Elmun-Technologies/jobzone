#!/usr/bin/env bash
# Run full-migration + competing-transaction tests on an isolated, disposable
# local PostgreSQL 15+ cluster. Set PG_BIN if pg_ctl/initdb/postgres are not in
# PATH or /usr/lib/postgresql/*/bin.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ -z "${PG_BIN:-}" ]]; then
  if command -v pg_ctl >/dev/null 2>&1; then
    PG_BIN="$(dirname "$(command -v pg_ctl)")"
  else
    for candidate in /usr/lib/postgresql/*/bin; do
      if [[ -x "$candidate/pg_ctl" ]]; then
        PG_BIN="$candidate"
      fi
    done
  fi
fi

: "${PG_BIN:?Set PG_BIN to a local PostgreSQL bin directory containing initdb, pg_ctl and postgres}"
for bin in initdb pg_ctl postgres; do
  [[ -x "$PG_BIN/$bin" ]] || {
    echo "Missing executable $PG_BIN/$bin" >&2
    exit 1
  }
done

tmp="$(mktemp -d "${TMPDIR:-/tmp}/jobzone-concurrency.XXXXXXXX")"
started=0
cleanup() {
  if [[ "$started" == 1 ]]; then
    "$PG_BIN/pg_ctl" -D "$tmp/data" -m immediate -w stop >/dev/null 2>&1 || true
  fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT

"$PG_BIN/initdb" -D "$tmp/data" -A trust --no-instructions >/dev/null
# Unix domain socket only: never opens a TCP port or contacts any remote DB.
"$PG_BIN/pg_ctl" -D "$tmp/data" -l "$tmp/postgres.log" \
  -o "-c listen_addresses='' -k $tmp -p 55439 -c fsync=off" -w start >/dev/null
started=1

cd "$root/webapp"
PGHOST="$tmp" PGPORT=55439 PGDATABASE=postgres \
  node --test tests-integration/withdrawal-concurrency.test.mjs
