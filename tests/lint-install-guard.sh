#!/usr/bin/env bash
# Asserts what lint/lint.py, lint/install.sh and the common bundle's runner promise. Every bundle in
# lint/*/MANIFEST installs, fills its placeholders, names no source project and stays in step with
# `check`; a copy of lint.py over small made-up bundles covers managed and seed files, sync, the
# record, the composed .editorconfig, --force backups, package seeds with {{LINT}}, @ sources, status
# and the legacy three-column MANIFEST; and the runner's exit codes are checked with fake check.d scripts.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}
INSTALL=$REPO_ROOT/lint/install.sh
LINT=$REPO_ROOT/lint/lint.py

PASS=0
FAIL=0
SANDBOX=$(mktemp -d "${TMPDIR:-/tmp}/agentskills lint-install.XXXXXX")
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
# has <name> <file> <fixed string>: the file contains the string.
has() { if grep -qF -- "$3" "$2" 2>/dev/null; then ok "$1"; else bad "$1" "'$3' not in $2"; fi; }
lacks() { if grep -qF -- "$3" "$2" 2>/dev/null; then bad "$1" "'$3' found in $2"; else ok "$1"; fi; }
# run <command...>: output in $OUT, status in $RC.
run() {
  OUT=$("$@" 2>&1)
  RC=$?
}
count() { grep -c -- "$2" "$1" 2>/dev/null || true; }

# --- every real bundle, generically ------------------------------------------------------------

