#!/usr/bin/env bash
# Asserts what the lint/unreal and lint/unity bundles and skills/project-docs/scripts/docs_index.py promise, without an
# engine or an editor: the MANIFESTs are whole, the files render and name no source project, the clang configs parse and
# format a fixture, lint.sh finds what it should in a fixture repository, the check.d scripts follow the lib.sh contract,
# the dotnet settings fail bad code and pass good code, and the shipped Python tests pass. Tools that are not installed are
# reported as SKIP, never as PASS.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}
BASE=${TMPDIR:-${RUNNER_TEMP:-/tmp}}
mkdir -p "$BASE"
SANDBOX=$(mktemp -d "$BASE/lint-unreal-unity.XXXXXX")
trap 'rm -rf -- "$SANDBOX"' EXIT

PASS=0
FAIL=0
ok()   { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$1"; }
bad()  { FAIL=$((FAIL + 1)); printf 'FAIL  %s -- %s\n' "$1" "$2"; }
skip() { printf 'SKIP  %s (%s not installed)\n' "$1" "$2"; }
check() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected '$2', got '$3'"; fi; }
contains() { case $3 in *"$2"*) ok "$1" ;; *) bad "$1" "no '$2' in: $3" ;; esac; }

NAME="Demo App"
fill() { sed -e "s|{{NAME}}|$NAME|g" -e 's|{{SLUG}}|demo-app|g' -e 's|{{ENV_PREFIX}}|DEMO_APP|g' -e 's|{{NS}}|DemoApp|g' -e 's|{{LINT}}|../.lint|g'; }

# Renders a bundle into a directory the way lint.py will: four-column MANIFEST, `@` sources relative to lint/ (the lint-standards root).
render() {
  local bundle=$1 dest=$2 src out mode kind
  while IFS=$'\t' read -r src out mode kind; do
    [ -n "$src" ] || continue
    case $src in @*) src=$REPO_ROOT/lint/${src#@} ;; *) src=$REPO_ROOT/lint/$bundle/$src ;; esac
    out=$(printf '%s' "$out" | fill)
    mkdir -p "$dest/$(dirname "$out")"
    fill <"$src" >"$dest/$out"
    [ "$mode" = x ] && chmod +x "$dest/$out"
  done <"$REPO_ROOT/lint/$bundle/MANIFEST"
}

for bundle in unreal unity; do
  dir=$REPO_ROOT/lint/$bundle
  manifest=$dir/MANIFEST
  check "$bundle: every MANIFEST line has four fields and a known kind" "0" "$(awk -F'\t' 'NF != 4 || ($4 != "managed" && $4 != "seed" && $4 != "fragment" && $4 != "package-seed") || ($3 != "x" && $3 != "-")' "$manifest" | wc -l | tr -d ' ')"
  missing=0
  while IFS=$'\t' read -r src _ _ _; do
    case $src in @*) [ -f "$REPO_ROOT/lint/${src#@}" ] || missing=$((missing + 1)) ;; *) [ -f "$dir/$src" ] || missing=$((missing + 1)) ;; esac
  done <"$manifest"
  check "$bundle: every MANIFEST source exists" "0" "$missing"
  check "$bundle: no destination is listed twice" "0" "$(cut -f2 "$manifest" | sort | uniq -d | wc -l | tr -d ' ')"
  orphans=$(cd "$dir" && find . -type f ! -name MANIFEST ! -name README.md | sed 's|^\./||' | sort | comm -23 - <(cut -f1 "$manifest" | sort))
  check "$bundle: every bundle file is in the MANIFEST" "" "$orphans"
  check "$bundle: names no source project" "0" "$(grep -rliE 'necturalabs' "$dir" | wc -l | tr -d ' ')"
  check "$bundle: carries no Godot, engine-version or personal path" "0" "$(grep -rliE '\.gd\b|godot|/data/|/home/' "$dir" | wc -l | tr -d ' ')"
  render "$bundle" "$SANDBOX/$bundle"
  check "$bundle: nothing is left unfilled, in a file or in a path" "0" "$( { grep -rl '{{' "$SANDBOX/$bundle"; find "$SANDBOX/$bundle" -name '*{{*'; } | wc -l | tr -d ' ')"
  check "$bundle: the managed files say so on their first lines" "0" "$(
    while IFS=$'\t' read -r _ out _ kind; do
      [ "$kind" = managed ] || continue
      grep -q 'Managed by lint-standards' < <(head -2 "$SANDBOX/$bundle/$out") || echo "$out"
    done <"$manifest" | wc -l | tr -d ' ')"
  check "$bundle: the README names every file of the MANIFEST" "0" "$(
    while IFS=$'\t' read -r _ out _ _; do grep -qF "$(basename "$out")" "$dir/README.md" || echo "$out"; done <"$manifest" | wc -l | tr -d ' ')"
  if command -v shellcheck >/dev/null; then
    shell_files=$(cd "$SANDBOX/$bundle" && find . -type f \( -name '*.sh' \) | sort)
    # shellcheck disable=SC2086
    out=$(cd "$SANDBOX/$bundle" && shellcheck -S warning $shell_files 2>&1); rc=$?
    check "$bundle: shellcheck -S warning is clean on the rendered shell files" "0" "$rc"
    [ "$rc" -eq 0 ] || printf '%s\n' "$out" | head -20
  else skip "$bundle: shellcheck" shellcheck; fi
