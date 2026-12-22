#!/usr/bin/env bash
# Asserts what setup/claude/scripts/hermes-soul-sync.py promises: SOUL.md becomes and stays a copy
# of ~/.agents/AGENTS.md, a SOUL.md changed elsewhere is never overwritten, a link is left alone,
# and nothing happens without ~/.hermes.
#
# Runs in a mktemp sandbox used as HOME, with a space in its path.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}
SYNC=$REPO_ROOT/setup/claude/scripts/hermes-soul-sync.py

PASS=0
FAIL=0
SANDBOX=$(mktemp -d "${TMPDIR:-/tmp}/agentskills soul-sync.XXXXXX")
trap 'rm -rf -- "$SANDBOX"' EXIT

ok()  { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$1"; }
bad() { FAIL=$((FAIL + 1)); printf 'FAIL  %s -- %s\n' "$1" "$2"; }
check() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "want '$2', got '$3'"; fi; }

H="$SANDBOX/home"
mkdir -p "$H/.agents"
printf 'rules v1\n' > "$H/.agents/AGENTS.md"
run() { HOME="$H" python3 "$SYNC" </dev/null 2>&1; }
soul() { cat "$H/.hermes/SOUL.md" 2>/dev/null || printf 'missing'; }

check "no ~/.hermes: silent" "" "$(run)"
check "no ~/.hermes: creates nothing" "no" "$([ -e "$H/.hermes" ] && echo yes || echo no)"

# Hermes seeds its own default SOUL.md on first run; its hermes_cli/default_soul.py says which
# texts are uncustomized seeds. A stand-in module keeps the test offline.
mkdir -p "$H/.hermes/hermes-agent/hermes_cli"
cat > "$H/.hermes/hermes-agent/hermes_cli/default_soul.py" <<'PY'
DEFAULT_SOUL_MD = "You are Hermes."
def _normalize_soul(text):
    return text.strip()
def is_legacy_template_soul(text):
    return text.strip() == "# old scaffold"
PY
printf 'You are Hermes.\n' > "$H/.hermes/SOUL.md"
run >/dev/null
check "adopts Hermes' seeded default" "rules v1" "$(soul)"
check "keeps Hermes' 0600 mode" "600" "$(stat -c %a "$H/.hermes/SOUL.md")"
check "leaves no temporary file" "" "$(find "$H/.hermes" -maxdepth 1 -name '*.tmp')"
printf '# old scaffold\n' > "$H/.hermes/SOUL.md"
rm "$H/.hermes/.soul-sync.sha256"
run >/dev/null
check "adopts a legacy seeded scaffold" "rules v1" "$(soul)"
printf 'my own persona\n' > "$H/.hermes/SOUL.md"
rm "$H/.hermes/.soul-sync.sha256"
out=$(run)
check "never adopts a customized SOUL.md" "my own persona" "$(soul)"
case $out in *"changed outside this sync"*) ok "reports the customized SOUL.md" ;; *) bad "reports the customized SOUL.md" "$out" ;; esac
rm "$H/.hermes/SOUL.md"
run >/dev/null
check "creates the copy" "rules v1" "$(soul)"
check "the copy is a regular file" "f" "$([ -f "$H/.hermes/SOUL.md" ] && [ ! -L "$H/.hermes/SOUL.md" ] && echo f)"
check "second run is silent" "" "$(run)"

printf 'rules v2\n' > "$H/.agents/AGENTS.md"
out=$(run)
check "refreshes after a policy change" "rules v2" "$(soul)"
case $out in *refreshed*) ok "reports the refresh" ;; *) bad "reports the refresh" "$out" ;; esac

printf 'edited in hermes\n' > "$H/.hermes/SOUL.md"
printf 'rules v3\n' > "$H/.agents/AGENTS.md"
out=$(run)
check "never overwrites an outside edit" "edited in hermes" "$(soul)"
check "the policy is untouched" "rules v3" "$(cat "$H/.agents/AGENTS.md")"
case $out in *"changed outside this sync"*) ok "reports the outside edit" ;; *) bad "reports the outside edit" "$out" ;; esac

cp "$H/.agents/AGENTS.md" "$H/.hermes/SOUL.md"
run >/dev/null
printf 'rules v4\n' > "$H/.agents/AGENTS.md"
run >/dev/null
check "a hand copy resumes syncing" "rules v4" "$(soul)"

rm "$H/.hermes/SOUL.md"
ln -s "$H/.agents/AGENTS.md" "$H/.hermes/SOUL.md"
out=$(run)
check "leaves a link alone" "l" "$([ -L "$H/.hermes/SOUL.md" ] && echo l)"
case $out in *"is a link"*) ok "reports the link" ;; *) bad "reports the link" "$out" ;; esac

rm "$H/.hermes/SOUL.md"
cp "$H/.agents/AGENTS.md" "$H/.hermes/SOUL.md"
printf '\377\376 not a hash' > "$H/.hermes/.soul-sync.sha256"
out=$(run)
check "a corrupt record is rewritten, not fatal" "$(sha256sum < "$H/.agents/AGENTS.md" | cut -d' ' -f1)" "$(cat "$H/.hermes/.soul-sync.sha256")"
case $out in *skipped*) bad "a corrupt record does not skip the run" "$out" ;; *) ok "a corrupt record does not skip the run" ;; esac

if [ "$(id -u)" -ne 0 ]; then
  rm "$H/.hermes/SOUL.md"
  chmod 000 "$H/.agents/AGENTS.md"
  if HOME="$H" python3 "$SYNC" </dev/null >/dev/null 2>&1; then ok "unreadable policy exits 0"; else bad "unreadable policy exits 0" "exit $?"; fi
  check "unreadable policy writes no SOUL.md" "missing" "$(soul)"
  chmod 644 "$H/.agents/AGENTS.md"
fi

printf 'Guard summary: %d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
