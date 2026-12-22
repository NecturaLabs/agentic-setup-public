#!/usr/bin/env bash
# Asserts what setup/claude/scripts/practices-audit-check.py promises: a set-up project's areas that were never
# audited or are more than 7 days old are named, silence otherwise, and never a failure.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}
CHECK=$REPO_ROOT/setup/claude/scripts/practices-audit-check.py

PASS=0
FAIL=0
SANDBOX=$(mktemp -d "${TMPDIR:-/tmp}/agentskills practices-audit.XXXXXX")
trap 'rm -rf -- "$SANDBOX"' EXIT

ok()  { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$1"; }
bad() { FAIL=$((FAIL + 1)); printf 'FAIL  %s -- %s\n' "$1" "$2"; }

H="$SANDBOX/home"
mkdir -p "$H"
run() {
  printf '{"cwd": "%s", "source": "%s"}' "$1" "${2:-startup}" | HOME="$H" python3 "$CHECK" 2>&1
}
expect_notice() { out=$(run "$2" "${3:-startup}"); case $out in *"Practices audit"*) ok "$1";; *) bad "$1" "$out";; esac; }
expect_silent() { out=$(run "$2" "${3:-startup}"); if [ -z "$out" ]; then ok "$1"; else bad "$1" "$out"; fi; }
project() { mkdir -p "$H/$1/.git" "$H/$1/docs/playbook" && echo x > "$H/$1/AGENTS.md"; }
# audit <project> <row>...: write the project's area table, one "Area|date-or-never" per argument
audit() {
  p=$1; shift
  { printf '# Practices audit\n\n| Area | Sources | Last audit |\n|---|---|---|\n'
    for r in "$@"; do printf '| %s | docs | %s |\n' "${r%%|*}" "${r#*|}"; done; } > "$H/$p/docs/playbook/practices-audit.md"
}
recent=$(date -d '-3 days' +%F); old=$(date -d '-8 days' +%F)

project fresh; audit fresh "Code|$recent" "Docs|$recent"
expect_silent "every area within a week is quiet" "$H/fresh"

project stale; audit stale "Code|$recent" "Docs|$old"
expect_notice "one area older than a week is due" "$H/stale"
case $(run "$H/stale") in *"Docs ($old)"*) case $(run "$H/stale") in *Code*) bad "only the stale area is named" "$(run "$H/stale")";; *) ok "only the stale area is named";; esac;; *) bad "only the stale area is named" "$(run "$H/stale")";; esac

# The working agreement is optional, so the notice says itself what to do.
out=$(run "$H/stale")
case $out in *".agents/policy"*) bad "the notice relies on no policy file" "$out";; *) ok "the notice relies on no policy file";; esac
case $out in *"against the sources"*"date"*) ok "the notice says what to do";; *) bad "the notice says what to do" "$out";; esac

project unaudited; audit unaudited "Code|$recent" "Shaders|never"
expect_notice "an area never audited is due" "$H/unaudited"

project nofile
expect_silent "a project that keeps no audit file is not nagged" "$H/nofile"

project deep; audit deep "Code|$old"; mkdir -p "$H/deep/src/a"
expect_notice "a subdirectory reports its project" "$H/deep/src/a"

mkdir -p "$H/plain/.git"
expect_silent "a repository without instructions is not checked" "$H/plain"

expect_silent "the home directory is not checked" "$H"
expect_silent "resume is silent" "$H/stale" resume
mkdir -p "$H/stale/.claude/worktrees/w"
expect_silent "a worktree is silent" "$H/stale/.claude/worktrees/w"

out=$(printf 'not json' | HOME="$H" python3 "$CHECK" 2>&1; echo "rc=$?")
case $out in *rc=0) ok "bad input never fails";; *) bad "bad input never fails" "$out";; esac

printf '\nPractices-audit summary: %d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