done

# ---- unreal -------------------------------------------------------------------------------------------------------------
U=$SANDBOX/unreal
if command -v clang-format >/dev/null; then
  cp "$U/.clang-format" "$SANDBOX/cf.yaml"
  check "unreal: clang-format parses .clang-format" "0" "$(clang-format --dump-config -style=file:"$U/.clang-format" >/dev/null 2>&1; echo $?)"
  check "unreal: clang-format does not use the deprecated bin-pack options" "0" "$(grep -c '^BinPack\(Arguments\|Parameters\):' "$U/.clang-format" | tr -d ' ')"
else skip "unreal: clang-format" clang-format; fi
if command -v clang-tidy >/dev/null; then
  out=$(cd "$U" && clang-tidy --verify-config 2>&1)
  contains "unreal: clang-tidy verifies .clang-tidy" "No config errors detected" "$out"
  echo 'int main() { return 0; }' >"$U/Source/DemoAppTests/X.cpp"
  root_dump=$(cd "$U" && clang-tidy --dump-config Source/DemoApp/X.cpp 2>/dev/null)
  tests_dump=$(cd "$U" && clang-tidy --dump-config Source/DemoAppTests/X.cpp 2>/dev/null)
  case $root_dump in *"-readability-magic-numbers"*) bad "unreal: the root config checks magic numbers" "it is off at the root" ;; *readability-magic-numbers*) ok "unreal: the root config checks magic numbers" ;; *) bad "unreal: the root config checks magic numbers" "$root_dump" ;; esac
  contains "unreal: the tests override turns magic numbers off" "-readability-magic-numbers" "$tests_dump"
  contains "unreal: the tests override keeps the root's other checks" "bugprone-" "$tests_dump"
else skip "unreal: clang-tidy" clang-tidy; fi

# lint.sh in a fixture repository: the CI subset, the changed scope and the checks' messages.
P=$SANDBOX/proj
mkdir -p "$P/tools" "$P/Source/Demo"
cp "$U"/tools/lint.sh "$U"/tools/lint_job.sh "$U"/tools/lint_sources.py "$P/tools/"
cp "$U/.clang-format" "$P/"
cat >"$P/Source/Demo/Thing.h" <<'EOF'
#pragma once

#include "CoreMinimal.h"
#include "Thing.generated.h"

