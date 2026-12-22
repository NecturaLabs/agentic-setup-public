#!/bin/sh
# Runs the skill, agent and SOUL syncs for a directory (default: the current one) from a harness
# whose session start cannot hand over Claude Code's hook input: OpenCode's agents-sync plugin and
# Hermes' on_session_start shell hook. Output goes to AGENTS_SYNC_LOG; it always exits 0.
#
# --antigravity is for Antigravity's SessionStart hook, which passes the session's directory in JSON on
# stdin and waits for a JSON answer. It reads its skills before this hook runs, so there is nothing
# to hold the session for: this answers at once and syncs in the background, and what the sync
# links shows from the session's second message.
if [ "${1:-}" = --antigravity ]; then
  dir=$(python3 -c 'import json, sys
hook = json.load(sys.stdin)
print(hook.get("cwd") or hook["workspacePaths"][0])' 2>/dev/null)
  sh "$0" "${dir:-$HOME}" </dev/null >/dev/null 2>&1 &
  echo '{}'
  exit 0
fi
dir=${1:-$PWD}
log=${AGENTS_SYNC_LOG:-$HOME/.local/state/agentic-setup-public/agents-sync.log}
mkdir -p "$(dirname "$log")" || exit 0
{
  date -u '+== %Y-%m-%dT%H:%M:%SZ'
  python3 -c 'import json, sys; print(json.dumps({"cwd": sys.argv[1]}))' "$dir" |
    "$HOME/.claude/hooks/agents-skills-sync.py"
  "$HOME/.claude/hooks/codex-agents-sync.py" --global
  "$HOME/.claude/hooks/hermes-soul-sync.py"
} >>"$log" 2>&1
exit 0
