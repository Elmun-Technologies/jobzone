# Yolla — Go-Live Checklist

The mobile and web apps require end-to-end verification against the target
Supabase environment before launch. Provisioning the backend, deploying Edge
Functions, setting secrets, and scheduling cron jobs are necessary but do not
replace testing real user flows, security policies, and mobile devices.

Work top-to-bottom; each section notes how to verify it.

**Check it all at once:** `scripts/smoke-test.sh` probes the live project
from the outside with only the anon key — migrations the clients need
(0099/0100), seeded categories, the email/Google/phone providers, every
edge function (deployed? secret set? — a locked function answers 401, a
missing secret 503, an undeployed one 404) and, with `WEB_URL`, the web app.
It writes nothing. Run it after each step below; it prints what to do for
every ❌.

```bash
SUPABASE_URL=https://<ref>.supabase.co SUPABASE_ANON_KEY=<anon key> \
WEB_URL=https://<your domain> bash scripts/smoke-test.sh
```

---

## 1. Database — apply migrations

```bash
supabase db push        # applies all pending migrations (currently through 0110)
```

> ⚠️ **If you already ran `db push` before this checklist mentioned 0074:**
> re-run it. `0074_telegram_gateway_api_host.sql` fixes a silent bug where
> Telegram OTP codes were posted to `gateway.telegram.org` (the marketing
> site, which answers any path with HTML + `200 OK`) instead of the actual
> API host `gatewayapi.telegram.org` — so every OTP request looked like it
> succeeded while no code was ever sent. Re-verify per the migration's own
> comment: request a code, then
> `select created, status_code, content from net._http_response order by created desc limit 1;`
> — a working call returns JSON, not HTML.

> Note: the live DB is behind — it has 0065 (security_hardening) and 0067
> recorded but is missing 0063, 0064, 0066 and everything from 0068 on. A
> single `db push` applies all the un-recorded ones in version order, so a
> later migration never runs before the one it depends on. The old duplicate
> `0065_rahmat_provider` was renumbered to `0072` so it actually applies (two
> files shared version 0065, so it was silently skipped).

> ⚠️ **Two more duplicate versions were found and renumbered — re-run
> `db push`.** `0070` was shared by `account_deletion` and `scale_indexes`, and
> `0078` by `notify_applicants_on_close` and `resume_positions_and_location`.
> The version is the primary key of `supabase_migrations.schema_migrations`, so
> in each pair only the alphabetically-first file was ever recorded and the
> other was **silently skipped** — exactly the 0065 failure above, twice more.
> They are now `0081_scale_indexes.sql` and
> `0082_resume_positions_and_location.sql`. Both are written with
> `if not exists` / `create or replace` throughout, so re-applying them costs
> nothing if they somehow did land. Verify after the push:
>
> ```sql
> select indexname from pg_indexes where indexname = 'jobs_open_feed_idx';
> select column_name from information_schema.columns
>  where table_name = 'profiles' and column_name = 'desired_positions';
> ```
>
> Both must return one row. `scripts/check-migrations.sh` (run by CI on every
> PR) now blocks a duplicate version from being merged again.