UCLASS()
class DEMO_API AThing : public AActor
{
	GENERATED_BODY()

public:
	AThing();

private:
	bool bReady = false;
};
EOF
printf '#include "Thing.h"\n\nAThing::AThing()\n{\n}\n' >"$P/Source/Demo/Thing.cpp"
(cd "$P" && git init -q -b main && git add -A && git -c user.email=t@t -c user.name=t commit -qm init)
if command -v clang-format >/dev/null && command -v perl >/dev/null; then
  out=$(cd "$P" && bash tools/lint.sh --all format includes names 2>&1); rc=$?
  check "unreal: lint.sh passes the CI subset on a clean project" "0" "$rc"
  # The changed scope: a bad file committed on the default branch is outside it, a new one is inside it.
  printf '#pragma once\nclass FOld\n{\n\tbool old;\n};\n' >"$P/Source/Demo/Old.h"
  (cd "$P" && git add Source/Demo/Old.h && git -c user.email=t@t -c user.name=t commit -qm old && git checkout -q -b feature)
  printf 'class Bad\n{\n\tbool ready;\n};\n' >"$P/Source/Demo/Bad.h"
  printf '#include "Other.h"\n#include "Bad.h"\nvoid F() {\n\t\tif (true) { return; }\n}\n' >"$P/Source/Demo/Bad.cpp"
  out=$(cd "$P" && bash tools/lint.sh format includes names 2>&1); rc=$?
  check "unreal: lint.sh fails on the bad files" "1" "$rc"
  contains "unreal: includes finds a missing #pragma once" "Source/Demo/Bad.h:1: header has no #pragma once" "$out"
  contains "unreal: includes finds a wrong first include" 'the first include must be "Bad.h"' "$out"
  contains "unreal: names finds an unprefixed class" "class Bad must start with F, T, S or I" "$out"
  contains "unreal: names finds an unprefixed bool" "bool ready must start with b" "$out"
  contains "unreal: format reports a misformatted file" "Source/Demo/Bad.cpp" "$out"
  case $out in *"Old.h"*) bad "unreal: the changed scope skips files committed on the default branch" "$out" ;; *) ok "unreal: the changed scope skips files committed on the default branch" ;; esac
  out=$(cd "$P" && bash tools/lint.sh --all names 2>&1)
  contains "unreal: --all checks every file" "Source/Demo/Old.h:4: bool old must start with b" "$out"
  contains "unreal: --print-db prints the database path" "/lint/db/compile_commands.json" "$(cd "$P" && bash tools/lint.sh --print-db)"
  rm -f "$P/Source/Demo/Bad.h" "$P/Source/Demo/Bad.cpp" "$P/Source/Demo/Old.h"
else skip "unreal: lint.sh checks" "clang-format or perl"; fi
check "unreal: lint.sh refuses an unknown check" "2" "$(cd "$P" && bash tools/lint.sh nonsense >/dev/null 2>&1; echo $?)"
out=$(cd "$P" && TMPDIR=$SANDBOX UE_ROOT=$SANDBOX/none bash tools/lint.sh tidy 2>&1); rc=$?
check "unreal: tidy without a .uproject fails with a message, not a crash" "1" "$rc"
contains "unreal: the message names the missing project" "expected exactly one *.uproject" "$out"

# The shipped Python tests: the header graph, the keys, the failing selection and the real lint.sh around them.
out=$(cd "$U/tools" && python3 -I lint_sources_test.py 2>&1); rc=$?
check "unreal: lint_sources_test.py passes" "0" "$rc"
[ "$rc" -eq 0 ] || printf '%s\n' "$out" | tail -15
out=$(cd "$REPO_ROOT/skills/project-docs/scripts" && python3 -B docs_index_test.py 2>&1); rc=$?
check "project-docs: docs_index_test.py passes" "0" "$rc"
[ "$rc" -eq 0 ] || printf '%s\n' "$out" | tail -15
out=$(python3 -B "$U/tools/docs_index.py" --root "$P" --check 2>&1); rc=$?
check "unreal: the seeded docs_index.py is the skill's own" "0" "$(cmp -s "$U/tools/docs_index.py" "$REPO_ROOT/skills/project-docs/scripts/docs_index.py" && echo 0 || echo 1)"
check "unreal: docs_index --check fails where there is no index" "1" "$rc"

