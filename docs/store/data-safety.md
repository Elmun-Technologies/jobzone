# Yolla release checklist for Google Play Data safety and App Store App Privacy

**Operator** — ELECTRA X MChJ, STIR 310613631 · [support@yollla.uz](mailto:support@yollla.uz)

**Public policy** — [Uzbek](https://www.yollla.uz/uz/privacy) · [Russian](https://www.yollla.uz/ru/privacy) · [English](https://www.yollla.uz/en/privacy)

Use signed builds and the deployed backend. Resolve these checks before submitting store answers.

## Release gates

- [ ] Confirm the registered address, mailbox, policy revision and translations. Reported primary hosting is **Contabo, Germany**. Backup regions, replication and provider retention are unverified. Obtain documented legal review of Uzbek localization, database registration, minors’ data and international transfers.
- [ ] Test guest access, email signup, Telegram Gateway phone codes, Google and Sign in with Apple on iOS. Email signup requires explicit agreement. Verify the box starts unchecked. Phone and social login can create accounts. Check Terms and Privacy links before each flow and verify any required acceptance records separately.
- [ ] **16+** under the terms. Verify written permission from a legal representative before processing minors’ data or targeting 16–17. Check interaction, reporting, blocking, moderation and location disclosure for content ratings.
- [ ] Select **Yes** for Play data collection. Verify TLS, including SDK traffic. For each type, check optionality, off-device retention and third-party use. Document evidence for each service-provider or user-initiated sharing exception.

## Data to map to both stores

| Play category / Apple type | Scope, purpose and recipients |
|---|---|
| Personal info / Contact info, User ID | Self-hosted Supabase handles authentication, security, profiles and settings. Accounts require a login identifier. Name, email, phone and provider IDs depend on the route. Telegram Gateway delivers codes. Optional address and external contacts include Telegram, LinkedIn and other profile links. |
| Other personal info, files and documents / Other user content | Experience, education, pay preferences, skills, applications, certificates, résumés and screening support matching and recruitment. Employers receive submitted material including contacts in files or text. |
| Messages, photos and user content / Emails or text messages, Photos or videos, Other user content | Participants see chat. Avatars and company media can have public URLs. Reviews can identify authors. Vacancies can appear on Telegram. Verify access to attachments and company claim evidence. |
| Location / Coarse and precise location | Optional discovery, commute estimates and maps. Check coordinates and recipients below. |
| App activity / Search history, Product interaction | Searches, alerts, saves, dismissals and applications support functionality and personalization. Employers see aggregate vacancy views. Mobile category-interest weights stay on device. |
| Device or other IDs / Device ID | Optional Firebase Cloud Messaging and APNs tokens, notification content and routing IDs. Verify authorized or provisional permission before token registration. Test revocation, logout and account switching. Linked Telegram and Resend email can deliver alerts. |
| Financial info / Purchase history, Other financial info | Account purchases include subscriptions, paid listings and upgrades. Employer accounts can access their company wallet balance, ledger and top-ups. Verify card details stay with Payme, Click or Rahmat. Review billing, ads and sponsored placement rules. |
| Crash logs / Crash data | Mobile `SENTRY_DSN` enables automatic sanitized Dart exception reports without a user toggle. Check payloads and SDK identifiers. Performance tracing, screenshots and native crash capture are disabled in the Dart configuration. |

## Verify choices and recipients

- [ ] After `0133_profile_visibility.sql`, job offers default off for new profiles. Existing preferences survive. Opt-in allows employers to discover matching profiles for specific vacancies. Check that contacts and home coordinates stay out of results.
- [ ] Test manual area, nationwide mode and denied permission. Automatic discovery uses foreground readings, keeps results in memory and rounds to 0.01°. Home points can be precise locally. Profile sync uses a 0.005° grid. Separate sharing defaults off and exposes a 0.01° area to eligible employers on active applications, including earlier ones. Test withdrawal and removal.
- [ ] Inspect Yandex MapKit traffic at startup and during use, plus any OpenStreetMap tile requests. Opening directions sends Yandex the origin rounded to 0.01° and the workplace coordinates. Check disclosure before handoff.
- [ ] Private résumé storage precedes optional transfer of the **entire PDF** to Anthropic Claude. Test skipping AI and reviewing fields before saving. Check disclosures for mobile job drafting and fit checks that can send vacancy content, profile headline and skills to Claude.
- [ ] Screening requires separate agreement. Declining keeps the application. Claude receives the role, guide and interview text. Contact masking is partial. Yolla stores consent time, test answers, transcript and scores. The employer reviews and decides. A deadline does not erase records.
- [ ] **Web only** — Résumé drafts send role, experience level and language to Z.ai (Zhipu GLM) on request. Sharing existing text (up to 800 characters) requires separate opt-in. Browser analytics and browser Sentry require consent. Check configured Vercel, Google Analytics, Yandex Metrica and PostHog integrations. Test rejection and withdrawal in Cookie settings. Preference lifetime is up to 365 days.

## iOS manifest audit

- [ ] Compare `ios/Runner/PrivacyInfo.xcprivacy` with the signed archive’s combined privacy report, SDK manifests and required-reason API use. Runner declares tracking false and no tracking domains. Check cross-company tracking and ATT requirements against actual SDK behavior.
- [ ] Check the [Apple data types](https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacycollecteddatatypes/nsprivacycollecteddatatype) and [supported purposes](https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacycollecteddatatypes/nsprivacycollecteddatatypepurposes). Authentication uses App Functionality. Runner marks account, contact, content, location, device, activity and purchase data as linked. Verify user-linked company wallet details and purchase history against enabled features.
- [ ] Confirm personalization for coarse area, profile content, user ID, saved search alerts and interactions. Interaction analytics includes daily vacancy view counts. Test localized camera, photo and location prompts and denial paths.
- [ ] Runner declares unlinked crash data for builds with Sentry. Performance tracing is off in `lib/core/diagnostics/crash_reporting.dart`. Review the final SDK report, identifiers and server logs for each build, including builds without a DSN. Schema validation alone cannot establish linkage or App Review acceptance.

## Account deletion and retention

- [ ] After rollout, test [public deletion instructions](https://www.yollla.uz/uz/privacy#rights) signed out before submitting that URL to Play. Verify support requests and **Settings → Delete account**, confirmation and logout.
- [ ] Deploy `0132_account_lifecycle.sql` before `delete-account`. The function verifies the caller and removes owned personal files and chat uploads before Auth deletion. Test partial failures and retries. Confirm profile, résumé, application and screening cascades and local cleanup.
- [ ] Verify minimal receipts (user ID, timestamp and event) only after committed deletion. Confirm hourly `public.prune_account_deletion_log()` execution, including hosts without pg_cron. The **30-day** pruning threshold applies only to receipts.
- [ ] Document separate retention for company and transaction records, logs, backups and AI providers. Test restores against deleted accounts. Recipients may retain email, Telegram or employer copies.
