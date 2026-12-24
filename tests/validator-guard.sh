#!/usr/bin/env bash
# Proves scripts/validate.sh can actually fail: copies this repo's skills/,
# evals/, instructions/, package.json, .claude-plugin/ and settings files into a sandbox, then
# applies one minimal mutation per check and asserts validate.sh reports it.
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
VALIDATE="$REPO_ROOT/scripts/validate.sh"

SANDBOX_ROOT="$(mktemp -d)"
trap 'rm -rf "$SANDBOX_ROOT"' EXIT

BASELINE="$SANDBOX_ROOT/baseline"
mkdir -p "$BASELINE"
for item in skills evals instructions package.json .claude-plugin; do
  if [[ -e "$REPO_ROOT/$item" ]]; then
    cp -R "$REPO_ROOT/$item" "$BASELINE/$item"
  fi
done
mkdir -p "$BASELINE/skills" "$BASELINE/evals" "$BASELINE/setup/claude"
cp "$REPO_ROOT"/setup/claude/settings*.json "$BASELINE/setup/claude/"

PASS_COUNT=0
FAIL_COUNT=0
SKIP_COUNT=0

report() {
  local status="$1" name="$2" detail="${3:-}"
  case "$status" in
    PASS)
      PASS_COUNT=$((PASS_COUNT + 1))
      printf 'PASS  %s\n' "$name"
      ;;
    FAIL)
      FAIL_COUNT=$((FAIL_COUNT + 1))
      printf 'FAIL  %s -- %s\n' "$name" "$detail"
      ;;
    SKIP)
      SKIP_COUNT=$((SKIP_COUNT + 1))
      printf 'SKIP  %s -- %s\n' "$name" "$detail"
      ;;
  esac
}

fresh_copy() {
  local wd
  wd="$(mktemp -d "$SANDBOX_ROOT/case.XXXXXX")"
  cp -R "$BASELINE/." "$wd/"
  printf '%s' "$wd"
}

# Sets LAST_OUT and LAST_EXIT from running validate.sh --strict against $1.
run_validate() {
  local dir="$1"
  if LAST_OUT="$(bash "$VALIDATE" --strict "$dir" 2>&1)"; then
    LAST_EXIT=0
  else
    LAST_EXIT=$?
  fi
}

# Picks the name of the $2'th skill directory (1-indexed) under $1/skills.
pick_skill() {
  local wd="$1" idx="$2" n=0 name="" d
  while IFS= read -r -d '' d; do
    n=$((n + 1))
    if [[ $n -eq $idx ]]; then
      name="$(basename -- "$d")"
      break
    fi
  done < <(find "$wd/skills" -mindepth 1 -maxdepth 1 -type d -print0 2>/dev/null | sort -z)
  printf '%s' "$name"
}

# Gives the first hook of one settings file an unquoted path, which a home with a space breaks.
unquote_first_hook() {
  sed -i '0,/"command": /s|"command": ".*"|"command": "$HOME/.claude/hooks/memory-check.py"|' "$1"
}
mutate_unquoted_hook() { unquote_first_hook "$1/setup/claude/settings.json"; }
mutate_unquoted_hook_advanced() { unquote_first_hook "$1/setup/claude/settings.advanced.json"; }

# --- one mutation function per check, each self-sufficient: it creates
# whatever minimal structure it needs before breaking it, so the guard works
# whether the source content is already v2-compliant or not. Returns 1 to
# signal the test should be skipped (no usable target at all).

mutate_skills_structure() {
  local wd="$1"
  mkdir -p "$wd/skills"
  touch "$wd/skills/__stray_file.md"
}

mutate_frontmatter_parse() {
  local wd="$1" s
  s="$(pick_skill "$wd" 1)"
  [[ -n "$s" && -f "$wd/skills/$s/SKILL.md" ]] || return 1
  sed -i '1d' "$wd/skills/$s/SKILL.md"
}

mutate_frontmatter_required() {
  local wd="$1" s
  s="$(pick_skill "$wd" 1)"
  [[ -n "$s" && -f "$wd/skills/$s/SKILL.md" ]] || return 1
  sed -i '/^description:/d' "$wd/skills/$s/SKILL.md"
}