bundles=()
for m in "$REPO_ROOT"/lint/*/MANIFEST; do bundles+=("$(basename "$(dirname "$m")")"); done
check "common bundle exists" "common" "$(printf '%s\n' "${bundles[@]}" | grep -x common || true)"

# dest_of <dest> <kind> <package>: where a manifest line lands in a project named "Demo App".
dest_of() {
  local d=${1//'{{NS}}'/DemoApp}
  d=${d//'{{SLUG}}'/demo-app}
  d=${d//'{{ENV_PREFIX}}'/DEMO_APP}
  if [ "$2" = package-seed ]; then printf '%s/%s' "$3" "$d"; else printf '%s' "$d"; fi
}

for b in "${bundles[@]}"; do
  d=$SANDBOX/real-$b
  mkdir -p "$d"
  run bash "$INSTALL" "$b" --target "$d" --name "Demo App" --package web
  check "$b installs" "0" "$RC"
  missing=0
  while IFS=$'\t' read -r src dest mode kind; do
    [ -n "$src" ] || continue
    case $src in '#'*) continue ;; esac
    kind=${kind:-seed}
    [ "$kind" = fragment ] && dest=.editorconfig
    out=$d/$(dest_of "$dest" "$kind" web)
    [ -f "$out" ] || {
      missing=1
      echo "  missing $out"
    }
    if [ "$mode" = x ] && [ ! -x "$out" ]; then
      missing=1
      echo "  not executable $out"
    fi
  done <"$REPO_ROOT/lint/$b/MANIFEST"
  check "$b installs every manifest file, executables executable" "0" "$missing"
  check "$b leaves no placeholder" "0" "$(grep -rl '{{' "$d" --exclude-dir=.lint-backup | wc -l | tr -d ' ')"
  check "$b names no source project" "0" "$(grep -rliE 'necturalabs|/data/|/home/[a-z]' "$REPO_ROOT/lint/$b" | wc -l | tr -d ' ')"
  # A source project's internals, which leaked in before: its git backend, its renderer file, its UI
  # submodule and the contrast exemption that came with it.
  check "$b carries no source project's internals" "0" "$(grep -rlE 'libgit2|git client|gl\.rs|the updater|LIBRARY_DIR|\{SLUG\}-ui|submodule update --init|contrast\.rs' "$REPO_ROOT/lint/$b" | wc -l | tr -d ' ')"
  run python3 "$LINT" check --target "$d"
  check "$b is in step after install" "0" "$RC"
  run bash "$INSTALL" "$b" --target "$d" --name "Demo App" --package web
  check "$b installs again without a refusal" "0" "$RC"
  run python3 "$LINT" list "$b"
  check "$b lists its files" "0" "$RC"
done

# All bundles into one project: no destination clash, one root=true, and the record names each.
all=$SANDBOX/real-all
mkdir -p "$all"
run bash "$INSTALL" "${bundles[@]}" --target "$all" --name "Demo App" --package web
check "all bundles install into one project" "0" "$RC"
check "the composed .editorconfig has one root = true" "1" "$(count "$all/.editorconfig" '^root = true')"
for b in "${bundles[@]}"; do has "the record names $b" "$all/.lint/bundles" "bundle	$b"; done
run python3 "$LINT" check --target "$all"
check "all bundles together are in step" "0" "$RC"
# What the bundles ship passes the common checks in the project they land in: every shell file, an
# extensionless hook too, with the installed .shellcheckrc at every severity, and shfmt and
# editorconfig-checker as .lint/check.d/common.sh runs them, where those tools are installed.
git -C "$all" init -q && git -C "$all" add -A
common_step() { (cd "$all" && PATH=${LINT_TOOLS_PATH:+$LINT_TOOLS_PATH:}$PATH bash -c '. .lint/lib.sh; . .lint/check.d/common.sh; printf "%s\n" "${LINT_RESULTS[@]}"' 2>/dev/null | grep -E "^(PASS|FAIL|NOT RUN) +$1( |$)"); }
check "every shipped shell file passes shellcheck with the common rc" "PASS     common: shellcheck" "$(common_step 'common: shellcheck')"
for step in shfmt editorconfig; do
  line=$(common_step "common: $step")
  case $line in
    "NOT RUN"*) printf 'NOTE  common: %s not installed; set LINT_TOOLS_PATH to check what the bundles ship\n' "$step" ;;
    *) check "every shipped file passes common: $step" "PASS     common: $step" "$line" ;;
  esac
done

# The common bundle's opt-in CI hygiene checks: a test registry and a self-hosted runner guard.
H=$SANDBOX/hygiene
mkdir -p "$H"
run bash "$INSTALL" common --target "$H" --name "Demo App"
(cd "$H" && git init -q . && git config user.email t@example.invalid && git config user.name t)
# shellcheck disable=SC2016 # the script is for the inner shell to expand
hy_run() { (cd "$H" && env -u CI AGENTIC_SETUP=/nonexistent bash -c '. .lint/lib.sh; . .lint/check.d/common.sh; printf "%s\n" "${LINT_RESULTS[@]}"' 2>&1); }
hy_line() { hy_run | grep -E "^(PASS|FAIL|NOT RUN) +$1( |$)"; }
check "the registry and the runner guard are opt-in: no file is installed for them" "no" "$([ -e "$H/.lint/test-registry" ] || [ -e "$H/.lint/ci-self-hosted" ] && echo yes || echo no)"
check "the runner guard ships as an executable managed file" "yes" "$([ -x "$H/.lint/ci_runner_guard.py" ] && echo yes)"
mkdir -p "$H/tools/sub" "$H/.github/workflows"
for f in tools/a_test.sh tools/b_test.py tools/c_unit.py tools/sub/d_test.sh; do printf 'x\n' >"$H/$f"; done
printf 'x\n' >"$H/tools/helper.sh"
(cd "$H" && git add -A)
check "without a registry file the registry step does not run" "" "$(hy_line 'common: test registry')"
check "without a flag file the runner guard does not run" "" "$(hy_line 'common: ci runner guard')"
printf '# the script tests\n\ntools/a_test.sh   # host\ntools/b_test.py\n' >"$H/.lint/test-registry"
check "an unlisted test fails the registry step" "FAIL     common: test registry" "$(hy_line 'common: test registry')"
has "the failure names each unlisted test" <(hy_run) "tools/c_unit.py is not listed in .lint/test-registry"
has "a test in a sub-folder is found" <(hy_run) "tools/sub/d_test.sh is not listed"
lacks "a listed test is not named" <(hy_run) "tools/a_test.sh is not listed"
lacks "a file that is not a test is not named" <(hy_run) "tools/helper.sh is not listed"
printf 'tools/c_unit.py\ntools/sub/d_test.sh\n' >>"$H/.lint/test-registry"
check "a registry listing every test passes" "PASS     common: test registry" "$(hy_line 'common: test registry')"
printf 'x\n' >"$H/tools/e_test.py"
check "an untracked test is not required until it is added" "PASS     common: test registry" "$(hy_line 'common: test registry')"
(cd "$H" && git add tools/e_test.py)
check "a new tracked test fails the registry step" "FAIL     common: test registry" "$(hy_line 'common: test registry')"
has "the failure names the new test" <(hy_run) "tools/e_test.py is not listed"
(cd "$H" && env -u CI AGENTIC_SETUP=/nonexistent bash .lint/check.sh >/dev/null 2>&1)
check "the runner exits 1 when the registry step fails" "1" "$?"
printf 'tools/e_test.py\n' >>"$H/.lint/test-registry"
check "listing the new test passes the registry step" "PASS     common: test registry" "$(hy_line 'common: test registry')"
: >"$H/.lint/ci-self-hosted"
printf 'jobs:\n  one:\n    runs-on: [self-hosted, linux]\n' >"$H/.github/workflows/ok.yml"
check "a flag file turns the runner guard on, and self-hosted passes" "PASS     common: ci runner guard" "$(hy_line 'common: ci runner guard')"
printf 'jobs:\n  two:\n    runs-on: ubuntu-latest\n' >"$H/.github/workflows/hosted.yml"
check "a hosted job fails the runner guard" "FAIL     common: ci runner guard" "$(hy_line 'common: ci runner guard')"
has "the failure names the file and line" <(hy_run) ".github/workflows/hosted.yml:3: runs-on must require self-hosted"
printf 'jobs:\n  two:\n    runs-on:\n      - self-hosted\n' >"$H/.github/workflows/hosted.yml"
check "a block list with self-hosted passes the runner guard" "PASS     common: ci runner guard" "$(hy_line 'common: ci runner guard')"

# The rust seeds in a project of their own. tools/check.sh stops at a failing self-test rather than
# skipping it, and check-docs.py runs in a project with no docs/backlog.md.
R=$SANDBOX/rust-seeds
cp -R "$SANDBOX/real-rust" "$R"
(cd "$R" && git init -q . && git config user.email t@example.invalid && git config user.name t)
printf '#!/bin/sh\nexit 0\n' >"$R/.lint/check.sh"
printf 'import sys\nif sys.argv[1:] == ["--selftest"]:\n    sys.exit("self-test failed")\nprint("main check ran")\n' >"$R/tools/check-source-headers.py"
run bash "$R/tools/check.sh"
check "tools/check.sh fails on a failing self-test" "1" "$RC"
has "the self-test failure is shown" <(printf '%s' "$OUT") "self-test failed"
lacks "the check behind a failing self-test does not run" <(printf '%s' "$OUT") "main check ran"
mkdir -p "$R/docs/adr"
printf '# Docs\n\n- [ADRs](adr/README.md)\n- [Architecture](architecture.md)\n' >"$R/docs/README.md"
printf '# Decisions\n' >"$R/docs/adr/README.md"
printf '# Architecture\n' >"$R/docs/architecture.md"
(cd "$R/tools" && find . -type f ! -name README.md | sed 's|^\./|- `|; s|$|`|') >"$R/tools/README.md"
run python3 "$R/tools/check-docs.py"
check "check-docs.py passes a project without docs/backlog.md" "0" "$RC"
printf '# Backlog\n\n- a task\n' >"$R/docs/backlog.md"
printf -- '- [Backlog](backlog.md)\n' >>"$R/docs/README.md"
run python3 "$R/tools/check-docs.py"
check "check-docs.py fails a task in docs/backlog.md" "1" "$RC"
has "the backlog failure names the line" <(printf '%s' "$OUT") "docs/backlog.md:3: tasks belong in GitHub Issues"

# The old command line still works.
run bash "$INSTALL" --list
check "install.sh without a bundle is a usage error" "2" "$RC"
run bash "$INSTALL" common --list
check "install.sh --list lists a bundle" "0" "$RC"
has "install.sh --list shows the files" <(printf '%s' "$OUT") ".lint/check.sh"
run bash "$INSTALL" nope --target "$all"
check "an unknown bundle is refused" "2" "$RC"
run bash "$INSTALL" common --target "$SANDBOX/missing"
check "a missing target is refused" "2" "$RC"
run python3 "$LINT"
check "lint.py without a command is a usage error" "2" "$RC"

# --- made-up bundles over a copy of lint.py ----------------------------------------------------

F=$SANDBOX/fake
mkdir -p "$F/lint/alpha" "$F/lint/beta" "$F/lint/legacy" "$F/lint/shared"
cp "$LINT" "$F/lint/lint.py"
cp -R "$REPO_ROOT/lint/common" "$F/lint/common"
printf '1.2.3\n' >"$F/lint/VERSION"
printf 'shared text\n' >"$F/lint/shared/x.txt"
FL=$F/lint/lint.py
t=$'\t'
cat >"$F/lint/alpha/MANIFEST" <<EOM
# a comment line
conf.toml${t}.lint/conf.toml${t}-${t}managed
run.sh${t}.lint/alpha-run.sh${t}x${t}managed
seedfile.txt${t}docs/seed.txt${t}-${t}seed
pkg.json${t}pkg.json${t}-${t}package-seed
@shared/x.txt${t}.lint/shared.txt${t}-${t}managed
ns.txt${t}Source/{{NS}}Tests/{{SLUG}}.txt${t}-${t}managed
editorconfig${t}.editorconfig${t}-${t}fragment
EOM
printf 'ns\n' >"$F/lint/alpha/ns.txt"
# A destination may name the project only through the path-safe placeholders, never {{NAME}}.
mkdir -p "$F/lint/gamma"
printf 'g.txt%s{{NAME}}/g.txt%s-%sseed\n' "$t" "$t" "$t" >"$F/lint/gamma/MANIFEST"
printf 'g\n' >"$F/lint/gamma/g.txt"
printf '# Managed by agentic-setup-public lint/alpha.\nname = "{{NAME}}" # {{SLUG}} {{ENV_PREFIX}} {{NS}}\n' >"$F/lint/alpha/conf.toml"
printf '#!/bin/sh\necho alpha\n' >"$F/lint/alpha/run.sh"
printf 'seed {{NAME}}\n' >"$F/lint/alpha/seedfile.txt"
printf '{"extends": "{{LINT}}/base.json", "name": "{{SLUG}}"}\n' >"$F/lint/alpha/pkg.json"
printf 'root = true\n\n[*.alpha]\nindent_size = 3\n' >"$F/lint/alpha/editorconfig"
cat >"$F/lint/beta/MANIFEST" <<EOM
editorconfig${t}.editorconfig${t}-${t}fragment
b.txt${t}.lint/b.txt${t}-${t}managed
EOM
printf '[*.beta]\nindent_size = 5\n' >"$F/lint/beta/editorconfig"
printf 'beta\n' >"$F/lint/beta/b.txt"
# The legacy format: three columns, so a seed.
printf 'old.txt%sold.txt%s-\nx.sh%sold.sh%sx\n' "$t" "$t" "$t" "$t" >"$F/lint/legacy/MANIFEST"
printf 'old {{NAME}}\n' >"$F/lint/legacy/old.txt"
printf '#!/bin/sh\ntrue\n' >"$F/lint/legacy/x.sh"
fl() { python3 "$FL" "$@"; }

P=$SANDBOX/proj
mkdir -p "$P"
run fl install alpha --target "$P" --name "Demo App" --package web --package apps/api
check "install alpha" "0" "$RC"
has "common is always installed" "$P/.lint/bundles" "bundle${t}common"
has "the record has the version" "$P/.lint/bundles" "version${t}1.2.3"
has "the record has the name" "$P/.lint/bundles" "name${t}Demo App"
has "the record has the packages" "$P/.lint/bundles" "bundle${t}alpha${t}web${t}apps/api"
has "managed files get the placeholders" "$P/.lint/conf.toml" 'name = "Demo App" # demo-app DEMO_APP DemoApp'
check "a destination's placeholders are filled" "ns" "$(cat "$P/Source/DemoAppTests/demo-app.txt" 2>/dev/null)"
check "a destination with a placeholder is in step" "no" "$([ -e "$P/Source/{{NS}}Tests" ] && echo yes || echo no)"
G=$SANDBOX/proj-gamma
mkdir -p "$G"
run fl install gamma --target "$G" --name "Demo/../App"
check "a destination with {{NAME}} is a usage error" "2" "$RC"
check "nothing is written for a refused destination" "no" "$([ -e "$G/.lint/bundles" ] && echo yes || echo no)"
check "an @ source is read from the repository root" "shared text" "$(cat "$P/.lint/shared.txt")"
check "seeds are installed" "seed Demo App" "$(cat "$P/docs/seed.txt")"
check "package seeds go to each package with {{LINT}} filled" '{"extends": "../.lint/base.json", "name": "demo-app"}' "$(cat "$P/web/pkg.json")"
check "a nested package gets a longer {{LINT}}" '{"extends": "../../.lint/base.json", "name": "demo-app"}' "$(cat "$P/apps/api/pkg.json")"
check "a managed script is executable" "yes" "$([ -x "$P/.lint/alpha-run.sh" ] && echo yes)"
check "a package seed is not installed at the root" "no" "$([ -e "$P/pkg.json" ] && echo yes || echo no)"
check "the composed .editorconfig has one root = true" "1" "$(count "$P/.editorconfig" '^root = true')"
has "the fragment is composed under its bundle name" "$P/.editorconfig" "# --- alpha"
has "the fragment's rules are in the composed file" "$P/.editorconfig" "[*.alpha]"
check "common comes first in the composed file" "root = true" "$(grep -m1 -v '^#' "$P/.editorconfig")"
run fl check --target "$P"
check "check passes after install" "0" "$RC"

# seeds and managed files
printf 'mine\n' >"$P/docs/seed.txt"
run fl install alpha --target "$P" --name "Demo App" --package web --package apps/api
check "installing again is fine" "0" "$RC"
check "an existing seed is never overwritten" "mine" "$(cat "$P/docs/seed.txt")"
printf 'edited\n' >"$P/.lint/conf.toml"
run fl check --target "$P"
check "check fails on a changed managed file" "1" "$RC"
has "check names the file" <(printf '%s' "$OUT") ".lint/conf.toml"
run fl install alpha --target "$P" --name "Demo App" --package web --package apps/api
check "install refuses to replace a changed managed file" "1" "$RC"
check "the refused file is left alone" "edited" "$(cat "$P/.lint/conf.toml")"
run fl sync --target "$P" --dry-run
check "sync --dry-run succeeds" "0" "$RC"
check "sync --dry-run writes nothing" "edited" "$(cat "$P/.lint/conf.toml")"
rm "$P/docs/seed.txt"
run fl sync --target "$P"
check "sync succeeds" "0" "$RC"
has "sync restores the managed file" "$P/.lint/conf.toml" 'name = "Demo App"'
check "sync never creates a seed" "no" "$([ -e "$P/docs/seed.txt" ] && echo yes || echo no)"
check "sync keeps a backup of what it replaced" "edited" "$(cat "$P"/.lint-backup/*/.lint/conf.toml)"
run fl check --target "$P"
check "check passes after sync" "0" "$RC"
chmod -x "$P/.lint/alpha-run.sh"
run fl check --target "$P"
check "check fails on a lost executable bit" "1" "$RC"
fl sync --target "$P" >/dev/null 2>&1
check "sync restores the executable bit" "yes" "$([ -x "$P/.lint/alpha-run.sh" ] && echo yes)"
rm "$P/.lint/shared.txt"
run fl check --target "$P"
check "check fails on a missing managed file" "1" "$RC"
fl sync --target "$P" >/dev/null 2>&1

