#!/usr/bin/env bash
# Keep the original Flutter arguments and stream each attempt into the job log.
# Retry only transient Gradle downloads, never signing or publishing steps.
set -euo pipefail

case "${1:-}" in
  apk|appbundle) ;;
  *) echo "Usage: $0 apk|appbundle [flutter build options]" >&2; exit 2 ;;
esac

log=$(mktemp "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/android-build.XXXXXXXX")
trap 'rm -f "$log"' EXIT

# Flutter can retry once internally. Only the final Gradle failure is relevant.
download_failed() {
  awk '
    /FAILURE: Build failed|Retrying Gradle Build/ { transient = 0 }
    /Received status code (408|429|500|502|503|504)([^0-9]|$)/ ||
    /HTTP response code: (408|429|500|502|503|504)([^0-9]|$)/ ||
    /java[.]net[.](SocketTimeoutException|ConnectException): (Read timed out|Connect timed out|Connection timed out)/ ||
    /java[.]net[.]SocketException: Connection reset/ ||
    /Temporary failure in name resolution/ { transient = 1 }
    END { exit !transient }
  ' "$log"
}

for delay in 30 60 120 0; do
  if flutter build "$@" 2>&1 | tee "$log"; then
    exit 0
  else
    status=$?
  fi
  if (( delay == 0 || status >= 128 )) || ! download_failed; then
    exit "$status"
  fi
  echo "::warning::Temporary dependency download failure. Retrying Android build in ${delay}s."
  sleep "$delay"
done
