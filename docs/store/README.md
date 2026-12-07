# Store kit — Google Play and App Store

Everything needed to fill in the two store consoles for Yollla. The code side
is done. What is left needs your developer accounts.

| File | What it is |
|---|---|
| [`listing.md`](listing.md) | Name, subtitle, short and full description, keywords, "What's new" — uz (default), ru, en. Run `python3 scripts/check-store-listing.py` after an edit to check the length limits. |
| [`data-safety.md`](data-safety.md) | Play *Data safety* and App Store *App Privacy* answers, content rating, target audience, the review guidelines App Review checks. |
| `screenshots/play/{uz,ru}/` | 1080 × 1920 phone screenshots for Play (9:16). |
| `screenshots/ios-6.7/{uz,ru}/` | 1290 × 2796 screenshots for the App Store 6.7″ slot. App Store Connect scales them for smaller iPhones. |
| `screenshots/make.sh` | Rebuilds every screenshot (see below). |
| `../android-signing.md` | Upload keystore for Play. |

## Identity — never change

- App id / bundle id: **`io.jobzone.jobzone`** (auth deep links and store
  identity depend on it). The store shows the display name "Yollla" only.
- Version: `pubspec.yaml` → `version: 1.0.0+1`. Raise the build number
  (`+2`, `+3`…) for every upload.

## Google Play — steps

1. Play Console → *Create app* → name "Yollla — ish va xodim topish",
   default language **Uzbek (uz)**, App, Free.
2. *Store presence → Main store listing*: texts from `listing.md` (uz), then
   *Manage translations* → add ru and en.
   - Icon 512 × 512: `assets/icon/icon.png` (resize to 512).
   - Feature graphic 1024 × 500: `screenshots/play/feature-graphic.jpg`.
   - Phone screenshots: `screenshots/play/uz/*.jpg` (ru for the ru listing).
3. *App content*: privacy policy URL, ads (none), data safety, target
   audience, content rating, account deletion URL — all in `data-safety.md`.
4. *Release → Testing → Internal testing*: upload the signed AAB
   (`flutter build appbundle --release` with the release `--dart-define`s;
   signing in `docs/android-signing.md`). Try it on a phone, then promote to
   Production.
5. App access: reviewers need to sign in. Give them a test account in
   *App content → App access* (email + password of a seeker account you
   create on the live project).

## App Store — steps

1. App Store Connect → *My Apps → +* → bundle id `io.jobzone.jobzone`, SKU
   `yollla-ios`. Check whether Uzbek is in Apple's list of listing
   languages when you create the app; if it is not, make **Russian** the
   primary language and add **English**, with the ru and en texts from
   `listing.md`. The app itself still opens in Uzbek.
2. *App Information*: categories (Business / Productivity), age rating
   questionnaire (all "None", unrestricted web access "No") → **4+**; the
   terms still set 16 as the minimum age.
3. *App Privacy*: answers from `data-safety.md`.
4. *Version*: screenshots `screenshots/ios-6.7/ru/*.jpg` (and en if you add
   the en localization — the ru set works as a stand-in until then),
   description, keywords, support URL `https://www.yollla.uz`, marketing URL
   optional.
5. Enable the Apple sign-in provider first (`docs/go-live-checklist.md` §4).
6. Build in Xcode (`flutter build ipa --release` with the release
   `--dart-define`s), upload with Transporter or Xcode, send to TestFlight,
   then *Submit for Review*.
7. *App Review Information*: a test account (as on Play) and this note:
   > Yollla is a job marketplace for Uzbekistan. Sign in with the test
   > account to browse jobs, apply and chat. To see the employer side, use
   > the second test account. Phone sign-in delivers its code through
   > Telegram, so please use email sign-in.

## About the screenshots

They are the real app, built from this repository and captured at store
size. The product never shows demo data and the live database is still
empty, so they were captured against a local test backend
(`screenshots/tools/test-backend.mjs`) filled with sample vacancies from
made-up companies ("Koʻk Ombor", "Yashil Savdo"…). That backend is a
screenshot tool only: no app build can reach it.

To redo them after a UI change:

```bash
bash docs/store/screenshots/make.sh
```

It needs a Flutter web build pointed at the test backend (the script
prints the command), Node with Playwright, and Python 3. Once real
vacancies are live, you can also take screenshots on a phone from
production and use those instead.
