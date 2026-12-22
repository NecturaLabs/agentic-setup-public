#!/usr/bin/env bash
# Asserts what setup/claude/scripts/project-setup-check.py promises: one notice in a new project,
# silence everywhere else, and never a failure that could block a session from starting.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}
CHECK=$REPO_ROOT/setup/claude/scripts/project-setup-check.py

PASS=0
FAIL=0
SANDBOX=$(mktemp -d "${TMPDIR:-/tmp}/agentskills project-setup.XXXXXX")
trap 'rm -rf -- "$SANDBOX"' EXIT
# Resolved, so a symlinked TMPDIR compares equal to the paths git and the hook report.
SANDBOX=$(cd -- "$SANDBOX" && pwd -P)

ok()  { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$1"; }
bad() { FAIL=$((FAIL + 1)); printf 'FAIL  %s -- %s\n' "$1" "$2"; }

H="$SANDBOX/home"
mkdir -p "$H"
# Only the fixtures' own git setup applies, and discovery stops at the sandbox.
export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null GIT_CEILING_DIRECTORIES=$SANDBOX
unset GIT_DIR GIT_WORK_TREE

# repo <dir> [commits] [files]: a real repository with that many empty commits and untracked files
repo() {
  local i
  git init -q "$1" || exit 1
  for i in $(seq "${2:-0}"); do
    git -C "$1" -c user.name=t -c user.email=t@example.invalid commit -q --allow-empty -m "c$i" || exit 1
  done
  for i in $(seq "${3:-0}"); do echo x > "$1/file$i"; done
}

# run <dir> [source]: the hook's output for a session starting in <dir>
run() {
  printf '{"cwd": "%s", "source": "%s"}' "$1" "${2:-startup}" | HOME="${HOOK_HOME:-$H}" python3 "$CHECK" 2>&1
}
expect_notice() { out=$(run "$2" "${3:-startup}"); case $out in *project-setup*) ok "$1";; *) bad "$1" "$out";; esac; }
expect_silent() { out=$(run "$2" "${3:-startup}"); if [ -z "$out" ]; then ok "$1"; else bad "$1" "$out"; fi; }

mkdir -p "$H/empty"
expect_notice "empty directory is a new project" "$H/empty"
mkdir -p "$H/.claude" && echo '{}' > "$H/.claude/settings.json" && echo x > "$H/.claude/CLAUDE.md"
expect_notice "the user's own settings do not make a folder below home set up" "$H/empty"

repo "$H/fresh"
expect_notice "a repository with no commits and no files is new" "$H/fresh"
repo "$H/started" 0 3
expect_notice "a repository with no commits and few files is new" "$H/started"
repo "$H/young" 3 3
expect_notice "three commits and few files is still new" "$H/young"
repo "$H/aged" 4 3
expect_silent "four commits is an existing project" "$H/aged"
repo "$H/twenty" 0 20
expect_notice "twenty files is still few" "$H/twenty"
repo "$H/many" 0 21
expect_silent "more than twenty files is an existing project" "$H/many"

repo "$H/ignored" 0 2
echo 'node_modules/' > "$H/ignored/.gitignore"
mkdir -p "$H/ignored/node_modules"
for i in $(seq 40); do echo x > "$H/ignored/node_modules/f$i"; done
expect_notice "ignored files do not make a project old" "$H/ignored"

repo "$H/tracked" 0 30
git -C "$H/tracked" add -A
git -C "$H/tracked" -c user.name=t -c user.email=t@example.invalid commit -q -m all
expect_silent "one commit of many files is an existing project" "$H/tracked"

repo "$H/long" 6 1
git clone -q --depth 1 "file://$H/long" "$H/shallow"
expect_silent "a shallow clone hides its history, so it is an existing project" "$H/shallow"

repo "$H/big" 4
mkdir -p "$H/big/pkg" && echo '{}' > "$H/big/pkg/package.json"
expect_silent "a folder inside an existing repository is not a new project" "$H/big/pkg"
repo "$H/small"
mkdir -p "$H/small/pkg" && echo '{}' > "$H/small/pkg/package.json"
expect_notice "a folder inside a new repository is a new project" "$H/small/pkg"

