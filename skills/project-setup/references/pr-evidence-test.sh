#!/usr/bin/env bash
# Tests pr-evidence.sh, the PR evidence gate: a full title and body pass, and each missing piece fails.
set -uo pipefail
gate=$(cd "$(dirname "$0")" && pwd)/pr-evidence.sh
failed=0

good_title='fix(audio): route the hit cues through the Effects bus'
good_body='## Summary
The hit cues played on the Master bus only, so the Effects slider did nothing; they now route through it.

## Issue
Refs #123

## Review focus
The routing table in the audio mixer; the test changes are mechanical.

## Verification
- Build: Release build succeeded, 0 warnings
- Tests: audio suite 14 of 14 passed

## Not verified
Listening on Windows.
'

# run_gate [VAR=value ...]: the gate's output and exit status, with the good title and body, a PR into dev
# and main as the default branch, unless a variable says otherwise.
run_gate() {
  env PR_TITLE="$good_title" PR_BODY="$good_body" PR_BASE=dev PR_DEFAULT_BRANCH=main "$@" bash "$gate" 2>&1
}
# expect <name> <want exit> <want text in output, or empty> [VAR=value ...]
expect() {
  local name=$1 want=$2 text=$3 got out
  shift 3
  out=$(run_gate "$@")
  got=$?
  if [ "$got" != "$want" ] || { [ -n "$text" ] && ! grep -qF -- "$text" <<<"$out"; }; then
    echo "FAIL $name: exit $got (want $want), output: $out" >&2
    failed=1
  fi
}
# expect_without <name> <text that must not be in the output> [VAR=value ...]
expect_without() {
  local name=$1 text=$2 out
  shift 2
  out=$(run_gate "$@")
  if grep -qF -- "$text" <<<"$out"; then
    echo "FAIL $name: '$text' in the output: $out" >&2
    failed=1
  fi
}
# The good body with the named section's content removed.
without() { awk -v h="## $1" '/^## /{skip = ($0 == h); print; next} !skip' <<<"$good_body"; }

expect full 0 ''
expect no_summary 1 "'## Summary'" PR_BODY="$(without Summary)"
expect no_issue 1 "'## Issue'" PR_BODY="$(without Issue)"
expect issue_url 0 '' PR_BODY="${good_body/Refs \#123/Refs https://github.com/o/r/issues/7}"
expect issue_none_reason 0 '' PR_BODY="${good_body/Refs \#123/None: merge main into dev so it fast-forwards}"
expect issue_none_bare 1 "'## Issue'" PR_BODY="${good_body/Refs \#123/None}"
expect no_review_focus 1 "'## Review focus'" PR_BODY="$(without 'Review focus')"
expect no_verification 1 "'## Verification'" PR_BODY="$(without Verification)"
expect no_not_verified 1 "'## Not verified'" PR_BODY="$(without 'Not verified')"
# Only empty template prompts under Verification: the prompts' own words are not evidence.
expect empty_prompts 1 "'## Verification'" \
  PR_BODY="$(without Verification | sed 's/^## Verification$/## Verification\n- Build: \n- Tests: \n- Lint: /')"
# Template prompts are HTML comments, even across lines, and never count as content.
expect comment_only 1 "'## Summary'" \
  PR_BODY="$(without Summary | sed 's/^## Summary$/## Summary\n<!-- what changed\nand why, long enough to pass -->/')"
expect unclosed_comment 1 "'## Summary'" \
  PR_BODY="$(without Summary | sed 's/^## Summary$/## Summary\n<!-- hidden text long enough to pass the length check/')"
