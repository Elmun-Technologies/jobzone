#!/bin/bash
# Build Yolla from source and open it in the iOS Simulator.
#
#   bash scripts/run-ios-local.sh                    set up, build, launch
#   bash scripts/run-ios-local.sh --all              the same, then every check
#   bash scripts/run-ios-local.sh --check            only the checks
#   bash scripts/run-ios-local.sh --setup            only prepare Xcode's Run button
#   bash scripts/run-ios-local.sh --device "iPad Pro 11-inch (M5)"
#
# Guide: docs/ios-local-development.md. Works with the bash 3.2 macOS ships.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BUNDLE_ID=io.jobzone.jobzone
# CI builds with 3.44.2 on Xcode 26. Xcode 27 needs 3.44.8 or later of the same
# line: its lipo refuses the check older releases run on Flutter.framework.
FLUTTER_VERSION=3.44.9
FLUTTER_DIR="${YOLLA_FLUTTER_DIR:-$(dirname "$ROOT")/flutter}"
OUT="$ROOT/reports/ios-qa"
LOGS="$OUT/logs"
MODE=run
DEVICE=""

while [ $# -gt 0 ]; do
  arg="${1%\~}" # a paste into Terminal can leave a stray ~ at the end
  case "$arg" in
    --all|--check|--setup) MODE="${arg#--}" ;;
    --device) shift; DEVICE="${1:-}"; [ -n "$DEVICE" ] || { echo "--device needs a name"; exit 2; } ;;
    -h|--help) sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $1 (see --help)"; exit 2 ;;
  esac
  shift
done