# --force
rm -rf "$P/.lint-backup"
printf 'edited\n' >"$P/.lint/conf.toml"
printf 'mine\n' >"$P/web/pkg.json"
run fl install alpha --target "$P" --force --package web --package apps/api
check "--force installs" "0" "$RC"
has "--force replaces a managed file" "$P/.lint/conf.toml" 'name = "Demo App"'
check "--force keeps a backup of a managed file" "edited" "$(cat "$P"/.lint-backup/*/.lint/conf.toml)"
check "--force replaces a seed after a backup" "mine" "$(cat "$P"/.lint-backup/*/web/pkg.json)"
check "--force reuses the recorded name" "demo-app" "$(sed -n 's/.*"name": "\(.*\)"}/\1/p' "$P/web/pkg.json")"

# more bundles later: merged record, recomposed .editorconfig, legacy three-column seeds
run fl install beta legacy --target "$P"
check "installing more bundles later" "0" "$RC"
check "the record keeps the earlier bundles and packages" "bundle${t}alpha${t}web${t}apps/api" "$(grep "^bundle${t}alpha" "$P/.lint/bundles")"
check "the record lists each bundle once, in install order" "common alpha beta legacy" "$(sed -n "s/^bundle${t}\([a-z]*\).*/\1/p" "$P/.lint/bundles" | tr '\n' ' ' | sed 's/ $//')"
check "the .editorconfig is recomposed without --force" "1" "$(count "$P/.editorconfig" '^# --- beta')"
check "fragments follow the record order" "alpha beta" "$(sed -n 's/^# --- //p' "$P/.editorconfig" | tr '\n' ' ' | sed 's/ $//')"
check "a legacy line installs as a seed" "old Demo App" "$(cat "$P/old.txt")"
check "a legacy executable is executable" "yes" "$([ -x "$P/old.sh" ] && echo yes)"
printf 'kept\n' >"$P/old.txt"
fl sync --target "$P" >/dev/null 2>&1
check "sync never touches a legacy seed" "kept" "$(cat "$P/old.txt")"

