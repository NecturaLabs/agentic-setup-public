#!/usr/bin/env bash
# Asserts what setup/claude/scripts/agent-tools-update-check.py, scripts/update-agent-tools.sh and
# agents-sync-run.sh promise: the updater updates only user-scope plugins and fails when it cannot,
# starts at most once a day and never blocks, and the run wrapper hands the directory to
# the skill sync as Claude Code's hook input, also runs the agents and SOUL syncs, and always exits 0;
# and that Antigravity's SessionStart hook in setup/antigravity runs it for the session's project without
# holding the start, and merges into a hooks.json as docs/installation.md says.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}
CHECK=$REPO_ROOT/setup/claude/scripts/agent-tools-update-check.py
RUN=$REPO_ROOT/setup/claude/scripts/agents-sync-run.sh

PASS=0
FAIL=0
SANDBOX=$(mktemp -d "${TMPDIR:-/tmp}/agentskills session-sync.XXXXXX")
trap 'rm -rf -- "$SANDBOX"' EXIT
ok()  { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$1"; }
bad() { FAIL=$((FAIL + 1)); printf 'FAIL  %s -- %s\n' "$1" "$2"; }
check() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "want '$2', got '$3'"; fi; }

H="$SANDBOX/home"
U="$H/.claude/plugins/marketplaces/necturalabs/scripts"
mkdir -p "$U" "$H/.claude/hooks"
printf '#!/usr/bin/env bash\nsleep 2\necho ran >> "%s/ran"\n' "$SANDBOX" > "$U/update-agent-tools.sh"
upd() { HOME="$H" AGENT_TOOLS_UPDATE_LOG="$SANDBOX/update.log" python3 "$CHECK" </dev/null; }

start=$(date +%s); upd; took=$(( $(date +%s) - start ))
check "updater: returns without waiting for the update" "yes" "$([ "$took" -le 1 ] && echo yes || echo no)"
sleep 3
check "updater: the update ran" "ran" "$(cat "$SANDBOX/ran" 2>/dev/null)"
upd; sleep 3
check "updater: at most once a day" "1" "$(wc -l < "$SANDBOX/ran" | tr -d ' ')"
touch -d '2 days ago' "$H/.local/state/agentic-setup-public/agent-tools-update.stamp"
upd; sleep 3
check "updater: runs again after a day" "2" "$(wc -l < "$SANDBOX/ran" | tr -d ' ')"
rm "$U/update-agent-tools.sh"; touch -d '2 days ago' "$H/.local/state/agentic-setup-public/agent-tools-update.stamp"
check "updater: silent without the script" "" "$(upd 2>&1)"

printf '#!/bin/sh\ncat > "%s/sync-input"\n' "$SANDBOX" > "$H/.claude/hooks/agents-skills-sync.py"
printf '#!/bin/sh\necho soul >> "%s/soul"\nexit 1\n' "$SANDBOX" > "$H/.claude/hooks/hermes-soul-sync.py"
printf '#!/bin/sh\necho "$*" >> "%s/codex"\nexit 1\n' "$SANDBOX" > "$H/.claude/hooks/codex-agents-sync.py"
chmod +x "$H/.claude/hooks/"*.py
D="$SANDBOX/a dir \"quoted\""
mkdir -p "$D"
if HOME="$H" AGENTS_SYNC_LOG="$SANDBOX/sync.log" sh "$RUN" "$D"; then ok "run: exits 0 when a sync fails"; else bad "run: exits 0 when a sync fails" "exit $?"; fi
check "run: hands the directory as hook input" "$D" "$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["cwd"])' "$SANDBOX/sync-input")"
check "run: also runs the SOUL sync" "soul" "$(cat "$SANDBOX/soul")"
check "run: also runs the Codex agents sync for the user setup" "--global" "$(head -1 "$SANDBOX/codex")"
(cd "$D" && HOME="$H" AGENTS_SYNC_LOG="$SANDBOX/sync.log" sh "$RUN")
check "run: defaults to the current directory" "$D" "$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["cwd"])' "$SANDBOX/sync-input")"

