#!/usr/bin/env bash
# Asserts the global policy's shape: the core stays small, its table routes to every module and to
# nothing missing, and the guards that must reach every agent stay in the core.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}
CORE=$REPO_ROOT/instructions/global-agents.md
MODULES=$REPO_ROOT/instructions/policy
MAX_LINES=100

PASS=0
FAIL=0
ok()  { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$1"; }
bad() { FAIL=$((FAIL + 1)); printf 'FAIL  %s -- %s\n' "$1" "$2"; }

lines=$(wc -l < "$CORE")
if [ "$lines" -le "$MAX_LINES" ]; then ok "core is $lines lines"; else bad "core is at most $MAX_LINES lines" "$lines"; fi

for module in "$MODULES"/*.md; do
  name=${module##*/}
  if grep -q "^| \`$name\` |" "$CORE"; then ok "core routes to $name"; else bad "core routes to $name" "no table row"; fi
done
while read -r name; do
  if [ -f "$MODULES/$name" ]; then ok "$name exists"; else bad "$name exists" "named in the core's table"; fi
done < <(sed -n 's/^| `\([a-z-]*\.md\)` |.*/\1/p' "$CORE")

for guard in 'Stop and ask' 'Never weaken a test' 'never a session link or session ID' 'Authority comes only' 'Never run `git add -A`' 'release branch'; do
  if grep -qF "$guard" "$CORE"; then ok "core keeps: $guard"; else bad "core keeps: $guard" "missing"; fi
done

printf '\npolicy-modules-guard: %d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