mutate_frontmatter_unknown_key() {
  local wd="$1" s
  s="$(pick_skill "$wd" 1)"
  [[ -n "$s" && -f "$wd/skills/$s/SKILL.md" ]] || return 1
  sed -i '1a bogus-extension-key: not-allowed' "$wd/skills/$s/SKILL.md"
}

# A Claude-Code-only key is outside the six the Agent Skills spec allows, like any other.
mutate_frontmatter_claude_only_key() {
  local wd="$1" s
  s="$(pick_skill "$wd" 1)"
  [[ -n "$s" && -f "$wd/skills/$s/SKILL.md" ]] || return 1
  sed -i '1a disable-model-invocation: true' "$wd/skills/$s/SKILL.md"
}

mutate_name_format() {
  local wd="$1" s
  s="$(pick_skill "$wd" 1)"
  [[ -n "$s" && -f "$wd/skills/$s/SKILL.md" ]] || return 1
  sed -i 's/^name:.*/name: Bad--Name_/' "$wd/skills/$s/SKILL.md"
}

mutate_name_dir_mismatch() {
  local wd="$1" s
  s="$(pick_skill "$wd" 1)"
  [[ -n "$s" && -f "$wd/skills/$s/SKILL.md" ]] || return 1
  sed -i 's/^name:.*/name: totally-different-skill-name/' "$wd/skills/$s/SKILL.md"
}

mutate_duplicate_name() {
  local wd="$1" s1 s2
  s1="$(pick_skill "$wd" 1)"
  s2="$(pick_skill "$wd" 2)"
  [[ -n "$s1" && -n "$s2" && -f "$wd/skills/$s2/SKILL.md" ]] || return 1
  sed -i "s/^name:.*/name: $s1/" "$wd/skills/$s2/SKILL.md"
}

# Reusing a harness-native name displaces that harness's own capability, so it must not validate.
mutate_native_name_collision() {
  local wd="$1" s
  s="$(pick_skill "$wd" 1)"
  [[ -n "$s" && -f "$wd/skills/$s/SKILL.md" ]] || return 1
  mv "$wd/skills/$s" "$wd/skills/code-review"
  sed -i 's/^name:.*/name: code-review/' "$wd/skills/code-review/SKILL.md"
}

# An alias counts: Claude Code keeps routing a bundled alias to the bundled skill.
mutate_native_alias_collision() {
  local wd="$1" s
  s="$(pick_skill "$wd" 1)"
  [[ -n "$s" && -f "$wd/skills/$s/SKILL.md" ]] || return 1
  mv "$wd/skills/$s" "$wd/skills/review"
  sed -i 's/^name:.*/name: review/' "$wd/skills/review/SKILL.md"
}

mutate_description_length() {
  local wd="$1" s
  s="$(pick_skill "$wd" 1)"
  [[ -n "$s" && -f "$wd/skills/$s/SKILL.md" ]] || return 1
  sed -i 's/^description:.*/description: /' "$wd/skills/$s/SKILL.md"
}

mutate_compatibility_length() {
  local wd="$1" s big
  s="$(pick_skill "$wd" 1)"
  [[ -n "$s" && -f "$wd/skills/$s/SKILL.md" ]] || return 1
  printf -v big 'x%.0s' {1..600}
  sed -i "1a compatibility: $big" "$wd/skills/$s/SKILL.md"
}

mutate_body_length() {
  local wd="$1" s
  s="$(pick_skill "$wd" 1)"
  [[ -n "$s" && -f "$wd/skills/$s/SKILL.md" ]] || return 1
  { for ((i = 0; i < 510; i++)); do printf 'filler line %d\n' "$i"; done; } \
    >> "$wd/skills/$s/SKILL.md"
}

mutate_broken_link() {
  local wd="$1" s
  s="$(pick_skill "$wd" 1)"
  [[ -n "$s" && -f "$wd/skills/$s/SKILL.md" ]] || return 1
  printf '\nSee [missing](references/does-not-exist.md) for details.\n' \
    >> "$wd/skills/$s/SKILL.md"
}