say()  { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
fail() { printf '\n\033[31mXATO: %s\033[0m\n' "$1"; [ $# -gt 1 ] && printf '%s\n' "$2"; result FAILED "$1"; exit 1; }
result() { printf '%s\t%s\t%s\n' "$(date '+%F %T')" "$1" "$2" >> "$LOGS/status.tsv"; }
# step <log name> <what> <command...>: show it, keep a full log, note the result.
step() {
  local log="$LOGS/$1.log" what="$2" code; shift 2
  say "$what"
  "$@" 2>&1 | tee "$log"
  code=${PIPESTATUS[0]}
  if [ "$code" -eq 0 ]; then result OK "$what"; else result "FAILED($code)" "$what"; fi
  return "$code"
}

mkdir -p "$LOGS" "$OUT/screenshots"
: > "$LOGS/status.tsv"
cd "$ROOT" || exit 1

# --- 1. Tools ---------------------------------------------------------------
[ "$(uname -s)" = Darwin ] || fail "Bu skript faqat macOS uchun."

if ! xcodebuild -version >/dev/null 2>&1; then
  # Only this run points at Xcode; the machine-wide choice stays as it is.
  for app in /Applications/Xcode.app /Applications/Xcode*.app; do
    [ -d "$app/Contents/Developer" ] && export DEVELOPER_DIR="$app/Contents/Developer" && break
  done
fi
xcodebuild -version >/dev/null 2>&1 ||
  fail "Xcode topilmadi yoki hali ochilmagan." "App Store’dan Xcode o‘rnating, bir marta oching va qayta urinib ko‘ring."
xcodebuild -license check >/dev/null 2>&1 ||
  fail "Xcode litsenziyasi qabul qilinmagan." "Xcode’ni oching va shartlarni o‘zingiz qabul qiling."
xcodebuild -checkFirstLaunchStatus >/dev/null 2>&1 ||
  step first-launch "Xcode komponentlari o‘rnatilmoqda" xcodebuild -runFirstLaunch ||
  fail "Xcode komponentlari o‘rnatilmadi." "Xcode’ni ochib, taklif qilingan komponentlarni o‘rnating."

if [ ! -x "$FLUTTER_DIR/bin/flutter" ]; then
  step flutter-download "Flutter $FLUTTER_VERSION yuklanmoqda" \
    git clone --depth 1 -b "$FLUTTER_VERSION" https://github.com/flutter/flutter.git "$FLUTTER_DIR" ||
    fail "Flutter yuklanmadi." "Internetni tekshiring. Joy: $FLUTTER_DIR"
fi
export PATH="$FLUTTER_DIR/bin:$PATH" FLUTTER_SUPPRESS_ANALYTICS=true

# The state of the machine, without names, accounts or key identifiers.
environment() {
  sw_vers; uname -m; xcodebuild -version; xcode-select -p
  echo "DEVELOPER_DIR=${DEVELOPER_DIR:-}"
  git --version; ruby --version; command -v brew pod
  flutter --version
  xcodebuild -showsdks | grep -i ios
  xcrun simctl list runtimes; xcrun simctl list devices available
  echo "Codesigning identities: $(security find-identity -v -p codesigning | grep -c '^ *[0-9]*)')"
  echo "Physical devices:"; xcrun devicectl list devices 2>&1 | awk 'NR<=2 || /iPhone|iPad|No devices/ {print $(NF-3), $(NF-2), $(NF-1), $NF}'
  df -h "$ROOT" | tail -1
  return 0
}
step environment "Muhit tekshirilmoqda" environment
step doctor "flutter doctor" flutter doctor -v

# --- 2. Project ---------------------------------------------------------------
step config "Backend sozlamalari yozilmoqda" python3 scripts/ios-local.py config ||
  fail "Sozlamalar noto‘g‘ri." "env/local.json faylini tekshiring yoki o‘chirib qayta ishga tushiring."
step pub-get "Flutter paketlari" flutter pub get --enforce-lockfile ||
  fail "flutter pub get bajarilmadi." "Log: $LOGS/pub-get.log"
step l10n "Tarjimalar" flutter gen-l10n || fail "flutter gen-l10n bajarilmadi." "Log: $LOGS/l10n.log"

checks() {
  local bad=0
  step format "Kod formati" bash -c 'dart format --output=none --set-exit-if-changed $(git ls-files "*.dart")' || bad=1
  step analyze "flutter analyze" flutter analyze || bad=1
  step script-tests "Skript testlari" bash -c 'python3 scripts/test-ios-local.py && python3 scripts/test-mobile-public-config.py' || bad=1
  step tests "flutter test" flutter test --reporter expanded || bad=1
  # A release build regenerates the settings Xcode reads: put Debug's back after.
  step build-release "Release (imzosiz)" flutter build ios --release --no-codesign \
    --dart-define-from-file=env/local.json || bad=1
  step config-again "Xcode sozlamalari tiklanmoqda" flutter build ios --config-only --debug --simulator \
    --dart-define-from-file=env/local.json || bad=1
  return $bad
}

if [ "$MODE" = check ]; then
  checks; code=$?
  say "Natijalar"; cat "$LOGS/status.tsv"; exit $code
fi
if [ "$MODE" = setup ]; then
  step setup "Xcode loyihasi tayyorlanmoqda" flutter build ios --config-only --debug --simulator \
    --dart-define-from-file=env/local.json || fail "Xcode loyihasi tayyorlanmadi." "Log: $LOGS/setup.log"
  open ios/Runner.xcworkspace
  exit 0
fi

# --- 3. Simulator -------------------------------------------------------------
choose() { xcrun simctl list -j 2>/dev/null | python3 scripts/ios-local.py simulator "$DEVICE"; }
CHOICE="$(choose)"
if [ -z "$CHOICE" ] && [ -z "$DEVICE" ]; then
  step runtime "iOS simulyatori yuklanmoqda (bir necha GB, bir marta)" xcodebuild -downloadPlatform iOS ||
    fail "iOS simulyatori yuklanmadi." "Xcode → Settings → Components → iOS."
  CHOICE="$(choose)"
fi
[ -n "$CHOICE" ] || fail "Mos simulyator topilmadi: ${DEVICE:-iPhone}" "Ro‘yxat: xcrun simctl list devices available"
IFS=$'\t' read -r KIND A B C <<< "$CHOICE"
if [ "$KIND" = create ]; then
  NAME="$C"; UDID="$(xcrun simctl create "$C" "$A" "$B")" || fail "Simulyator yaratilmadi: $C"
else
  UDID="$A"; NAME="$B"
fi
step simulator "Simulyator: $NAME" xcrun simctl bootstatus "$UDID" -b || fail "Simulyator ishga tushmadi: $NAME"
# Xcode 27 shows simulators in Device Hub; earlier versions in Simulator.app.
open "devices://device/open?id=$UDID" 2>/dev/null ||
  open -a Simulator --args -CurrentDeviceUDID "$UDID" 2>/dev/null || true

# --- 4. App -------------------------------------------------------------------
step build-simulator "Yolla yig‘ilmoqda (birinchi marta 5–15 daqiqa)" flutter build ios --simulator --debug \
  --dart-define-from-file=env/local.json || fail "Yolla yig‘ilmadi." "Log: $LOGS/build-simulator.log"
step install "O‘rnatilmoqda" xcrun simctl install "$UDID" build/ios/iphonesimulator/Runner.app ||
  fail "Ilova o‘rnatilmadi."
step launch "Ochilmoqda" xcrun simctl launch --terminate-running-process \
  --stdout="$LOGS/app-stdout.log" --stderr="$LOGS/app-stderr.log" "$UDID" "$BUNDLE_ID" || fail "Ilova ochilmadi."
PID="$(awk -F': ' '/^'"$BUNDLE_ID"'/ {print $2}' "$LOGS/launch.log")"
sleep 20
xcrun simctl io "$UDID" screenshot "$OUT/screenshots/launch.png" >/dev/null 2>&1
if [ -n "$PID" ] && ! kill -0 "$PID" 2>/dev/null; then
  fail "Yolla ochilib, yopilib qoldi (crash)." "Log: $LOGS/app-stderr.log va ~/Library/Logs/DiagnosticReports"
fi
result OK "Yolla ishlayapti: $NAME"
open ios/Runner.xcworkspace
say "Yolla $NAME simulyatorida ochiq. Xcode’da Command + R ham ishlaydi."

if [ "$MODE" = all ]; then
  checks
  say "Natijalar"; cat "$LOGS/status.tsv"
fi