# --only and --dry-run
D=$SANDBOX/dry
mkdir -p "$D"
run fl install alpha --target "$D" --dry-run
check "--dry-run succeeds" "0" "$RC"
check "--dry-run writes nothing" "0" "$(find "$D" -type f | wc -l | tr -d ' ')"
O=$SANDBOX/only
mkdir -p "$O"
run fl install alpha --target "$O" --only run.sh
check "--only installs just the named file (and the record)" ".lint/alpha-run.sh .lint/bundles" "$(cd "$O" && find . -type f | sed 's|^\./||' | sort | tr '\n' ' ' | sed 's/ $//')"

# no package: package seeds go to the root
R=$SANDBOX/rootpkg
mkdir -p "$R"
fl install alpha --target "$R" --name x >/dev/null 2>&1
check "a package seed without --package goes to the root" '{"extends": ".lint/base.json", "name": "x"}' "$(cat "$R/pkg.json")"

# usage and refusals
run fl check --target "$SANDBOX/empty-nothing"
check "check on a missing directory is a usage error" "2" "$RC"
mkdir -p "$SANDBOX/empty"
run fl check --target "$SANDBOX/empty"
check "check without a record fails" "1" "$RC"
run fl sync --target "$SANDBOX/empty"
check "sync without a record fails" "1" "$RC"
run fl install alpha --target "$SANDBOX/empty" --package ../out
check "a package outside the target is refused" "2" "$RC"
run fl install alpha --target "$SANDBOX/empty" --name '!!!'
check "a name without letters is refused" "2" "$RC"
printf 'a%sb%sq%smanaged\n' "$t" "$t" "$t" >"$F/lint/legacy/MANIFEST"
run fl install legacy --target "$SANDBOX/empty"
check "a bad MANIFEST mode is refused" "2" "$RC"

