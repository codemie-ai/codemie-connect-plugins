#!/usr/bin/env bash
# Checks the marketplace as Connect reads it: every JavaScript file parses and the manifest tests pass.
set -euo pipefail
cd "$(dirname "$0")/.."

while IFS= read -r -d '' file; do
  node --check "$file"
done < <(find plugins scripts tests -type f \( -name '*.js' -o -name '*.mjs' \) -print0)

node --test tests/*.test.mjs