# Antigravity's hook, run as Antigravity runs it: `sh -c` in the hooks.json folder, JSON on stdin.
AGY_HOOKS=$REPO_ROOT/setup/antigravity/hooks.json
G="$H/.gemini/config"
mkdir -p "$G"
cp "$RUN" "$H/.claude/hooks/"
printf '#!/bin/sh\nsleep 2\ncat > "%s/sync-input"\n' "$SANDBOX" > "$H/.claude/hooks/agents-skills-sync.py"
agy_command=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["agents-sync"]["SessionStart"][0]["command"])' "$AGY_HOOKS")
agy_hook() {
  rm -f "$SANDBOX/sync-input"
  start=$(date +%s)
  agy_out=$(cd "$G" && printf '%s' "$1" | HOME="$H" AGENTS_SYNC_LOG="$SANDBOX/sync.log" sh -c "$agy_command")
  agy_rc=$? agy_took=$(( $(date +%s) - start ))
  for _ in $(seq 50); do [ ! -s "$SANDBOX/sync-input" ] || break; sleep 0.1; done
  agy_dir=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["cwd"])' "$SANDBOX/sync-input")
}
quoted=$(python3 -c 'import json,sys; print(json.dumps(sys.argv[1]))' "$D")
agy_hook "{\"workspacePaths\": [\"/elsewhere\"], \"cwd\": $quoted}"
check "antigravity: answers with an empty JSON object" "0 {}" "$agy_rc $agy_out"
check "antigravity: does not wait for the sync" "yes" "$([ "$agy_took" -le 1 ] && echo yes || echo no)"
check "antigravity: syncs the session's directory" "$D" "$agy_dir"
agy_hook "{\"workspacePaths\": [$quoted]}"
check "antigravity: without cwd, the first workspace" "$D" "$agy_dir"
agy_hook 'not json'
check "antigravity: unreadable input still answers and syncs" "0 {} $H" "$agy_rc $agy_out $agy_dir"

# The merge step, taken from the page: it keeps the user's hooks and is safe to repeat.
merge=$(sed -n '/^touch .*hooks\.json$/,/^```$/p' "$REPO_ROOT/docs/installation.md" | grep -v '^```')
merge_hooks() { (cd "$REPO_ROOT" && HOME="$H" bash -c "$merge"); }
hooks_named() { python3 -c 'import json,sys; print(" ".join(sorted(json.load(open(sys.argv[1])))))' "$G/hooks.json"; }
merge_hooks
check "antigravity: the merge makes a missing hooks.json" "agents-sync" "$(hooks_named)"
printf '{"mine": {"Stop": []}}\n' > "$G/hooks.json"
merge_hooks; merge_hooks
check "antigravity: the merge keeps the user's hooks" "agents-sync mine" "$(hooks_named)"
printf '{broken\n' > "$G/hooks.json"
merge_hooks 2>/dev/null
check "antigravity: the merge leaves a file it cannot read" "{broken" "$(cat "$G/hooks.json")"

# The real updater, run from a copy of the checkout whose tools.sh only records its arguments, with
# a stand-in claude and nothing else of the machine's on PATH.
R="$SANDBOX/a repo"
mkdir -p "$R/scripts" "$SANDBOX/bin" "$SANDBOX/uh/.claude/plugins"
cp "$REPO_ROOT/scripts/update-agent-tools.sh" "$R/scripts/"
printf '#!/usr/bin/env bash\necho "$*" >> "%s/tools.log"\n' "$SANDBOX" > "$R/scripts/tools.sh"
printf '#!/usr/bin/env bash\necho "$*" >> "%s/claude.log"\n' "$SANDBOX" > "$SANDBOX/bin/claude"
chmod +x "$SANDBOX/bin/claude"
for tool in bash dirname; do ln -s "$(type -P "$tool")" "$SANDBOX/bin/$tool"; done
plugins="$SANDBOX/uh/.claude/plugins/installed_plugins.json"
printf '{"plugins": {"a@m": [{"scope": "user"}], "b@m": [{"scope": "project"}, {"scope": "local"}]}}\n' > "$plugins"
update() {
  rm -f "$SANDBOX/claude.log" "$SANDBOX/tools.log"
  update_out=$(HOME="$SANDBOX/uh" PATH="$SANDBOX/bin" bash "$R/scripts/update-agent-tools.sh" 2>&1)
  update_rc=$?
}
plugin_updates() { grep '^plugin update' "$SANDBOX/claude.log" 2>/dev/null | tr '\n' ';'; }

update
check "update: without jq the run fails" "1" "$update_rc"
case $update_out in *"jq is not installed"*) ok "update: says jq is missing" ;; *) bad "update: says jq is missing" "$update_out" ;; esac
check "update: without jq the plugin step is not ok" "0" "$(printf '%s\n' "$update_out" | sed -n '/^== Claude Code/,/^== MCP/p' | grep -cx '   ok')"
check "update: without jq the later steps still run" "update" "$(cat "$SANDBOX/tools.log" 2>/dev/null)"

ln -s "$(type -P jq)" "$SANDBOX/bin/jq"
update
check "update: succeeds" "0" "$update_rc"
check "update: refreshes the marketplaces" "1" "$(grep -cx 'plugin marketplace update' "$SANDBOX/claude.log")"
check "update: updates user-scope plugins only" "plugin update a@m --scope user;" "$(plugin_updates)"
check "update: runs the MCP server updates" "update" "$(cat "$SANDBOX/tools.log" 2>/dev/null)"

printf '{"plugins": {}}\n' > "$plugins"
update
check "update: nothing installed, nothing updated" "0:" "$update_rc:$(plugin_updates)"

printf '{broken\n' > "$plugins"
update
check "update: an unreadable plugin list fails the run" "1" "$update_rc"

printf 'Guard summary: %d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