mutate_reference_contents() {
  local wd="$1" s
  s="$(pick_skill "$wd" 1)"
  [[ -n "$s" && -f "$wd/skills/$s/SKILL.md" ]] || return 1
  mkdir -p "$wd/skills/$s/references"
  { echo '# Long'; seq 1 120; } > "$wd/skills/$s/references/long.md"
  printf '\nSee [long](references/long.md).\n' >> "$wd/skills/$s/SKILL.md"
}

mutate_description_yaml() {
  local wd="$1" s
  s="$(pick_skill "$wd" 1)"
  [[ -n "$s" && -f "$wd/skills/$s/SKILL.md" ]] || return 1
  sed -i 's/^description:.*/description: Does a thing: and another./' "$wd/skills/$s/SKILL.md"
}

mutate_eval_description_yaml() {
  local wd="$1" s
  s="$(pick_skill "$wd" 1)"
  sed -i 's/^description:.*/description: Names the job: directly./' "$wd/evals/$s-explicit/prompt.md"
}

mutate_unreferenced_file() {
  local wd="$1" s
  s="$(pick_skill "$wd" 1)"
  [[ -n "$s" ]] || return 1
  mkdir -p "$wd/skills/$s/references"
  printf '# Orphan\n' > "$wd/skills/$s/references/__orphan.md"
}

mutate_reference_depth() {
  local wd="$1" s
  s="$(pick_skill "$wd" 1)"
  [[ -n "$s" && -f "$wd/skills/$s/SKILL.md" ]] || return 1
  mkdir -p "$wd/skills/$s/references"
  printf '# A\nSee references/__guard-dep-b.md for more.\n' > "$wd/skills/$s/references/__guard-dep-a.md"
  printf '# B\n' > "$wd/skills/$s/references/__guard-dep-b.md"
  printf '\nSee references/__guard-dep-a.md.\n' >> "$wd/skills/$s/SKILL.md"
}

mutate_eval_case_missing() {
  local wd="$1" s case_dir
  s="$(pick_skill "$wd" 1)"
  [[ -n "$s" ]] || return 1
  case_dir="$wd/evals/${s}-explicit"
  mkdir -p "$case_dir/graders"
  printf -- '---\nid: %s-explicit\n---\nDo the thing explicitly.\n' "$s" > "$case_dir/prompt.md"
  printf -- '---\ntype: rubric\n---\nCheck it worked.\n' > "$case_dir/graders/main.md"
  rm -rf "$case_dir/graders"
}

mutate_eval_frontmatter() {
  local wd="$1" s case_dir
  s="$(pick_skill "$wd" 1)"
  [[ -n "$s" ]] || return 1
  case_dir="$wd/evals/${s}-implicit"
  mkdir -p "$case_dir/graders"
  printf -- '---\nid: %s-implicit\n---\nDo the thing implicitly.\n' "$s" > "$case_dir/prompt.md"
  printf -- '---\ntype: rubric\n---\nCheck it worked.\n' > "$case_dir/graders/main.md"
  sed -i '/^type:/d' "$case_dir/graders/main.md"
}

mutate_eval_grader_description() {
  local wd="$1" s gf
  s="$(pick_skill "$wd" 1)"
  [[ -n "$s" ]] || return 1
  gf="$(find "$wd/evals/${s}-negative/graders" -maxdepth 1 -type f -name '*.md' | head -n 1)"
  [[ -n "$gf" ]] || return 1
  awk 'BEGIN{n=0} {print} /^---$/{n++; if (n==2) exit}' "$gf" > "$gf.tmp" && mv "$gf.tmp" "$gf"
}

mutate_skill_symlink() {
  local wd="$1" s
  s="$(pick_skill "$wd" 1)"
  [[ -n "$s" ]] || return 1
  ln -s "$wd/skills/$s" "$wd/skills/$s/$s"
}

mutate_version_mismatch() {
  local wd="$1"
  [[ -f "$wd/package.json" ]] || return 1
  sed -i -E 's/"version"[[:space:]]*:[[:space:]]*"[^"]*"/"version": "0.0.1-bad"/' "$wd/package.json"
}