Most recent, most likely un-applied:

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
| `0074_telegram_gateway_api_host` | fixes the silent Telegram OTP failure above — **required for OTP sign-in to work at all** |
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
| `0101_telegram_channel_network` | `telegram_channels.category_id` becomes optional so the CMS can map the **main** channel (no category, no region) and **region** channels (region only); one of each slot (partial unique indexes); `admin_upsert_telegram_channel` accepts a null category. `telegram-channel-post` now posts a vacancy to main + trade + region |
| `0102_application_owner_notify_and_lock` | the employer gets a `new_applicant` notification (Telegram / push / email, under the same `push_application` / `email_application` switches) the moment someone applies; the unused "applications update by job owner" policy is dropped, so an employer can no longer rewrite an application's applicant, job, cover letter or answers, and `guard_application_identity` keeps those fields fixed for the API roles |
| `0103_company_media_policy` | the `company-media` storage write policy compared the company id with the folder of the company's *name* (a bare `name` bound to `companies.name`), so no owner could ever upload a logo or gallery photo; the column is now qualified |
| `0105_saved_search_apostrophes` | a saved search typed with an ASCII apostrophe ("o'qituvchi") no longer missed vacancies written with the Uzbek letter ʻ ("Oʻqituvchi"), or the other way round: `run_saved_search_alerts()` now treats every apostrophe variant as one character, the same rule the web and the app use for keyword search; a keyword that is nothing but apostrophes no longer counts |
| `0106_job_scam_flags` | an open vacancy that shows a fraud signal (money asked of the applicant, a guaranteed job abroad, crypto / network marketing, a passport the employer keeps, "easy money", pay far above the work) files a report in the admin Reports queue, marked as an automatic check. Nothing is blocked; the moderator decides. Open vacancies are checked once when the migration runs |
| `0110_job_import` | vacancy import: admin-listed public sources (Telegram channels, RSS feeds, web listing pages) in `import_sources`; the posts read from them in `imported_posts`; `import_vacancy()` (service role only) files each vacancy under an ownerless company with `jobs.source_name/source_url/source_contact` and opens it; it is held as a draft for review only when the source is set to review or the text shows a fraud signal (0106). Reposts are recognised by the employer's phone + role. `claim_import_sources()` / `claim_import_posts()` hand each source and post to one run; the migration schedules the cron itself (`kick_job_import()`, every 2 minutes). Applying to an imported vacancy is refused (the clients show the source and the employer's contact instead); clients cannot write the source columns. Admin: *Eʼlon importi* |
| `0104_skills_catalog_rpc` | saving a skill someone else had already named failed (the client's upsert needs an UPDATE policy the shared catalog never had); skills now go through `ensure_skills()`, which reuses a name whatever its case, and direct inserts into the catalog are closed. Case-only duplicates already in the catalog are merged |
| `0086_high_scale_indexes` | adds indexes for high-scale queries |
| `0085_wallet_topup_payments` | makes a wallet top-up payable by Payme/Click/Rahmat: `create_topup_order`, the shared `gateway_order` / `gateway_settle_order` used by every merchant callback, `payment_transactions.order_kind` |
| `0084_email_channel` | the email channel: per-category email switches + unsubscribe token, `email_deliveries` send log, `set_email_pref_by_token()`, alert payloads for the digest, `run_company_follow_alerts()`, welcome-mail triggers on `auth.users`, `admin_broadcast(… p_send_email)` |
| `0075_listing_tier_upgrade` | lets an employer buy a higher tier for a vacancy that is already live (until this, `create_listing_order` accepted drafts only, so the web "Reklama" page on every open vacancy could sell nothing) |

**Verify:** `select last_alerted_at from saved_searches limit 1;` resolves, and
`select count(*) from job_feed;` returns only open, non-expired jobs.
0101 landed when
`select is_nullable from information_schema.columns where table_name = 'telegram_channels' and column_name = 'category_id';`
returns `YES`; 0102 when
`select count(*) from pg_trigger where tgname = 'trg_guard_application_identity';`
returns `1`.

The same migrations are exercised on every PR that touches
`supabase/migrations/**`: `.github/workflows/db-tests.yml` applies 0001→latest
to an empty Postgres and runs `supabase/tests/db/*.test.sql` (privileges,
feed and posting, applications, chat and storage). Locally:
`bash supabase/tests/db/run.sh`.

---

## 2. Secrets

Set with `supabase secrets set NAME=…` (values are yours — never commit them).

| Secret | Used by | Where to get it |
|---|---|---|
| `EDGE_SHARED_SECRET` | notify-dispatch, push-dispatch, saved-search-alerts, meili-sync | any strong random string; also set as the DB `app.edge_shared_secret` (below) |
| `TELEGRAM_GATEWAY_TOKEN` | send-sms-hook (Telegram OTP sign-in) | https://gateway.telegram.org |
| `SEND_SMS_HOOK_SECRET` | send-sms-hook | generated by Supabase when you register the Send-SMS hook (§4) |
| `TELEGRAM_BOT_TOKEN` | notify-dispatch, telegram-webhook, telegram-channel-post | @BotFather. Self-hosted: enter it in admin → *Integratsiyalar* instead (0111); the env var is the fallback |
| `TELEGRAM_WEBHOOK_SECRET` | telegram-webhook | any strong random string — also passed as `secret_token` when you register the webhook (below), so Telegram echoes it back on every update and forged calls are rejected |
| `WEBAPP_URL` | telegram-channel-post (job link in channel posts) | your production web domain, e.g. `https://www.yollla.uz` — *optional, defaults to that* |
| `INDEXNOW_KEY` | telegram-channel-post (tells Yandex/Bing a vacancy opened) | any 8–128 characters of `a-z A-Z 0-9 -`, e.g. `uuidgen` — set the **same value** as the Vercel env `INDEXNOW_KEY` (§7). *Optional: unset, no pings are sent* |
| `FCM_SERVICE_ACCOUNT` | push-dispatch, notify-dispatch (push) | Firebase service-account JSON — *optional, only when push is provisioned* |
| `RESEND_API_KEY` | notify-dispatch, saved-search-alerts, lifecycle-email | https://resend.com → API Keys. **Without it no email is ever sent** (each send is logged as `skipped` in `email_deliveries`) |
| `EMAIL_FROM` | the same three | `Yolla <bildirishnoma@yollla.uz>` — the domain must be verified at the provider (SPF + DKIM + DMARC), see §4b |
| `EMAIL_REPLY_TO` | the same three | *optional*, e.g. `yordam@yollla.uz` |
| `EMAIL_API_BASE` | the same three | *optional* override for a Resend-compatible API (default `https://api.resend.com`) |
| `ANTHROPIC_API_KEY` | generate-job-content, parse-resume, job-import | *self-hosted: enter it in admin → Integratsiyalar instead (0111); the env var is the fallback.* *optional: real AI job text, fit check and résumé parsing (model: `CLAUDE_MODEL` in `_shared/claude.ts`); without it both fall back to templates / manual entry. **job-import needs it to read posts**: without it posts are collected but wait unread* |
| `JOB_IMPORT_CONCURRENCY` | job-import | *optional*: posts read at once (default 8, max 16). Each post is one model call; a run reads for about 25 s, so this is the throughput and cost dial |

**DB-side secrets** (read by the `notify_dispatch` trigger and the
`send_sms_telegram` hook) go into `private.app_secrets` (0038) via the SQL
editor. Do **not** use `alter database … set` — Supabase's managed `postgres`
role is denied it (`42501: permission denied to set parameter`):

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

## 3. Edge Functions — deploy

```bash
supabase functions deploy notify-dispatch push-dispatch saved-search-alerts \
  send-sms-hook telegram-webhook telegram-channel-post lifecycle-email \
  generate-job-content parse-resume job-import
```

| Function | Purpose | Extra step |
|---|---|---|
| `notify-dispatch` | mirrors each in-app notification to Telegram + push + **email** (redeploy when `_shared/notification-text.ts` or `_shared/email-templates.ts` changes, including localized `job_closed` and `0079` invitation payloads) | needs §2 DB settings + `TELEGRAM_BOT_TOKEN`; email additionally needs `RESEND_API_KEY` + `EMAIL_FROM` |
| `saved-search-alerts` | runs the saved-search **and followed-company** matchers, then mails one job digest per person (see §5) | `EDGE_SHARED_SECRET` (+ email secrets for the digest) |
| `lifecycle-email` | the welcome email, fired by the `auth.users` signup/confirm triggers (0084) | needs the `lifecycle_email_url` DB secret + email secrets |
| `send-sms-hook` | delivers the auth OTP as a Telegram message | register it in §4 |
| `telegram-webhook` | links a signed-in user's Telegram for notifications | set the bot webhook to this URL **with** `secret_token`: `curl "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook?url=https://<ref>.functions.supabase.co/telegram-webhook&secret_token=<TELEGRAM_WEBHOOK_SECRET>"` |
| `telegram-channel-post` | self-marketing: auto-posts a job to its category/region Telegram channel when it opens (admin CMS → *Telegram kanallar*) | needs §2 `telegram_channel_post_url` DB setting + `TELEGRAM_BOT_TOKEN`; add the bot as **admin** in every mapped channel |
| `push-dispatch` | FCM sender | *optional (push)* |
| `meili-sync` / `meili-reindex` / `search-jobs` | Meilisearch | *optional — search now runs on `job_feed` (Postgres) on both apps* |
| `generate-job-content` | AI job-text | *optional (`ANTHROPIC_API_KEY`)* |
| `job-import` | vacancy import (0110): reads the sources listed in admin → *Eʼlon importi*, turns each post into an open vacancy (a draft for review when the source is on review or the text shows a fraud signal) | `EDGE_SHARED_SECRET`, `ANTHROPIC_API_KEY`; scheduled by 0110 (§5) |

---

## 4. Supabase Auth configuration

- **Phone** provider **enabled** — required for Telegram OTP sign-in.
- Dashboard → Authentication → Hooks → **Send SMS hook** → point at the
  `send-sms-hook` function; copy the generated secret into `SEND_SMS_HOOK_SECRET`.
- **Google** OAuth: client id/secret + redirect URLs for the web app and the
  mobile deep link (`io.jobzone.jobzone`).
- **Apple** provider enabled (Services ID, key ID, team ID and the .p8 key
  from the Apple Developer account), and the *Sign in with Apple*
  capability on the iOS target. The app offers it next to Google; App Review
  rejects a build whose Apple button fails.
- **Email/password** enabled, with **Confirm email ON**
  (`supabase/config.toml` → `[auth.email] enable_confirmations = true`). The web
  sign-up handles both branches, and the confirmation is what triggers the
  welcome mail (0084).
- **Email templates** — Authentication → Email Templates. Paste the branded,
  Uzbek-first files from `supabase/templates/` (`confirmation.html`,
  `magic_link.html`, `recovery.html`, `email_change.html`, `invite.html`), or
  apply them with `supabase config push`. Subjects are in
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

Two recurring jobs. Simplest is **pg_cron** calling the SQL directly (no HTTP):

```sql
-- Every 15 min: publish due scheduled drafts, then alert saved searches on the
-- jobs that just became open. Order matters — publish first so a freshly-live
-- vacancy falls inside the alert window.
select cron.schedule(
  'yolla-alerts', '*/15 * * * *',
  $$ select public.publish_due_jobs();
     select public.run_saved_search_alerts();
     select public.run_company_follow_alerts(); $$
);
```

> ⚠️ The SQL-only route creates the in-app/Telegram/push alerts but **not the
> email digest** — grouping a run's matches into one mail per person lives in
> the `saved-search-alerts` Edge Function. If you want the emails (you do:
> it's the feature seekers asked for), schedule the HTTP call instead:
>
> ```sql
> select cron.schedule(
>   'yolla-alerts', '*/15 * * * *',
>   $$ select public.publish_due_jobs();
>      select net.http_post(
>        url := 'https://<ref>.functions.supabase.co/saved-search-alerts',
>        headers := jsonb_build_object('Content-Type','application/json',
>                                      'x-edge-secret','<EDGE_SHARED_SECRET>')); $$
> );
> ```
>
> The function runs both matchers itself and then sends the digests.

Alternative: an external scheduler that `POST`s the `saved-search-alerts` Edge
Function with an `x-edge-secret: <EDGE_SHARED_SECRET>` header on the same cadence
(run `publish_due_jobs()` alongside it).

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

**Verify:** paste a public Telegram channel (e.g. `@kanal_nomi`) into
*Eʼlon importi* → *Manbalar qoʻshish*. Within a few minutes the source shows
"Oxirgi oʻqish" with a count, and its vacancies are open in both apps and go
to your Telegram channels. Only an advert with a fraud signal (or from a
source set to *Tekshiruvga qoʻyish*) waits under *Tasdiq kutayotgan
vakansiyalar*.

*(Meili users: also schedule `meili-reindex` nightly.)*

**Verify:** save a search (mobile Obunalar / web "Save search"), post a matching
vacancy, then POST the function once → a `job_match` notification appears
in-app, via Telegram/push, and one digest email lands in the inbox. The
notification's `data.emailed` flips to `true`, so a second run doesn't re-send
it.

---

## 6. Mobile / native

- **Yandex MapKit key** — committed (app-id-restricted). Restrict it to app id
  `io.jobzone.jobzone` in the Yandex cabinet. Mobile uses the official
  `yandex_maps_mapkit_lite` SDK; the web map is OSM and needs no key.
- **FCM (optional):** drop `android/app/google-services.json` and
  `ios/Runner/GoogleService-Info.plist` from the Firebase project, add the Gradle
  plugin lines and an APNs key — see `docs/phase-8-realtime-and-push.md`.
- Build and submit to the stores with the texts, privacy answers and
  screenshots in `docs/store/` (start at `docs/store/README.md`).
  **Do not change** the app id
  `io.jobzone.jobzone` / Dart package name — the auth deep links depend on it.

---

## 7. Web (Vercel)

- Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in the
  Vercel project env (Production + Preview).
- Attach the production domain.
- *Optional, for fast Yandex/Bing indexing:* set `INDEXNOW_KEY` (the same
  value as the Supabase secret, §2). Check that
  `https://<domain>/indexnow-key.txt` returns exactly the key. Pings start
  with the next vacancy that opens; each call's response from
  `telegram-channel-post` carries `indexnow: 200|202` when accepted (a
  `403` means the two values differ).

---

## 8. Post-deploy smoke tests

1. **Post → visibility:** an employer posts a vacancy → it appears in *both* the
   mobile app and the web app under its category (both read `job_feed`).
2. **Telegram OTP:** enter a phone number on sign-in → receive the code as a
   Telegram message → verify → signed in.
3. **Saved-search alert:** save a search → post a matching vacancy → the cron (or
   a manual `run_saved_search_alerts()`) delivers a `job_match` notification.
   With the email secrets set, the same run sends **one digest email** listing
   every match — check `email_deliveries` for `kind = 'job_alert', status =
   'sent'`.
4. **Apply:** a seeker applies → the employer sees the applicant; a status change
   notifies the seeker.
5. **Wallet:** an employer top-up records a `pending` order in the ledger.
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
   region). Post a vacancy in that trade and region → it appears in all three
   within seconds (needs `telegram_channel_post_url` set and the bot added as
   admin in every channel). The public list is at `/uz/telegram`.
