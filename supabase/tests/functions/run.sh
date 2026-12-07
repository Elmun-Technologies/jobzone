#!/usr/bin/env bash
# Unit tests for the edge functions' pure modules, on Node's test runner
# (type stripping, no build step). Deno is not needed: setup.mjs stands in
# for Deno.env and stubs remote imports.
#   bash supabase/tests/functions/run.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE"
exec node --experimental-strip-types --no-warnings \
  --import ./setup.mjs --test ./*.test.ts