mutate_session_hook_dir() {
  local wd="$1"
  mkdir -p "$wd/hooks"
  printf '#!/bin/sh\n' > "$wd/hooks/dummy.sh"
}

# A symlink counts: Claude Code loads a CLAUDE.md link exactly as it loads the file.
mutate_competing_instructions() {
  local wd="$1"
  mkdir -p "$wd/skills"
  ln -s ../README.md "$wd/skills/CLAUDE.md"
}

mutate_shell_syntax() {
  local wd="$1"
  mkdir -p "$wd/scripts"
  printf '#!/usr/bin/env bash\nif [ true; then\n' > "$wd/scripts/__broken.sh"
}

# A script whose skill list falls behind skills/ installs or removes the wrong set.
mutate_skill_list_drift() {
  local wd="$1"
  mkdir -p "$wd/scripts"
  printf '#!/usr/bin/env bash\nSKILLS=(testing)\n' > "$wd/scripts/install.sh"
}

mutate_instruction_missing() {
  local wd="$1"
  [[ -f "$wd/instructions/examples/nested-agents.md" ]] || return 1
  rm -f "$wd/instructions/examples/nested-agents.md"
}

# A documented codex exec that leaves stdin open hangs a lane started by an agent harness. A prompt
# argument or a `-` does not close it; only a redirect, heredoc or pipe does.
mutate_codex_stdin() {
  local wd="$1" sd
  sd="$(pick_skill "$wd" 1)"
  [[ -n "$sd" ]] || return 1
  printf '\nRun `codex exec -m gpt-6.2-sol "review this" > lane.log 2>&1` in the background.\n' >> "$wd/skills/$sd/SKILL.md"
}

# A file named like a real instruction file would be loaded as scoped policy by a harness working
# under instructions/.
mutate_instruction_not_inert() {
  local wd="$1"
  [[ -d "$wd/instructions" ]] || return 1
  printf '# not inert any more\n' > "$wd/instructions/AGENTS.md"
}

# Each mutation works on its own copy, so they run side by side: up to half the cores, at most 6.
JOBS_MAX=$(( $(nproc 2>/dev/null || echo 2) / 2 ))
[[ $JOBS_MAX -ge 1 ]] || JOBS_MAX=1
[[ $JOBS_MAX -le 6 ]] || JOBS_MAX=6
CASES=()
start_check_fails() {
  while [[ "$(jobs -rp | wc -l)" -ge $JOBS_MAX ]]; do wait -n || true; done
  CASES+=("$1")
  # The counts a background shell keeps are its own, so its printed line is what gets counted.
  assert_check_fails "$@" > "$SANDBOX_ROOT/$1.result" 2>&1 &
}
collect_checks() {
  local name line
  wait
  for name in "${CASES[@]}"; do
    line="$(cat "$SANDBOX_ROOT/$name.result")"
    printf '%s\n' "$line"
    case "$line" in
      "PASS  $name") PASS_COUNT=$((PASS_COUNT + 1)) ;;
      "SKIP  $name "*) SKIP_COUNT=$((SKIP_COUNT + 1)) ;;
      *) FAIL_COUNT=$((FAIL_COUNT + 1)) ;;
    esac
  done
}

assert_check_fails() {
  local name="$1" check_id="$2" mutate_fn="$3"
  local wd
  wd="$(fresh_copy)"
  if ! "$mutate_fn" "$wd"; then
    report SKIP "$name" "no usable target in the source content"
    return
  fi
  run_validate "$wd"
  if [[ $LAST_EXIT -eq 0 ]]; then
    report FAIL "$name" "expected a non-zero exit, got 0"
    return
  fi
  if [[ "$LAST_OUT" != *"$check_id"* ]]; then
    report FAIL "$name" "expected check id '$check_id' in output, got: $LAST_OUT"
    return
  fi
  report PASS "$name"
}

echo "=== validator-guard: baseline ==="
wd="$(fresh_copy)"
run_validate "$wd"
if [[ $LAST_EXIT -eq 0 ]]; then
  report PASS "unmutated-sandbox-passes"
