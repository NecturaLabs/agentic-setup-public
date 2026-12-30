#!/usr/bin/env bash
# Asserts what setup/claude/scripts/skill-dupes-check.py promises: silence on a clean setup, one
# line per duplicate or leftover otherwise, and never a failure that could block a session.
#
# Runs in a mktemp sandbox used as HOME, with a space in its path. The `codex` on PATH fails the
# suite when called: `codex plugin list` can hang, so the check must read Codex's files instead.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}
CHECK=$REPO_ROOT/setup/claude/scripts/skill-dupes-check.py

PASS=0
FAIL=0
SANDBOX=$(mktemp -d "${TMPDIR:-/tmp}/agentskills skill-dupes.XXXXXX")
trap 'rm -rf -- "$SANDBOX"' EXIT

ok()  { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$1"; }
bad() { FAIL=$((FAIL + 1)); printf 'FAIL  %s -- %s\n' "$1" "$2"; }

H="$SANDBOX/home"
BIN="$SANDBOX/bin"
mkdir -p "$H/.claude/plugins/cache/mkt" "$H/.claude/skills" "$H/.agents/skills" "$BIN" \
  "$H/plug/skills/alpha" "$H/.codex/plugins/cache/mkt/tool/1.0/skills/beta"
echo x > "$H/plug/skills/alpha/SKILL.md"
echo x > "$H/.codex/plugins/cache/mkt/tool/1.0/skills/beta/SKILL.md"
printf '{"plugins": {"tool@mkt": [{"installPath": "%s"}]}}' "$H/plug" > "$H/.claude/plugins/installed_plugins.json"
printf '{"mkt": {}}' > "$H/.claude/plugins/known_marketplaces.json"
printf '[plugins."tool@mkt"]\nenabled = true\n' > "$H/.codex/config.toml"
printf '#!/bin/sh\ntouch "%s"\n' "$SANDBOX/codex-called" > "$BIN/codex"
chmod +x "$BIN/codex"

run() { HOME="$H" PATH="$BIN:/usr/bin:/bin" python3 "$CHECK" </dev/null 2>&1; }

out=$(run)
if [ -z "$out" ]; then
  ok "clean setup is silent"
else
  bad "clean setup is silent" "$out"
fi

# Built-in directories may be represented only in installed_plugins.json, not the user's
# known_marketplaces.json. Their cache and data are active while real leftovers still warn.
mkdir -p "$H/.claude/plugins/cache/builtin" "$H/.claude/plugins/data/tool-builtin"
printf '{"plugins": {"tool@mkt": [{"installPath": "%s"}], "builtin-tool@builtin": []}}' "$H/plug" > "$H/.claude/plugins/installed_plugins.json"
out=$(run)
if [ -z "$out" ]; then
  ok "installed built-in marketplace cache and data are not leftovers"
else
  bad "installed built-in marketplace cache and data are not leftovers" "$out"
fi

# An empty user marketplace registry does not hide leftovers when installed plugins establish
# which built-in marketplace is active.
printf '{}' > "$H/.claude/plugins/known_marketplaces.json"
printf '{"plugins": {"builtin-tool@builtin": []}}' > "$H/.claude/plugins/installed_plugins.json"
mkdir -p "$H/.claude/plugins/cache/orphan" "$H/.claude/plugins/data/tool-orphan"
out=$(run)
for want in "cache/orphan belongs to no configured marketplace" "tool-orphan belongs to no configured marketplace"; do
  case $out in *"$want"*) ok "built-in-only registry reports: $want" ;; *) bad "built-in-only registry reports: $want" "$out" ;; esac
done
case $out in
  *"cache/builtin belongs"*|*"tool-builtin belongs"*) bad "built-in-only registry keeps active cache and data" "$out" ;;
  *) ok "built-in-only registry keeps active cache and data" ;;
esac
rm -r "$H/.claude/plugins/cache/builtin" "$H/.claude/plugins/cache/orphan" "$H/.claude/plugins/data"
printf '{"mkt": {}}' > "$H/.claude/plugins/known_marketplaces.json"

mkdir -p "$H/.claude/skills/alpha" "$H/.agents/skills/beta" "$H/.claude/plugins/cache/gone"
echo x > "$H/.claude/skills/alpha/SKILL.md"
echo x > "$H/.agents/skills/beta/SKILL.md"
printf '{"plugins": {"tool@mkt": [{"installPath": "%s"}], "tool@other": []}}' "$H/plug" > "$H/.claude/plugins/installed_plugins.json"
out=$(run)
for want in "installed from mkt, other" "skills/alpha duplicates skill alpha" \
  "skills/beta duplicates skill beta from Codex plugin tool@mkt" "cache/gone belongs to no configured marketplace"; do
  case $out in *"$want"*) ok "reports: $want" ;; *) bad "reports: $want" "$out" ;; esac
done