# status
S=$SANDBOX/status
mkdir -p "$S/one" "$S/two" "$S/none"
fl install alpha --target "$S/one" >/dev/null 2>&1
fl install alpha --target "$S/two" >/dev/null 2>&1
run fl status --root "$S"
check "status is clean when every repository is in step" "0" "$RC"
has "status lists a repository in step" <(printf '%s' "$OUT") "in step"
lacks "status skips a directory with no record" <(printf '%s' "$OUT") "none"
printf 'drift\n' >"$S/two/.shellcheckrc"
run fl status --root "$S"
check "status fails when a repository is behind" "1" "$RC"
has "status says which repository is behind" <(printf '%s' "$OUT") "behind"
has "status names the drifted file" <(printf '%s' "$OUT") ".shellcheckrc"
check "status writes nothing" "drift" "$(cat "$S/two/.shellcheckrc")"

# --- the runner --------------------------------------------------------------------------------

# A project whose record names one fake bundle, so the check.d scripts are ours.
mkrun() {
  local d=$1
  rm -rf "$d"
  mkdir -p "$d"
  python3 "$LINT" install common --target "$d" >/dev/null 2>&1
  printf 'version\t1\nname\tx\nbundle\tfake\n' >"$d/.lint/bundles"
  (cd "$d" && git init -q . && git config user.email t@example.invalid && git config user.name t)
}
runner() { (cd "$1" && shift && env -u CI "$@" bash .lint/check.sh 2>&1); }
write_fake() { printf '%s\n' "$2" >"$1/.lint/check.d/fake.sh"; }
X=$SANDBOX/run
mkrun "$X"
write_fake "$X" 'lint_step "fake: passes" true'
OUT=$(runner "$X" env AGENTIC_SETUP=/nonexistent)
RC=$?
check "runner exits 0 when every step passes" "0" "$RC"
has "runner prints a PASS line" <(printf '%s' "$OUT") "PASS     fake: passes"
write_fake "$X" 'lint_step "fake: passes" true
lint_step "fake: fails" false'
OUT=$(runner "$X" env AGENTIC_SETUP=/nonexistent)
RC=$?
check "runner exits 1 when a step fails" "1" "$RC"
has "runner prints a FAIL line" <(printf '%s' "$OUT") "FAIL     fake: fails"
write_fake "$X" 'lint_step "fake: passes" true
lint_not_run "fake: tool" sometool'
OUT=$(runner "$X" env AGENTIC_SETUP=/nonexistent)
RC=$?
check "runner exits 3 when a tool is missing and the rest pass" "3" "$RC"
has "runner prints a NOT RUN line" <(printf '%s' "$OUT") "NOT RUN  fake: tool (sometool missing)"
write_fake "$X" 'lint_step "fake: fails" false
lint_not_run "fake: tool" sometool'
OUT=$(runner "$X" env AGENTIC_SETUP=/nonexistent)
RC=$?
check "runner exits 1 when a step fails and a tool is missing" "1" "$RC"
write_fake "$X" 'lint_step "fake: passes" true
lint_not_run "fake: tool" sometool'
OUT=$(runner "$X" env AGENTIC_SETUP=/nonexistent CI=true)
RC=$?
check "under CI=true a missing tool is a failure" "1" "$RC"
has "the failure names the tool" <(printf '%s' "$OUT") "sometool missing; CI requires it"
mv "$X/.lint/check.d/fake.sh" "$X/.lint/check.d/other.sh"
OUT=$(runner "$X" env AGENTIC_SETUP=/nonexistent)
RC=$?
check "a bundle without a check.d script is skipped, not failed" "0" "$RC"
has "the skip is reported" <(printf '%s' "$OUT") "skip fake"
mv "$X/.lint/check.d/other.sh" "$X/.lint/check.d/fake.sh"
rm "$X/.lint/bundles"
OUT=$(runner "$X" env AGENTIC_SETUP=/nonexistent)
RC=$?
check "runner without a record fails" "1" "$RC"
printf 'version\t1\nname\tx\nbundle\tfake\tweb\tapps/api\n' >"$X/.lint/bundles"
write_fake "$X" 'printf "packages=%s\n" "${LINT_PACKAGES[*]}"'
OUT=$(runner "$X" env AGENTIC_SETUP=/nonexistent)
has "the record's packages reach LINT_PACKAGES" <(printf '%s' "$OUT") "packages=web apps/api"
printf 'version\t1\nname\tx\nbundle\tfake\n' >"$X/.lint/bundles"
write_fake "$X" 'printf "packages=%s\n" "${LINT_PACKAGES[*]}"'
OUT=$(runner "$X" env AGENTIC_SETUP=/nonexistent)
has "LINT_PACKAGES defaults to ." <(printf '%s' "$OUT") "packages=."
OUT=$(cd "$X/.lint" && env -u CI AGENTIC_SETUP=/nonexistent bash check.sh 2>&1)
has "the runner works from another directory" <(printf '%s' "$OUT") "packages=."

