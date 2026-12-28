# Self-hosted backend (Dokploy)

The backend no longer runs on Supabase Cloud. It runs on our own server as
the open-source Supabase stack (Postgres, Auth, PostgREST, Realtime, Storage,
Edge Runtime, Studio), deployed with Dokploy. Both clients keep the same SDK
and code; only the URL and the anon key changed.

| What | Where |
|---|---|
| API (clients talk to this) | `https://yolla-api.oymoysklad.com` |
| Web app (Next.js) | `https://yolla.oymoysklad.com` |
| Studio (DB admin UI) | `https://yolla-api.oymoysklad.com/` — basic auth, `DASHBOARD_USERNAME` / `DASHBOARD_PASSWORD` |
| Dokploy | project **yolla** → compose **supabase** (stack) and application **web** (Next.js) |
| All secrets | Dokploy → yolla → supabase → Environment (never in git) |

The stack was created from Dokploy's **Supabase** template; the changes on
top of it are listed below so it can be rebuilt on a new server.

## What a deploy does

Every deploy of the compose runs the one-shot `migrate` service
(`deploy/self-hosted/migrate.sh`; Dokploy holds the same file as the file
mount `/volumes/migrate/migrate.sh` — keep the two equal). It:

1. clones `main` of this repo;
2. applies every `supabase/migrations/*.sql` the database has not seen yet,
   one transaction per file, and records it in
   `supabase_migrations.schema_migrations` (the table the Supabase CLI uses);
3. loads `supabase/seed.sql` (idempotent);
4. writes the DB-side secrets into `private.app_secrets`
   (`notify_dispatch_url`, `telegram_channel_post_url`, `lifecycle_email_url`
   → `http://functions:9000/…` on the internal network, `edge_shared_secret`,
   and `telegram_gateway_token` when set);
