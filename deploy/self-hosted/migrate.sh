#!/bin/sh
# One-shot job of the Yolla backend stack: on every deploy it pulls the repo,
# applies the migrations the database has not seen yet (one transaction per
# file, recorded in supabase_migrations.schema_migrations, the same table the
# Supabase CLI uses), reloads the reference seed, wires the DB-side secrets and
# the cron job, and copies the edge functions next to the runtime's router.
set -eu

: "${REPO_URL:=https://github.com/Elmun-Technologies/jobzone}"
: "${REPO_BRANCH:=main}"

apk add --no-cache git >/dev/null

rm -rf /tmp/src
git clone --quiet --depth 1 --branch "$REPO_BRANCH" "$REPO_URL" /tmp/src
echo "repo: $(git -C /tmp/src rev-parse --short HEAD) ($REPO_BRANCH)"

PSQL="psql -X -q -v ON_ERROR_STOP=1"

$PSQL <<'SQL'
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version text primary key,
  statements text[],
  name text
);
SQL

applied=0
for f in /tmp/src/supabase/migrations/*.sql; do
  base=$(basename "$f" .sql)
  version=${base%%_*}
  name=${base#*_}
  done_already=$($PSQL -tAc "select 1 from supabase_migrations.schema_migrations where version = '$version'")
  [ "$done_already" = "1" ] && continue
  echo "apply $base"
  $PSQL --single-transaction -f "$f"
  $PSQL -c "insert into supabase_migrations.schema_migrations (version, name) values ('$version', '$name')"
  applied=$((applied + 1))
done
echo "migrations applied this run: $applied"

$PSQL -f /tmp/src/supabase/seed.sql
echo "seed loaded"

# DB-side secrets read by the notify / channel-post / lifecycle-email triggers.
# The functions runtime is reachable from the database on the compose network.
if [ -n "${EDGE_SHARED_SECRET:-}" ]; then
  $PSQL -v secret="$EDGE_SHARED_SECRET" <<'SQL'
insert into private.app_secrets (name, value) values
  ('notify_dispatch_url',       'http://functions:9000/notify-dispatch'),
  ('telegram_channel_post_url', 'http://functions:9000/telegram-channel-post'),
  ('lifecycle_email_url',       'http://functions:9000/lifecycle-email'),
  ('edge_shared_secret',        :'secret')
on conflict (name) do update set value = excluded.value;
SQL
  echo "app_secrets set"
fi

if [ -n "${TELEGRAM_GATEWAY_TOKEN:-}" ]; then
  $PSQL -v token="$TELEGRAM_GATEWAY_TOKEN" <<'SQL'
insert into private.app_secrets (name, value) values ('telegram_gateway_token', :'token')
on conflict (name) do update set value = excluded.value;
SQL
  echo "telegram gateway token set"
fi

# Every 15 min: publish due scheduled drafts, then run the saved-search and
# followed-company alerts (the function also sends the email digest).
$PSQL <<'SQL'
create extension if not exists pg_cron;
select cron.schedule(
  'yolla-alerts', '*/15 * * * *',
  $job$
    select public.publish_due_jobs();
    select net.http_post(
      url := 'http://functions:9000/saved-search-alerts',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-edge-secret', (select value from private.app_secrets where name = 'edge_shared_secret')
      )
    );
  $job$
);
SQL
echo "cron scheduled"

# Edge functions: keep the runtime's own main/ router, refresh everything else.
if [ -d /functions ]; then
  for d in /tmp/src/supabase/functions/*/; do
    n=$(basename "$d")
    [ "$n" = "main" ] && continue
    rm -rf "/functions/$n"
    cp -R "$d" "/functions/$n"
  done
  echo "functions synced: $(ls /tmp/src/supabase/functions | tr '\n' ' ')"
fi

echo "done"