# lint_tool: node_modules/.bin first, then PATH, then LINT_<TOOL>.
mkdir -p "$X/web/node_modules/.bin" "$X/bin" "$X/other"
for w in "$X/web/node_modules/.bin/faketool" "$X/bin/faketool" "$X/other/faketool"; do
  printf '#!/bin/sh\n' >"$w"
  chmod +x "$w"
done
write_fake "$X" 'lint_tool faketool web || echo none'
check "lint_tool prefers the package's node_modules/.bin" "$X/web/node_modules/.bin/faketool" "$(runner "$X" env AGENTIC_SETUP=/nonexistent PATH="$X/bin:$PATH" LINT_FAKETOOL="$X/other/faketool" | grep faketool)"
write_fake "$X" 'lint_tool faketool || echo none'
check "lint_tool then looks on PATH" "$X/bin/faketool" "$(runner "$X" env AGENTIC_SETUP=/nonexistent PATH="$X/bin:$PATH" LINT_FAKETOOL="$X/other/faketool" | grep faketool)"
check "lint_tool then reads LINT_<TOOL>" "$X/other/faketool" "$(runner "$X" env AGENTIC_SETUP=/nonexistent LINT_FAKETOOL="$X/other/faketool" | grep faketool)"
write_fake "$X" 'lint_tool fake-tool-x || echo none'
check "lint_tool upper-cases the name with - as _" "$X/other/faketool" "$(runner "$X" env AGENTIC_SETUP=/nonexistent LINT_FAKE_TOOL_X="$X/other/faketool" | grep faketool)"
check "lint_tool returns 1 and prints nothing when the tool is missing" "none" "$(runner "$X" env AGENTIC_SETUP=/nonexistent | grep -x none)"