else
  report FAIL "unmutated-sandbox-passes" "the unmutated sandbox must pass, or every mutation below proves nothing: $LAST_OUT"
fi

echo "=== validator-guard: per-check mutations ==="
start_check_fails "skills-structure"       "skills-structure"       mutate_skills_structure
start_check_fails "skill-symlink"          "skills-structure"       mutate_skill_symlink
start_check_fails "frontmatter-parse"      "frontmatter-parse"      mutate_frontmatter_parse
start_check_fails "frontmatter-required"   "frontmatter-required"   mutate_frontmatter_required
start_check_fails "frontmatter-unknown-key" "frontmatter-unknown-key" mutate_frontmatter_unknown_key
start_check_fails "frontmatter-claude-only-key" "frontmatter-unknown-key" mutate_frontmatter_claude_only_key
start_check_fails "name-format"            "name-format"            mutate_name_format
start_check_fails "name-dir-mismatch"      "name-dir-mismatch"      mutate_name_dir_mismatch
start_check_fails "duplicate-name"         "duplicate-name"         mutate_duplicate_name
start_check_fails "native-name-collision"  "native-name-collision"  mutate_native_name_collision
start_check_fails "native-alias-collision" "native-name-collision"  mutate_native_alias_collision
start_check_fails "description-length"     "description-length"    mutate_description_length
start_check_fails "compatibility-length"   "compatibility-length"  mutate_compatibility_length
start_check_fails "body-length"            "body-length"            mutate_body_length
start_check_fails "broken-link"            "broken-link"            mutate_broken_link
start_check_fails "unreferenced-file"      "unreferenced-file"      mutate_unreferenced_file
start_check_fails "reference-contents"     "reference-contents"     mutate_reference_contents
start_check_fails "description-yaml"       "description-yaml"       mutate_description_yaml
start_check_fails "eval-description-yaml"  "eval-frontmatter"       mutate_eval_description_yaml
start_check_fails "reference-depth"        "reference-depth"        mutate_reference_depth
start_check_fails "eval-case-missing"      "eval-case-missing"      mutate_eval_case_missing
start_check_fails "eval-frontmatter"       "eval-frontmatter"       mutate_eval_frontmatter
start_check_fails "eval-grader-description" "eval-grader-description" mutate_eval_grader_description
start_check_fails "version-mismatch"       "version-mismatch"       mutate_version_mismatch
start_check_fails "session-hook-dir"       "forbidden-artifact"     mutate_session_hook_dir
start_check_fails "competing-instructions" "forbidden-artifact"     mutate_competing_instructions
start_check_fails "shell-syntax"           "shell-syntax"           mutate_shell_syntax
start_check_fails "skill-list-drift"       "skill-list-drift"       mutate_skill_list_drift
start_check_fails "codex-stdin"            "codex-stdin"            mutate_codex_stdin
start_check_fails "instruction-missing"    "instruction-missing"    mutate_instruction_missing
start_check_fails "instruction-not-inert"  "instruction-not-inert"  mutate_instruction_not_inert
start_check_fails "unquoted-hook"          "hook-command"           mutate_unquoted_hook
start_check_fails "unquoted-hook-advanced" "hook-command"           mutate_unquoted_hook_advanced
collect_checks

