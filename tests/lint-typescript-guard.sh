#!/usr/bin/env bash
# Asserts what the lint/typescript and lint/eslint bundles promise: their MANIFESTs are well formed and
# point at real files, every managed file says it is managed, the check.d scripts call the runner's
# functions with the right tools and labels, the shared configs parse and keep their strictness, every
# rule the Biome base turns off is explained in the README, and (when a biome binary is at hand) the
# committed base is exactly what gen-biome.py generates.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}
LINT=$REPO_ROOT/lint

PASS=0
FAIL=0
SANDBOX=$(mktemp -d "${TMPDIR:-/tmp}/agentskills lint-typescript.XXXXXX")
trap 'rm -rf -- "$SANDBOX"' EXIT

ok()  { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$1"; }
bad() { FAIL=$((FAIL + 1)); printf 'FAIL  %s -- %s\n' "$1" "$2"; }
check() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected '$2', got '$3'"; fi; }

for bundle in typescript eslint; do
  dir=$LINT/$bundle
  manifest=$dir/MANIFEST
  check "$bundle: MANIFEST has four tab-separated columns on every line" "0" \
    "$(awk -F'\t' 'NF != 4 { n++ } END { print n + 0 }' "$manifest")"
  check "$bundle: every source file exists" "0" \
    "$(while IFS=$'\t' read -r src _ _ _; do [ -f "$dir/$src" ] || echo "$src"; done <"$manifest" | wc -l | tr -d ' ')"
  check "$bundle: every kind is managed or package-seed" "0" \
    "$(awk -F'\t' '$4 != "managed" && $4 != "package-seed" { n++ } END { print n + 0 }' "$manifest")"
  check "$bundle: every managed file's first line says it is managed" "0" \
    "$(while IFS=$'\t' read -r src _ _ kind; do
         [ "$kind" = managed ] && ! grep -q 'Managed by lint-standards ' < <(head -n1 "$dir/$src") && echo "$src"
       done <"$manifest" | wc -l | tr -d ' ')"
  check "$bundle: no source project is named" "0" \
    "$(grep -rliE 'necturalabs|/data/|/home/[a-z]' "$dir" | wc -l | tr -d ' ')"
  check "$bundle: README exists" "yes" "$([ -s "$dir/README.md" ] && echo yes || echo no)"
done

if command -v shellcheck >/dev/null 2>&1; then
  check "shellcheck -S warning is clean on both check.d scripts" "0" \
    "$(shellcheck -S warning -s bash "$LINT/typescript/check.d/typescript.sh" "$LINT/eslint/check.d/eslint.sh" >/dev/null 2>&1; echo $?)"
else
  printf 'SKIP  shellcheck not installed\n'
fi

# The shared configs: JSON with comments, so strip whole-line // comments before parsing.
jsonc() { python3 -I -c 'import json,re,sys; print(json.dumps(json.loads(re.sub(r"(?m)^\s*//.*$", "", open(sys.argv[1]).read()))))' "$1"; }
py() { python3 -I -c "$1" "$2"; }

ts=$(jsonc "$LINT/typescript/tsconfig.json") || ts=
check "tsconfig base parses" "yes" "$([ -n "$ts" ] && echo yes || echo no)"
check "tsconfig base is strict with the extra checks" "true" \
  "$(py 'import json,sys; o=json.loads(sys.argv[1])["compilerOptions"]; print(str(all(o.get(k) is True for k in ["strict","noUncheckedIndexedAccess","exactOptionalPropertyTypes","noImplicitReturns","noImplicitOverride","noFallthroughCasesInSwitch","noUnusedLocals","noUnusedParameters","noUncheckedSideEffectImports","verbatimModuleSyntax","isolatedModules","erasableSyntaxOnly"]) and o.get("allowUnreachableCode") is False and o.get("allowUnusedLabels") is False).lower())' "$ts")"
check "tsconfig base sets no include, paths, lib, target, module, jsx or types" "0" \
  "$(py 'import json,sys; c=json.loads(sys.argv[1]); o=c["compilerOptions"]; print(sum(k in c for k in ["include","files","exclude"]) + sum(k in o for k in ["paths","lib","target","module","moduleResolution","jsx","types"]))' "$ts")"

bj=$(jsonc "$LINT/typescript/biome.jsonc") || bj=
check "biome base parses" "yes" "$([ -n "$bj" ] && echo yes || echo no)"
check "biome base formats with 2 spaces, width 100, LF" "2 100 lf" \
  "$(py 'import json,sys; f=json.loads(sys.argv[1])["formatter"]; print(f["indentWidth"], f["lineWidth"], f["lineEnding"])' "$bj")"
