#!/usr/bin/env bash
# Asserts what setup/claude/scripts/usage-meter.py promises: one line with every cached usage limit
# on each prompt; after a tool call, a line only when a limit first reaches 75%, 90% or 95%; a limit
# that has reset is left out; nothing for a subagent, for figures older than a day or for an account
# without limits; never a failure, and nothing at all for input that is not a hook event.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}
LINE=$REPO_ROOT/setup/claude/scripts/usage-meter.py

PASS=0
FAIL=0
SANDBOX=$(mktemp -d "${TMPDIR:-/tmp}/agentskills usage-meter.XXXXXX")
trap 'rm -rf -- "$SANDBOX"' EXIT

ok()  { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$1"; }
bad() { FAIL=$((FAIL + 1)); printf 'FAIL  %s -- %s\n' "$1" "$2"; }
check() {
  if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected '$2', got '$3'"; fi
}
has() {
  case "$3" in *"$2"*) ok "$1" ;; *) bad "$1" "no '$2' in '$3'" ;; esac
}

CONFIG="$SANDBOX/claude config"
PAD="$SANDBOX/scratch pad"
mkdir -p "$CONFIG" "$PAD"

cached() { # session-percent week-percent [age-seconds] [session-reset-in-seconds]
  python3 - "$CONFIG/.claude.json" "$1" "$2" "${3:-60}" "${4:-3600}" <<'PY'
import json, sys, time
from datetime import datetime, timezone
path, session, week, age, reset = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5])
now = time.time()
iso = lambda t: datetime.fromtimestamp(t, timezone.utc).isoformat()
limits = [
    {"kind": "session", "percent": session, "resets_at": iso(now + reset)},
    {"kind": "weekly_all", "percent": week, "resets_at": iso(now + 3 * 86400)},
    {"kind": "weekly_scoped", "percent": 30, "resets_at": iso(now + 3 * 86400),
     "scope": {"model": {"display_name": "Sonnet"}}},
]
json.dump({"cachedUsageUtilization": {"fetchedAtMs": (now - age) * 1000,
                                      "utilization": {"limits": limits}}}, open(path, "w"))
PY
}
run() { # event [extra-json-fields]
  printf '{"hook_event_name":"%s","session_id":"s1","scratchpad_dir":"%s"%s}' "$1" "$PAD" "${2:-}" \
    | CLAUDE_CONFIG_DIR="$CONFIG" python3 "$LINE" 2>/dev/null
}
text() { python3 -c 'import json,sys; d=sys.stdin.read(); print(json.loads(d)["hookSpecificOutput"]["additionalContext"] if d.strip() else "")'; }

cached 40 70
out=$(run UserPromptSubmit | text)
has "prompt-session" "session (5 h) 40% used, 60% left, resets in 59 min" "$out"
has "prompt-week" "week 70% used, 30% left, resets in 2 d 23 h" "$out"
has "prompt-scoped" "week, Sonnet 30% used, 70% left" "$out"
has "prompt-age" "Figures 1 min old." "$out"

check "tool-below-step-silent" "" "$(run PostToolUse)"
cached 76 70
has "tool-first-at-75" "session (5 h) 76% used" "$(run PostToolUse | text)"
check "tool-same-step-silent" "" "$(run PostToolUse)"
cached 91 70
has "tool-first-at-90" "session (5 h) 91% used" "$(run PostToolUse | text)"
cached 10 70
check "tool-after-reset-silent" "" "$(run PostToolUse)"
cached 80 70
has "tool-again-after-reset" "session (5 h) 80% used" "$(run PostToolUse | text)"
has "prompt-always" "session (5 h) 80% used" "$(run UserPromptSubmit | text)"

cached 99 70 60 -5
out=$(run UserPromptSubmit | text)
case "$out" in *"session (5 h)"*) bad "reset-limit-left-out" "$out" ;; *) ok "reset-limit-left-out" ;; esac
has "reset-others-kept" "week 70% used" "$out"

cached 40 70
check "subagent-silent" "" "$(run UserPromptSubmit ',"agent_id":"a1"')"
cached 40 70 90000
check "stale-silent" "" "$(run UserPromptSubmit)"
printf '{}' > "$CONFIG/.claude.json"
check "no-limits-silent" "" "$(run UserPromptSubmit)"
printf 'not json' > "$CONFIG/.claude.json"
out=$(run UserPromptSubmit); rc=$?
check "broken-config-silent" "" "$out"
check "broken-config-exit" 0 "$rc"
out=$(printf 'nonsense' | CLAUDE_CONFIG_DIR="$CONFIG" python3 "$LINE" 2>/dev/null); rc=$?
check "odd-input-silent" "" "$out"
check "odd-input-exit" 0 "$rc"
cached 40 70
check "other-event-silent" "" "$(run Stop)"

printf '\nUsage-meter summary: %d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
