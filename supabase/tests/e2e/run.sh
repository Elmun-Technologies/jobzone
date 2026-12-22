#!/usr/bin/env bash
# Fresh Docker stack. No hosted project, pre-existing accounts or credentials.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE"
TEST_DB_PASSWORD="$(node -p 'crypto.randomUUID()')"
TEST_JWT_SECRET="$(node -p 'crypto.randomUUID()')"
TEST_SMS_SECRET="v1,whsec_$(node -p 'require("crypto").randomBytes(32).toString("base64")')"
export TEST_DB_PASSWORD TEST_JWT_SECRET TEST_SMS_SECRET
project="yolla-test-$(node -p 'crypto.randomUUID()')"
stack=(docker compose --env-file /dev/null -f compose.yaml -p "$project")
cleanup() { "${stack[@]}" down --volumes; }
trap cleanup EXIT

wait_for() {
  for _ in {1..60}; do
    if curl --noproxy 127.0.0.1 -fs --max-time 2 "$1" >/dev/null; then return; fi
    sleep 1
  done
  echo "Timed out waiting for $1" >&2
  return 1
}

"${stack[@]}" up --wait -d db
psql=("${stack[@]}" exec -T db psql -U postgres -d yolla_test -X -q -v ON_ERROR_STOP=1)
sed 's/current_database_placeholder/yolla_test/' ../db/bootstrap.sql | "${psql[@]}"
# Replace the empty SQL-test auth table before any project migrations
# reference it. GoTrue owns the schema and provisions its real user tables.
"${psql[@]}" <<SQL
drop table auth.users;
alter schema auth owner to supabase_auth_admin;
alter function auth.uid() owner to supabase_auth_admin;
alter function auth.role() owner to supabase_auth_admin;
alter function auth.email() owner to supabase_auth_admin;
alter function auth.jwt() owner to supabase_auth_admin;
alter role supabase_auth_admin login password '$TEST_DB_PASSWORD';
alter role supabase_auth_admin set search_path = auth;
alter role authenticator password '$TEST_DB_PASSWORD';
SQL
"${stack[@]}" up -d auth
wait_for http://127.0.0.1:55321/health

# Match db/run.sh. pg_net is a test stand-in so triggers never send requests.
{
  echo "set client_min_messages = warning;"
  for file in ../../migrations/*.sql; do
    echo 'begin;'
    sed '/create extension if not exists pg_net/d' "$file"
    echo
    echo 'commit;'
  done
  cat ../../seed.sql
} | "${psql[@]}" >/dev/null

"${stack[@]}" up -d rest
wait_for http://127.0.0.1:55322/
node hiring.mjs

# Sign up the reviewer before the isolated server assigns their admin role.
TEST_REVIEWER_PASSWORD="$(node -p 'crypto.randomUUID()')"
export TEST_REVIEWER_PASSWORD
node --input-type=module -e '
  import { register } from "./client.mjs";
  await register("job_seeker", {
    email: "reviewer@example.com",
    password: process.env.TEST_REVIEWER_PASSWORD,
  });
'
"${psql[@]}" < claim-fixture.sql
node company-claims.mjs

"${stack[@]}" run --rm -T --no-deps otp