# check.d scripts against the lib.sh contract (the runner's real lib.sh is written elsewhere, so the contract's functions
# are stubbed here exactly as the design names them).
stub_lib() {
  cat <<'EOF'
LINT_PACKAGES=(.)
lint_tool() { command -v "$1" 2>/dev/null; }
lint_step() { local label=$1; shift; if "$@" >/dev/null 2>&1; then echo "PASS $label"; else echo "FAIL $label"; fi; }
lint_not_run() { echo "NOT RUN $1 ($2 missing)"; }
lint_files() { git ls-files -z -- "$@"; }
EOF
}
run_checkd() { # run_checkd <script> <dir> [env...]
  local script=$1 dir=$2
  shift 2
  (cd "$dir" && env "$@" bash -c "$(stub_lib); . '$script'")
}
if command -v clang-format >/dev/null && command -v perl >/dev/null; then
  out=$(run_checkd "$U/.lint/check.d/unreal.sh" "$P" CI=true)
  contains "unreal: check.d runs the CI subset" "PASS unreal: format, includes, names" "$out"
  case $out in *tidy*) bad "unreal: check.d skips tidy and analyze under CI" "$out" ;; *) ok "unreal: check.d skips tidy and analyze under CI" ;; esac
  out=$(run_checkd "$U/.lint/check.d/unreal.sh" "$P" CI=)
  contains "unreal: check.d reports NOT RUN for tidy without a compile database" "NOT RUN unreal: tidy, analyze" "$out"
  printf 'class Bad\n{\n};\n' >"$P/Source/Demo/Bad.h"
  out=$(run_checkd "$U/.lint/check.d/unreal.sh" "$P" CI=true)
  contains "unreal: check.d records a FAIL when lint.sh fails" "FAIL unreal: format, includes, names" "$out"
  rm -f "$P/Source/Demo/Bad.h"
fi
out=$(run_checkd "$U/.lint/check.d/unreal.sh" "$SANDBOX" PATH=/usr/bin:/bin CI=true)
contains "unreal: check.d reports NOT RUN without tools/lint.sh" "NOT RUN unreal: format, includes, names (tools/lint.sh missing)" "$out"
mkdir -p "$SANDBOX/nobin" && ln -sf "$(command -v bash)" "$SANDBOX/nobin/bash" && ln -sf "$(command -v git)" "$SANDBOX/nobin/git"
out=$(run_checkd "$U/.lint/check.d/unreal.sh" "$P" PATH="$SANDBOX/nobin" CI=true)
contains "unreal: check.d reports NOT RUN without clang-format" "NOT RUN unreal: format, includes, names (clang-format missing)" "$out"

# ---- unity --------------------------------------------------------------------------------------------------------------
Y=$SANDBOX/unity
check "unity: the C# fragment holds no universal whitespace rule" "0" "$(grep -cE '^(insert_final_newline|trim_trailing_whitespace|end_of_line|charset|root)\b' "$REPO_ROOT/lint/unity/editorconfig" | tr -d ' ')"
check "unity: every disabled analyzer has a reason above it" "0" "$(awk '/^dotnet_diagnostic\.[A-Z0-9]+\.severity = none/ { if (prev !~ /^#/ && prev !~ /^dotnet_diagnostic/ && prev !~ /^\[/) print } { prev = $0 }' "$REPO_ROOT/lint/unity/editorconfig" | wc -l | tr -d ' ')"
out=$(cd "$Y/scripts" && python3 -I test_check_project.py 2>&1 | tail -1); contains "unity: test_check_project.py passes" "OK" "$out"
contains "unity: check.sh calls the test that the bundle ships" "test_check_project.py" "$(cat "$Y/scripts/check.sh")"

if command -v dotnet >/dev/null; then
  D=$SANDBOX/dn
  mkdir -p "$D/dotnet/DemoApp.Core" "$D/Assets/Scripts/Core"
  cp "$Y/dotnet/Directory.Build.props" "$D/dotnet/"
  { printf 'root = true\n\n[*]\ncharset = utf-8\nend_of_line = lf\ninsert_final_newline = true\nindent_style = space\nindent_size = 4\n\n'; cat "$REPO_ROOT/lint/unity/editorconfig"; } >"$D/.editorconfig"
  cat >"$D/dotnet/DemoApp.Core/DemoApp.Core.csproj" <<'EOF'
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <TargetFramework>netstandard2.1</TargetFramework>
  </PropertyGroup>
  <ItemGroup>
    <Compile Include="$(AssetsRoot)Scripts/Core/**/*.cs" />
  </ItemGroup>
</Project>
EOF
  cat >"$D/Assets/Scripts/Core/Counter.cs" <<'EOF'
// Counts things.
namespace DemoApp.Core
{
    public sealed class Counter
    {
        private int _count;

