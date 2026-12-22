#!/usr/bin/env bash
# Asserts what setup/claude/scripts/modern-web-cli-redirect.py promises. As a PreToolUse hook on
# Bash it rewrites every npx or pnpx call of the modern-web-guidance CLI (runner flags and version
# suffix included) to the installed `modern-web-guidance`, keeping the rest of the command and every
# other tool_input field. Anything else (a bunx call, the CLI not on PATH, other commands, a
# lookalike package name, a non-Bash call, malformed input) passes with no output and exit 0. Also checks that settings.json
# wires the hook and denies no form of the call: without the CLI installed, npx is the skill's only way.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}
HOOK=$REPO_ROOT/setup/claude/scripts/modern-web-cli-redirect.py
SETTINGS=$REPO_ROOT/setup/claude/settings.advanced.json

PASS=0
FAIL=0
ok()  { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$1"; }
bad() { FAIL=$((FAIL + 1)); printf 'FAIL  %s -- %s\n' "$1" "$2"; }
check() {
  if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected '$2', got '$3'"; fi
}

SANDBOX=$(mktemp -d)
trap 'rm -rf "$SANDBOX"' EXIT
printf '#!/bin/sh\n' > "$SANDBOX/modern-web-guidance"
chmod +x "$SANDBOX/modern-web-guidance"
PLAIN_PATH=/usr/bin:/bin
export PATH="$SANDBOX:$PATH"

# Prints the rewritten command, or NONE when the hook printed nothing.
run_cmd() {
  local out
  if ! out=$(python3 -I -c 'import json,sys; print(json.dumps({"tool_name":"Bash","tool_input":{"command":sys.argv[1],"description":"d"}}))' "$1" \
    | python3 -I "$HOOK"); then
    printf 'EXIT'
    return
  fi
  if [ -z "$out" ]; then printf 'NONE'; return; fi
  printf '%s' "$out" | python3 -I -c 'import json,sys; print(json.load(sys.stdin)["hookSpecificOutput"]["updatedInput"]["command"], end="")'
}

check npx-y-latest 'modern-web-guidance search "light dismiss dialog" --skill-version 1' \
  "$(run_cmd 'npx -y modern-web-guidance@latest search "light dismiss dialog" --skill-version 1')"
check npx-offline 'modern-web-guidance retrieve "dialog"' "$(run_cmd 'npx --offline modern-web-guidance@latest retrieve "dialog"')"
check pnpx 'modern-web-guidance list' "$(run_cmd 'pnpx modern-web-guidance@latest list')"
check bunx-untouched NONE "$(run_cmd 'bunx modern-web-guidance legacy-scan . --json')"
check env-prefix 'NPM_CONFIG_CACHE=/x modern-web-guidance search "a b"' "$(run_cmd 'NPM_CONFIG_CACHE=/x npx -y modern-web-guidance@latest search "a b"')"
check two-calls 'modern-web-guidance search "a" && modern-web-guidance retrieve "b"' \
  "$(run_cmd 'npx -y modern-web-guidance@latest search "a" && pnpx modern-web-guidance@1.0.0 retrieve "b"')"
check installed-untouched NONE "$(run_cmd 'modern-web-guidance search "a"')"
check other-npx-untouched NONE "$(run_cmd 'npx -y prettier --check .')"
check cli-missing-untouched NONE "$(PATH=$PLAIN_PATH run_cmd 'npx -y modern-web-guidance@latest list')"
check lookalike-untouched NONE "$(run_cmd 'npx modern-web-guidance-extra search a')"
check mention-untouched NONE "$(run_cmd 'echo use modern-web-guidance')"

fields=$(python3 -I -c 'import json; print(json.dumps({"tool_name":"Bash","tool_input":{"command":"pnpx modern-web-guidance list","description":"d","timeout":5}}))' \
  | python3 -I "$HOOK" | python3 -I -c 'import json,sys; i=json.load(sys.stdin)["hookSpecificOutput"]["updatedInput"]; print(i["description"], i["timeout"])')
check keeps-other-fields 'd 5' "$fields"

for input in '{"tool_name":"Edit","tool_input":{"command":"npx modern-web-guidance list"}}' '{"tool_name":"Bash","tool_input":{"command":5}}' 'not json' '[]'; do
  out=$(printf '%s' "$input" | python3 -I "$HOOK"); code=$?
  check "passes:${input:0:24}" '0:' "$code:$out"
done

wired=$(python3 -I - "$SETTINGS" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
hooks = [h for g in d["hooks"]["PreToolUse"] if g.get("matcher") == "Bash" for h in g["hooks"]]
ifs = sorted(h.get("if", "") for h in hooks if h["command"].endswith('/modern-web-cli-redirect.py"'))
denied = any("modern-web-guidance" in r for r in d.get("permissions", {}).get("deny", []))
print(",".join(ifs), denied)
PY
)
check settings-wired 'Bash(npx *modern-web-guidance*),Bash(pnpx *modern-web-guidance*) False' "$wired"

printf 'Guard summary: %d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
