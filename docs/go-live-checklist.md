# Yolla — Go-Live Checklist

The deployment described in [Self-hosting](self-hosting.md) uses Dokploy
for the Supabase stack and the Next.js app. Follow the **Dokploy** steps for
that setup. The **Supabase Cloud** steps apply only to a separate managed
project. Work from the release commit, record the target environment and
take a restorable database and Storage backup before upgrading.

## Local checks before deployment

Run the [client checks](../README.md#start-here) and the following commands at
the repository root. The SQL suite uses a disposable PostgreSQL 15+ cluster
with local substitutes for Supabase services. It requires the server binaries
and contrib extensions.

```bash
bash scripts/check-migrations.sh
env -u DATABASE_URL bash supabase/tests/db/run.sh
bash supabase/tests/functions/run.sh
deno test supabase/functions/
```

Use [the browser checks](../webapp/README.md#browser-and-api-checks) and
[the authenticated hiring journey](../supabase/tests/e2e/README.md)
to verify both clients' shared database flow on isolated infrastructure.

### Local web load check

Use a clean checkout with no web environment files, third-party credentials
or remote backend configured. In one terminal, build and start Next.js with
Node 22.13+ (22.x) and pnpm 10.

```bash
cd webapp
export NEXT_PUBLIC_SUPABASE_URL='' NEXT_PUBLIC_SUPABASE_ANON_KEY=''
pnpm install --frozen-lockfile
pnpm build
pnpm start --hostname 127.0.0.1 --port 3000
```

In a second terminal at the repository root, run the following command.

```bash
node scripts/check-local-web-load.mjs 3000
```

The script accepts only a loopback port (default 3000). It warms up the home
and jobs pages once each for Uzbek, Russian and English. Four workers then
issue 120 GETs, 20 per route. The default local regression budget requires
HTTP 200, localized Yolla HTML and p95 response time at most 2 seconds on
**each** route. Each request times out after 5 seconds. Any error or missed
budget exits nonzero. Keep the commit, machine specs and output for comparison.
This measures rendering and delivery of empty states. Database capacity,
browser hydration, authenticated traffic and real-device latency need separate
tests. Stop the local server with Ctrl+C.

## 1. Database and release version

**Dokploy.** Compare the deployed file mount with
[`deploy/self-hosted/migrate.sh`](../deploy/self-hosted/migrate.sh). Deploy the
Supabase compose for the approved release branch (`REPO_BRANCH` defaults to
`main`). Verify the logged commit, applied migrations, seed, function sync
and final `done` message. The job applies missing versions in filename order,
reloads the seed, writes configured DB-side secrets, schedules alerts and
copies functions into the shared volume. Check the Edge Runtime sees the new
files. Verify DB and functions before switching the web app or mobile builds.

**Supabase Cloud only.** Confirm the linked target and inspect the plan before
applying it. Resolve gaps in older migration history on a restored copy first.
Review and apply the reference seed separately if needed.

```bash
supabase migration list --linked
supabase db push --dry-run
supabase db push
```

**Verify either target.** Compare all versions in the release checkout with
the recorded versions. There is no file for 0107. New versions
may be added after this checklist was written. For the release containing
`0130_job_search.sql`, there are 129 files. A matching highest
version alone can hide skipped migrations.

```bash
for file in supabase/migrations/*.sql; do
  base=${file##*/}
  echo "${base%%_*}"
done | LC_ALL=C sort
```

Run these read-only checks in the target database using the operator account.

```sql
select version from supabase_migrations.schema_migrations order by version;
select count(*) as categories from public.job_categories;
select to_regclass('public.jobs_open_feed_idx') as feed_index,
       to_regprocedure('public.my_screenings()') as candidate_screenings,
       to_regprocedure('public.integration_catalog()') as integration_catalog,
       to_regprocedure('public.public_plan_offers()') as plan_offers,
       to_regclass('public.job_search_feed') as keyword_feed;
select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'profiles'
   and column_name = 'desired_positions';
select name, kind from public.integration_catalog() order by ord;
```

Expect seeded categories, five non-null object names, the profile column and
a catalog of public and secret **names**. Older installs had duplicate
versions 0065, 0070 and 0078. Check that their replacements 0072, 0081 and
0082 landed. If a migration failed, inspect the logs and actual schema before
retrying. The self-hosted script records each version after its SQL commits.

| Migration | Release checks |
|---|---|
| 0108 | Confirm channel registration and the hourly main-channel digest. |
| 0109, 0114–0115, 0117–0120 | Check subscription switches, trials, promotions and quotas for each audience. Team seats were removed. |
| 0110, 0112, 0124, 0126 | Review the seeded active import sources and auto-publish settings before enabling external access or model spending. Verify stale and rejected posts stay out of the feed. |
| 0111, 0127 | Check the admin integration catalog and verify only public values appear in the site configuration. |
| 0113, 0116 | Check the employer bot draft and Telegram linking flow. |
| 0121, 0123, 0125 | Check the candidate notice, interview, scoring and expiration tasks. |
| 0122 | Verify the public feed respects the employer's phone visibility choice. |
| 0128 | Verify the [company ownership workflow](company-ownership.md) on an imported profile. Deploy the migration before the updated clients. |
| 0129 | Deploy the migration before the admin panel and clients. Check [public offers](plan-offers.md) with test codes. Existing codes remain private until explicitly published. |
| 0130 | Deploy the search view before the new clients. Publish a test job titled “Oʻqituvchi” for “Galaba” in staging. Compare results and counts for `galaba oqituvchi` and `ЎҚИТУВЧИ ҒАЛАБА`. Save the search before posting another match and verify the next eligible alert run. |

<details>
<summary>Earlier migration reference</summary>

| Migration | Adds |
|---|---|
| `0035_saved_searches` | `saved_searches` table (owner-scoped) |
| `0036_saved_search_alerts` | `last_alerted_at` watermark + `run_saved_search_alerts()` + `publish_due_jobs()` posted_at fix |
| `0044_profile_summary` / `0046_summary_ai_flag` | AI-assisted résumé "About me" + honesty flag |
| `0047_applicant_resume_access` | `is_job_owner`-gated view so an employer can read an applicant's résumé fields |
| `0048_applicant_job_status` | keeps a seeker's application to a since-closed job (e.g. hired) visible instead of dropped |
| `0049_resume_subtables_lockdown` | closes a pre-existing gap — résumé sub-tables (experiences/educations/certifications/skills) were readable by any signed-in user; now owner or a recruiter with a real relationship only |
| `0050_recommended_candidates` / `0051_recommended_jobs` | the two-way match: employer sees candidates for a new posting, seeker sees jobs matched to their résumé (same scoring, one shared algorithm per side) |
| `0052_dismissed_jobs` | lets a seeker archive a job out of their browse feed |
| `0073_rls_hardening` | closes two residual RLS gaps: an applicant could forge their own application's initial status, and a sender could move their own message into a conversation they're not a member of |
| `0074_telegram_gateway_api_host` | points the database OTP hook to the API host `gatewayapi.telegram.org` |
| `0075_listing_tier_upgrade` | lets an employer buy a higher tier for a vacancy that is already live (until this, `create_listing_order` accepted drafts only, so the web "Reklama" page on every open vacancy could sell nothing) |
| `0084_email_channel` | the email channel: per-category email switches + unsubscribe token, `email_deliveries` send log, `set_email_pref_by_token()`, alert payloads for the digest, `run_company_follow_alerts()`, welcome-mail triggers on `auth.users`, `admin_broadcast(… p_send_email)` |
| `0085_wallet_topup_payments` | makes a wallet top-up payable by Payme/Click/Rahmat: `create_topup_order`, the shared `gateway_order` / `gateway_settle_order` used by every merchant callback, `payment_transactions.order_kind` |
| `0086_high_scale_indexes` | adds indexes for high-scale queries |
| `0087_applicant_resume_scoped_rpc` | restricts applicant résumé access to an authorized, single-applicant RPC; required by the web applicant page |
| `0088_application_insert_validation` | validates current job availability, required answers and cover letter, and résumé ownership for new application inserts from all clients |
| `0089_withdrawal_status_integrity` | serializes withdrawal and employer status changes, prevents withdrawal after hire/rejection and reopening withdrawn applications |
| `0090_application_status_notification_guard` | suppresses self-notifications when an applicant submits or withdraws their own application, and skips duplicate notifications on repeated identical status writes |
| `0091_chat_provisioning_and_message_guards` | serializes 1:1 direct-message provisioning under a symmetric advisory lock, locks down `start_direct_conversation`, enforces non-empty/<=4000-char immutable-identity messages, rewinds `conversations.last_message_id` on soft delete, and marks conversation `message` notifications read when `last_read_at` advances |
| `0092_saved_searches_alerts_and_job_status_views` | validates `saved_searches` writes against empty/wildcard-only criteria, filters blocked/dismissed/self-posted jobs and escapes LIKE wildcards in `run_saved_search_alerts()` and `run_company_follow_alerts()`, and reports expired/moderated-blocked jobs as `'closed'` in `my_bookmarked_jobs` and `my_applied_jobs` |
| `0093_profile_resume_and_cv_hardening` | adds `educations.is_current` (required by `get_applicant_resume` and the web résumé wizard), narrows `projects`/`volunteer_experiences`/`awards` SELECT RLS to owner-only (matching `0087`), restores `dismissed_jobs` filtering + LIKE-wildcard/moderation guards in `recommended_jobs()` and `recommended_candidates()`, and introduces atomic row-locked `save_my_resume(jsonb)` |
| `0094_companies_reviews_follows_and_reports` | restores cross-employer `worker_reliability_summary` via a recruiter-scoped definer view (without exposing raw `worker_reviews` bodies), blocks null-job duplicate `worker_reviews` + self/wrong-job reviews, excludes moderated (`blocked_at`) companies across `company_reviews`, `company_rating_summary`, `company_gallery`, `company_people`, and new `company_follows`, and hardens `content_reports` against status/note forgery, missing targets (`23503`), and open-report queue flooding (`23505`) |
| `0095_wallet_monetization_and_gateway_hardening` | serializes first-free-vacancy publishing on `companies FOR UPDATE` (`guard_job_publish`), makes `publish_due_jobs()` crash-safe when `posted_by IS NULL` and `service_role`-only, enables Hamyon wallet purchases & upgrades for `tier_*` products (`buy_promotion`), preserves monotonic tier rank in `apply_promotion`, prevents mid-checkout tier bait-and-switch in `create_listing_order`, adds `payment_transactions_payme_active_order_idx` (`-31099`), and prevents sibling `cancelled` callbacks from wiping out already-settled `paid`/`completed` orders or wallet top-ups (`gateway_settle_order`) |
| `0096_auth_telegram_ai_and_admin_hardening` | clamps `handle_new_user()` signup `role` + `uz` locale default + `phone_verified_at` sync, syncs `+phone` in `confirm_phone()`, closes orphaned `open`/`paused`/scheduled company jobs on employer account deletion (`trg_close_orphaned_company_jobs`), upgrades `start_telegram_link()` + adds atomic `complete_telegram_link()` and `telegram_channels_catchall_unique_idx`, unifies and slug-validates `admin_upsert_category` (dropping the duplicate 6-arg overload), blocks admin self-demotion/self-suspension, restores `send_sms_telegram` GUC fallback, and revokes `PUBLIC`/`anon` execute across admin RPCs |
| `0097_devices_storage_invites_and_calls_hardening` | adds `try_parse_uuid()` so `storage.objects` RLS on `certificates` and `chat-attachments` never crashes (`22P02`) on `.emptyFolderPlaceholder` or non-UUID keys, adds `register_my_device()` / `unregister_my_device()` for atomic shared-phone FCM token handoff without cross-account push leaks, and hardens `invite_candidate()` against self-invites, closed/expired/blocked jobs, blocked companies, suspended/already-applied candidates, and concurrent double-taps (`pg_advisory_xact_lock`) |
| `0098_auth_sync_phone_spoof_and_email_hardening` | adds `normalize_phone_digits()` and updates `guard_profile_verification()` so changing `profiles.phone` to a different unverified number clears `phone_verified_at` (while preserving formatting edits), adds `sync_auth_user_changes()` (`on_auth_user_updated_sync` on `auth.users`) so Telegram/SMS OTP `phone_confirmed_at` updates and confirmed `email_change` updates atomically sync into `public.profiles` (+ backfills existing confirmed-phone accounts), and hardens `mark_alert_notifications_emailed`, `dispatch_lifecycle_email`, and `admin_broadcast` |
| `0099_feed_aggregates` | `feed_category_counts()`, `feed_marketplace_stats()`, `feed_city_counts()` — the live counts on both home pages, counted in Postgres instead of past PostgREST's 1000-row cap |
| `0100_free_listings` | posting is free: `guard_job_publish()` / `publish_due_jobs()` apply the paid-listing rule only while `platform_settings['listing_payment'].required` is true (default false); adds `listing_payment_required()`, which both clients call |
| `0101_telegram_channel_network` | `telegram_channels.category_id` becomes optional so the CMS can map the **main** channel (no category, no region) and **region** channels (region only); one of each slot (partial unique indexes); `admin_upsert_telegram_channel` accepts a null category. Since 0161 every open vacancy is posted to each channel it belongs to, the main one included |
| `0102_application_owner_notify_and_lock` | the employer gets a `new_applicant` notification (Telegram / push / email, under the same `push_application` / `email_application` switches) the moment someone applies; the unused "applications update by job owner" policy is dropped, so an employer can no longer rewrite an application's applicant, job, cover letter or answers, and `guard_application_identity` keeps those fields fixed for the API roles |
| `0103_company_media_policy` | the `company-media` storage write policy compared the company id with the folder of the company's *name* (a bare `name` bound to `companies.name`), so no owner could ever upload a logo or gallery photo; the column is now qualified |
| `0104_skills_catalog_rpc` | saving a skill someone else had already named failed (the client's upsert needs an UPDATE policy the shared catalog never had); skills now go through `ensure_skills()`, which reuses a name whatever its case, and direct inserts into the catalog are closed. Case-only duplicates already in the catalog are merged |
| `0105_saved_search_apostrophes` | a saved search typed with an ASCII apostrophe ("o'qituvchi") no longer missed vacancies written with the Uzbek letter ʻ ("Oʻqituvchi"), or the other way round: `run_saved_search_alerts()` now treats every apostrophe variant as one character, the same rule the web and the app use for keyword search; a keyword that is nothing but apostrophes no longer counts |
| `0106_job_scam_flags` | an open vacancy that shows a fraud signal (money asked of the applicant, a guaranteed job abroad, crypto / network marketing, a passport the employer keeps, "easy money", pay far above the work) files a report in the admin Reports queue, marked as an automatic check. Nothing is blocked; the moderator decides. Open vacancies are checked once when the migration runs |

</details>

---

## 2. Secrets

On Dokploy, set runtime secrets in the compose Environment and pass them
to the services that need them. On Supabase Cloud, use the project's Edge
Function Secrets settings. Keep service-role keys and provider secrets out
of the clients, shell history and logs.

**Admin → Integratsiyalar** (0111, 0127) manages API keys and public site
settings. Edge functions prefer saved Claude, Telegram bot, Telegram Gateway
and Resend keys over environment fallbacks. Workers can cache keys for a
minute. The SQL OTP hook has its own DB configuration (§4).

For payment provider credentials and callback URLs see
[Payments setup](payments-setup.md). Check the current listing-payment
switch with `select public.listing_payment_required();` before testing.
Posting defaults to free under 0100. Upgrading a live vacancy is a separate
purchase.

| Secret | Used by | Where to get it |
|---|---|---|
| `EDGE_SHARED_SECRET` | server-to-server calls including alerts, import and screening | set the same strong random value on the functions and in `private.app_secrets` |
| `TELEGRAM_GATEWAY_TOKEN` | send-sms-hook (Telegram OTP sign-in) | https://gateway.telegram.org |
| `SEND_SMS_HOOK_SECRET` | send-sms-hook | generated by Supabase when you register the Send-SMS hook (§4) |
| `TELEGRAM_BOT_TOKEN` | notify-dispatch, telegram-webhook, telegram-channel-post | @BotFather. Self-hosted: enter it in admin → *Integratsiyalar* instead (0111); the env var is the fallback |
| `TELEGRAM_WEBHOOK_SECRET` | telegram-webhook | optional override, otherwise derived from the bot token. Set `SUPABASE_PUBLIC_URL` to the HTTPS API origin for automatic webhook setup |
| `WEBAPP_URL` | telegram-channel-post (job link in channel posts) | your production web domain, e.g. `https://www.yollla.uz` — *optional, defaults to that* |
| `INDEXNOW_KEY` | telegram-channel-post (tells Yandex/Bing a vacancy opened) | any 8–128 characters of `a-z A-Z 0-9 -`, e.g. `uuidgen` — set the **same value** as the web server’s `INDEXNOW_KEY` (§7). *Optional: unset, no pings are sent* |
| `FCM_SERVICE_ACCOUNT` | push-dispatch, notify-dispatch (push) | Firebase service-account JSON — *optional, only when push is provisioned* |
| `RESEND_API_KEY` | notify-dispatch, saved-search-alerts, lifecycle-email | https://resend.com → API Keys. Product email is logged as `skipped` if no key is configured. Auth mail uses separate SMTP settings. |
| `EMAIL_FROM` | the same three | `Yolla <bildirishnoma@yollla.uz>` — the domain must be verified at the provider (SPF + DKIM + DMARC), see §4b |
| `EMAIL_REPLY_TO` | the same three | *optional*, e.g. `yordam@yollla.uz` |
| `EMAIL_API_BASE` | the same three | *optional* override for a Resend-compatible API (default `https://api.resend.com`) |
| `ANTHROPIC_API_KEY` | generate-job-content, parse-resume, resume-agent, job-import, screening-agent | Configure the model and key in admin → Integratsiyalar. Without a key job-import collects posts but leaves them unread. |
| `JOB_IMPORT_CONCURRENCY` | job-import | *optional*: posts read at once (default 8, max 16). A run has a 50-second processing budget. Check usage before increasing parallelism |

**DB-side secrets.** Dokploy's migration job populates `private.app_secrets`
when `EDGE_SHARED_SECRET` and `TELEGRAM_GATEWAY_TOKEN` are supplied. Keep
the internal function URLs it writes. For a managed project, provision the
corresponding entries securely using the following template. Include
`telegram_gateway_token` only for the database SMS hook.

```sql
insert into private.app_secrets (name, value) values
  ('telegram_gateway_token', '<gateway.telegram.org token>'),
  ('notify_dispatch_url', 'https://<ref>.functions.supabase.co/notify-dispatch'),
  ('telegram_channel_post_url', 'https://<ref>.functions.supabase.co/telegram-channel-post'),
  ('lifecycle_email_url', 'https://<ref>.functions.supabase.co/lifecycle-email'),
  ('edge_shared_secret',  '<same as EDGE_SHARED_SECRET>')
on conflict (name) do update set value = excluded.value;
```

---

## 3. Edge Functions

**Dokploy** syncs all function directories in §1. Check the runtime router
and the `functions` logs. For **Supabase Cloud only**, deploy from the release
checkout with the project linked and review the per-function JWT settings
in [config.toml](../supabase/config.toml). Include the functions for enabled
features. Deploy each function by name, for example as follows.

```bash
(
set -e
for fn in notify-dispatch push-dispatch send-notification saved-search-alerts \
  send-sms-hook telegram-webhook telegram-channel-post telegram-setup \
  lifecycle-email generate-job-content parse-resume resume-agent job-import \
  delete-account integrations screening-agent daily-report; do
  supabase functions deploy "$fn"
done
)
```

| Function | Purpose | Extra step |
|---|---|---|
| `notify-dispatch` | mirrors each in-app notification to Telegram + push + **email** (redeploy when `_shared/notification-text.ts` or `_shared/email-templates.ts` changes, including localized `job_closed` and `0079` invitation payloads) | needs §2 DB settings + `TELEGRAM_BOT_TOKEN`; email additionally needs `RESEND_API_KEY` + `EMAIL_FROM` |
| `saved-search-alerts` | runs the saved-search **and followed-company** matchers, then mails one job digest per person (see §5) | `EDGE_SHARED_SECRET` (+ email secrets for the digest) |
| `lifecycle-email` | the welcome email, fired by the `auth.users` signup/confirm triggers (0084) | needs the `lifecycle_email_url` DB secret + email secrets |
| `send-sms-hook` | delivers the auth OTP as a Telegram message | register it in §4 |
| `telegram-webhook` / `telegram-setup` | Telegram account linking, employer bot and channel registration | open admin → Telegram kanallar and check the webhook on the intended API origin |
| `telegram-channel-post` | self-marketing: auto-posts a job to its category/region Telegram channel when it opens (admin CMS → *Telegram kanallar*) | needs §2 `telegram_channel_post_url` DB setting + `TELEGRAM_BOT_TOKEN`; add the bot as **admin** in every mapped channel |
| `push-dispatch` | FCM sender | *optional (push)* |
| `meili-sync` / `meili-reindex` / `search-jobs` | Meilisearch | *optional — search now runs on `job_feed` (Postgres) on both apps* |
| `generate-job-content` | AI job-text | *optional (`ANTHROPIC_API_KEY`)* |
| `job-import` | imports eligible vacancies from configured sources | `EDGE_SHARED_SECRET`, Claude key and §5 |
| `parse-resume` / `screening-agent` | résumé parsing and AI screening | Claude key, screening cron and `EDGE_SHARED_SECRET` |
| `integrations` | admin checks of configured providers | server runtime's Supabase credentials |
| `send-notification` / `delete-account` | internal notifications and user account deletion | shared secret for the former, authenticated user for the latter |
| `agora-token` | optional real calls | `AGORA_APP_ID` and `AGORA_APP_CERTIFICATE` on server |
| `payme-merchant`, `click-merchant`, `rahmat-invoice`, `rahmat-merchant` | deploy separately for enabled payment methods | verify each callback with sandbox credentials |
| `payment-webhook` | optional custom gateway callbacks | requires `PAYMENT_WEBHOOK_SECRET` |

---

## 4. Supabase Auth configuration

- **Phone** provider **enabled** — required for Telegram OTP sign-in.
- Choose the hook for your environment. Dokploy uses the database function
  `public.send_sms_telegram`. Set `SEND_SMS_HOOK_ENABLED=true` and pass
  `TELEGRAM_GATEWAY_TOKEN` to the migration job (§2). This SQL hook reads
  `private.app_secrets`. The panel's Gateway key alone covers the Edge
  Function path. On Supabase Cloud with an HTTP hook, select
  **Authentication → Hooks → Send SMS**, point it at `send-sms-hook` and
  copy the generated secret into `SEND_SMS_HOOK_SECRET`.
- **Google** OAuth: client id/secret + redirect URLs for the web app and the
  mobile deep link (`io.jobzone.jobzone://login-callback`).
- **Apple** provider enabled (Services ID, key ID, team ID and the .p8 key
  from the Apple Developer account), and the *Sign in with Apple*
  capability on the iOS target. The app offers it next to Google; App Review
  rejects a build whose Apple button fails.
- **Email/password** enabled, with **Confirm email ON**. On Dokploy
  configure SMTP and set `ENABLE_EMAIL_AUTOCONFIRM=false`. For local testing
  use `enable_confirmations = true` in the `[auth.email]` section of
  `supabase/config.toml`. The web
  sign-up handles both branches, and the confirmation is what triggers the
  welcome mail (0084).
- **Email templates** — Authentication → Email Templates. Paste the branded,
  Uzbek-first files from `supabase/templates/` (`confirmation.html`,
  `magic_link.html`, `recovery.html`, `email_change.html`, `invite.html`), or
  apply a reviewed managed-project configuration. Avoid pushing the
  localhost URLs and local redirect settings to production. Subjects are in
  `supabase/config.toml`. Without this, the one email *every* user is
  guaranteed to see is Supabase's English default.
- **Redirect URLs** must include the web origin (`/auth/callback`) and the
  mobile deep link, or a confirmation click lands signed-out.

---

## 4b. Email sending domain

Everything the platform mails — welcome, job alerts, application updates,
marketing broadcasts — goes through one provider (Resend by default) and one
`From` domain. Deliverability is entirely an ops step; the code is done.

1. **Add the domain** at the provider (`yollla.uz`) and publish the DNS records
   it gives you: **SPF**, **DKIM** and a **DMARC** record
   (`v=DMARC1; p=none; rua=mailto:dmarc@yollla.uz` to start, tighten to
   `p=quarantine` once the reports are clean). Gmail and Yahoo both require SPF
   + DKIM + DMARC alignment from bulk senders.
2. **Use a subdomain for bulk** if you ever send campaigns at volume
   (`mail.yollla.uz`), so an alert-fatigue complaint spike can't damage the
   reputation of the domain your transactional mail rides on.
3. Set `EMAIL_FROM` to a mailbox on that verified domain and `EMAIL_REPLY_TO`
   to one a human reads.
4. Point the provider's **Supabase Auth SMTP** settings (Project Settings →
   Auth → SMTP) at the same provider, so the confirmation/OTP mail comes from
   the same domain as everything else. Supabase's built-in sender is
   rate-limited and unbranded.
5. **One-click unsubscribe** is already wired: every alert/marketing mail sends
   `List-Unsubscribe` + `List-Unsubscribe-Post` pointing at
   `https://<web>/api/unsubscribe?token=…&scope=…`. Confirm the web app is
   deployed on the domain in `WEBAPP_URL` before the first campaign, or those
   headers point at nothing.

**Verify:** `select * from email_deliveries order by created_at desc limit 20;`
— every attempt is logged with `sent` / `failed` / `skipped` and the provider's
message id. A wall of `skipped: email not configured` means the secrets in §2
never reached the functions.

---

## 5. Scheduling (cron)

On Dokploy, `migrate.sh` schedules `yolla-alerts`. The migrations register
the other jobs when pg_cron is available. Check pg_net and pg_cron on the
target, including the run history and actual downstream delivery. Successful
SQL execution alone may only indicate that an HTTP request was queued.

```sql
select extname from pg_extension where extname in ('pg_cron', 'pg_net');
select jobname, schedule, active from cron.job
 where jobname like 'yolla-%' order by jobname;
```

| Job | Schedule in the cron timezone |
|---|---|
| `yolla-alerts` | Every 15 minutes, publish due drafts then run alerts |
| `yolla-channel-posts` | Every minute (0161) |
| `yolla-delivery-check` | Every 5 minutes, alerts the admins (0166) |
| `yolla-telegram-webhook` | Minute 5 of each hour (0161) |
| `yolla-job-import` | Every 2 minutes (0110) |
| `yolla-job-import-prune` | Daily at 21:40 (0110) |
| `yolla-screening-expire` | Every 10 minutes (0121) |
| `yolla-screening-score` | Every 2 minutes (0123) |

If a migration ran before pg_cron was available, reconcile missing jobs from
its scheduling block. The import and screening functions derive their URLs
from `telegram_channel_post_url` unless `job_import_url` or
`screening_agent_url` overrides them.

For **Supabase Cloud** with pg_cron and pg_net enabled, configure the alerts
job once. Read the shared secret from the protected table at runtime.

```sql
select cron.schedule(
  'yolla-alerts', '*/15 * * * *',
  $$ select public.publish_due_jobs();
     select net.http_post(
       url := 'https://<ref>.functions.supabase.co/saved-search-alerts',
       headers := jsonb_build_object('Content-Type','application/json',
          'x-edge-secret', (select value from private.app_secrets
                             where name = 'edge_shared_secret'))); $$
);
```

**Vacancy import (0110).** Nothing to schedule by hand: where pg_cron exists
the migration itself schedules `yolla-job-import` every 2 minutes
(`select public.kick_job_import()`). The call goes to `job_import_url` in
`private.app_secrets` when that is set, else to `job-import` next to the URL
in `telegram_channel_post_url`, with `edge_shared_secret` as `x-edge-secret`.
It is skipped while no source is active and no post is waiting. One run works
for under a minute (the edge runtime's limit) and the next one carries on, so
a backlog is read over several runs. On Supabase Cloud set the URL once:

```sql
insert into private.app_secrets (name, value)
values ('job_import_url', 'https://<ref>.functions.supabase.co/job-import')
on conflict (name) do update set value = excluded.value;
```

**Verify import** with an approved test source and isolated channels.
Confirm the source was read and an eligible local job appears in the feed
or awaits review according to its source. Check `imported_posts.reason` for
old posts, fraud signals, jobs abroad and couriers from unknown employers.
These may be rejected outright (0124, 0126).

*(Meili users: also schedule `meili-reindex` nightly.)*

**Verify:** save a search (mobile Obunalar / web "Save search"), post a matching
vacancy, then invoke the alerts function once → a `job_match` notification appears
in-app, via Telegram/push, and one digest email lands in the inbox. The
notification's `data.emailed` flips to `true`, so a second run doesn't re-send
it.

---

## 6. Mobile / native

- Build with the target's `SUPABASE_URL`, public `SUPABASE_ANON_KEY` and
  `WEB_BASE_URL` using the [mobile setup](../CONTRIBUTING.md#32-run-the-mobile-app).
  Record build number and commit for each signed Android and iOS build.
- On a physical device for **each platform**, check clean install, upgrade,
  login callback, session restore, sign-out, push delivery in foreground and
  background, denied permissions, recovery from lost connectivity and
  reopening from a payment redirect. Check calls between two signed-in test
  accounts with a real `AGORA_APP_ID` when calls are enabled. Record OS,
  device model and results without personal data.
- **Yandex MapKit key** — committed (app-id-restricted). Restrict it to app id
  `io.jobzone.jobzone` in the Yandex cabinet. Mobile uses the official
  `yandex_maps_mapkit_lite` SDK; check the web map separately with its configured provider.
- **FCM (optional)**. Verify `android/app/google-services.json` and
  `ios/Runner/GoogleService-Info.plist` match the target Firebase project.
  Check APNs configuration and the server’s `FCM_SERVICE_ACCOUNT`.
- Build and submit to the stores with the texts, privacy answers and
  screenshots in `docs/store/` (start at `docs/store/README.md`).
  **Do not change** the app id
  `io.jobzone.jobzone` / Dart package name — the auth deep links depend on it.

---

## 7. Web

- Build the Dokploy **web** application from `webapp/` at the release
  commit. For Vercel use the same root and separate preview settings.
  The GitHub Pages workflow builds a different Flutter preview.
- Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and
  `NEXT_PUBLIC_SITE_URL` before building. Keep `SUPABASE_SERVICE_ROLE_KEY`
  exclusively in the server environment. Rebuild after changing public
  variables and verify `/uz`, `/ru/jobs` and `/en/jobs` on the chosen origin.
- Attach the production domain.
- *Optional, for fast Yandex/Bing indexing:* set `INDEXNOW_KEY` (the same
  value as the Supabase secret, §2). Check that
  `https://<domain>/indexnow-key.txt` returns exactly the key. Pings start
  with the next vacancy that opens; each call's response from
  `telegram-channel-post` carries `indexnow: 200|202` when accepted (a
  `403` means the two values differ).

---

## 8. Post-deploy smoke tests

Run the read-only checks against the intended deployment with the public
anon key and the web origin set in the environment.

```bash
bash scripts/smoke-test.sh  # SUPABASE_URL, SUPABASE_ANON_KEY, WEB_URL
```

The script samples the feed, 0099/0100/0104 RPCs, categories, auth provider
settings and selected function endpoints. Its defaults expect free listings,
all four auth providers and an HTTP SMS hook. Reconcile those expectations
with the deployment plan. A locked endpoint alone cannot establish delivery
or that its provider credentials work.

Run the following flows in staging with dedicated test accounts, sandbox
merchants, isolated channels and test inboxes. Record each result against
the release commit, including any enabled feature left unverified.

1. **Post → visibility:** an employer posts a vacancy → it appears in *both* the
   mobile app and the web app under its category (both read `job_feed`).
2. **Telegram OTP:** enter a phone number on sign-in → receive the code as a
   Telegram message → verify → signed in.
3. **Saved-search alert:** save a search → post a matching vacancy → the cron (or
   a manual call to the `saved-search-alerts` function) delivers a `job_match` notification.
   With the email secrets set, the same run sends **one digest email** listing
   every match — check `email_deliveries` for `kind = 'job_alert', status =
   'sent'`.
4. **Apply:** a seeker applies → the employer sees the applicant; a status change
   notifies the seeker.
5. **Payment:** upgrade a live vacancy with each enabled sandbox gateway.
   Compare the catalog amount, checkout amount and settled order. Confirm
   the new tier on both clients and a single settlement after a duplicate
   callback. Cancel a separate attempt and verify that the tier remains
   unchanged. If paid listing is enabled, also check the first free posting
   and the next draft's publication upon payment.
6. **Signup → welcome:** register a new account with a real address → the
   branded confirmation mail arrives → after confirming, exactly one welcome
   email follows (`email_deliveries.kind = 'welcome'`, `dedupe_key =
   welcome:<uid>`), and re-confirming never produces a second one.
7. **Unsubscribe:** click *Obunani bekor qilish* in a job-alert email → the
   landing page confirms → `notification_settings.email_job_match` is `false`
   for that profile, the in-app notifications keep coming, and the account's
   *Sozlamalar* page shows the switch off.
8. **Telegram channel auto-post:** in *admin → Telegram kanallar* map the
   main channel (*Barcha sohalar* + *Barcha viloyatlar*), a trade channel
   (category + *Barcha viloyatlar*) and a region channel (*Barcha sohalar* +
   region). Post a vacancy in that trade and region → verify individual trade and region posts
   and inclusion in the next hourly main-channel digest (needs `telegram_channel_post_url` set and the bot added as
   admin in every channel). The public list is at `/uz/telegram`.

## 9. Android and iOS release evidence

Use a physical Android phone and a physical iPhone with the same release
commit and staging backend. Record the OS, build number, device model, test
account roles and time for each run. Use synthetic applicant details. Redact
contact information, one-time codes, tokens and payment details from evidence.

| Scenario | Expected result on each platform |
|---|---|
| Clean install, upgrade and relaunch | Language persists, existing sessions restore and sign-out clears personal data. |
| Authentication | Verify phone OTP and each enabled provider. Return from the browser to the intended screen. Check cancelled login and expired sessions. |
| Employer preview | Enter salary, city and requirements. Preview leaves the form intact and offers no live application, save or report action. |
| Application and reporting | Apply to a published vacancy, advance to interview and hire on the other client. Compare the status and 7/30/90-day counts with the actual submissions. |
| Listing upgrades | With paid listings enabled, try wallet and provider sandbox flows. Reopen after backgrounding. Compare the exact order and tier, including a cancelled order. Disable paid listings and check that upgrades disappear. |
| Push and calls | Send a test chat and call between the devices, with each app in foreground, background and terminated. Check notification navigation, permission denial and reconnect. |
| Connectivity and layout | Interrupt connectivity during refresh. Retry without duplicate writes. Check a small screen, large text and all three languages. |

For each scenario record **passed**, **failed** or **untested** with evidence
and ticket links. Check crash logs and backend errors before release. A build
artifact, widget test or mobile browser viewport alone cannot verify device
behavior.
