# iOS release

`.github/workflows/ios-build.yml` builds the app for iPhone on every change to
the mobile app. Its artifacts are an **unsigned** Release IPA (proof that the
app compiles and links) and a Simulator build. To ship to TestFlight and the
App Store, the following has to exist first; none of it lives in git.

1. **Apple Developer Program** membership ($99/year) for the publishing
   company or person.
2. **App ID** `io.jobzone.jobzone` (Certificates, Identifiers & Profiles)
   with the capabilities the app uses: Sign in with Apple, Push
   Notifications, Associated Domains.
3. **App Store Connect** app record for that bundle id (name "Yolla",
   primary language, SKU).
4. **App Store Connect API key** (Users and Access → Integrations → Team
   Keys, role *App Manager*): issuer id, key id and the `.p8` file.
5. **Distribution certificate** (`.p12` + password) and an **App Store
   provisioning profile** for `io.jobzone.jobzone`.

With those as repository secrets, the workflow can be extended to sign the
Release build (`flutter build ipa --export-options-plist=…`) and upload it to
TestFlight with `xcrun altool --upload-app` / `fastlane pilot`. Submitting for
App Store review stays a manual step in App Store Connect.

Do not change the bundle id: auth deep links and store identity depend on it.