# lint_files and lint_shell_files
write_fake "$X" 'lint_shell_files | tr "\0" "\n" | sed "s/^/shell: /"
lint_files "*.txt" | tr "\0" "\n" | sed "s/^/txt: /"'
mkdir -p "$X/tools" "$X/sp ace"
printf '#!/usr/bin/env bash\n' >"$X/a.sh"
printf 'echo\n' >"$X/b.bash"
printf '#!/bin/bash\n' >"$X/tools/hook"
printf '#!/usr/bin/env -S bash -eu\n' >"$X/tools/hook2"
printf '#!/usr/bin/env python3\n' >"$X/tools/pyscript"
printf 'plain\n' >"$X/tools/data"
printf '#!/bin/sh\n' >"$X/sp ace/c.sh"
printf 'one\n' >"$X/one.txt"
printf '#!/bin/sh\n' >"$X/gone.sh"
(cd "$X" && git add a.sh b.bash tools sp\ ace/c.sh one.txt gone.sh && rm gone.sh && printf '#!/bin/sh\n' >untracked.sh)
OUT=$(runner "$X" env AGENTIC_SETUP=/nonexistent)
for f in a.sh b.bash tools/hook tools/hook2 "sp ace/c.sh"; do has "lint_shell_files lists $f" <(printf '%s' "$OUT") "shell: $f"; done
for f in tools/pyscript tools/data untracked.sh gone.sh; do lacks "lint_shell_files skips $f" <(printf '%s' "$OUT") "shell: $f"; done
has "lint_files matches a pathspec" <(printf '%s' "$OUT") "txt: one.txt"
lacks "lint_files leaves out other files" <(printf '%s' "$OUT") "txt: a.sh"

# the drift warning: the project here is a real, installed common bundle
rm -rf "$X"
mkdir -p "$X"
(cd "$X" && git init -q . && git config user.email t@example.invalid && git config user.name t)
python3 "$LINT" install common --target "$X" >/dev/null 2>&1
(cd "$X" && git add -A)
OUT=$(runner "$X" env AGENTIC_SETUP="$REPO_ROOT" LINT_SHFMT=/nonexistent)
lacks "no drift warning when the configs are in step" <(printf '%s' "$OUT") "WARN"
printf '# drift\n' >>"$X/.editorconfig"
OUT=$(runner "$X" env AGENTIC_SETUP="$REPO_ROOT")
RC=$?
has "drift from lint-standards is a warning" <(printf '%s' "$OUT") "WARN lint configs behind lint-standards: run lint.py sync"
check "the drift warning alone does not fail the run" "0" "$([ "$RC" -ne 1 ] && echo 0 || echo 1)"
OUT=$(runner "$X" env AGENTIC_SETUP="$REPO_ROOT" CI=true)
lacks "no drift warning under CI=true" <(printf '%s' "$OUT") "WARN"

printf '\nLint-install summary: %d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
