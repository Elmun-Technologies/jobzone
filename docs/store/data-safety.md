# Privacy answers — Google Play Data safety and App Store App Privacy

Fill-in guide for **Play Console → App content → Data safety** and
**App Store Connect → App Privacy**. It matches what the app does in this
release, the privacy policy (`webapp/src/lib/legal.ts`, served at
`/uz/privacy`) and the iOS privacy manifest
(`ios/Runner/PrivacyInfo.xcprivacy`). Re-check it whenever a data type, an
SDK or a backend that touches personal data is added.

## What leaves the device, and to whom

| Service | What it gets | Role |
|---|---|---|
| Supabase (database, auth, storage, edge functions) | Account, profile, résumé, applications, messages, jobs, notification settings | Our backend |
| Telegram Gateway | Phone number + one-time code, only when signing in by phone | Delivers the code |
| Telegram Bot API | Notification text, only if the user links Telegram | Delivers notifications |
| Firebase Cloud Messaging | Push token + notification text | Delivers push |
| Resend | Email address + notification text, if email is on | Delivers email |
| Yandex MapKit | Map area being viewed | Draws the map |
| Anthropic | Text the user asks the AI to write or read (job text, "About me", an uploaded résumé) | AI assists, on request only |
| Sentry (only in builds with `SENTRY_DSN`) | Crash reports and performance traces, no session replay | Crash reporting |

All of them process data on our behalf, so under Play's definition none of
this is **sharing**. A seeker's profile being visible to an employer they
applied to is app functionality, not sharing.

Not in the app: ads, ad or analytics SDKs, selling data, contacts,
calendar, browsing history, health data, installed-apps lists.

---

## Google Play — Data safety

### Gate questions

| Question | Answer |
|---|---|
| Does the app collect or share any required user data types? | **Yes** |
| Is all user data encrypted in transit? | **Yes** (HTTPS/TLS everywhere) |
| Can users request that their data be deleted? | **Yes** |
| Account deletion URL | `https://www.yollla.uz/uz/account/settings` → "Delete account" (sign-in required). Also by email: support@yollla.uz |

### Data types

For every row: **Shared = No**, **Processed ephemerally = No**.

| Category | Data type | Required / optional | Purposes |
|---|---|---|---|
| Personal info | Name | Required | App functionality, Account management |
| Personal info | Email address | Optional (one of email, phone or Google) | App functionality, Account management, Developer communications |
| Personal info | Phone number | Optional (one of email, phone or Google) | App functionality, Account management |
| Personal info | User IDs | Required | App functionality, Account management |
| Personal info | Address | Optional | App functionality (résumé / company address) |
| Personal info | Other info | Optional | App functionality (headline, bio, experience, education, skills, desired pay) |
| Location | Approximate location | Optional | App functionality (distance to jobs; a ~500 m rounded home point is stored on the profile) |
| Location | Precise location | Optional | App functionality (nearby jobs; the exact home point stays on the device; the applicant's location is shown only to the employer of a job they applied to) |
| Messages | Other in-app messages | Optional | App functionality (seeker ↔ employer chat) |
| Photos and videos | Photos | Optional | App functionality (profile photo; on the web also company logo and gallery) |
| Files and docs | Files and docs | Optional | App functionality (uploaded résumé file) |
| App activity | App interactions | Optional | App functionality (bookmarks, applications, dismissed jobs) |
| App activity | In-app search history | Optional | App functionality (saved searches and their alerts) |
| App activity | Other user-generated content | Optional | App functionality (job posts, company pages, reviews, cover letters, screening answers) |
| App info and performance | Crash logs | Optional* | Analytics (crash reporting) |
| App info and performance | Diagnostics | Optional* | Analytics (performance traces) |
| Device or other IDs | Device or other IDs | Optional | App functionality (push-notification token) |

\* Only if the release is built with `SENTRY_DSN`. Without it, leave both
unchecked.

**Not collected:** Financial info. Posting is free (migration 0100) and the
app has no live payment screen. If `listing_payment` is switched on, add
*Financial info → Purchase history* (Required for paid listings; App
functionality). Card details never pass through the app either way: the
payment provider's own page takes them.

### Other App content forms

| Form | Answer |
|---|---|
| Ads | The app contains no ads |
| Target audience | 16–17 and 18 and over (the terms set the minimum age at 16) |
| Content rating (IARC) | Utility/productivity · no violence, sexual content, drugs or gambling · **users can interact** (chat) · **shares location** with other users (applicant → employer of that job) · no digital purchases in this release |
| Government app | No |
| Financial features | None |
| Health | None |
| News app | No |

---

## App Store — App Privacy

**Tracking:** No. Nothing is used to track users across other companies'
apps or websites, so the app shows no tracking prompt.

For every type: **Linked to the user = Yes**, **Used for tracking = No**.

| Data type | Purposes |
|---|---|
| Contact info → Name | App Functionality |
| Contact info → Email address | App Functionality |
| Contact info → Phone number | App Functionality |
| Contact info → Physical address | App Functionality |
| Location → Precise location | App Functionality |
| Location → Coarse location | App Functionality |
| User content → Photos or videos | App Functionality |
| User content → Other user content | App Functionality |
| User content → Emails or text messages | App Functionality (in-app chat) |
| Identifiers → User ID | App Functionality |
| Identifiers → Device ID | App Functionality (push token) |
| Search history | App Functionality |
| Usage data → Product interaction | App Functionality |
| Diagnostics → Crash data | App Functionality, Analytics* |
| Diagnostics → Performance data | Analytics* |
| Other data → Other data types | App Functionality (résumé: experience, education, skills, desired pay) |

\* Only for builds with `SENTRY_DSN`, as on Play.

These match the `NSPrivacyCollectedDataTypes` in `PrivacyInfo.xcprivacy`.
If you change one, change the other.

### Requirements App Review checks

| Guideline | How the app meets it |
|---|---|
| 5.1.1(v) account deletion | Settings → Delete account (calls the `delete-account` edge function; the cascade removes every user row) |
| 4.8 login services | Sign in with Apple is offered next to Google (`auth_social_row.dart`); enable the Apple provider in Supabase Auth and the capability in Xcode before the build |
| 5.1.2 permissions | Location, camera and photos are asked only when used, with a reason in uz/ru/en (`ios/Runner/*.lproj/InfoPlist.strings`) |
| 1.2 user-generated content | A report button on every job (`report_content_dialog.dart` → `content_reports`), terms that forbid abusive content, and admin moderation that hides jobs, companies and reviews |

## Before you submit

- [ ] The privacy policy at `/uz/privacy` names the legal entity and its
      address (`webapp/src/lib/legal.ts`), and its effective date is set.
- [ ] Have a lawyer check it against Uzbekistan's personal data law
      ("Shaxsga doir ma'lumotlar to'g'risida"gi qonun), which also requires
      data about Uzbek citizens to be stored on servers in Uzbekistan.
- [ ] support@yollla.uz receives mail.
