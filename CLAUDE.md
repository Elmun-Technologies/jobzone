# Yolla (repo: jobzone) — project guide

> New here? Read [`CONTRIBUTING.md`](CONTRIBUTING.md) first — the full developer
> onboarding guide (setup, run each app, architecture, admin, testing, deploy).
> This file is the terse map for day-to-day work.

**Yolla** is a trusted, mobile-first **job marketplace for Uzbekistan**, aimed at
blue-collar / mass hiring (the apna.co / enbek.kz gap that hh.uz and OLX don't
fill locally). One shared **Supabase** backend serves two deliberately different
clients:

- **Mobile app** (`lib/`) — Flutter, iOS + Android. The full seeker + employer
  product ("Yolla Business") behind sign-in.
- **Web app** (`webapp/`) — Next.js 16. A public, SEO-friendly marketplace where
  a guest can do everything and only signs in at the last step.

Brand: **Yolla** — volt `#C7FB00` on ink `#0A0A0A`, Archivo type, the pin mark
(a map pin with a Y inside; rasters from `tool/generate_logo.py` into
`assets/icon/`). Motion and sound: Lottie splash and loader in
`assets/lottie/`, three UI sounds in `assets/sounds/`, haptics and sounds
through `AppFeedback` (`lib/core/feedback/`, off in tests, user switches in
Settings). UI copy is Uzbek-first (uz default, ru, en).

> ⚠️ Identity constants that must NEVER change: Android/iOS app id
> **`io.jobzone.jobzone`** and the Dart package name **`jobzone`** — auth deep
> links and store identity depend on them. "Yolla" is the display brand only.

---

## Repo map

```
lib/            Flutter app (feature-first: data / domain / presentation per feature)
  app/          MaterialApp, go_router (two StatefulShellRoutes + guards), routes
  core/         env/config, supabase client providers, local cache, utils
  design_system/ theme tokens (JzColors, spacing/radius) + Jz* widgets
  localization/ l10n/*.arb (en/ru/uz) → generated AppLocalizations
  shared/       DB-mirrored enums (wire/fromWire), app flags, shared widgets
  features/     auth · onboarding · preferences · permissions · home · jobs ·
                search · applications · profile · companies · reviews · chat ·
                notifications · calls · account · employer · monetization · splash ·
                channels (Telegram network screen, /account/telegram) ·
                subscriptions · ai_screening (AI test + interview, 0121)
webapp/         Next.js 16 web client (see webapp/CLAUDE.md → AGENTS.md note)
  src/app/[locale]/   App Router pages (uz default / ru / en via next-intl)
  src/lib/data/       server-only Supabase readers (job_feed etc.)
  src/lib/actions/    server actions (jobs, companies, resumes, saved searches…)
  src/proxy.ts        auth gate for /account + /employer (with guest carve-outs)
supabase/
  migrations/   0001…0036 — entire schema, RLS, triggers, views, buckets
  functions/    13 edge functions (see Backend below)
  seed.sql
android/ ios/ web/   native shells (icons/splash generated from assets/icon/)
docs/           go-live-checklist.md · audit-findings.md · phase-8 (calls/push) · …
test/           Flutter tests (incl. arb_parity, router guards, repos, widgets)
.github/workflows/  ci.yml (Flutter) · webapp-ci.yml (web) · web-deploy.yml
```

---

## Product invariants (user-mandated — do not violate)

1. **One database, two fundamentally different UIs.** Never mirror a mobile
   screen onto web or vice versa. Each platform gets its native shape (e.g.
   mobile saved-searches = FAB + bottom sheet; web = toolbar button + account
   page).
2. **Mobile is auth-first** (sign in → role → onboarding → app).
   **Web is auth-last**: a guest browses jobs, fills the entire résumé wizard,
   the apply form, even the post-vacancy form — auth is requested only at the
   final action (save/apply/publish), and nothing typed is ever lost
   (sessionStorage stash → sign-in?next=… → restore + form remount).
3. **Posting must be automatically visible everywhere.** An employer posts a
   vacancy → it appears in BOTH apps under its category immediately, via the
   shared `job_feed` view. No manual publish/reindex step may ever be required.
4. **The product is online-only — no demo data may ever render.** All content
   comes from the live backend. Web: every `!hasSupabase()` branch returns
   empty/null (no mock content exists). Mobile: `bootstrap()` fails fast into a
   "misconfigured build" screen without Supabase env; the repos'
   `_live ? supabase : mock` seams exist **solely as the unit-test substrate**
   (Flutter tests drive controllers through the offline branch) and are
   unreachable in any booted app.
5. **Clients can never grant themselves privileges** (see Security).
6. **Job seekers and the map come first** (decided 30 Dec 2026: seekers bring
   the traffic, employers follow them). The map is the first section of both
   home screens and a tab of the web's bottom bar. The employer side is
   "Yolla Biznes" (ru "Yolla Бизнес", en "Yolla Business"), always in second
   place: the foot of the menu, the footer, the end of the home page, a link
   under sign-up, the smaller card on the app's role page. A signed-in
   employer still gets their cabinet in the header.
7. **Nobody sees the same jobs on every visit.** "Siz uchun" draws from the
   whole open feed, not from its newest page: `discovery-pool.ts` (web) ⇄
   `feed_slices.dart` (app) read random slices (this week, all time, the
   trades the person opens, near home) next to the newest ones, and the
   ranking in `for-you.ts` ⇄ `for_you.dart` picks from that pool. A slice
   that fails or is slow is skipped. Coming back from a vacancy keeps the draw.

---

## Mobile app (`lib/`)

- **Stack:** Flutter (Dart ^3.12), Material 3, Riverpod 3 (manual notifiers, no
  codegen), go_router with **two** `StatefulShellRoute`s — seeker shell
  (`/home /explore /bookmarks /chat /profile`) and employer shell
  (`/employer/*`) — selected by the pure `resolveRedirect` guard
  (`lib/app/router/guards.dart`, truth-table tested).
- **Roles:** one account = one role (`job_seeker` | `employer`), chosen once at
  registration (`ChooseRolePage`); the router guard enforces the choice for
  every auth path (email OTP and Google). One way only: a seeker becomes an
  employer by creating a company (mobile Profile → "Ish beruvchi boʻlish" →
  `/employer/onboarding`, which the guard opens to seekers; web
  `/employer/onboarding`). `becomeEmployer()` writes `profiles.role` first,
  so the role flips only once the company exists. No way back in the apps.
- **Repositories:** `_live ? supabase : mock` in every feature repo. The mock
  branch (`lib/features/jobs/data/mock_jobs.dart` + per-feature seeds) is the
  unit-test substrate only — `bootstrap()` refuses to boot without Supabase
  env, so no running app can reach it.