check "biome base names no rule at warn or info" "0" \
  "$(grep -cE '": "(warn|info)"' "$LINT/typescript/biome.jsonc" | tr -d ' ')"
check "biome base keeps the three floating-promise rules at error" "3" \
  "$(grep -cE '"(noFloatingPromises|noMisusedPromises|useAwaitThenable)": "error"' "$LINT/typescript/biome.jsonc" | tr -d ' ')"
# Every rule turned off at the top level is explained in the README (test-file offs are listed there too).
missing=$(py 'import json,sys; r=json.loads(sys.argv[1])["linter"]["rules"]; print("\n".join(k for g,v in r.items() if isinstance(v,dict) for k,x in v.items() if x=="off"))' "$bj" |
  while read -r rule; do grep -q "\`$rule\`" "$LINT/typescript/README.md" || echo "$rule"; done)
check "every rule the biome base turns off is in the README" "" "$missing"
check "every rule that has an off has a reason comment above it" "0" \
  "$(awk '/": "off"/ && prev !~ /\/\/ Off/ { n++ } { prev = $0 } END { print n + 0 }' "$LINT/typescript/biome.jsonc")"

# The check.d scripts, run against the runner's function names with stubs that record the calls.
run_checkd() { # <script> <tool-present: yes|no> <packages...>
  local script=$1 present=$2
  shift 2
  (
    # shellcheck disable=SC2034 # read by the sourced check.d script
    LINT_PACKAGES=("$@")
    lint_tool() { [ "$present" = yes ] && printf '/bin/%s\n' "$1"; }
    lint_step() { printf 'step %s\n' "$1"; }
    lint_not_run() { printf 'notrun %s (%s)\n' "$1" "$2"; }
    cd "$SANDBOX" && mkdir -p w/pkg && { [ -f w/pkg/package.json ] || : >w/pkg/package.json; }
    cd w || exit 1
    # shellcheck source=/dev/null
    . "$script"
  )
}
out=$(run_checkd "$LINT/typescript/check.d/typescript.sh" yes . web)
check "typescript.sh runs biome and tsc for the root package and for web" \
  "step typescript: biome|step typescript: tsc|step typescript(web): biome|step typescript(web): tsc" "$(printf '%s' "$out" | tr '\n' '|')"
out=$(run_checkd "$LINT/typescript/check.d/typescript.sh" no web)
check "typescript.sh records a missing tool as not run, never as a pass" \
  "notrun typescript(web): biome (biome)|notrun typescript(web): tsc (tsc)" "$(printf '%s' "$out" | tr '\n' '|')"
out=$(run_checkd "$LINT/eslint/check.d/eslint.sh" yes pkg)
check "eslint.sh runs eslint and nothing else for a plain package" "step eslint(pkg): eslint" "$out"
printf '{"dependencies":{"svelte":"5"}}' >"$SANDBOX/w/pkg/package.json"
printf '{}' >"$SANDBOX/w/pkg/.prettierrc.json"
out=$(run_checkd "$LINT/eslint/check.d/eslint.sh" yes pkg)
check "eslint.sh adds svelte-check and prettier for a Svelte package with a Prettier config" \
  "step eslint(pkg): eslint|step eslint(pkg): svelte-check|step eslint(pkg): prettier" "$(printf '%s' "$out" | tr '\n' '|')"

# The seeds fill {{LINT}} into a relative path that works from the package and from the root.
for seed in typescript/project-biome.json typescript/project-tsconfig.json eslint/project-eslint.config.js; do
  check "$seed refers to the base through ./{{LINT}}/" "1" "$(grep -c '"\./{{LINT}}/' "$LINT/$seed" | awk '{print ($1>0)?1:0}')"
done

# Generator determinism, when a biome binary is at hand (LINT_BIOME or PATH).
biome=${LINT_BIOME:-$(command -v biome || true)}
if [ -n "$biome" ] && [ -x "$biome" ]; then
  python3 -I "$LINT/typescript/gen-biome.py" --biome "$biome" --out "$SANDBOX/regen.jsonc" >/dev/null 2>&1
  version=$("$biome" --version | awk '{print $2}')
  if grep -q "Generated from Biome $version\." "$LINT/typescript/biome.jsonc"; then
    check "gen-biome.py regenerates the committed biome.jsonc byte for byte" "" \
      "$(diff "$LINT/typescript/biome.jsonc" "$SANDBOX/regen.jsonc" | head -n 3)"
  else
    printf 'SKIP  biome %s differs from the version the base was generated from\n' "$version"
  fi
else
  printf 'SKIP  no biome binary (set LINT_BIOME): generator determinism not checked\n'
fi

printf '\nLint-typescript summary: %d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