mkdir -p "$H/web" && echo '{}' > "$H/web/package.json"
expect_silent "a manifest without a repository is not a new project" "$H/web"

repo "$H/proj" && echo x > "$H/proj/AGENTS.md"
expect_silent "AGENTS.md means set up" "$H/proj"

repo "$H/claudemd" && echo x > "$H/claudemd/CLAUDE.md"
expect_silent "CLAUDE.md means set up" "$H/claudemd"

repo "$H/claude" && mkdir -p "$H/claude/.claude" && echo '{}' > "$H/claude/.claude/settings.json"
expect_silent "project settings mean set up" "$H/claude"

repo "$H/mono" && mkdir -p "$H/mono/pkg" && echo x > "$H/mono/AGENTS.md" && echo '{}' > "$H/mono/pkg/package.json"
expect_silent "a parent up to the git root counts" "$H/mono/pkg"

repo "$H/skip" && mkdir -p "$H/skip/.claude" && touch "$H/skip/.claude/project-setup.skip"
expect_silent "the skip marker silences it" "$H/skip"

mkdir -p "$H/notes" && echo x > "$H/notes/todo.txt"
expect_silent "a plain directory of files is not a project" "$H/notes"

mkdir -p "$SANDBOX/emptyhome"
HOOK_HOME=$SANDBOX/emptyhome
expect_silent "the home directory is never a project" "$SANDBOX/emptyhome"
unset HOOK_HOME
repo "$SANDBOX/dothome" 1 1
mkdir -p "$SANDBOX/dothome/docs" && echo x > "$SANDBOX/dothome/docs/a"
HOOK_HOME=$SANDBOX/dothome
expect_silent "a folder of a home directory repository is not a project" "$SANDBOX/dothome/docs"
unset HOOK_HOME
expect_silent "resume is silent" "$H/empty" resume
expect_silent "clear is silent" "$H/empty" clear

repo "$H/w/.claude/worktrees/b"
expect_silent "a worktree is silent" "$H/w/.claude/worktrees/b"

# Another user's repository: git refuses it, and so does the hook.
repo "$H/theirs" 0 2
if GIT_TEST_ASSUME_DIFFERENT_OWNER=1 git -C "$H/theirs" rev-parse --show-toplevel >/dev/null 2>&1; then
  bad "fixture: git refuses another user's repository" "it did not"
else
  GIT_TEST_ASSUME_DIFFERENT_OWNER=1 expect_silent "another user's repository is silent" "$H/theirs"
fi

# A repository's own config must not make a session start run a program.
repo "$H/hostile" 0 2
printf '#!/bin/sh\ntouch "%s/ran"\n' "$SANDBOX" > "$SANDBOX/monitor"
chmod +x "$SANDBOX/monitor"
git -C "$H/hostile" config core.fsmonitor "'$SANDBOX/monitor'"
expect_notice "a repository naming a file monitor is still checked" "$H/hostile"
if [ -e "$SANDBOX/ran" ]; then bad "the file monitor is never run" "it ran"; else ok "the file monitor is never run"; fi

mkdir -p "$SANDBOX/nogit"
PY=$(python3 -c 'import sys; print(sys.executable)')
nogit() { printf '{"cwd": "%s", "source": "startup"}' "$1" | HOME="$H" PATH="$SANDBOX/nogit" "$PY" "$CHECK" 2>&1; }
out=$(nogit "$H/empty")
case $out in *project-setup*) ok "without git an empty directory is still new";; *) bad "without git an empty directory is still new" "$out";; esac
out=$(nogit "$H/started")
if [ -z "$out" ]; then ok "without git a repository is silent"; else bad "without git a repository is silent" "$out"; fi

out=$(printf 'not json' | HOME="$H" python3 "$CHECK" 2>&1; echo "exit $?")
case $out in "exit 0") ok "bad input is silent and exits 0";; *) bad "bad input is silent and exits 0" "$out";; esac
out=$(run "$SANDBOX/missing")
if [ -z "$out" ]; then ok "missing directory is silent"; else bad "missing directory is silent" "$out"; fi

printf '\nProject-setup-check summary: %d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
