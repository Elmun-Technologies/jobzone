#!/usr/bin/env bash
# Yolla — post-deploy smoke test.
#
# Checks a live Supabase project (and optionally the web app) from the
# outside, with only the public anon key: are the migrations the clients
# need applied, are the edge functions deployed and their secrets set, are
# the sign-in providers on. It never writes anything and needs no secret.
#
#   SUPABASE_URL=https://xxxx.supabase.co \
#   SUPABASE_ANON_KEY=eyJ... \
#   WEB_URL=https://yolla.uz \            # optional
#   bash scripts/smoke-test.sh
#
# Exit code: 0 when every check passes, 1 otherwise. Each line says what to
# do about a failure; docs/go-live-checklist.md has the full steps.

set -u

URL="${SUPABASE_URL:-}"
KEY="${SUPABASE_ANON_KEY:-}"
WEB="${WEB_URL:-}"

if [[ -z "$URL" || -z "$KEY" ]]; then
  echo "Set SUPABASE_URL and SUPABASE_ANON_KEY (Project Settings → API)." >&2
  exit 2
fi
URL="${URL%/}"

pass=0
fail=0
ok() { echo "  ✅ $1"; pass=$((pass + 1)); }
bad() { echo "  ❌ $1"; echo "     → $2"; fail=$((fail + 1)); }

# HTTP status of a request; the body goes to $BODY.
BODY="$(mktemp)"
trap 'rm -f "$BODY"' EXIT
status() {
  curl -s -o "$BODY" -w '%{http_code}' --max-time 20 \
    -H "apikey: $KEY" -H "Authorization: Bearer $KEY" "$@"
}

echo "Database (REST, anon key)"

code=$(status "$URL/rest/v1/job_feed?select=id&status=eq.open&limit=1")
if [[ "$code" == 200 ]]; then
  ok "job_feed is readable"
else
  bad "job_feed returned HTTP $code" "run: supabase db push"
fi

code=$(status -X POST -H 'Content-Type: application/json' -d '{}' \
  "$URL/rest/v1/rpc/feed_marketplace_stats")
if [[ "$code" == 200 ]]; then
  ok "0099 feed aggregates are in place"
else
  bad "feed_marketplace_stats() returned HTTP $code (0099 missing)" \
    "run: supabase db push"
fi

code=$(status -X POST -H 'Content-Type: application/json' -d '{}' \
  "$URL/rest/v1/rpc/listing_payment_required")
if [[ "$code" == 200 ]]; then
  if grep -q false "$BODY"; then
    ok "0100 free posting is on (listing_payment_required = false)"
  else
    bad "listing_payment_required() = $(cat "$BODY")" \
      "posting is set to paid: platform_settings['listing_payment'].required"
  fi
else
  bad "listing_payment_required() returned HTTP $code (0100 missing)" \
    "run: supabase db push"
fi

# The newest migration a client depends on: the shared skills catalog is
# written only through ensure_skills() (0104), which signed-in users alone may
# call. Missing → 404; present and locked → 401/403; callable with the bare
# anon key → the grant is wrong.
code=$(status -X POST -H 'Content-Type: application/json' \
  -d '{"p_names":[]}' "$URL/rest/v1/rpc/ensure_skills")
case "$code" in
  401 | 403) ok "0104 skills RPC is in place and refuses anonymous calls" ;;
  404) bad "ensure_skills() is missing (0104 not applied)" \
    "run: supabase db push" ;;
  200 | 204) bad "ensure_skills() answers the anon key" \
    "re-run 0104: it must be granted to authenticated only" ;;
  *) bad "ensure_skills() returned HTTP $code" \
    "check the database logs; expected 401 for the anon key" ;;
esac

code=$(status "$URL/rest/v1/job_categories?select=id&limit=1")
if [[ "$code" == 200 ]] && grep -q '"id"' "$BODY"; then
  ok "job categories are seeded"
else
  bad "job_categories is empty or unreadable (HTTP $code)" \
    "apply supabase/seed.sql or add categories in admin → Kategoriyalar"
fi

echo
echo "Auth providers"

code=$(status "$URL/auth/v1/settings")
if [[ "$code" == 200 ]]; then
  for p in email google apple phone; do
    if grep -q "\"$p\":true" "$BODY"; then
      ok "$p sign-in is enabled"
    else
      bad "$p sign-in is off" \
        "Authentication → Providers → $p (go-live §4)"
    fi
  done
else
  bad "auth settings returned HTTP $code" "check SUPABASE_URL"
fi

echo
echo "Edge functions (called with no secret and no user: 401 = deployed and locked)"

# The shared-secret functions answer 503 when EDGE_SHARED_SECRET is unset —
# they refuse to run open — and 404 when the function is not deployed. The
# last three serve signed-in users (account deletion, the AI assists) and
# refuse the bare anon key the same way.
for fn in notify-dispatch push-dispatch send-notification saved-search-alerts \
  lifecycle-email telegram-channel-post telegram-webhook \
  delete-account parse-resume resume-agent generate-job-content; do
  code=$(status -X POST -H 'Content-Type: application/json' -d '{}' \
    "$URL/functions/v1/$fn")
  case "$code" in
    401 | 400 | 403) ok "$fn is deployed and refuses an unsigned call" ;;
    503) bad "$fn is deployed but its secret is not set" \
      "supabase secrets set (go-live §2), then redeploy $fn" ;;
    404) bad "$fn is not deployed" "supabase functions deploy $fn" ;;
    *) bad "$fn answered HTTP $code" \
      "supabase functions logs $fn (expected 401 without a secret)" ;;
  esac
done

# The Send-SMS auth hook reports errors in a 200 body (the Auth hook
# contract), so an unsigned call answers 200 + "invalid webhook signature".
# Whether SEND_SMS_HOOK_SECRET matches shows only in its logs.
code=$(status -X POST -H 'Content-Type: application/json' -d '{}' \
  "$URL/functions/v1/send-sms-hook")
if [[ "$code" == 200 ]] && grep -q "invalid webhook signature" "$BODY"; then
  ok "send-sms-hook is deployed and refuses an unsigned call"
elif [[ "$code" == 404 ]]; then
  bad "send-sms-hook is not deployed" "supabase functions deploy send-sms-hook"
else
  bad "send-sms-hook answered HTTP $code" "supabase functions logs send-sms-hook"
fi

if [[ -n "$WEB" ]]; then
  WEB="${WEB%/}"
  echo
  echo "Web app"
  code=$(curl -s -o "$BODY" -w '%{http_code}' --max-time 20 "$WEB/uz")
  if [[ "$code" == 200 ]] && grep -qi yolla "$BODY"; then
    ok "$WEB/uz renders"
  else
    bad "$WEB/uz returned HTTP $code" \
      "Vercel: root directory webapp/, NEXT_PUBLIC_SUPABASE_* envs (§7)"
  fi
  code=$(curl -s -o "$BODY" -w '%{http_code}' --max-time 20 "$WEB/uz/jobs")
  if [[ "$code" == 200 ]]; then
    ok "$WEB/uz/jobs renders"
  else
    bad "$WEB/uz/jobs returned HTTP $code" "check the Vercel deployment logs"
  fi
fi

echo
echo "Passed: $pass   Failed: $fail"
[[ "$fail" -eq 0 ]]