- **Jobs/search data source:** the **`job_feed` Postgres view** for home,
  categories, and search (`SearchRepository._applyFilters` builds one filter
  chain shared by `search()` and the HEAD-only `count()` that powers the live
  "N vakansiya" button). Meilisearch (`SearchQuery`, `search-jobs` fn) is
  legacy-optional — kept for tests, not the live path.
- **Employer suite:** dashboard, post/edit vacancy (blue-collar fields:
  schedule 6/1 etc., formalization, night shift, women/disability-friendly,
  driver licenses `kDriverLicenseCategories` in `shared/enums/enums.dart`,
  languages, pay basis, screening questions editor, markdown description, OSM
  location picker, scheduled publish), applicants pipeline with status history,
  distance sort + applicants map (official Yandex SDK on device, OSM on web),
  company/people/gallery admin, monetization (promote sheet, Hamyon wallet with
  gateway top-up, pay-per-vacancy tiers).
- **Responsive guard:** `test/responsive/layout_sweep_test.dart` boots the
  app and walks ~70 routes at 320×568 / 390×844 / 820×1180, text ×1.0 and
  ×1.3 (+ ru at 320/×1.3); any RenderFlex overflow fails with the route.
  Add new screens to its list. The theme's buttons are full-width
  (`Size.fromHeight`) — inside a `Row` give them `minimumSize`. Short fixed
  screens with a `Spacer` use `JzFillViewport`; salaries that may wrap go
  through `keepFiguresTogether` (`core/utils/figures.dart`, web twin in
  `webapp/src/lib/format.ts`).
- **l10n:** `lib/localization/l10n/app_{en,ru,uz}.arb` → `flutter gen-l10n`.
  `test/localization/arb_parity_test.dart` enforces identical keys across the
  three files, **ignoring `@`-metadata** — so placeholder metadata lives in the
  en template only.
- **Notifications:** in-app list reads `notifications`; push scaffolded
  (`FcmPushService` behind a provider seam, no-op without Firebase files);
  Telegram link via `telegram_links` + `/start` handshake.

## Web app (`webapp/`)

- **Stack:** Next.js **16** (App Router, RSC; `src/proxy.ts` is the middleware),
  TypeScript, Tailwind v4, next-intl v4, `@supabase/ssr`, vitest.
  **Heed `webapp/AGENTS.md`:** this Next version differs from training data —
  read `node_modules/next/dist/docs/` before using unfamiliar APIs.
- **Routing/gating:** `proxy.ts` gates `/account` and `/employer` but carves out
  guest paths (`/employer/jobs/new`). Server components re-check with
  `getCurrentUser()` / `requireEmployer()` (DAL-style).
- **⚠️ Static-prerender trap:** `getCurrentUser()` wraps `cookies()` in
  try/catch, which **swallows Next's dynamic-rendering signal** — any
  auth-dependent page must export `const dynamic = "force-dynamic"` or it gets
  baked as one shared logged-out HTML. Applied to all `/employer/*` pages,
  `resumes/new`. Check the build's route table (`ƒ` vs `●`) for new gated pages.
- **Data layer** (`src/lib/data/*`): server-only readers from `job_feed`;
  **every seeker listing/count read filters `.eq("status","open")`** (RLS shows
  owners their own drafts, so relying on RLS alone diverges from mobile).
- **Auth:** email/password + Google OAuth + **Telegram OTP** (Supabase phone-OTP
  whose delivery is redirected to Telegram Gateway by the `send-sms-hook` edge
  function; client = `phone-otp-form.tsx` using `signInWithOtp`/`verifyOtp`).
  Telegram OTP works only after the go-live config (hook + secrets) — see
  `docs/go-live-checklist.md` §2–4.
- **Résumé agent (0154):** `/resumes/new` starts with a choice
  (`resume-studio.tsx`): answer the agent, upload an old résumé, or the form;
  all three end in the form. The `resume-agent` edge function is stateless
  (rules: `_shared/resume-agent.ts`): it never removes an entry, drops
  figures the person never gave, and never receives name, phone or place.
  `resume_agent_take()` counts 5 files and 60 steps a day per person;
  `save_my_skills()` stores the skills. `/account/resume` is the finished
  sheet (`resume-sheet.tsx`), printed as a PDF by the browser.
- **Employer web:** onboarding (creating a company promotes `profiles.role` to
  employer), post vacancy (guest-first), my jobs, applicants, company edit,
  wallet (Hamyon) with a real top-up (Payme/Click/Rahmat → the gateway callback
  completes the credit).
- **Admin panel (`/admin`, web-only):** dashboard (aggregate stats RPC), jobs /
  companies / reviews moderation, users, orders, finance (top-ups, promotion
  orders, pricing), subscriptions (plans, the on/off switch, manual grants), category CMS, broadcast (one notification to an audience), integrations (every third-party key and ID, 0127),
  audit log, platform settings + site-wide banner, and **vacancy invite
  links** (`/admin/invite`, `src/lib/job-invite.ts`): the team fills in a
  vacancy for an employer it talked to (one, or many rows pasted from a
  sheet) and sends a link that opens the post form pre-filled at the
  preview; the employer signs in and publishes under their own company.
  The link carries no privilege — it only fills form fields. Gated by `is_admin()`
  (JWT `app_metadata.role='admin'`); every write goes through an admin definer
  RPC that calls `admin_audit()`. Cross-owner reads need a server-only
  `SUPABASE_SERVICE_ROLE_KEY` (`hasAdminSupabase()`); without it the panel runs
  degraded on the anon client. Code: readers `src/lib/admin/data/*`, mutations
  `src/lib/actions/admin/*`, UI `src/components/admin/*`.

## Backend (`supabase/`)

