#!/bin/sh
# Runs the skill, Codex agent and SOUL syncs for a directory (default: the current one) from a
# harness whose session start cannot hand over Claude Code's hook input: OpenCode's agents-sync
# plugin and Hermes' on_session_start shell hook. Output goes to AGENTS_SYNC_LOG; it always exits 0.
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
