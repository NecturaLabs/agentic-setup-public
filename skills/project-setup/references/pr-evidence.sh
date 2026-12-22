#!/usr/bin/env bash
# The PR evidence gate: checks a pull request's title and body against the user's pull request
# convention (references/pull_request_template.md of the project-setup skill): a Conventional Commits
# title of at most 72 characters and the five sections Summary, Issue, Review focus, Verification and
# Not verified, each actually filled in. It checks that the sections are filled in, not that their claims
# are true; a reviewer and the local runs still carry that.
#
# Input comes from the environment, never from arguments or eval, so the untrusted title and body stay
# data: PR_TITLE, PR_BODY, PR_BASE (the target branch) and PR_DEFAULT_BRANCH (the repository's default
# branch; without it the closing-keyword warning is skipped). PR_SCRATCH_RE is an optional extra extended
# regular expression for scratch locations the Verification section must not point at.
# Needs bash, perl, awk and grep. Prints GitHub annotations (::error::, ::warning::) and exits 1 on the
# first failure. Tested by pr-evidence-test.sh.
set -uo pipefail
# Characters, not bytes, in the title's length, whatever locale the runner service starts with.
export LC_ALL=C.UTF-8

title=${PR_TITLE-}
base=${PR_BASE-}
default_branch=${PR_DEFAULT_BRANCH-}
# Comments are the template's prompts, across lines; they are not evidence. An unclosed one hides the
# rest of the body on GitHub, so it is cut to the end. GitHub sends the body with CRLF line ends.
body=$(printf '%s' "${PR_BODY-}" | perl -0pe 's/\r\n/\n/g; s/<!--.*?-->//gs; s/<!--.*//s')

fail() {
  echo "::error::$*"
  exit 1
}
warn() { echo "::warning::$1"; }
# Lines under the '## <heading>' line (case-insensitive, exact), up to the next '## ' heading outside a
# code fence.
section() {
  printf '%s\n' "$body" | awk -v h="## $(tr '[:upper:]' '[:lower:]' <<<"$1")" '
    /^[[:space:]]*(```|~~~)/ { fence = !fence }
    !fence && /^## / { line = tolower($0); sub(/[[:space:]]+$/, "", line); on = (line == h); next }
    on { print }' | grep -v '^[[:space:]]*$' || true
}
# Characters of real content: template prompts left empty ("- Build: ") count as nothing.
filled() {
  printf '%s\n' "$1" | grep -Ev '^[[:space:]]*[-*][[:space:]]*[^:]*:[[:space:]]*$' | tr -d '[:space:]' | wc -c
}

# Conventional Commits 1.0.0 with the Angular/commitlint types, lower case:
# type(optional scope)!: description, at most 72 characters so it reads whole in lists.
max_title=72
types='feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert'
[[ $title =~ ^($types)(\([a-z0-9._/,-]+\))?!?:\ [^[:space:]] ]] \
  || fail "The title must read 'type(scope): summary' in lower case (Conventional Commits;" \
    "type one of ${types//|/, }), got: $title"
[ "${#title}" -le "$max_title" ] || fail "The title is ${#title} characters; keep it to $max_title."

summary=$(section "Summary")
[ "$(filled "$summary")" -ge 20 ] || fail "The body needs a '## Summary' section: what changed and why, in a few lines."

issue=$(section "Issue")
if ! grep -Eq '(^|[^[:alnum:]]|[[:alnum:]_.-]+/[[:alnum:]_.-]+)#[0-9]+|/issues/[0-9]+' <<<"$issue"; then
  # No tracked issue is allowed only with its reason, e.g. "None: merge main into dev so main fast-forwards".
  reason=$(grep -Ei '^[[:space:]]*[-*]?[[:space:]]*none[[:space:]]*:' <<<"$issue" | head -n 1)
  [ "$(filled "${reason#*:}")" -ge 10 ] \
    || fail "The body needs a '## Issue' section naming the tracked issue (Refs #N), or 'None: <why>'."
fi
# Closing keywords close issues only on PRs into the default branch; into any other they only mislead.
closing='\b(close[sd]?|fix(e[sd])?|resolve[sd]?):?[[:space:]]+[[:alnum:]_./-]*#[0-9]+'
if [ -n "$default_branch" ] && [ "$base" != "$default_branch" ] && grep -Eiq "$closing" <<<"$body"; then
  warn "A closing keyword does not close an issue on a PR into $base: write 'Refs #N' and close it by hand once merged."
fi

[ "$(filled "$(section "Review focus")")" -ge 10 ] \
  || fail "The body needs a '## Review focus' section: where a reviewer should look hardest, and what is safe to skim."

verification=$(section "Verification")
[ "$(filled "$verification")" -ge 20 ] \
  || fail "The body needs a '## Verification' section saying what ran and what it showed" \
    "(.github/pull_request_template.md)."
[ "$(filled "$(section "Not verified")")" -ge 3 ] \
  || fail "The body needs a '## Not verified' section: what was not run or seen" \
    "(write 'nothing' if everything applicable ran)."
# A scratch folder does not last. The character before the path rules out a URL such as https://host/tmp/x.
# shellcheck disable=SC2016 # a regular expression: $TMPDIR is matched as text, not expanded
scratch='(^|[^[:alnum:]_./-])(/tmp|/var/tmp|/dev/shm)/|\$TMPDIR|\$RUNNER_TEMP|AppData.Local.Temp'
if grep -Eq "$scratch${PR_SCRATCH_RE:+|$PR_SCRATCH_RE}" <<<"$verification"; then
  warn "The Verification section points at a scratch location: scratch does not last, so paste the evidence into the body."
fi
exit 0
