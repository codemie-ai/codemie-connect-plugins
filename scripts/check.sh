#!/usr/bin/env bash
# Checks the marketplace as both apps read it: every JavaScript file parses, the manifest tests
# pass, and, when ECHOCTL names an echoctl binary, Echo's own `plugin check` passes too.
set -euo pipefail
cd "$(dirname "$0")/.."

while IFS= read -r -d '' file; do
  node --check "$file"
done < <(find plugins scripts tests -type f \( -name '*.js' -o -name '*.mjs' \) -print0)

node --test tests/*.test.mjs

if [ -n "${ECHOCTL:-}" ]; then
  "$ECHOCTL" plugin check --json plugins/*
  echo
else
  echo "Echo's plugin check skipped: set ECHOCTL to an echoctl binary to run it."
fi