# From here on: what is on disk but not loaded is no duplicate, and what a manifest declares is.
silent() { # silent <what>
  out=$(run)
  if [ -z "$out" ]; then ok "silent: $1"; else bad "silent: $1" "$out"; fi
}
reports() { # reports <text>
  out=$(run)
  case $out in *"$1"*) ok "reports: $1" ;; *) bad "reports: $1" "$out" ;; esac
}
registry() { printf '{"plugins": {"tool@mkt": [%s]}}' "$1" > "$H/.claude/plugins/installed_plugins.json"; }
skill() { mkdir -p "$1" && echo x > "$1/SKILL.md"; }
USER_ENTRY=$(printf '{"scope": "user", "installPath": "%s"}' "$H/plug")
rm -r "$H/.claude/plugins/cache/gone" "$H/.claude/skills/alpha" "$H/.agents/skills/beta"
registry "$USER_ENTRY"

skill "$H/.claude/skills/gamma"
skill "$H/plug/setup/claude/skills/gamma"
skill "$H/plug/.cursor/skills/gamma"
silent "a plugin's copy outside the folder it loads skills from"

mkdir -p "$H/plug/.claude-plugin"
printf '{"skills": ["./setup/claude/skills"]}' > "$H/plug/.claude-plugin/plugin.json"
reports "skills/gamma duplicates skill gamma from plugin tool@mkt"
rm "$H/plug/.claude-plugin/plugin.json"

mkdir -p "$H/market/.claude-plugin"
printf '{"plugins": [{"name": "tool", "skills": ["./extra/gamma"]}]}' > "$H/market/.claude-plugin/marketplace.json"
printf '{"mkt": {"installLocation": "%s"}}' "$H/market" > "$H/.claude/plugins/known_marketplaces.json"
skill "$H/plug/extra/gamma"
reports "skills/gamma duplicates skill gamma from plugin tool@mkt"

printf '{"enabledPlugins": {"tool@mkt": false}}' > "$H/.claude/settings.json"
silent "a plugin that is turned off"
rm "$H/.claude/settings.json"

registry "$(printf '{"scope": "project", "projectPath": "%s", "installPath": "%s"}' "$H/elsewhere" "$H/plug")"
silent "a plugin installed for another project"
registry "$(printf '{"scope": "project", "projectPath": "%s", "installPath": "%s"}' "$H/here" "$H/plug")"
export CLAUDE_PROJECT_DIR="$H/here"
reports "skills/gamma duplicates skill gamma from plugin tool@mkt"
unset CLAUDE_PROJECT_DIR
rm -r "$H/.claude/skills/gamma"

CODEX_PLUGIN="$H/.codex/plugins/cache/mkt/tool"
skill "$H/.agents/skills/delta"
skill "$CODEX_PLUGIN/1.0/setup/skills/delta"
silent "a Codex plugin's copy outside the folder it loads skills from"
mkdir -p "$CODEX_PLUGIN/1.0/.codex-plugin"
printf '{"skills": "./setup/skills/"}' > "$CODEX_PLUGIN/1.0/.codex-plugin/plugin.json"
reports "skills/delta duplicates skill delta from Codex plugin tool@mkt"
printf '[plugins."tool@mkt"]\nenabled = false\n' > "$H/.codex/config.toml"
silent "a Codex plugin that is turned off"
: > "$H/.codex/config.toml"
silent "a cached Codex plugin that is not installed"
echo '{}' > "$CODEX_PLUGIN/.codex-remote-plugin-install.json"
reports "skills/delta duplicates skill delta from Codex plugin tool@mkt"

# agents-skills-sync links Claude Code's plugin skills there: another plugin's skill of that name is no copy.
CLAUDE_CACHE="$H/.claude/plugins/cache/mkt"
rm -r "$H/.agents/skills/delta"
skill "$CLAUDE_CACHE/other/2.0/skills/delta"
ln -s "$CLAUDE_CACHE/other/2.0/skills/delta" "$H/.agents/skills/delta"
silent "a linked skill that shares only its name with a Codex plugin's"
skill "$CLAUDE_CACHE/tool/2.0/skills/delta"
ln -sfn "$CLAUDE_CACHE/tool/2.0/skills/delta" "$H/.agents/skills/delta"
reports "skills/delta duplicates skill delta from Codex plugin tool@mkt"

# A plugin whose one skill sits at its root is installed in a folder named after its version.
printf '{"skills": ["./"]}' > "$H/plug/.claude-plugin/plugin.json"
printf '{}' > "$H/market/.claude-plugin/marketplace.json"
printf -- '---\nname: epsilon\n---\n' > "$H/plug/SKILL.md"
registry "$USER_ENTRY"
skill "$H/.claude/skills/epsilon"
reports "skills/epsilon duplicates skill epsilon from plugin tool@mkt"

if [ -e "$SANDBOX/codex-called" ]; then
  bad "never runs codex, which can hang" "codex was called"
else
  ok "never runs codex, which can hang"
fi

echo '{broken' > "$H/.claude/plugins/installed_plugins.json"
echo '[broken' > "$H/.codex/config.toml"
if HOME="$H" PATH="/usr/bin:/bin" python3 "$CHECK" </dev/null >/dev/null 2>&1; then
  ok "broken registry and Codex settings never fail"
else
  bad "broken registry and Codex settings never fail" "non-zero exit"
fi

printf '\n%d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
