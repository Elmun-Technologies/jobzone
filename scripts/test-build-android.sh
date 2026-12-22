#!/usr/bin/env bash
# Exercise backoff without a network, an Android SDK or real delays.
set -euo pipefail
cd "$(dirname "$0")/.."
sandbox=$(mktemp -d)
trap 'rm -rf "$sandbox"' EXIT
export PATH="$sandbox:$PATH" RUNNER_TEMP="$sandbox"
cat > "$sandbox/sleep" <<'MOCK'
#!/usr/bin/env bash
echo "$1" >> "$RUNNER_TEMP/delays"
MOCK
cat > "$sandbox/flutter" <<'MOCK'
#!/usr/bin/env bash
set -eu
[[ $# == 4 && $1 == build && $2 == "$target" && $3 == --release && $4 == '--dart-define=LABEL=two words' ]] || exit 42
echo run >> "$RUNNER_TEMP/calls"
case "$scenario" in
  success) exit 0 ;;
  recovered) if [[ -f "$RUNNER_TEMP/delays" ]]; then exit 0; fi ;;
  timeout) echo "java.net.SocketTimeoutException: Read timed out" >&2; exit 1 ;;
  signing) echo "Keystore was tampered with" >&2; exit 3 ;;
  missing) echo "Received status code 404 from server: Not Found"; exit 4 ;;
  cancelled) echo "Received status code 429"; exit 130 ;;
esac
echo "FAILURE: Build failed with an exception." >&2
echo "Could not GET 'https://repo.maven.apache.org/maven2/example.pom'. Received status code 429 from server: Too Many Requests" >&2
if [[ $scenario == compiler ]]; then
  echo "Retrying Gradle Build: #1, wait time: 100ms"
  echo "FAILURE: Build failed with an exception."
  echo "Compilation error"
fi
exit 7
MOCK
chmod +x "$sandbox/sleep" "$sandbox/flutter"
check() {
  export target="$1" scenario="$2"
  local status=0 delays=''
  rm -f "$sandbox/delays" "$sandbox/calls"
  bash scripts/build-android.sh "$target" --release '--dart-define=LABEL=two words' >"$sandbox/output" 2>&1 || status=$?
  if [[ -f "$sandbox/delays" ]]; then delays=$(paste -sd, "$sandbox/delays"); fi
  if [[ "$status" != "$3" || $(wc -l < "$sandbox/calls") -ne $4 || "$delays" != "$5" ]] ||
     compgen -G "$sandbox/android-build.*" >/dev/null; then
    cat "$sandbox/output"
    echo "Failed: $target $scenario (status $status, delays $delays)" >&2
    exit 1
  fi
  echo "Passed: $target $scenario"
}
check apk success 0 1 ''
check apk recovered 0 2 30
check appbundle throttled 7 4 30,60,120
check apk timeout 1 4 30,60,120
check appbundle signing 3 1 ''
check apk missing 4 1 ''
check apk compiler 7 1 ''
check appbundle cancelled 130 1 ''
