#!/usr/bin/env bash
# Runs every offline verification suite and reports a combined total. Suites run side by side, up to
# one per core (at most 8; SUITE_JOBS overrides it), and each one's output prints whole when all end.
# A run that leaves a new file in the tree fails too.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}

jobs_max=${SUITE_JOBS:-$(nproc 2>/dev/null || echo 2)}
if [ "$jobs_max" -gt 8 ] && [ -z "${SUITE_JOBS:-}" ]; then jobs_max=8; fi
if ! [ "$jobs_max" -ge 1 ] 2>/dev/null; then jobs_max=1; fi
# A symlinked TMPDIR would give a suite one spelling of its sandbox and the scripts it tests another.
TMPDIR=$(cd -- "${TMPDIR:-/tmp}" && pwd -P) || exit 1
export TMPDIR
# Importing a script would otherwise leave __pycache__ beside it. python3 -I ignores this, so a call
# with -I that imports from the repository takes -B as well.
export PYTHONDONTWRITEBYTECODE=1
# Everything in the tree, ignored files included; other worktrees are other sessions' work.
tree_files() {
  find "$REPO_ROOT" \( -path "$REPO_ROOT/.git" -o -path "$REPO_ROOT/.claude/worktrees" \) -prune -o -print | LC_ALL=C sort
}
files_before=$(tree_files)
logs=$(mktemp -d)
trap 'rm -rf "$logs"' EXIT
names=()

# Starts a suite, waiting first while the limit is reached. Its exit status goes to a file, so a
# failing suite is recorded rather than propagated and one that leaves no status counts as failed. CI
# derives its expected count from the `run_suite` lines below, so adding one here raises the bar there.
run_suite() {
  local name=$1
  shift
  while [ "$(jobs -rp | wc -l)" -ge "$jobs_max" ]; do wait -n || true; done
  names+=("$name")
  {
    SECONDS=0
    "$@" >"$logs/$name.log" 2>&1
    printf '%s' "$?" >"$logs/$name.status"
    printf '%s' "$SECONDS" >"$logs/$name.seconds"
  } </dev/null &
}

# Alone: where a system refuses the sandbox its own mount namespace, it fails closed when a unix socket
# disappears as it starts, and the .NET build in lint-unreal-unity-guard makes and removes sockets throughout.
run_suite "explore-readonly-guard" bash "$REPO_ROOT/tests/explore-readonly-guard.sh"
wait

# Longest first, so the last to finish is not started last.
run_suite "heavy-job-guard" bash "$REPO_ROOT/tests/heavy-job-guard.sh"
run_suite "lint-unreal-unity-guard" bash "$REPO_ROOT/tests/lint-unreal-unity-guard.sh"
run_suite "install-guard" bash "$REPO_ROOT/tests/install-guard.sh"
run_suite "session-sync-guard" bash "$REPO_ROOT/tests/session-sync-guard.sh"
run_suite "lint-install-guard" bash "$REPO_ROOT/tests/lint-install-guard.sh"
run_suite "validate" bash "$REPO_ROOT/scripts/validate.sh" --strict
run_suite "validator-guard" bash "$REPO_ROOT/tests/validator-guard.sh"
run_suite "tools-guard" bash "$REPO_ROOT/tests/tools-guard.sh"
run_suite "memory-check-guard" bash "$REPO_ROOT/tests/memory-check-guard.sh"
run_suite "project-setup-check-guard" bash "$REPO_ROOT/tests/project-setup-check-guard.sh"
run_suite "practices-audit-check-guard" bash "$REPO_ROOT/tests/practices-audit-check-guard.sh"
run_suite "setup-research-guard" bash "$REPO_ROOT/tests/setup-research-guard.sh"
run_suite "policy-modules-guard" bash "$REPO_ROOT/tests/policy-modules-guard.sh"
run_suite "lint-cargo-lints-guard" python3 -I "$REPO_ROOT/tests/lint-cargo-lints-guard.py"
run_suite "lint-typescript-guard" bash "$REPO_ROOT/tests/lint-typescript-guard.sh"
run_suite "lint-conformance-guard" bash "$REPO_ROOT/tests/lint-conformance-guard.sh"
run_suite "lint-ci-runner-guard" python3 -I "$REPO_ROOT/tests/lint-ci-runner-guard.py"
run_suite "project-setup-ci-guard" bash "$REPO_ROOT/tests/project-setup-ci-guard.sh"
run_suite "skill-dupes-guard" bash "$REPO_ROOT/tests/skill-dupes-guard.sh"
run_suite "modern-web-cli-redirect-guard" bash "$REPO_ROOT/tests/modern-web-cli-redirect-guard.sh"
run_suite "agents-skills-sync-guard" bash "$REPO_ROOT/tests/agents-skills-sync-guard.sh"
run_suite "hermes-soul-sync-guard" bash "$REPO_ROOT/tests/hermes-soul-sync-guard.sh"
run_suite "compact-resume-guard" bash "$REPO_ROOT/tests/compact-resume-guard.sh"
run_suite "context-meter-guard" bash "$REPO_ROOT/tests/context-meter-guard.sh"
run_suite "usage-meter-guard" bash "$REPO_ROOT/tests/usage-meter-guard.sh"
run_suite "hyprwin-guard" bash "$REPO_ROOT/tests/hyprwin-guard.sh"
run_suite "remote-work-guard" bash "$REPO_ROOT/tests/remote-work-guard.sh"
run_suite "job-dirs-guard" python3 -B -I "$REPO_ROOT/tests/job-dirs-guard.py"
run_suite "game-development-survey-guard" python3 -B -I "$REPO_ROOT/tests/game-development-survey-guard.py"
run_suite "skill-evaluation-guard" python3 -B -I "$REPO_ROOT/tests/skill-evaluation-guard.py"
run_suite "codex-agents-sync-guard" python3 -B -I "$REPO_ROOT/tests/codex-agents-sync-guard.py"
run_suite "session-control-guard" bash "$REPO_ROOT/tests/session-control-guard.sh"
run_suite "codex-session-control-guard" python3 -B -I "$REPO_ROOT/tests/codex-session-control-guard.py"
run_suite "opencode-session-control-guard" bash "$REPO_ROOT/tests/opencode-session-control-guard.sh"
run_suite "agent-model-guard" bash "$REPO_ROOT/tests/agent-model-guard.sh"
run_suite "private-data-guard" bash "$REPO_ROOT/tests/private-data-guard.sh"
wait

total_pass=0
total_fail=0
for name in "${names[@]}"; do
  printf '\n=== %s ===\n' "$name"
  cat "$logs/$name.log"
  if [ "$(cat "$logs/$name.status" 2>/dev/null)" = 0 ]; then
    printf '[PASS] %s (%ss)\n' "$name" "$(cat "$logs/$name.seconds")"
    total_pass=$((total_pass + 1))
  else
    printf '[FAIL] %s\n' "$name"
    total_fail=$((total_fail + 1))
  fi
done

new_files=$(LC_ALL=C comm -13 <(printf '%s\n' "$files_before") <(tree_files))
if [ -n "$new_files" ]; then
  printf '\n[FAIL] the run left new files in the tree:\n%s\n' "$new_files"
fi

printf '\nTotal: %d suites passed, %d suites failed\n' "$total_pass" "$total_fail"
[ "$total_fail" -eq 0 ] && [ -z "$new_files" ]