        public int Count => _count;

        public void Add(int amount)
        {
            _count += amount;
        }
    }
}
EOF
  (cd "$D" && git init -q -b main && git add -A && git -c user.email=t@t -c user.name=t commit -qm init)
  export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
  build() { (cd "$D" && dotnet build dotnet/DemoApp.Core/DemoApp.Core.csproj -c Release --no-incremental 2>&1); }
  out=$(build); rc=$?
  if [ "$rc" -ne 0 ] && grep -qiE 'NU1[0-9]{3}|unable to load the service index' <<<"$out"; then
    printf 'SKIP  unity: dotnet fixture (the package restore needs the network)\n'
  else
    check "unity: a clean assembly builds under latest-all with warnings as errors" "0" "$rc"
    [ "$rc" -eq 0 ] || printf '%s\n' "$out" | tail -8
    out=$(cd "$D" && dotnet format dotnet/DemoApp.Core/DemoApp.Core.csproj --verify-no-changes 2>&1); check "unity: dotnet format --verify-no-changes passes it" "0" "$?"
    cat >"$D/Assets/Scripts/Core/Bad.cs" <<'EOF'
// Breaks rules.
namespace DemoApp.Core
{
    public sealed class Bad
    {
        private int unused;
        private int camelField;

        public int Get() => camelField;

        public bool Has(string text) => text.Contains('x');
    }
}
EOF
    out=$(build); rc=$?
    check "unity: bad code fails the build" "1" "$rc"
    contains "unity: an unused private field is an error (CA1823)" "CA1823" "$out"
    contains "unity: a field without the underscore is an error (IDE1006)" "IDE1006" "$out"
    contains "unity: a culture-less string call is an error (CA1307)" "CA1307" "$out"
    check "unity: a library-design rule that game code breaks on purpose is off (CA1062)" "0" "$(printf '%s' "$out" | grep -c CA1062)"
    out=$(cd "$D" && dotnet format dotnet/DemoApp.Core/DemoApp.Core.csproj --verify-no-changes 2>&1); rc_format=$?; check "unity: dotnet format --verify-no-changes fails it" "fails" "$([ "$rc_format" -ne 0 ] && echo fails || echo passes)"
    # The check.d script against the same project, through the stubbed contract.
    (cd "$D" && git add -A && git -c user.email=t@t -c user.name=t commit -qm bad)
    out=$(run_checkd "$Y/.lint/check.d/unity.sh" "$D")
    contains "unity: check.d fails format on the bad project" "FAIL unity: dotnet format (dotnet/DemoApp.Core/DemoApp.Core.csproj)" "$out"
    contains "unity: check.d fails build on the bad project" "FAIL unity: dotnet build (dotnet/DemoApp.Core/DemoApp.Core.csproj)" "$out"
    (cd "$D" && git rm -q -f Assets/Scripts/Core/Bad.cs && git -c user.email=t@t -c user.name=t commit -qm fix)
    out=$(run_checkd "$Y/.lint/check.d/unity.sh" "$D")
    contains "unity: check.d passes format on the clean project" "PASS unity: dotnet format (dotnet/DemoApp.Core/DemoApp.Core.csproj)" "$out"
    contains "unity: check.d passes build on the clean project" "PASS unity: dotnet build (dotnet/DemoApp.Core/DemoApp.Core.csproj)" "$out"
  fi
else skip "unity: dotnet fixtures" dotnet; fi
mkdir -p "$SANDBOX/empty" && (cd "$SANDBOX/empty" && git init -q -b main)
if command -v dotnet >/dev/null; then
  out=$(run_checkd "$Y/.lint/check.d/unity.sh" "$SANDBOX/empty")
  contains "unity: check.d reports NOT RUN where nothing is under dotnet/" "NOT RUN unity: dotnet build (a solution or project under dotnet/ missing)" "$out"
fi
out=$(run_checkd "$Y/.lint/check.d/unity.sh" "$SANDBOX/empty" PATH="$SANDBOX/nobin")
contains "unity: check.d reports NOT RUN without dotnet" "NOT RUN unity: dotnet format (dotnet missing)" "$out"

printf '\nLint unreal and unity summary: %d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
