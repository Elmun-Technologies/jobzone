#!/usr/bin/env bash
# Only run on the disposable GitHub Actions emulator. No accounts or messages.
set -euo pipefail
[[ $(adb shell getprop ro.kernel.qemu | tr -d '\r') == 1 ]] || exit 2
package=io.jobzone.jobzone
apk=${1:-build/app/outputs/flutter-apk/app-x86_64-release.apk}
mkdir -p device-report
launch() {
  adb shell am force-stop "$package"
  adb shell am start -W -n "$package/.MainActivity" | tee "device-report/$1.txt"
  grep -q 'Status: ok' "device-report/$1.txt"
  sleep 12
  adb shell pidof "$package" >/dev/null
  adb shell dumpsys activity activities | grep -E 'mResumedActivity|topResumedActivity|ResumedActivity:' > "device-report/$1-activity.txt"
  grep -F "$package" "device-report/$1-activity.txt"
  adb exec-out screencap -p > "device-report/$1.png"
}
adb install -r "$apk"
launch cold
adb shell input keyevent KEYCODE_HOME
adb shell svc wifi disable
adb shell svc data disable
adb shell settings put system font_scale 1.3
launch offline
adb shell svc wifi enable
adb shell svc data enable
adb shell settings put system font_scale 1.0
adb install -r "$apk"
launch reinstall