- **Schema domains** (migrations 0001–0125): profiles/CV (experiences, educations,
  skills, resumes…), companies (+people/gallery/reviews), job_categories
  (seeded blue-collar set incl. Foreign-jobs), jobs (rich blue-collar fields +
  screening_questions jsonb + boost + expiry + publish_at), applications
  (+status history trigger), bookmarks, chat (conversations/messages,
  Realtime), notifications (+settings), devices, monetization
  (promotion_products/orders, wallet_transactions + wallet_balances view),
  verification (companies + workers), worker_reviews + reliability,
  interview_confirmations, telegram_links, saved_searches (+ alert watermark),
  recommendations (recommended_candidates/jobs), dismissed_jobs, and the
  **admin foundation** (0037–0057: audit log, moderation, admin grants, finance,
  broadcast, category CMS, platform settings), then legal/compliance
  (content_reports, account_deletion), the per-vacancy paid listing tiers
  (0063–0065, 0072, 0075–0076), the résumé/matching work (0077, 0082) and the
  **email channel** (0084: per-category email switches + unsubscribe token,
  `email_deliveries` send log, alert payloads for the digest, followed-company
  alerts, welcome-mail triggers on `auth.users`) and the **payable wallet**
  (0085: `create_topup_order` + the shared `gateway_order` /
  `gateway_settle_order` every merchant callback settles through, so a Hamyon
  top-up is charged on the same rails as a vacancy). 0086–0099 are hardening
  passes; **0100 made posting free**: the paid-listing rule in
  `guard_job_publish()` / `publish_due_jobs()` now applies only while
  `platform_settings['listing_payment'].required` is true (default false,
  read via `listing_payment_required()`; both clients ask the same function).
  The tier/wallet/gateway code is kept, dormant, behind that switch.
  **0101 Telegram network:** a `telegram_channels` row with no category and
  no region is the main channel, region-only is a region channel; a vacancy
  is posted to main + trade + region (`_channel_queue()`, 0161). The
  public list is the web `/telegram` page.
  **0102** notifies a job's owner on every new application (`new_applicant`,
  rendered per locale by `_shared/notification-text.ts`, web
  `lib/notifications.ts`, mobile `notification_display.dart`) and drops the
  employer UPDATE policy on `applications` (status only ever moves through
  history inserts). **0103** fixes the `company-media` storage write policy,
  which never matched (a bare `name` bound to `companies.name`). **0104**
  closes the shared `skills` catalog to direct writes: skills are saved
  through `ensure_skills(names)` (case-insensitive reuse; the old client
  upsert failed for everyone but a skill's first author). **0105** makes
  saved-search alerts match every apostrophe variant (ʻ ʼ ' ‘ ’) as one
  character, like both clients' keyword search (`search-term.ts` ⇄
  `core/utils/search_term.dart`). **0106** files an automatic scam
  report (`content_reports`, no reporter, reason `scam`, details
  `auto: <codes>`) when an open vacancy shows a fraud signal
  (`job_scam_signals()`: upfront fee, abroad guarantee, crypto/MLM,
  passport kept, easy money, salary outlier; uz/ru/en). It only flags:
  the admin decides under Reports (`lib/admin/auto-flags.ts`).
  **0108** makes the Telegram network set itself up: adding the bot to a
  channel as an admin files it as *pending* (`telegram_channel_seen()`,
  called by `telegram-webhook` on `my_chat_member`); the admin picks
  trade/region/language and approves; removing the bot switches the channel
  off. Channels post in uz or ru (`_shared/channel-post-text.ts`), and the
  main channel got an hourly digest (until 0161) instead of one post per
  vacancy. Every post has a picture above the text (the vacancy's own share
  card, `/jobs/<id>/share/og`) and link buttons: apply, post a vacancy, the
  channel list, the site. Links always go to `yollla.uz` (`channelSiteUrl()`
  ignores a `WEBAPP_URL` that is the server's own address); a category's
  `banner_url` is not used in posts.
  The webhook is connected automatically (`_shared/telegram-bot.ts`;
  secret derived from the token unless `TELEGRAM_WEBHOOK_SECRET` is set);
  admin status: `telegram-setup` fn.
  **0109 subscriptions:** monthly plans for both sides
  (`subscription_plans`: seeker Bepul/Start 25 000/Plus 50 000/Pro 100 000,
  employer Bepul/Start 100 000/Business 200 000/Pro 300 000; a plan's
  `entitlements` jsonb holds flags and monthly limits, -1 = no limit, and
  the free plan is a row too). Orders are user-owned (`subscription_orders`,
  `create_subscription_order`), paid through the same gateways
  (`gateway_order` / `gateway_settle_order` know a third kind) or, for an
  employer, from the Hamyon (`buy_subscription`); a paid order opens a
  `subscriptions` period. Both clients ask `has_entitlement(key)` /
  `entitlement_limit(key)` / `my_subscription()`. The first enforced rule is
  **early access**: a premium vacancy (monthly pay above 5 mln, or a Pro
  employer's) takes applications from subscribers at once and from everyone
  else 48 h after `posted_at` (`job_early_access_until`, the
  `trg_validate_early_access` guard on `applications`, and
  `job_feed.early_access_until` + phone redaction). Posting stays free and
  every vacancy stays visible. All of it is dormant behind
  `platform_settings['subscriptions'].enabled` (default false: nothing gated,
  nothing sold); the admin page is `/admin/subscriptions`.
  **0110 vacancy import (runs by itself):** admin-listed public sources
  (`import_sources`: Telegram channel via its public t.me/s page, RSS, web
  listing page; pasted in bulk in admin *Eʼlon importi*) → `job-import` edge
  fn → `imported_posts` → `import_vacancy()` (service role) files a `jobs`
  row under an ownerless company keyed by employer name
  (`companies.import_key`), with `source_name/source_url/source_contact`,
  and **opens it**; it is held as a draft only when the text shows a fraud
  signal (`job_scam_signals`) or the source has `auto_publish` off. Reposts
  are one vacancy (phone + role). The migration schedules the cron
  (`kick_job_import()`, every 2 min); a run is time-boxed to 50 s (edge
  worker limit 60 s) and resumable: `claim_import_sources()` /
  `claim_import_posts()` hand each row to one run, 8 posts read at once.
  An imported vacancy takes no applications (DB trigger); both clients show
  the source and the employer's Telegram/phone instead (`source-cta.tsx` ⇄
  `job_source.dart`).
  Clients cannot write the source columns or `import_key`.
  **0111 integrations (keys in the admin panel):** the Claude API key and
  the Telegram bot token are entered in admin *Integratsiyalar*
  (`/admin/integrations`) instead of the server env. They live in
  `private.integration_secrets`; `admin_set_integration_secret` /
  `admin_clear_integration_secret` / `admin_integrations` (is_admin, audited,
  never return the value — only its last four characters) are the only way
  in, and `integration_secret(name)` (service role only) the only way out.
  Edge functions read a key through `_shared/integrations.ts`
  (`integrationKey(name)`: the panel's value wins, the env var of the same
  name is the fallback, remembered 60 s per worker); the `integrations`
  function (admin JWT) reports where each key comes from and tests it
  live (`_shared/integration-check.ts`). A new key is tested before it is
  saved; only a key the service rejects outright is refused. The same page
  picks the Claude models (two choices since 0161: `platform_settings['claude_model']`, `claude_model()` /
  `admin_set_claude_model()`, read by `claudeModel()` in
  `_shared/integrations.ts`; a model the key may not use is refused; Haiku
  gets no server-side fallbacks). To add a key (since 0127): one line in
  `integration_catalog()` (+ its rule in `integration_value_problem()`) in a
  new migration, one entry in `INTEGRATION_CATALOG`
  (`webapp/src/lib/admin/integrations.ts`) + its copy in
  `adminStrings.integrations.items`, and, if an edge function reads it, its
  env name in `_shared/integrations.ts`.
  **0112 source catalogue:** the 364 public Telegram channels of the team's
  list are seeded as `import_sources`, each with the list's region
  (`default_region`) and, for one-trade channels, its category; active
  ones are read every 30 min, quiet ones every 3 h, stale ones daily.
  Groups, preview-off channels and dead addresses are not in it (the
  public page cannot show them).
  **0113 employer bot:** an employer writes a vacancy to the Yolla bot in
  their own words; `telegram-webhook` has Claude read it into a draft
  (`telegram_job_drafts`, the import's field rules, `_shared/employer-bot.ts`)
  and answers with the draft card. A later message within 30 min corrects
  the open draft ("maosh 6 mln"). **Eʼlon qilish** appears only for a chat
  linked to an employer with a company and a draft with pay, place and
  trade; `telegram_bot_publish()` inserts the job **as the employer**
  (`request.jwt.claims.sub`), so the jobs guards (blocked company, paid
  listings) apply as to a web post. Everyone else gets a link that opens
  the web post form pre-filled (`?draft=`, job-invite's format; a fixture
  in both test suites keeps the two in step). A chat links by `/start
  <token>` (app) or by sharing the user's own contact (`/ulash`,
  `telegram_link_by_phone()`: a confirmed phone of an account). Text only
  (voice needs a speech-to-text key); 30 model reads per chat an hour.
  **0114 subscription trial + promo codes:** a plan's `trial_days` (seeker
  Start: 7) opens one free period per person, ever
  (`start_subscription_trial`, `my_trial_available()`: no subscription row
  yet). `promo_codes` (admin-only table; `admin_upsert_promo_code` /
  `admin_set_promo_active`, audited) take a percent off one order;
  `create_subscription_order` / `buy_subscription` accept `p_promo_code` and
  price it server-side (`_promo_price`; one use per person, uses counted from
  paid orders); `check_promo_code` previews it. Payment is Payme, Click or a
  card (Visa/Mastercard via `rahmat-invoice`), plus the Hamyon for employers.
  Web: public `/tariflar` (+ `/tariflar/[plan]` checkout, auth-last),
  `/account/tarif`, the early-access notice on a job page and the
  `early_access_required` apply error (`lib/subscriptions.ts`:
  `LIVE_FEATURES` lists the entitlements actually enforced; the rest show
  "Tez orada").
  Mobile: `lib/features/subscriptions/` (twin of `lib/subscriptions.ts`:
  `kLivePlanFeatures`, same feature order and error mapping). Seeker
  `/plans`, `/plans/:code`, `/account/plan`; employer `/employer/plans`,
  `/employer/plans/:code`, `/employer/plan` (each role in its own area, so
  the guard needs no change). The gateway opens in the system browser and
  the checkout polls `my_subscription()`; entry rows (profile, company page)
  appear only while the switch is on.
  **0115 seeker features live:** `saved_searches` is a total limit (free 2;
  a BEFORE INSERT trigger raises `saved_search_limit`, hint = the limit;
  older rows stay), `applications.priority` is stamped at insert from
  `application_priority` and pinned after (per-job lists sort it first, the
  company-wide inbox stays newest-first), and `resume_views` (no client
  access) is written by `log_resume_view(profile)` when an employer opens an
  applicant and read through `my_resume_view_count()` (everyone) /
  `my_resume_views()` (entitled). Server-side limits of any user:
  `user_entitlement_limit(uid, key)` (a key the plan does not list = no
  limit). Web `/account/resume-views`, mobile `/account/resume-views`;
  `LIVE_FEATURES` ⇄ `kLivePlanFeatures` and `TOTAL_LIMIT_FEATURES` ⇄
  `kTotalLimitFeatures` list them.
  **0116 Telegram linking on the web:** `/account/settings#telegram` (and,
  until linked, a card on the employer dashboard) mints the same one-time
  token as the app (`start_telegram_link`) and opens
  `t.me/<bot>?start=<token>`; the bot's /start finishes the link. The bot's
  username comes from the server, not an env: `ensureTelegramWebhook` and
  the admin's token check store getMe's answer with
  `set_telegram_bot_username` (service role; no token → removed), and
  `telegram_bot_username()` reads it for anyone (`lib/telegram-link.ts`,
  `components/account/telegram-link-card.tsx`).
  **0117 employer core live:** a *contact* is a new chat an employer opens
  with a seeker who has not applied to their jobs
  (`get_or_create_direct_conversation`; reopening a chat and writing to
  applicants are free), counted per calendar month (Tashkent) in
  `candidate_contact_log` against `candidate_contacts`
  (`candidate_contact_limit`, hint = the limit); `invite_candidate` counts
  new invites against `candidate_invites` (free 3/month,
  `candidate_invite_limit`). Both logs have no client access;
  `my_employer_quota()` reports used/quota. `job_applicant_facets(job)`
  (owner + `applicant_filters`, else `entitlement_required`) gives verified /
  experience / certificates per application and, with `screening_autosort`,
  a screening score (answered questions + "yes" answers; no ideal answers are
  stored, since `jobs.screening_questions` is public). The filters run on
  those facets: web `?f=verified,exp,cert&sort=screening`
  (`lib/applicant-filters.ts`) ⇄ mobile `applicant_filters.dart`, locked
  chips without the plan.
  **0118 employer plus live:** `plan_highlight_job(job)` lights an open
  vacancy Premium (`premium_listings`) or Brend within the month's
  `brand_listings` (`brand_listing_limit`; `plan_highlight_log`, no client
  access) under the `app.applying_promotion` flag; `my_employer_quota()`
  adds `brand_listings`. `shortlist_candidates(job, verified)` narrows
  `recommended_candidates` to experienced, score ≥ 3 (`vetted_shortlist`),
  optionally checked workers only (`verified_shortlist`).
  `is_premium_employer(company)` (public; false while the switch is off) is
  the badge. `log_job_view(job)` counts page opens per Tashkent day in
  `job_view_days` (owner's own and non-open jobs skipped);
  `employer_analytics(days)` (`analytics`) returns per-vacancy views /
  applications / interviews / hires and daily totals (web
  `/employer/analytics`, mobile `/employer/analytics`;
  `lib/employer-analytics.ts` ⇄ `employer_analytics.dart`).
  **0119 seeker plus live:** saved-search alerts are daily on the free plan
  and every run with `instant_alerts` (`run_saved_search_alerts()` picks the
  due searches; only theirs advance the watermark). `recommended_candidates`
  breaks score ties by `resume_priority`. `premium_collection_jobs(key)`
  (`premium_collections`; keys `premium_collection_keys()`: high_pay,
  premium_employers, drivers, no_experience, women_friendly) returns ids the
  clients read from job_feed (web `/account/collections`, mobile
  `/account/collections`). `broadcast_resume(n)` applies to the best
  `recommended_jobs()` as ordinary applications (every application rule
  still applies; a refusing vacancy is skipped), counted per month in
  `resume_broadcast_log` against `resume_broadcast`
  (`resume_broadcast_limit`; `my_resume_broadcast_quota()`).
  `request_worker_verification()` files a `worker_verification_requests`
  row (priority = `fast_verification`); the admin decides in
  `/admin/verification` (`admin_decide_worker_verification`, approving goes
  through `admin_set_worker_verification`). `lib/seeker-plus.ts` ⇄
  `seeker_plus.dart`. Every plan feature is now enforced.
  **0120** takes `team_seats` out of the employer plans (one company = one
  owner across RLS and RPCs; staff accounts are a separate security-wide
  change, decided against for now).
  **0121 AI screening (foundation):** a vacancy's owner turns it on with
  `set_job_screening(job, track)` (tracks: `retail_sales`, `call_center`;
  `screening_tracks_public()` lists them without the rubric). Each new
  application gets a `screening_sessions` row (trigger); the candidate
  consents (`screening_start`), takes a test drawn from
  `screening_test_items` (graded in SQL by `screening_submit_test`; the
  answers are never served), then the agent interviews them
  (`screening_agent_context` / `screening_record_turn` /
  `screening_complete`, service role only). The overall score (70 %
  interview, 30 % test) and the recommendation (strong ≥ 75, consider ≥ 55)
  are computed in SQL; the agent only recommends: `job_screening_results`
  ranks and marks a shortlist, the employer decides. The candidate never
  sees a score (`my_screening`). Each AI interview counts on the month
  (`ai_screening`: Business 20, Pro 60; while subscriptions are off,
  `platform_settings['ai_screening'].pilot_monthly`), then on Hamyon packs
  (`buy_screening_pack`); with neither, the test alone is the result
  (`no_interview_quota`). Off until `platform_settings['ai_screening'].enabled`
  (`admin_set_ai_screening`). No client reads the tables; cron
  `yolla-screening-expire` runs `expire_screening_sessions()`.
  **0122** takes `jobs.contact_phone` out of the clients' read: anon and
  authenticated have SELECT on every jobs column but that one, so
  `select *` on `jobs` is refused. The feed reads the phone through
  `job_listing_phone(job)` (definer, the listing's rule incl. early access);
  the owner reads their own vacancies, phone included, from the `my_jobs`
  view (web `lib/data/employer.ts`, mobile `employer_jobs_repository.dart`;
  writes return `id` and re-read `my_jobs`). ⚠ **A new `jobs` column needs
  `grant select (col) on public.jobs to anon, authenticated` and a
  recreated `my_jobs`** — `21_job_contact_phone.test.sql` fails until both.
  **0123 AI screening agent:** the `screening-agent` edge function
  (`_shared/screening-agent.ts` prompts and checks, `_shared/screening-run.ts`
  the steps). `{"action":"turn"}` (candidate JWT) runs one interview step:
  empty text starts or resumes, otherwise the answer is recorded and Claude
  asks the next question (low effort, uz/ru, guide-led, at most 10 questions,
  no protected attributes, answers are data); `done` moves the session to
  `scoring` (`screening_finish_interview`). The bot runs the same steps:
  a linked candidate with an open interview answers in the chat, `/suhbat`
  resumes. `{"action":"score"}` (cron `yolla-screening-score` →
  `kick_screening_agent()`, every 2 min, only when something waits) claims
  sessions (`screening_claim_scoring`, 10-min claims, 3 tries, then the test
  alone, flag `scoring_failed`) and scores each competency 1–5 with evidence
  against the rubric (`screening_complete` computes the numbers).
  **0124** the import does not read stale posts: `claim_import_posts()`
  first closes unread posts whose own `posted_at` is older than
  `import_post_max_age()` (3 days) as `rejected`, reason `stale: …`, with no
  model call, and hands out the newest first. Undated posts (web listings)
  are never closed by age. Admin *Eʼlon importi* counts them.
  **0125 AI screening pages (web):** a new session notifies the candidate
  (`system` row, `data.event = 'screening_invite'`) and a strong result the
  vacancy's owner (`screening_strong`, only that); both are rebuilt per
  locale (`screeningNotice()` in web `lib/notifications.ts` ⇄
  `screeningEvent()` / `screeningPath()` in `_shared/notification-text.ts`),
  follow the application switches and carry a button in Telegram.
  `my_screenings()` lists the caller's sessions. Web: candidate
  `/account/applications/[id]/screening` (consent, timed test, interview:
  `components/ai-screening/screening-flow.tsx`; never a score), employer
  `/employer/jobs/[id]/screening` (switch, track, shortlist, quota, Hamyon
  packs, ranking) and `…/screening/[appId]` (scorecard, test answers,
  transcript), admin card on `/admin/subscriptions` (`admin_set_ai_screening`).
  Pure readers `lib/ai-screening.ts` (named so because `screening` is the
  apply form's own questions). Mobile: `lib/features/ai_screening/` (twin
  `domain/ai_screening.dart`, same fixtures in both test suites): candidate
  `/account/my-applications/:id/screening`, employer
  `/employer/jobs/:id/screening` and `…/screening/:appId`; the entries are a
  call to action on the application's card and a row on the job's applicants
  page (only while the service is on). `ai_screening` is on the plan cards of
  both clients (`FEATURE_ORDER` ⇄ `kPlanFeatureOrder`). The test's countdown
  reads `screeningNowProvider`, so a widget test can move time.
  **0155 interview verdict:** every test ends with reasoning questions of
  medium difficulty (shared bank, inactive track `reasoning`,
  `screening_tracks.reasoning_size`; never call it an IQ test), a competency
  has a `kind` (hard / soft), the track `general` serves any trade, and the
  vacancy's structured requirements (`_job_requirements`: never age or sex)
  go to the agent, whose answer per requirement is saved by
  `screening_save_fit`; an unmet one caps the recommendation at `consider`
  (trigger). Silence is `unknown`, never `no`. Web scorecard shows all of it;
  the app shows the same numbers and labels without the fit list yet.
  **0126 import quality:** only work in Uzbekistan is imported (the model's
  `country`; `abroad` → post `rejected`), a fraud signal rejects the advert
  instead of holding a draft, a courier role needs an employer on
  `import_courier_employers`, a contact-less repost with the same role,
  region and pay (14 days) is a duplicate, and the town the advert names
  (`uz_places`, `uz_place_key()` / `uz_place_lookup()`) gives the region and
  a jittered point (`lat/lng`), so imported vacancies show on the map.
  **0162 no pay, no listing:** "no pay" is `salary_min` and `salary_max` both
  empty or 0. The migration closed every open vacancy like that
  (`private.close_no_pay_jobs()`, no notice to applicants; the ids are in
  `private.no_pay_closed`, the undo is in the migration's header: reopening
  without its trigger switch would post them all to Telegram). The import
  rejects such an advert (post `rejected`, reason `no_pay`), an imported
  draft without pay cannot be published, and neither a closed nor a draft
  no-pay copy blocks a later repost that states the pay. An employer's own
  posting is not guarded.
  **0163 a day's pay:** a so'm figure too small for a month (80 000–500 000,
  no unit) in an imported advert is a day's pay; "120–180" is in thousands;
  what is still too small, or belongs to a pupil, a trainee, remote work or
  another currency, is an unknown pay and is not listed. The rule is
  `settlePay()` in `_shared/job-import.ts` (it overrules the model) and, for
  the rows already listed, `private.settle_import_pay()`: keep the two in step.
  **0165 foreign pay:** pay quoted in euros, roubles, tenge or pounds is an
  unknown pay whatever currency the model gave it ("1 300 yevro" was listed as
  "$1 300"): `quotedInForeignMoney()` in `_shared/job-import.ts` ⇄
  `private.close_foreign_pay()` for the rows already listed.
  **0164 daily work:** `telegram_channels.daily` is a channel of every trade's
  vacancies paid by the day or the shift (all Uzbekistan or one region; never
  the main channel, though it has no trade either). The import reads the last
  day of dated work (`last_day`: "ertaga", "Ish kuni: 24-dekabr"), and the
  vacancy's `expires_at` is the end of that day in Tashkent; a day already
  over, or places already taken, is not listed. The next day's advert with the
  same phone and role is a new vacancy, not a repost.
  **0166 delivery alerts:** cron `yolla-delivery-check` (every 5 min) →
  `check_delivery()` asks `private.delivery_problems()` what is wrong now (a
  vacancy 20 min late for a channel that has stopped posting, posts refused for
  good, sources not read, Claude not reading, no new vacancy for three daytime
  hours) and tells every admin with a `system` notification (bot, app, site):
  after two checks in a row, again every six hours, once when it is over, and
  never from 23:00 to 08:00. A new channel's backlog is not a fault. The bot
  reaches only an admin who linked their Telegram (admin Sozlamalar).
  **0167 invite links:** Telegram lets one account own only a few public
  channels, so most of the network has no @username. The hourly `webhook` run
  of `telegram-channel-post` makes an invite link for each such channel
  (`_shared/channel-invites.ts`; the bot needs the "invite users" right) and
  keeps it in `telegram_channels.invite_url`; the web `/telegram` page and the
  app open it when there is no handle. A revoked link is not noticed: clear the
  column and the next run makes a new one.
  **0168 region from the place:** the web post form sends a city and no
  region, so a trigger (`a_job_region_*`, `private.region_of_place()`: region
  name, then `uz_places`, then the nearest town of the point) fills
  `jobs.region` for every non-imported vacancy. Without a region a vacancy
  never reaches its region's Telegram channel.
  **0169 closed vacancies leave the channels:** cron `yolla-channel-clean`
  (every 10 min) → `kick_channel_clean()` → `telegram-channel-post
  {"mode":"clean"}` deletes the posts of vacancies that closed, expired or were
  blocked (`_channel_posts_over()`, 15 min of grace), 100 per channel and run.
  The row stays with `removed_at`; a vacancy that opens again is posted anew.
  **0170 the district's point:** `uz_place_lookup(city, district)` gives the
  district's point when it lies in the city's region (it used to stop at the
  city, so nearly every Tashkent vacancy stood at the centre). A vacancy with
  no district, or with one `uz_places` does not know, stays at the town's
  centre: add spellings there.
  **0127 integration catalog:** every third-party key and ID is entered in
  admin *Integratsiyalar*, the env var of the same meaning is only the
  fallback. `integration_catalog()` is the one list (name, kind, order;
  `integration_names()` reads it). A *secret* (Claude, GLM, bot token,
  Telegram Gateway, Resend, Yandex Geocoder) is never read back, as in 0111;
  a *public* value (Yandex Maps JS key, Metrika, GA4, Meta Pixel, the
  Google / Yandex / Bing verification codes) is shown to the admin in full
  (`admin_integrations().public_value`) and served to anyone by
  `public_integrations()` (only saved values that pass
  `integration_value_problem()`). Web: the root layout reads them through
  `getSiteIntegrations()` (`lib/site-integrations.ts`: a GET fetch cached
  300 s under the tag `site-integrations`, so pages stay static / ISR; a
  save calls `updateTag`), merged with the old `NEXT_PUBLIC_*` env per field
  and format-checked (`lib/site-config.ts`), and hands them to the client by
  `SiteConfigProvider` / `useSiteConfig()` (analytics loaders, Yandex maps;
  `track()` reads the Metrika id the loader leaves on
  `window.__yollaYmId`). The GLM and Geocoder keys are read on the server by
  `serverIntegrationSecret()` (`lib/server-integrations.ts`, service role,
  no-store, a minute in memory). Edge: `send-sms-hook` and `_shared/email.ts`
  read `telegram_gateway_token` / `resend_api_key` via `integrationKey()`
  (`emailConfigured()` is async now). Only the Claude key and the bot token
  have a live check.
  The page is a grid of cards, connected ones first; a card's settings open in
  a dialog (`components/admin/integration-tile.tsx`), and `?name=<key>` opens
  one directly (`my_telegram` is the admin's own Telegram link).
  **0153 admin statistics:** `/admin/analytics` (traffic, vacancies, seekers,
  employers, one vacancy, one person). The website counts its own visits
  (`lib/visits/*`, `components/analytics/visit-counter.tsx` → `POST
  /api/visit` → `log_site_visit` / `log_site_event`, service role only):
  source (`lib/visits/source.ts` tells ChatGPT, Google, Telegram… apart),
  campaign, kind of page, and what happened, never who. It is optional
  analytics: **nothing is sent or stored before consent**; the arrival waits
  in memory. Readers are the `admin_traffic` / `admin_job_interest` /
  `admin_job_insight` / `admin_seekers` / `admin_employers` / `admin_person`
  RPCs (is_admin; opening a person is audited). Visits are kept 400 days.
  Vacancy views come from `job_view_days` (web and app).
  **0157 calendar and money:** every statistics RPC takes two Tashkent dates
  (`p_from`, `p_to`); web `lib/admin/period.ts` reads `?p=week` or
  `?from=&to=` for all `/admin/analytics` pages. `admin_overview`,
  `admin_calendar(month)`, `admin_money`. Money is counted once: cash is a
  performed gateway payment (or a top-up entered by hand), a purchase from the
  Hamyon is "used", never new money (`_money_lines()` is the one definition;
  a new kind of order must be added there). `account_sources` keeps the
  traffic source a new account came from (consented visits only, the source's
  name, never the visit). `/api/admin/export` hands a report out as CSV,
  audited by `admin_log_export`.
  **0158 market:** `admin_market(from, to, region, trade)`; a trade is read
  from the title by the dictionary in `_trade_stems()` (uz/ru/en, first line
  wins, stems of ≤ 3 letters are whole words); what matches nothing is counted
  as `~Category` and listed, so the rows always add up to every open vacancy.
  **0159 morning report:** cron `yolla-daily-report` (08:30 Tashkent, again
  an hour later) → `kick_daily_report()` → `daily-report` edge fn → every
  admin with a linked Telegram (`daily_report_chats()`), once per chat and day
  (`daily_report_log`). Numbers: `daily_report(day)`; words, pure and tested:
  `_shared/daily-report.ts`. `/hisobot [bugun]` in the bot sends it on demand,
  in an admin's chat only. Switch: admin Sozlamalar
  (`platform_settings['daily_report']`).
  **0161 Claude 5.6 and channel delivery:** the model is chosen twice in
  *Integratsiyalar*: `claude_model('agents')` (interview, résumé, employer
  bot, job text; Opus 5.6 default) and `claude_model('import')` (Opus 5.6
  default too; it reads over a thousand posts a day and decides the bill, so
  turn that one down first to spend less).
  `claudeModel({ use: "import" })` in the edge functions. An API refusal of
  the account (no credit, limit, model not allowed) stops the import run and
  leaves the posts unread (`modelFailure`), never `failed`; the import page
  says why. **Every open vacancy goes to every channel it belongs to**, the
  main one included: what is owed is derived, not queued
  (`_channel_queue(chat)` = matching open vacancies minus
  `telegram_channel_posts`), so a channel added later gets the earlier ones
  too. Cron `yolla-channel-posts` (every minute) → `kick_channel_posts()` →
  `telegram-channel-post {"mode":"post"}` → `claim_channel_posts()` (15 per
  chat, 45 of the backlog over all chats, since the site draws a card per
  vacancy; `photo_id` reuses a drawn one; `telegram_chat_state.post_after` is
  the lease and the 429 pause) → `_shared/channel-delivery.ts`. Numbers and errors per channel:
  `admin_channel_delivery()` on the Telegram channels page. "Fill with AI" on
  the web is Claude for a signed-in employer; a guest never spends the key.
- **Numbering a new migration:** take the next free version — never reuse one.
  The version is the PK of `supabase_migrations.schema_migrations`, so a
  duplicate makes `db push` **silently skip** the second file; this has bitten
  the project three times (0065, 0070, 0078). `scripts/check-migrations.sh`
  (CI, every PR) now blocks it. Rebase before numbering: another open branch may
  already have claimed the number.
- **`job_feed` view — the one feed contract** (0034/0036 era): jobs ⋈ companies
  ⋈ categories, `boost_active` computed, **filters expiry only**; RLS
  (`status='open'` readable by all, owners see their own everything) plus the
  clients' explicit `status='open'` filters produce the seeker view. Recreating
  it requires `drop view` first (column-order rule) — see any of 0011/0021/…
- **Security guards (pattern: BEFORE-trigger pins protected columns unless a
  txn-local flag set by a `security definer` RPC):** boosts (`apply_promotion`),
  company/worker verification (`is_admin()` RPCs), wallet (clients may insert
  only *pending* top-ups; balances = completed rows only), notifications
  (inserted only by definer functions/service role). Application status changes
  go through `application_status_history` inserts — never write
  `current_status` directly.
- **Notification pipeline:** INSERT into `notifications` → pg_net AFTER-INSERT
  trigger (0026, reads `private.app_secrets`) → `notify-dispatch` fn → Telegram
  (if linked) + FCM (if configured) + **email** (if `RESEND_API_KEY` is set),
  honoring `notification_settings` — `push_*` mutes the instant channels,
  `email_*` the inbox, independently. So any feature notifies every channel by
  inserting one row. Saved-search/followed-company alerts are the exception:
  they carry `data.alert = true`, and the email for them is the grouped digest
  sent by `saved-search-alerts` (one mail per person per run, never one per
  vacancy).
- **Saved-search alerts (0036):** `run_saved_search_alerts()` matches jobs
  posted since each search's `last_alerted_at` (keywords ILIKE
  title/company/category + city), inserts `job_match` notifications
  (data: `{job_id, saved_search_id}`), advances the watermark under an advisory
  lock. `publish_due_jobs()` flips due scheduled drafts to open **and stamps
  `posted_at = now()`**. Both must run on a cron (go-live §5) — order: publish
  first, then alerts.
- **Edge functions** (`supabase/functions/`, shared helpers in `_shared/`):
  `notify-dispatch`, `saved-search-alerts`, `send-sms-hook` (Telegram OTP
  delivery, Standard-Webhooks-verified), `telegram-webhook` (/start link),
  `push-dispatch` (FCM), `payment-webhook` (Click/Payme stub),
  `generate-job-content` (AI seam — templates now, Claude when
  `ANTHROPIC_API_KEY` set), `job-import` (vacancy import, 0110), `screening-agent` (AI screening interview + scoring, 0123), `integrations` (admin: key status + live check, 0111), `lifecycle-email` (welcome mail, fired by the
  `auth.users` triggers), `agora-token` (calls), `send-notification`, and the
  legacy Meili trio (`meili-sync`/`meili-reindex`/`search-jobs`). All
  server-to-server ones are gated by `EDGE_SHARED_SECRET` (fail closed).

---

## Verify & CI (run these before every commit)

**Flutter** (`ci.yml` — runs on push/PR):
```bash
flutter pub get && flutter gen-l10n
flutter analyze
flutter test
dart format --set-exit-if-changed $(git ls-files '*.dart')
```

**Web** (`webapp-ci.yml`, path-scoped to `webapp/**`):
```bash
cd webapp && pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

**Database** (`db-tests.yml`, path-scoped to `supabase/migrations/**`,
`seed.sql`, `supabase/tests/db/**`):
```bash
bash supabase/tests/db/run.sh     # needs Postgres 15+ server binaries locally
```
It applies every migration to an empty Postgres (with `bootstrap.sql`
standing in for Supabase's auth/storage/pg_net/API roles), loads `seed.sql`,
then runs each `supabase/tests/db/*.test.sql` in a rolled-back transaction
(helpers in `helpers.sql`: `tests.user/login/anon/superuser/fails/count/
employer/job`). Add a test with every security-relevant migration.

- **The backend is self-hosted** (open-source Supabase stack on Dokploy,
  API `https://yolla-api.oymoysklad.com`; `docs/self-hosting.md`).
  Migrations and edge functions reach it only when the user deploys the
  stack in Dokploy after a merge to `main`: its `migrate` job applies the new
  migration files and syncs `supabase/functions` (Supabase Preview check is
  informational); `db-tests.yml` is the gate that they apply from zero and
  keep RLS/guards intact. Say so in the PR.
- `web-deploy.yml` publishes the **Flutter web build** to GitHub Pages;
  the Next.js webapp deploys from `main` via **Dokploy** (application `web`,
  `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` /
  `SUPABASE_SERVICE_ROLE_KEY` envs) at `https://yolla.oymoysklad.com`.

## Conventions for Claude sessions

- **Branch/PR loop:** work on the designated session branch; one focused PR at
  a time (the user prefers clean, single-purpose diffs). Push → **draft PR** →
  the user reviews/merges fast. After a merge, restart the branch from main
  (`git fetch origin main && git checkout -B <branch> origin/main`). While a PR
  is open, hold further work as `git format-patch` output (scratchpad) instead
  of stacking commits.
- **Remote env quirks:** the Flutter SDK is not preinstalled, but
  `storage.googleapis.com` is reachable: fetch the version `ci.yml` pins
  (`flutter_infra_release/releases/stable/linux/flutter_linux_<v>-stable.tar.xz`)
  into the scratchpad and run `flutter gen-l10n`, `flutter analyze`,
  `flutter test` and `dart format` locally before pushing (a format failure is
  the most common CI break). A scratch widget test can load the fonts with
  `FontLoader` and write PNGs of a screen to look at it. `deno.land` egress is
  proxy-denied (typecheck edge fns against a Deno-global stub if needed).
  Package APIs can be verified against `/root/.pub-cache/hosted/pub.dev/…`.
- **Git hygiene:** committer `Claude <noreply@anthropic.com>`; write commit
  messages to a file and use `git commit -F` (shell-quoting); never mention the
  model id in commits/PRs; commit only when the tree is clean of unrelated WIP.
- **i18n discipline:** every user-facing string in all three locales (mobile
  ARB parity test / webapp message-parity test enforce it); uz is the product's
  first language — write it natively, not as a translation afterthought.
- **Money:** UZS is the default currency (USD optional); salary required
  form-side; amounts grouped "2 500 000 so'm" (`formatUzs` / `groupNumber`).

## Status & roadmap

**Shipped (code-complete):** full seeker + employer mobile app, public web
marketplace with auth-last flows, Telegram OTP + Google + email auth,
screening questions, wallet, promotions/TOP, verification & reliability
layers, chat, saved searches **with alerts**, category pipeline, filters with
live counts, real AI on `generate-job-content` and the résumé "About me"
assist, web in-app notifications, category-label localization (uz/ru/en)
on both clients (`category_label.dart` ⇄ `webapp/src/lib/category-label.ts`,
the same words; the stored name is English, never render it raw), the two-way résumé match (employer sees candidates for a new
posting via `recommended_candidates`, seeker sees jobs matched to their résumé
via `recommended_jobs` — one shared scoring algorithm per side, both clients
call the same RPC), one-tap apply from any job card (web + mobile), a seeker's
"archive" control over their browse feed, a map-first mobile Home on the
**official Yandex MapKit SDK**, **Firebase push wired**, the **web admin panel**
(moderation/finance/categories/broadcast/audit/settings), and the go-live
runbook (`docs/go-live-checklist.md`), the Telegram channel network (web
`/telegram` + app screen), free posting (0100), and "why we ask" guidance
across both cabinets: post-form hints, employer getting-started card, status
legends (vacancies and applications), the seeker's what-is-left checklist and
the applicant ↔ requirements match (`requirement-match.ts` / its Dart twin), and the
**commute-first map** (`docs/map-first-plan.md`): a seeker's home point
(exact point local-only; a ~500 m coarse copy on `profiles.lat/lng`),
distance-from-home on every card, 2/5/10/20 km radius + "nearest" sort,
Yandex public-transport route links, and the personal rotating
**"Siz uchun"** feed (`lib/features/feed/domain/for_you.dart` ⇄
`webapp/src/lib/for-you.ts`, same fixtures; signals stay on the device).

**Go-live is ops, not code** (user's side; `docs/self-hosting.md` lists the
env keys): deploy the backend stack in Dokploy (applies migrations →0116), then `scripts/smoke-test.sh`,
secrets (`EDGE_SHARED_SECRET`, `TELEGRAM_GATEWAY_TOKEN`, `SEND_SMS_HOOK_SECRET`,
`TELEGRAM_BOT_TOKEN`…, `RESEND_API_KEY` + `EMAIL_FROM` + a DKIM/SPF/DMARC-verified
sending domain for email, `SUPABASE_SERVICE_ROLE_KEY` for the admin panel), deploy
edge fns, enable Phone auth + register the Send-SMS hook, schedule the cron (§5)
— on the self-hosted stack the deploy does the edge fns, hook wiring and cron —
then store submission.

**Queued next (genuinely needs third-party ops, not just code):** live merchant
accounts for Payme/Click/Rahmat (the code path is complete on both clients —
vacancies, promotions and wallet top-ups), FCM runtime
(the code + Firebase config are wired — needs a live Firebase project's
`google-services.json`/`GoogleService-Info.plist` to send real pushes), Agora
calls (a real Agora project + app credentials).

**Docs to read when relevant:** `docs/go-live-checklist.md` (ops),
`docs/phase-8-realtime-and-push.md` (calls/FCM wiring),
`docs/audit-findings.md` (known-issue backlog), `webapp/AGENTS.md`
(Next.js 16 warning), `README.md` (historic — some sections predate the Yolla
rebrand and the job_feed search unification).