# The check must not cry wolf: a redirect, a heredoc, a pipe, a help call and a bare mention all pass.
wd="$(fresh_copy)"
sd="$(pick_skill "$wd" 1)"
printf '%s\n' \
  'Run `codex exec -m gpt-6.2-sol - < brief.md > lane.log 2>&1` and `codex exec "x" < /dev/null`.' \
  'Or `cat brief.md | codex exec -`, or `codex exec --help`; make `codex exec` itself the command.' \
  '' '```bash' 'codex exec -m gpt-6.2-sol \' '  -o final.md "x" < /dev/null > lane.log 2>&1' '```' >> "$wd/skills/$sd/SKILL.md"
run_validate "$wd"
if [[ $LAST_EXIT -eq 0 ]]; then
  report PASS "codex-stdin-closed-passes"
else
  report FAIL "codex-stdin-closed-passes" "closed-stdin examples must validate: $LAST_OUT"
fi

# Packages that a page's tools installed are not the repository's own files.
wd="$(fresh_copy)"
mkdir -p "$wd/cli/sweatshop/web/node_modules/some-package"
touch "$wd/cli/sweatshop/web/node_modules/some-package/CLAUDE.md"
run_validate "$wd"
if [[ $LAST_EXIT -eq 0 ]]; then
  report PASS "installed-packages-pass"
else
  report FAIL "installed-packages-pass" "a dependency's own files must not count: $LAST_OUT"
fi

# The commit project-setup fetches, against the submodule's.
wd="$(fresh_copy)"
named="$(sed -nE 's/.*checkout ([0-9a-f]{40})$/\1/p' "$wd/skills/project-setup/SKILL.md")"
git -C "$wd" init -q
git -C "$wd" update-index --add --cacheinfo "160000,$named,lint"
run_validate "$wd"
if [[ $LAST_EXIT -eq 0 ]]; then
  report PASS "lint-commit-match-passes"
else
  report FAIL "lint-commit-match-passes" "$LAST_OUT"
fi
git -C "$wd" update-index --cacheinfo "160000,1111111111111111111111111111111111111111,lint"
run_validate "$wd"
if [[ $LAST_EXIT -ne 0 && "$LAST_OUT" == *"FAIL lint-commit"* ]]; then
  report PASS "lint-commit-mismatch-fails"
else
  report FAIL "lint-commit-mismatch-fails" "$LAST_OUT"
fi

echo "=== validator-guard: the suite runner ==="
# A copy of run-all.sh whose only suite is a probe.
runner="$SANDBOX_ROOT/runner"
mkdir -p "$runner/tests" "$runner/.claude/worktrees/other" "$SANDBOX_ROOT/tmp-real"
ln -s "$SANDBOX_ROOT/tmp-real" "$SANDBOX_ROOT/tmp-link"
sed -e '/^run_suite /d' -e '0,/^wait$/s||run_suite "probe" bash "$REPO_ROOT/tests/probe.sh"\n&|' \
  "$REPO_ROOT/tests/run-all.sh" > "$runner/tests/run-all.sh"
echo 'x = 1' > "$runner/tests/probed.py"

# Runs the copy with $1 as the probe's body, under a symlinked TMPDIR.
run_runner() {
  printf '%s\n' "$1" > "$runner/tests/probe.sh"
  if LAST_OUT="$(env -u PYTHONDONTWRITEBYTECODE TMPDIR="$SANDBOX_ROOT/tmp-link" SUITE_JOBS=1 bash "$runner/tests/run-all.sh" 2>&1)"; then
    LAST_EXIT=0
  else
    LAST_EXIT=$?
  fi
}
runner_case() {
  local name=$1 want=$2 body=$3
  run_runner "$body"
  if [[ $LAST_EXIT -eq $want ]]; then report PASS "$name"; else report FAIL "$name" "want exit $want, got $LAST_EXIT: $LAST_OUT"; fi
}
runner_case "runner-resolves-tmpdir" 0 '[ "$TMPDIR" = "$(cd "$TMPDIR" && pwd -P)" ]'
runner_case "runner-stops-bytecode" 0 'cd "$(dirname "$0")" && python3 -c "import probed"'
runner_case "runner-ignores-other-worktrees" 0 'touch "$(dirname "$0")/../.claude/worktrees/other/file"'
runner_case "runner-fails-on-a-new-file" 1 'touch "$(dirname "$0")/left-behind"'
if [[ "$LAST_OUT" == *"new files"*"tests/left-behind"*"Total: 1 suites passed, 0 suites failed" ]]; then
  report PASS "runner-names-the-new-file-before-its-total"
else
  report FAIL "runner-names-the-new-file-before-its-total" "$LAST_OUT"
fi

printf '\nGuard summary: %d passed, %d failed, %d skipped\n' "$PASS_COUNT" "$FAIL_COUNT" "$SKIP_COUNT"
if [[ $FAIL_COUNT -eq 0 ]]; then
  exit 0
fi
exit 1
