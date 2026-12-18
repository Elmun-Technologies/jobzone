# iOS release

`.github/workflows/ios-build.yml` builds the app for iPhone on every change to
the mobile app. Its artifacts are an **unsigned** Release IPA (proof that the
app compiles and links) and a Simulator build. To ship to TestFlight and the
App Store, the following has to exist first; none of it lives in git.
The app needs iOS 15 or later (Firebase and Yandex MapKit require it).

1. **Apple Developer Program** membership ($99/year) for the publishing
   company or person.
2. **App ID** `io.jobzone.jobzone` (Certificates, Identifiers & Profiles)
   with the capabilities the app uses: Sign in with Apple, Push
   Notifications, Associated Domains.
3. **App Store Connect** app record for that bundle id (name "Yolla",
   primary language, SKU).
4. **App Store Connect API key** (Users and Access → Integrations → Team
   Keys, role *Admin*, so Xcode can create the distribution certificate and
   profile itself): issuer id, key id and the `.p8` file.
5. **Repository secrets** (GitHub → Settings → Secrets and variables →
   Actions): `APP_STORE_CONNECT_ISSUER_ID`, `APP_STORE_CONNECT_KEY_ID`,
   `APP_STORE_CONNECT_PRIVATE_KEY` (the `.p8` file's text) and
   `APPLE_TEAM_ID` (Membership details → Team ID).

Then run **iOS TestFlight** (`.github/workflows/ios-testflight.yml`) from the
Actions tab. With `upload` off it signs the Release build (automatic,
cloud-managed signing through the API key: no `.p12` or profile in the repo)
and attaches the IPA as an artifact. With `upload` on it sends the build to
App Store Connect, where it appears in TestFlight. Submitting for App Store
review stays a manual step in App Store Connect.

Every upload needs a higher build number; the workflow uses the run number
+ 100, the same scheme as `android-release.yml`.

Do not change the bundle id: auth deep links and store identity depend on it.
