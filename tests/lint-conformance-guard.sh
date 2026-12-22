#!/usr/bin/env bash
# Asserts that every file the lint bundles ship passes the checks the bundles ship, when all of them are
# installed into one project. "Shipped" is what lint.py writes: the managed files, the seeds, the check
# scripts and the `@`-sourced scripts (skills/project-docs/scripts/docs_index.py). The sandbox is a git
# repository that holds only those files plus the few it needs of its own (a package.json naming the
# ESLint config's imports and a TypeScript entry file, both written to conform, so nothing but a shipped
# file can fail). The checks are the real ones: `.lint/check.sh` runs shellcheck, shfmt, editorconfig-checker, ruff, ty, Biome and
# tsc exactly as a project would. The Rust, ESLint, Unreal tidy and Unity dotnet steps need a Cargo
# project, installed packages, an engine or a C# project; tests/lint-install-guard.sh,
# lint-cargo-lints-guard.py, lint-typescript-guard.sh and lint-unreal-unity-guard.sh cover those.
#
# A step whose tool is missing prints NOT RUN and is never counted as a pass. Tools are found on PATH, in
# the LINT_<NAME> variables (LINT_RUFF, LINT_BIOME, LINT_TSC, LINT_TY, ...). CI=true is cleared for the sandbox so a missing tool is
# reported, not failed, as the runner would under CI.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}
BASE=${TMPDIR:-${RUNNER_TEMP:-/tmp}}
mkdir -p "${BASE}"
SANDBOX=$(mktemp -d "${BASE}/lint-conformance.XXXXXX")
trap 'rm -rf -- "$SANDBOX"' EXIT

PASS=0
FAIL=0
NOTRUN=0
ok() {
  PASS=$((PASS + 1))
  printf 'PASS  %s\n' "$1"
}
bad() {
  FAIL=$((FAIL + 1))
  printf 'FAIL  %s -- %s\n' "$1" "$2"
}
notrun() {
  NOTRUN=$((NOTRUN + 1))
  printf 'NOT RUN  %s\n' "$1"
}
check() { if [[ $2 == "$3" ]]; then ok "$1"; else bad "$1" "expected '$2', got '$3'"; fi; }

S=${SANDBOX}/project
mkdir -p "${S}"
git -C "${S}" init -q
check "every bundle installs into one project" "0" \
  "$(
    python3 -I "${REPO_ROOT}/lint/lint.py" install common rust python typescript eslint unreal unity --target "${S}" --name "Demo App" >"${SANDBOX}/install.log" 2>&1
    echo $?
  )"

# The project's own files: what the shipped configs need to find, written to conform.
mkdir -p "${S}/src"
printf 'export {};\n' >"${S}/src/index.ts"
printf '{\n  "name": "sandbox",\n  "private": true,\n  "devDependencies": {\n    "@eslint/js": "10.0.1",\n    "eslint": "10.15.0",\n    "typescript-eslint": "8.73.0"\n  }\n}\n' >"${S}/package.json"
git -C "${S}" add -A >/dev/null

# The runner reads its record: keep the bundles whose steps need nothing but files (Rust needs a Cargo
# project).
printf '# agentic-setup-public lint record (sandbox: Rust left out, it needs a Cargo project)\nversion\t0\nname\tDemo App\nbundle\tcommon\nbundle\tpython\nbundle\ttypescript\nbundle\teslint\nbundle\tunreal\nbundle\tunity\n' >"${S}/.lint/bundles"

run_checks() {
  (cd "${S}" && env -u CI AGENTIC_SETUP=/nonexistent bash .lint/check.sh 2>&1 | sed 's/\x1b\[[0-9;]*m//g') >"${SANDBOX}/check.log"
  sed -n '/^=== lint summary/,$p' "${SANDBOX}/check.log"
}

summary=$(run_checks)
for label in "common: shellcheck" "common: shfmt" "common: editorconfig" "python: ruff check" "python: ruff format" \
  "python: ty" "typescript: biome" "typescript: tsc" "eslint: eslint" "unreal: format, includes, names" \
  "unity: dotnet format"; do
  line=$(printf '%s\n' "${summary}" | grep -F -- " ${label}" | head -n 1)
  case ${line} in
    PASS*) ok "${label} passes over the shipped files" ;;
    "NOT RUN"*) line=${line#*(} && notrun "${label} (${line%)})" ;;
    FAIL*) bad "${label}" "the shipped files fail it; see below" ;;
    *) bad "${label}" "the runner printed no result for it" ;;
  esac
done
if grep -q '^FAIL' <<<"${summary}"; then
  sed -n '/^--- /,$p' "${SANDBOX}/check.log" | grep -v '^$' | head -n 80
fi

# The guard must be able to fail: a tracked file that breaks a tool is reported by that tool. Each control
# appends a defect to a shipped file, runs the checks and puts the file back.
control() { # <file> <text to append> <step label>
  local file=$1 text=$2 label=$3 line
  cp -- "${S}/${file}" "${SANDBOX}/control.orig"
  printf '%s' "${text}" >>"${S}/${file}"
  git -C "${S}" add -A >/dev/null
  line=$(run_checks | grep -F -- " ${label}" | head -n 1)
  case ${line} in
    FAIL*) ok "a defect in ${file} fails ${label}" ;;
    "NOT RUN"*) notrun "control: ${label}" ;;
    *) bad "control: ${label}" "expected FAIL, got: ${line}" ;;
  esac
  cp -- "${SANDBOX}/control.orig" "${S}/${file}"
  git -C "${S}" add -A >/dev/null
}
control .lint/lib.sh $'\nlint_defect() { echo $1; }\n' "common: shellcheck"
control .lint/lib.sh $'\nif true;then echo 1;fi\n' "common: shfmt"
control .lint/lib.sh $'# trailing space \n' "common: editorconfig"
control .lint/ci_runner_guard.py $'import os\n' "python: ruff check"
control .lint/ci_runner_guard.py $'x = {  "a":1 }\n' "python: ruff format"
control .lint/eslint.config.js $'var x = 1\n' "typescript: biome"
control src/index.ts $'export const x: number = "a";\n' "typescript: tsc"

printf '\nLint-conformance summary: %d passed, %d failed, %d not run\n' "${PASS}" "${FAIL}" "${NOTRUN}"
[[ ${FAIL} -eq 0 ]]