5. schedules the pg_cron job `yolla-alerts` every 15 min:
   `publish_due_jobs()`, then `saved-search-alerts` (go-live §5); migration
   0161 adds `yolla-channel-posts` every minute (vacancies owed to the
   Telegram channels) and `yolla-telegram-webhook` hourly (keeps the bot's
   webhook connected; both replace 0108's `yolla-telegram-digest`) and 0110
   adds `yolla-job-import` every 2 minutes (the vacancy import, below);
6. copies `supabase/functions/*` next to the runtime's `main` router.

So shipping a migration or an edge-function change is: merge to `main`, then
**Deploy** the compose in Dokploy. `supabase db push` and
`supabase functions deploy` are no longer used. Check the result in the
`migrate` container's logs (`migrations applied this run: N`, then `done`).

The web app deploys from `main` too (Dokploy application **web**,
`NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` /
`SUPABASE_SERVICE_ROLE_KEY` in its Environment). `NEXT_PUBLIC_*` values are
baked in at build time: redeploy after changing them.

The Flutter builds take the URL and anon key as `--dart-define`s
(`.github/workflows/android-apk.yml`, `web-deploy.yml`). The anon key is
client-safe by design (RLS), so it is passed inline.

## Changes on top of the Dokploy template

- `name:` of the compose set to the app name (`yolla-supabase-oszyi3`).
- Domain `yolla-api.oymoysklad.com` → service `api-gw`, port 8000, HTTPS
  (Let's Encrypt).
- Environment: `SUPABASE_HOST`, `SUPABASE_PUBLIC_URL`, `API_EXTERNAL_URL`
  (`…/auth/v1`) on the API domain; `SITE_URL=https://yolla.oymoysklad.com`;
  `ADDITIONAL_REDIRECT_URLS=https://yolla.oymoysklad.com/**,io.jobzone.jobzone://**,http://localhost:3000/**`;
  plus the Yolla block at the end (`WEBAPP_URL`, `EDGE_SHARED_SECRET` and the
  optional integration keys below).
- `functions` service: passes `EDGE_SHARED_SECRET`, `WEBAPP_URL`
  (also as `WEB_ORIGIN` / `NEXT_PUBLIC_SITE_URL`) and the integration keys.
  `EMAIL_FROM`, `EMAIL_API_BASE` and `RAHMAT_*` are left out on purpose: the
  code falls back only when they are *unset*, so an empty value would break
  it — add them when they get a real value.
- `functions/main/index.ts` (the runtime's router, a file mount of the
  compose, not in this repo): `EdgeRuntime.userWorkers.create` also gets
  `cpuTimeSoftLimitMs: 30000` and `cpuTimeHardLimitMs: 40000`. The template
  passes none, and the runtime's default CPU budget killed `job-import`
  ~2 s into every run ("CPU time hard limit reached … request has been
  cancelled by supervisor" in the `functions` logs). Wall time stays 60 s.
  After editing the mount: **Deploy** the compose (it writes the file), then
  restart the `functions` container.
- `auth` service: Send-SMS hook and Google provider settings, off by default.
- `migrate` service (see above), after `db`, `auth` and `storage` are healthy.

## Turning integrations on

Two keys are entered in the admin panel, with no deploy: **admin →
Integratsiyalar** takes the Claude API key and the Telegram bot token, tests
each against its service before saving it, and every function picks the new
value up within a minute (0111). The env vars of the same name
(`ANTHROPIC_API_KEY`, `TELEGRAM_BOT_TOKEN`) still work as a fallback; a key
saved in the panel wins over them. The same page picks two Claude models
(0161): one for the agents (Opus 5.6 by default) and one for the vacancy
import (Opus 5.6 by default too), which makes most of the calls and so decides
the bill: turn that one down to Sonnet 5.6 or Haiku 5.5 to spend less. Anthropic keeps requests to Opus 5.6 for 30 days; an account under
zero data retention cannot use it.

Everything else is set in the compose Environment in Dokploy, then **Deploy**.

| Feature | Set | Notes |
|---|---|---|
| Auth emails (confirm, password reset) | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_ADMIN_EMAIL`, `SMTP_SENDER_NAME`; then `ENABLE_EMAIL_AUTOCONFIRM=false` | Until SMTP is set, email sign-ups are auto-confirmed and password reset mails are not sent. |
| Telegram OTP sign-in (legacy PG hook, see [HTTP delivery](auth-release.md) for Eskiz) | `TELEGRAM_GATEWAY_TOKEN`, `SEND_SMS_HOOK_ENABLED=true` | The hook is the DB function `public.send_sms_telegram` (`SEND_SMS_HOOK_URI` is already set); the deploy writes the token into `private.app_secrets`. |
| Phone confirmation | `ENABLE_PHONE_AUTOCONFIRM=false` | Must be off (with 0152 applied). While it is on, a signed-in user can attach anybody's number without a code. Check: `phone_autoconfirm` is `false` in `https://yolla-api.oymoysklad.com/auth/v1/settings`. |
| Google sign-in | `GOOGLE_ENABLED=true`, `GOOGLE_CLIENT_ID`, `GOOGLE_SECRET` | Authorized redirect URI in Google Cloud: `https://yolla-api.oymoysklad.com/auth/v1/callback`. |
| Product emails (welcome, digests) | `RESEND_API_KEY`, and add `EMAIL_FROM` to the env **and** to the `functions` service | Needs a DKIM/SPF/DMARC-verified sending domain. |
| Telegram bot / channels | admin → Integratsiyalar (or `TELEGRAM_BOT_TOKEN`; `TELEGRAM_WEBHOOK_SECRET` optional) | Saving the token in the panel connects the webhook at once. Nothing else to wire: the webhook (`https://yolla-api.oymoysklad.com/functions/v1/telegram-webhook`) is set by the hourly digest run or on opening admin → Telegram kanallar, and its secret is derived from the token when `TELEGRAM_WEBHOOK_SECRET` is empty. See "Telegram channels" below. |
| AI writing assist, vacancy import | admin → Integratsiyalar (or `ANTHROPIC_API_KEY`) | The import collects posts without it, but reads none. The panel says so when the account has no credit. |
| Push | `FCM_SERVICE_ACCOUNT` (JSON) | |
| Calls | `AGORA_APP_ID`, `AGORA_APP_CERTIFICATE` | |
| Payments | `PAYME_KEY`, `CLICK_SERVICE_ID`, `CLICK_SECRET_KEY`, `PAYMENT_WEBHOOK_SECRET` | Merchant callback URLs: `https://yolla-api.oymoysklad.com/functions/v1/` + `payme-merchant`, `click-merchant`, …. |

`.github/workflows/telegram-otp-setup.yml` drives the Supabase Cloud
Management API and does not apply to this server; use the table above.

## Backups

The database lives in the compose's `files/volumes/db/data` on the server,
storage objects in `files/volumes/storage`. Set up a Dokploy backup (or a
`pg_dump` cron) before real users arrive.

## Telegram channels (0101, 0108)

1. Create the bot with @BotFather and save its token in admin →
   Integratsiyalar. The token is checked and the webhook connected at once;
   admin → Telegram kanallar shows the bot's state.
2. Create the channels (a bot cannot create a channel) and add the bot to
   each as an administrator with the right to post. Each channel appears in
   admin → Telegram kanallar → "Yangi kanallar" by itself.
3. Pick its trade, region and language there (the region and language are
   pre-filled from the channel's name) and approve. From then on:
   - a trade or region channel gets every new vacancy of its trade/region,
     one post each, in the channel's language;
   - the main channel (no trade, no region) gets one digest an hour listing
     the vacancies opened since the last one.
4. Removing the bot from a channel, or taking its right to post, switches
   the channel off and the admin page says why.

## Vacancy import (0110)

The platform gathers vacancies from public sources by itself and opens them;
nobody presses anything.

1. The Claude API key must be saved in admin → Integratsiyalar. Without it
   posts are collected and wait.
2. Admin → *Eʼlon importi* → *Manbalar qoʻshish*: paste the channels and
   links, one per line (`@kanal`, `t.me/kanal`, an RSS feed, a page that
   lists vacancies) and add them all. Only public channels can be read
   (their `t.me/s/<name>` page); the bot does not have to be in them.
3. From then on the cron `yolla-job-import` calls the `job-import` function
   every 2 minutes. A run reads the sources that are due (each every
   `interval_minutes`, 30 by default), reads the waiting posts with Claude,
   8 at a time, and stops within 50 s — the edge runtime kills a worker at
   60 s — leaving the rest for the next run. A vacancy is opened at once and
   so reaches both apps, the Telegram network and the alerts.

What still waits for a person, under *Tasdiq kutayotgan vakansiyalar*: an
advert with a fraud signal (0106), and everything from a source switched to
*Tekshiruvga qoʻyish*.

Where to look when nothing arrives: the source's row shows its last read and
its error ("no public posts page" = a private channel or a wrong name);
"Navbatda" growing means the model is not reading (no key, a rate limit — the
`functions` container log says `job-import: model API refused …`);
*Oʻqib boʻlmagan postlar* lists posts that failed three times.
`JOB_IMPORT_CONCURRENCY` (default 8, max 16) is the number of posts read at
once; to change it, add it to the env **and** to the `functions` service.