# shellcheck disable=SC2001 # a per-line substitution on a multi-line value
expect crlf 0 '' PR_BODY="$(sed 's/$/\r/' <<<"$good_body")"
expect heading_case 0 '' PR_BODY="${good_body/\#\# Review focus/\#\# REVIEW FOCUS}"
expect heading_exact 1 "'## Summary'" PR_BODY="${good_body/\#\# Summary/\#\# Summary of x}"
# A heading inside a code fence is content, not a section boundary.
expect fenced_heading 0 '' PR_BODY="${good_body/0 warnings/0 warnings
\`\`\`
\#\# Build summary
\`\`\`}"
expect issue_placeholder 1 "'## Issue'" PR_BODY="${good_body/Refs \#123/Refs #N}"
expect issue_cross_repo 0 '' PR_BODY="${good_body/Refs \#123/Refs some-org/other#5}"

# Closing keywords warn only on a PR that does not target the default branch.
expect closes_into_other 0 '::warning::A closing keyword' PR_BODY="${good_body/Refs \#123/Closes #123}"
expect closes_colon_in_summary 0 '::warning::A closing keyword' \
  PR_BODY="${good_body/so the Effects/(fixes: #9) so the Effects}"
expect_without closes_into_default '::warning::A closing keyword' PR_BASE=main PR_BODY="${good_body/Refs \#123/Closes #123}"
expect_without closes_default_unknown '::warning::A closing keyword' PR_DEFAULT_BRANCH= PR_BODY="${good_body/Refs \#123/Closes #123}"
expect_without refs_into_other '::warning::A closing keyword'
expect default_is_not_main 0 '::warning::A closing keyword' PR_BASE=main PR_DEFAULT_BRANCH=trunk \
  PR_BODY="${good_body/Refs \#123/Closes #123}"

# Scratch paths in the Verification section warn; a URL with the same words, and the same words
# outside Verification, do not.
expect scratch_path 0 '::warning::The Verification section points at a scratch location' \
  PR_BODY="${good_body/0 warnings/0 warnings, log in /tmp/build/out.log}"
expect scratch_var 0 '::warning::The Verification section points at a scratch location' \
  PR_BODY="${good_body/0 warnings/0 warnings, log in \$TMPDIR/out.log}"
expect scratch_extra 0 '::warning::The Verification section points at a scratch location' \
  PR_SCRATCH_RE='/work/scratch/' PR_BODY="${good_body/0 warnings/0 warnings, log in /work/scratch/out.log}"
expect_without scratch_url 'scratch location' PR_BODY="${good_body/0 warnings/0 warnings, see https://example.com/tmp/report}"
expect_without scratch_elsewhere 'scratch location' PR_BODY="${good_body/Listening on Windows./Log in /tmp/out.log}"

# The title: Conventional Commits, lower case, at most 72 characters (counted as characters).
expect bad_type 1 'Conventional Commits' PR_TITLE='Fix the audio routing'
expect no_space 1 'Conventional Commits' PR_TITLE='fix:route the hit cues'
expect upper_type 1 'lower case' PR_TITLE='Fix: the audio routing'
expect breaking 0 '' PR_TITLE='feat(save)!: new save format'
expect long_title 1 'keep it to 72' PR_TITLE="fix: $(printf 'x%.0s' {1..68})"
expect title_72 0 '' PR_TITLE="fix: $(printf 'x%.0s' {1..67})"
expect multibyte_title 0 '' LC_ALL=C PR_TITLE="fix: $(printf '\xc3\xa9%.0s' {1..67})"

# Untrusted input stays data: shell syntax in the title or body is never run.
probe=$(mktemp -d "${TMPDIR:-/tmp}/pr-evidence-test.XXXXXX")
trap 'rm -rf "$probe"' EXIT
expect injection_title 1 '' PR_TITLE="fix: \$(touch $probe/title)\`touch $probe/tick\`"
expect injection_body 0 '' PR_BODY="${good_body/Refs \#123/Refs #123 \$(touch $probe/body) \`touch $probe/btick\`}"
[ -z "$(ls -A "$probe")" ] || {
  echo "FAIL injection: the gate ran input as shell: $(ls "$probe")" >&2
  failed=1
}
[ "$failed" -eq 0 ] && echo "pr-evidence: all passed"
exit "$failed"
