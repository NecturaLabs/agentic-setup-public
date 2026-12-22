#!/usr/bin/env bash
# Asserts what the project-setup CI references promise: the PR evidence gate passes its own test; its
# workflow pins actions by commit, hands the untrusted title and body to the script as environment data
# only, and takes the default branch from the event; the pinned tool-install functions use a cached
# download only while its hash matches, keep nothing that fails its hash, and install Python packages
# with --require-hashes; and none of the references names the project they came from.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}
REFS=$REPO_ROOT/skills/project-setup/references

PASS=0
FAIL=0
SANDBOX=$(mktemp -d "${TMPDIR:-/tmp}/project-setup-ci.XXXXXX")
trap 'rm -rf -- "$SANDBOX"' EXIT

ok() {
  PASS=$((PASS + 1))
  printf 'PASS  %s\n' "$1"
}
bad() {
  FAIL=$((FAIL + 1))
  printf 'FAIL  %s -- %s\n' "$1" "$2"
}
check() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected '$2', got '$3'"; fi; }
has() { if grep -qF -- "$3" "$2" 2>/dev/null; then ok "$1"; else bad "$1" "'$3' not in $2"; fi; }

# --- the PR evidence gate ----------------------------------------------------------------------

OUT=$(bash "$REFS/pr-evidence-test.sh" 2>&1)
check "the PR evidence gate passes its own test" "0:pr-evidence: all passed" "$?:$OUT"

yml=$REFS/pr-evidence.yml
check "every action is pinned to a 40-character commit" "0" "$(grep -E '^\s*-?\s*uses:' "$yml" | grep -vcE '@[0-9a-f]{40}( |$)')"
check "the title and body reach the gate only as environment data" "0" \
  "$(grep -E 'github\.event\.pull_request\.(title|body)' "$yml" | grep -vcE '^\s*PR_(TITLE|BODY): \$\{\{')"
# shellcheck disable=SC2016 # the workflow's expression, matched as text
has "the default branch comes from the event" "$yml" 'PR_DEFAULT_BRANCH: ${{ github.event.repository.default_branch }}'
check "no branch name is hard-coded" "0" "$(grep -cE '^\s*branches:|\b(dev|beta)\b' "$yml")"
check "the job never reaches a self-hosted runner" "0" "$(grep -c 'self-hosted' "$yml")"
has "the job runs on a hosted runner" "$yml" "runs-on: ubuntu-latest"
check "the workflow's permissions are read-only" "1" "$(grep -c '^  contents: read$' "$yml")"
if python3 -c 'import yaml' 2>/dev/null; then
  check "the workflow is valid YAML" "0" "$(python3 -c 'import sys, yaml; yaml.safe_load(open(sys.argv[1]))' "$yml" >/dev/null 2>&1 && echo 0 || echo 1)"
else
  printf 'NOTE  PyYAML not installed; the workflow was not parsed\n'
fi

# --- the pinned tool install -------------------------------------------------------------------

t=$SANDBOX/tools
mkdir -p "$t/src"
printf 'tool v1\n' >"$t/src/tool.tar"
good=$(sha256sum "$t/src/tool.tar" | cut -d' ' -f1)
wrong=$(printf '%064d' 0)
# in_install <script>: runs the script with the functions sourced and a cache of its own.
in_install() { (CI_TOOL_CACHE=$t/cache bash -c ". '$REFS/ci-tool-install.sh'; $1" 2>&1); }

in_install "ci_fetch file://$t/src/tool.tar $good tool.tar" >/dev/null
check "a download with the right hash is kept" "tool v1" "$(cat "$t/cache/tool.tar" 2>/dev/null)"
in_install "ci_fetch file://$t/missing.tar $good tool.tar" >/dev/null
check "a cached file with the right hash needs no network" "0" "$?"
printf 'tampered\n' >"$t/cache/tool.tar"
in_install "ci_fetch file://$t/src/tool.tar $good tool.tar" >/dev/null
check "a cached file with the wrong hash is fetched again" "tool v1" "$(cat "$t/cache/tool.tar")"
in_install "ci_fetch file://$t/src/tool.tar $wrong other.tar" >/dev/null
check "a download with the wrong hash fails" "1" "$?"
check "a failed download leaves nothing behind" "tool.tar" "$(find "$t/cache" -maxdepth 1 -type f -printf '%f ' | sed 's/ $//')"

# ci_pip_install with a stand-in python3 that makes a venv whose pip records its arguments.
mkdir -p "$t/fakebin"
cat >"$t/fakebin/python3" <<STUB
#!/bin/sh
mkdir -p "\$3/bin"
printf '#!/bin/sh\nprintf "%%s\\\\n" "\$@" > "$t/pip.args"\n' > "\$3/bin/pip"
chmod +x "\$3/bin/pip"
STUB
chmod +x "$t/fakebin/python3"
printf 'tool==1.0 --hash=sha256:%s\n' "$good" >"$t/requirements.txt"
(PATH=$t/fakebin:$PATH in_install "ci_pip_install '$t/venv' '$t/requirements.txt'") >/dev/null
args=$(tr '\n' ' ' <"$t/pip.args" 2>/dev/null)
for want in install --require-hashes "--only-binary :all:" "-r $t/requirements.txt"; do
  case $args in *"$want"*) ok "pip is run with $want" ;; *) bad "pip is run with $want" "got: $args" ;; esac
done

# --- the references name no project ------------------------------------------------------------

check "the CI references name no machine path or product" "0" \
  "$(grep -liE 'necturalabs|/data/|/home/[a-z]|wsl' "$REFS"/pr-evidence* "$REFS"/ci-tool-install.sh | wc -l | tr -d ' ')"

printf '\nProject-setup CI summary: %d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
