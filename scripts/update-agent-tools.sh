#!/usr/bin/env bash
# Updates the agent tools you have installed: Claude Code's marketplaces and the plugins installed
# from them, Codex's Git marketplaces, and the MCP servers scripts/tools.sh built. The
# agent-tools-update-check.py hook runs it once a day; safe to run by hand. A step that fails is reported
# and the others still run; the exit status is non-zero when any step failed.
set -uo pipefail

REPO_ROOT=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
failed=0

step() {
  local name=$1
  shift
  printf '== %s\n' "$name"
  if "$@"; then
    printf '   ok\n'
  else
    printf '   FAILED (exit %s)\n' "$?"
    failed=1
  fi
}

# shellcheck disable=SC2329 # called through step
update_claude_plugins() {
  local installed=$HOME/.claude/plugins/installed_plugins.json list key scope rc=0
  claude plugin marketplace update || rc=1
  [ -f "$installed" ] || return "$rc"
  if ! command -v jq >/dev/null 2>&1; then
    printf 'jq is not installed, so the installed plugins cannot be listed or updated; install jq\n' >&2
    return 1
  fi
  list=$(jq -r '.plugins | to_entries[] | .key as $k | .value[] | select(.scope == "user") | "\($k) \(.scope)"' "$installed") || return 1
  while read -r key scope; do
    [ -n "$key" ] || continue
    claude plugin update "$key" --scope "$scope" </dev/null || rc=1
  done <<<"$list"
  return "$rc"
}

command -v claude >/dev/null 2>&1 && step "Claude Code marketplaces and plugins" update_claude_plugins
command -v codex >/dev/null 2>&1 && step "Codex marketplaces" codex plugin marketplace upgrade
step "MCP servers built by tools.sh" bash "$REPO_ROOT/scripts/tools.sh" update

exit "$failed"
