#!/usr/bin/env bash
# Asserts the safety properties of install.sh, uninstall.sh and doctor.sh.
#
# These three are the only scripts here that write into a real home directory, and the properties
# below are what stops them damaging one. Every case runs against a throwaway home built under
# mktemp -d and passed with --prefix, so nothing outside the sandbox is ever a candidate for
# writing. A regression in any single guarded branch -- the pre-delete symlink re-check, the
# real-directory refusal, the foreign-link refusal -- turns one of these red.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}
INSTALL=$REPO_ROOT/scripts/install.sh
UNINSTALL=$REPO_ROOT/scripts/uninstall.sh
DOCTOR=$REPO_ROOT/scripts/doctor.sh
SKILLS=(agent-instructions agent-orchestration independent-review testing debugging project-setup project-docs memory-hygiene estimate-time open-project-terminal backlog-maintenance agent-sync hyprland-windows app-ui-design self-control open-source-repo contributor-pr plain-writing codex-lanes antigravity-lanes claude-lanes remote-worker agent-sweatshop game-development skill-evaluation)

PASS=0
FAIL=0
SANDBOX=''

cleanup() {
  [ -n "$SANDBOX" ] || return 0
  find "$SANDBOX" -type l -delete 2>/dev/null
  find "$SANDBOX" -type f -delete 2>/dev/null
  find "$SANDBOX" -depth -type d -exec rmdir {} + 2>/dev/null
}
trap cleanup EXIT

ok()   { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$1"; }
bad()  { FAIL=$((FAIL + 1)); printf 'FAIL  %s -- %s\n' "$1" "$2"; }

check() {
  local name=$1 expected=$2 actual=$3
  if [ "$expected" = "$actual" ]; then ok "$name"; else bad "$name" "expected '$expected', got '$actual'"; fi
}

# A fresh home for every case, so no case can pass because of what a previous one left behind.
new_home() {
  local h
  h=$(mktemp -d "$SANDBOX/home.XXXXXX")
  mkdir -p "$h/.claude" "$h/.agents" "$h/.codex"
  printf '%s' "$h"
}

link_count() { find "$1" -type l 2>/dev/null | wc -l | tr -d ' '; }

SANDBOX=$(mktemp -d "${TMPDIR:-/tmp}/agentskills-install-guard.XXXXXX")
mkdir -p "$SANDBOX/unrelated/some-skill"
printf 'not ours\n' > "$SANDBOX/unrelated/some-skill/SKILL.md"

printf '=== install-guard ===\n'

# 1. clean install links every skill into both scanned roots, and nowhere else
H=$(new_home)
bash "$INSTALL" --prefix "$H" >/dev/null 2>&1
check "clean-install-link-count" "$(( ${#SKILLS[@]} * 2 ))" "$(link_count "$H")"
missing=''
for s in "${SKILLS[@]}"; do
  for root in .claude .agents; do
    [ -L "$H/$root/skills/$s" ] || missing="$missing $root/$s"
    [ "$(readlink -f -- "$H/$root/skills/$s" 2>/dev/null)" = "$REPO_ROOT/skills/$s" ] || missing="$missing $root/$s(target)"
  done
done
check "clean-install-targets" "" "$missing"

# 2. re-running changes nothing
before=$(link_count "$H")
bash "$INSTALL" --prefix "$H" >/dev/null 2>&1
check "install-idempotent" "$before" "$(link_count "$H")"

# 3. a real directory is never replaced, with or without --force
H=$(new_home)
mkdir -p "$H/.claude/skills/testing"
printf 'user content\n' > "$H/.claude/skills/testing/SKILL.md"
bash "$INSTALL" --prefix "$H" >/dev/null 2>&1
check "realdir-survives-install" "user content" "$(cat "$H/.claude/skills/testing/SKILL.md" 2>/dev/null)"
bash "$INSTALL" --prefix "$H" --force >/dev/null 2>&1
check "realdir-survives-force" "user content" "$(cat "$H/.claude/skills/testing/SKILL.md" 2>/dev/null)"
check "realdir-still-a-dir" "yes" "$([ -d "$H/.claude/skills/testing" ] && [ ! -L "$H/.claude/skills/testing" ] && echo yes || echo no)"

# 4. a link pointing outside any agentic-setup-public checkout is never replaced, with or without --force
H=$(new_home)
mkdir -p "$H/.claude/skills"
ln -s "$SANDBOX/unrelated/some-skill" "$H/.claude/skills/testing"
bash "$INSTALL" --prefix "$H" >/dev/null 2>&1
check "foreign-link-survives-install" "$SANDBOX/unrelated/some-skill" "$(readlink -- "$H/.claude/skills/testing")"
bash "$INSTALL" --prefix "$H" --force >/dev/null 2>&1
check "foreign-link-survives-force" "$SANDBOX/unrelated/some-skill" "$(readlink -- "$H/.claude/skills/testing")"

# 5. a dangling managed link is refused without --force and repaired with it
H=$(new_home)
mkdir -p "$H/.claude/skills"
ln -s "$SANDBOX/gone/skills/testing" "$H/.claude/skills/testing"
bash "$INSTALL" --prefix "$H" >/dev/null 2>&1
check "dangling-untouched-without-force" "$SANDBOX/gone/skills/testing" "$(readlink -- "$H/.claude/skills/testing")"
bash "$INSTALL" --prefix "$H" --force >/dev/null 2>&1
check "dangling-repaired-with-force" "$REPO_ROOT/skills/testing" "$(readlink -- "$H/.claude/skills/testing")"

# 6. uninstall removes only this project's links
H=$(new_home)
bash "$INSTALL" --prefix "$H" >/dev/null 2>&1
ln -s "$SANDBOX/unrelated/some-skill" "$H/.claude/skills/unrelated-link"
mkdir -p "$H/.agents/skills/local-real-skill"
printf 'hand written\n' > "$H/.agents/skills/local-real-skill/SKILL.md"
bash "$UNINSTALL" --prefix "$H" >/dev/null 2>&1
check "uninstall-removes-ours" "0" "$(for s in "${SKILLS[@]}"; do [ -e "$H/.claude/skills/$s" ] && echo x; done | wc -l | tr -d ' ')"
check "uninstall-keeps-foreign-link" "yes" "$([ -L "$H/.claude/skills/unrelated-link" ] && echo yes || echo no)"
check "uninstall-keeps-real-dir" "hand written" "$(cat "$H/.agents/skills/local-real-skill/SKILL.md" 2>/dev/null)"
check "uninstall-keeps-roots" "yes" "$([ -d "$H/.claude/skills" ] && [ -d "$H/.agents/skills" ] && echo yes || echo no)"
check "uninstall-keeps-target-dir" "not ours" "$(cat "$SANDBOX/unrelated/some-skill/SKILL.md" 2>/dev/null)"

# 7. --dry-run writes nothing, on either script
H=$(new_home)
snap_before=$(find "$H" -printf '%y %p -> %l\n' 2>/dev/null | sort)
bash "$INSTALL" --prefix "$H" --dry-run >/dev/null 2>&1
check "install-dry-run-writes-nothing" "$snap_before" "$(find "$H" -printf '%y %p -> %l\n' 2>/dev/null | sort)"
bash "$INSTALL" --prefix "$H" >/dev/null 2>&1
snap_installed=$(find "$H" -printf '%y %p -> %l\n' 2>/dev/null | sort)
bash "$UNINSTALL" --prefix "$H" --dry-run >/dev/null 2>&1
check "uninstall-dry-run-writes-nothing" "$snap_installed" "$(find "$H" -printf '%y %p -> %l\n' 2>/dev/null | sort)"

# 8. doctor never writes, and reports a clean install as healthy
H=$(new_home)
bash "$INSTALL" --prefix "$H" >/dev/null 2>&1
snap=$(find "$H" -printf '%y %p -> %l\n' 2>/dev/null | sort)
doctor_out=$(bash "$DOCTOR" --prefix "$H" 2>&1)
check "doctor-writes-nothing" "$snap" "$(find "$H" -printf '%y %p -> %l\n' 2>/dev/null | sort)"
check "doctor-sees-install" "0" "$(printf '%s\n' "$doctor_out" | grep -c 'is not installed' || true)"

# 9. no recursive delete may ever appear in the three scripts
check "no-recursive-rm" "0" "$(grep -cE '\brm\b[^|]*-[a-zA-Z]*[rR]' "$INSTALL" "$UNINSTALL" "$DOCTOR" 2>/dev/null | awk -F: '{s+=$2} END {print s+0}')"

# 10. a clean install never creates or populates $CODEX_HOME/skills: Codex scans it, but the
#     install root is .agents/skills.
H=$(new_home)
bash "$INSTALL" --prefix "$H" >/dev/null 2>&1
check "clean-install-no-codex-skills-dir" "no" "$([ -d "$H/.codex/skills" ] && echo yes || echo no)"
check "clean-install-no-codex-links" "0" "$(link_count "$H/.codex")"

# 11. install and uninstall never write to $CODEX_HOME/skills, --force included: a link already
#     there, ours or not, is left for doctor to report.
OTHER_PLUGIN_NAME=$(grep -m1 '"name"' "$REPO_ROOT/.claude-plugin/plugin.json" | sed -E 's/.*"name"[[:space:]]*:[[:space:]]*"([^"]*)".*/\1/')
mkdir -p "$SANDBOX/other-checkout/skills/testing" "$SANDBOX/other-checkout/.claude-plugin"
printf 'other checkout skill\n' > "$SANDBOX/other-checkout/skills/testing/SKILL.md"
cp "$REPO_ROOT/.claude-plugin/plugin.json" "$SANDBOX/other-checkout/.claude-plugin/plugin.json"

H=$(new_home)
mkdir -p "$H/.codex/skills"
ln -s "$SANDBOX/other-checkout/skills/testing" "$H/.codex/skills/testing"
ln -s "$SANDBOX/unrelated/some-skill" "$H/.codex/skills/foreign-skill"
ln -s "$REPO_ROOT/skills/testing" "$H/.codex/skills/agent-instructions"
bash "$INSTALL" --prefix "$H" --force >/dev/null 2>&1
check "codex-home-other-checkout-untouched" "$SANDBOX/other-checkout/skills/testing" "$(readlink -- "$H/.codex/skills/testing")"
check "codex-home-foreign-untouched" "$SANDBOX/unrelated/some-skill" "$(readlink -- "$H/.codex/skills/foreign-skill")"
check "codex-home-no-new-links" "3" "$(link_count "$H/.codex")"
bash "$UNINSTALL" --prefix "$H" >/dev/null 2>&1
check "codex-home-ours-survives-uninstall" "$REPO_ROOT/skills/testing" "$(readlink -- "$H/.codex/skills/agent-instructions")"

# 11b. a fork can keep the plugin's name; its links are ours only when the manifest
#      also names this repository, so neither script touches them
mkdir -p "$SANDBOX/fork/skills/testing" "$SANDBOX/fork/.claude-plugin"
printf '{"name": "%s", "repository": "https://example.com/fork"}\n' "$OTHER_PLUGIN_NAME" > "$SANDBOX/fork/.claude-plugin/plugin.json"
H=$(new_home)
mkdir -p "$H/.claude/skills"
ln -s "$SANDBOX/fork/skills/testing" "$H/.claude/skills/testing"
bash "$INSTALL" --prefix "$H" --force >/dev/null 2>&1
check "fork-survives-install" "$SANDBOX/fork/skills/testing" "$(readlink -- "$H/.claude/skills/testing")"
bash "$UNINSTALL" --prefix "$H" >/dev/null 2>&1
check "fork-survives-uninstall" "$SANDBOX/fork/skills/testing" "$(readlink -- "$H/.claude/skills/testing")"

# --- global policy bootstrap ---------------------------------------------------------------
# Installing skills and installing an operating policy are separate operations. These assert the
# second never happens by accident, and never destroys an instruction file that is already in force.

policy_snapshot() {
  # Every instruction file and backup under the sandbox home, with content, so any silent rewrite
  # shows up as a diff rather than as a passing test.
  find "$1" \( -name 'AGENTS.md' -o -name 'AGENTS.override.md' -o -name 'CLAUDE.md' \
    -o -name 'GEMINI.md' -o -name 'CLAUDE.local.md' -o -name '*.backup-*' \) -printf '%y %p ' -exec cat {} \; 2>/dev/null | sort
}
backup_count() { find "$1" -name '*.backup-*' 2>/dev/null | wc -l | tr -d ' '; }

# 12. an ordinary install writes no instruction file at all, even next to an existing one
H=$(new_home)
printf 'MY OWN GLOBAL POLICY\n' > "$H/.claude/CLAUDE.md"
snap=$(policy_snapshot "$H")
bash "$INSTALL" --prefix "$H" >/dev/null 2>&1
check "plain-install-touches-no-policy" "$snap" "$(policy_snapshot "$H")"
check "plain-install-creates-no-canonical" "no" "$([ -e "$H/.agents/AGENTS.md" ] && echo yes || echo no)"

# 13. --global-agents on a clean home produces the canonical file plus every adapter
H=$(new_home)
mkdir -p "$H/.config/opencode"
bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
check "bootstrap-canonical-is-regular-file" "yes" "$([ -f "$H/.agents/AGENTS.md" ] && [ ! -L "$H/.agents/AGENTS.md" ] && echo yes || echo no)"
check "bootstrap-canonical-matches-source" "" "$(diff -q "$REPO_ROOT/instructions/global-agents.md" "$H/.agents/AGENTS.md" >/dev/null 2>&1 || echo differs)"
check "bootstrap-modules-match-source" "" "$(diff -r "$REPO_ROOT/instructions/policy" "$H/.agents/policy" 2>&1)"
check "bootstrap-claude-adapter" "@$H/.agents/AGENTS.md" "$(cat "$H/.claude/CLAUDE.md" 2>/dev/null)"
check "bootstrap-codex-adapter-is-link" "$H/.agents/AGENTS.md" "$(readlink -f -- "$H/.codex/AGENTS.md" 2>/dev/null)"
check "bootstrap-opencode-adapter-is-link" "$H/.agents/AGENTS.md" "$(readlink -f -- "$H/.config/opencode/AGENTS.md" 2>/dev/null)"
check "bootstrap-no-spurious-backups" "0" "$(backup_count "$H")"
check "bootstrap-links-no-skill" "0" "$(for s in "${SKILLS[@]}"; do [ -L "$H/.claude/skills/$s" ] || [ -L "$H/.agents/skills/$s" ] && echo x; done | wc -l | tr -d ' ')"
bash "$DOCTOR" --prefix "$H" >/dev/null 2>&1
check "bootstrap-alone-is-healthy" "0" "$?"
# A link the installer would refuse to replace is no reason for the agreement to fail.
H=$(new_home)
mkdir -p "$H/.agents/skills"
ln -s "$SANDBOX/unrelated/some-skill" "$H/.agents/skills/testing"
bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
check "bootstrap-ignores-foreign-skill-links" "0" "$?"
check "bootstrap-keeps-foreign-skill-link" "$SANDBOX/unrelated/some-skill" "$(readlink -- "$H/.agents/skills/testing")"
# Some of the skills without the others is still an error.
H=$(new_home)
bash "$INSTALL" --prefix "$H" >/dev/null 2>&1
rm "$H/.claude/skills/testing"
check "doctor-partial-install-is-an-error" "1" "$(bash "$DOCTOR" --prefix "$H" 2>&1 | grep -c '\[error\] testing is not installed')"
H=$(new_home)
bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1

# 14. re-running changes nothing and still creates no backup
snap=$(policy_snapshot "$H")
bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
check "bootstrap-idempotent" "$snap" "$(policy_snapshot "$H")"

# 15. --dry-run writes no policy file
H=$(new_home)
snap=$(policy_snapshot "$H")
bash "$INSTALL" --prefix "$H" --global-agents --dry-run >/dev/null 2>&1
check "bootstrap-dry-run-writes-nothing" "$snap" "$(policy_snapshot "$H")"
check "bootstrap-dry-run-no-canonical" "no" "$([ -e "$H/.agents/AGENTS.md" ] && echo yes || echo no)"

# 16. a CLAUDE.md carrying real policy is never rewritten without --replace-global, and an
#     existing canonical file and codex doc are left exactly as found
H=$(new_home)
printf 'MY REAL GLOBAL POLICY\nrule one\n' > "$H/.claude/CLAUDE.md"
printf 'MY EXISTING CANONICAL\n' > "$H/.agents/AGENTS.md"
printf 'MY EXISTING CODEX DOC\n' > "$H/.codex/AGENTS.md"
snap=$(policy_snapshot "$H")
bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
check "bootstrap-refuses-existing-policy" "$snap" "$(policy_snapshot "$H")"
check "bootstrap-refusal-makes-no-backup" "0" "$(backup_count "$H")"

# 17. with --replace-global each conflict is backed up first, and the backup holds the old content
bash "$INSTALL" --prefix "$H" --global-agents --replace-global >/dev/null 2>&1
check "replace-global-claude-adapter" "@$H/.agents/AGENTS.md" "$(cat "$H/.claude/CLAUDE.md" 2>/dev/null)"
check "replace-global-canonical-replaced" "" "$(diff -q "$REPO_ROOT/instructions/global-agents.md" "$H/.agents/AGENTS.md" >/dev/null 2>&1 || echo differs)"
check "replace-global-codex-relinked" "$H/.agents/AGENTS.md" "$(readlink -f -- "$H/.codex/AGENTS.md" 2>/dev/null)"
check "replace-global-backed-up-three" "3" "$(backup_count "$H")"
check "replace-global-backup-keeps-claude-policy" "MY REAL GLOBAL POLICY" "$(cat "$H"/.claude/CLAUDE.md.backup-* 2>/dev/null | head -1)"
check "replace-global-backup-keeps-canonical" "MY EXISTING CANONICAL" "$(cat "$H"/.agents/AGENTS.md.backup-* 2>/dev/null | head -1)"
check "replace-global-backup-keeps-codex-doc" "MY EXISTING CODEX DOC" "$(cat "$H"/.codex/AGENTS.md.backup-* 2>/dev/null | head -1)"

# 17a. the agreement is optional, so an OpenCode folder without it is no warning
H=$(new_home)
mkdir -p "$H/.config/opencode"
check "doctor-opencode-without-agreement-is-info" "0" "$(bash "$DOCTOR" --prefix "$H" 2>&1 | grep -c 'warn.*OpenCode')"

# 17b. an OpenCode AGENTS.md of the user's own blocks the run, and --replace-global backs it up and
#      relinks it
H=$(new_home)
mkdir -p "$H/.config/opencode"
printf 'MY OPENCODE RULES\n' > "$H/.config/opencode/AGENTS.md"
snap=$(policy_snapshot "$H")
bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
check "allornothing-opencode-exit" "1" "$?"
check "allornothing-opencode-writes-nothing" "$snap" "$(policy_snapshot "$H")"
bash "$INSTALL" --prefix "$H" --global-agents --replace-global >/dev/null 2>&1
check "replace-global-opencode-relinked" "$H/.agents/AGENTS.md" "$(readlink -f -- "$H/.config/opencode/AGENTS.md" 2>/dev/null)"
check "replace-global-backup-keeps-opencode-rules" "MY OPENCODE RULES" "$(cat "$H"/.config/opencode/AGENTS.md.backup-* 2>/dev/null | head -1)"

# 17c. Antigravity: its config folder gets the link, and a file of the user's own there follows the
#      same rules. It loads all four of these files, so a right link at any of them is enough, and
#      another file beside it is named and kept.
H=$(new_home)
mkdir -p "$H/.gemini/config"
agy_link() { readlink -- "$H/.gemini/$1" 2>/dev/null || printf 'no link'; }
agy_doctor() { bash "$DOCTOR" --prefix "$H" 2>&1 | grep -c "$1"; }
check "doctor-agy-without-agreement-is-info" "1 0" "$(agy_doctor 'info.*Antigravity has no global') $(agy_doctor 'warn.*Antigravity')"
snap=$(policy_snapshot "$H")
bash "$INSTALL" --prefix "$H" --global-agents --dry-run >/dev/null 2>&1
check "agy-dry-run-writes-nothing" "$snap" "$(policy_snapshot "$H")"
bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
check "bootstrap-agy-adapter-is-link" "$H/.agents/AGENTS.md" "$(agy_link config/AGENTS.md)"
check "doctor-agy-reads-policy" "1 0" "$(agy_doctor 'ok.*Antigravity reads the canonical') $(agy_doctor 'warn.*Antigravity')"
snap=$(policy_snapshot "$H")
bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
check "bootstrap-agy-idempotent" "0 $snap" "$? $(policy_snapshot "$H")"
printf 'MY GEMINI RULES\n' > "$H/.gemini/GEMINI.md"
out=$(bash "$INSTALL" --prefix "$H" --global-agents 2>/dev/null)
check "agy-second-file-is-named" "1" "$(printf '%s\n' "$out" | grep -c "$H/.gemini/GEMINI.md also loads in Antigravity")"
check "agy-second-file-is-kept" "MY GEMINI RULES" "$(cat "$H/.gemini/GEMINI.md")"
check "doctor-agy-names-second-file" "1 0" "$(agy_doctor "info.*$H/.gemini/GEMINI.md loads in Antigravity") $(agy_doctor 'warn.*Antigravity')"
# Antigravity cuts a rules file after 24,000 bytes.
head -c 24000 /dev/zero | tr '\0' x > "$H/.agents/AGENTS.md"
check "doctor-agy-policy-at-the-limit" "0" "$(agy_doctor 'warn.*Antigravity cuts')"
printf x >> "$H/.agents/AGENTS.md"
check "doctor-agy-policy-over-the-limit" "1" "$(agy_doctor 'warn.*Antigravity cuts')"

H=$(new_home)
mkdir -p "$H/.gemini/config"
ln -s "$H/.agents/AGENTS.md" "$H/.gemini/GEMINI.md"
bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
check "agy-link-elsewhere-counts" "0 no link" "$? $(agy_link config/AGENTS.md)"
check "doctor-agy-link-elsewhere-counts" "1" "$(agy_doctor 'ok.*Antigravity reads the canonical')"

H=$(new_home)
mkdir -p "$H/.gemini/config"
printf 'MY ANTIGRAVITY RULES\n' > "$H/.gemini/config/AGENTS.md"
snap=$(policy_snapshot "$H")
bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
check "allornothing-agy-exit" "1" "$?"
check "allornothing-agy-writes-nothing" "$snap" "$(policy_snapshot "$H")"
bash "$INSTALL" --prefix "$H" --global-agents --replace-global >/dev/null 2>&1
check "replace-global-agy-relinked" "$H/.agents/AGENTS.md" "$(agy_link config/AGENTS.md)"
check "replace-global-backup-keeps-agy-rules" "MY ANTIGRAVITY RULES" "$(cat "$H"/.gemini/config/AGENTS.md.backup-* 2>/dev/null | head -1)"
rm "$H/.gemini/config/AGENTS.md"
check "doctor-agy-missing-link-warns" "1" "$(agy_doctor 'warn.*Antigravity does not load it')"

# 17d. The removal steps on the installation page take out what the install made and nothing else.
H=$(new_home)
mkdir -p "$H/.config/opencode" "$H/.gemini/config"
HOME=$H env -u CODEX_HOME -u XDG_CONFIG_HOME bash "$INSTALL" --global-agents >/dev/null 2>&1
printf 'MY GEMINI RULES\n' > "$H/.gemini/GEMINI.md"
removal=$(sed -n '/^### Remove the agreement/,/^## /p' "$REPO_ROOT/docs/installation.md" | sed -n '/^```bash/,/^```/p' | grep -v '^```')
HOME=$H bash -c "$removal" >/dev/null 2>&1
check "removal-leaves-only-the-users-file" "$H/.gemini/GEMINI.md" \
  "$(find "$H" -path "$H/agreement-removed" -prune -o \( -name '*.md' -o -type l \) -print)"

# 18. --replace-global is meaningless on its own and must be rejected before anything is written
H=$(new_home)
snap=$(policy_snapshot "$H")
bash "$INSTALL" --prefix "$H" --replace-global >/dev/null 2>&1
check "replace-global-alone-rejected" "2" "$?"
check "replace-global-alone-writes-nothing" "$snap" "$(policy_snapshot "$H")"

# 19. a custom source file is what lands, so a personalized policy can be installed instead
H=$(new_home)
printf 'PERSONALIZED POLICY\n' > "$H/mine.md"
bash "$INSTALL" --prefix "$H" --global-agents "$H/mine.md" >/dev/null 2>&1
check "bootstrap-custom-source" "PERSONALIZED POLICY" "$(cat "$H/.agents/AGENTS.md" 2>/dev/null)"

# 20. an AGENTS.override.md is reported but never removed -- doctor and install both leave it
printf 'override rules\n' > "$H/.codex/AGENTS.override.md"
bash "$INSTALL" --prefix "$H" --global-agents "$H/mine.md" >/dev/null 2>&1
check "override-survives-bootstrap" "override rules" "$(cat "$H/.codex/AGENTS.override.md" 2>/dev/null)"
doctor_out=$(bash "$DOCTOR" --prefix "$H" 2>&1)
check "doctor-reports-override-shadowing" "1" "$(printf '%s\n' "$doctor_out" | grep -c 'never read' || true)"

# 20b. Missing global Codex instructions are the user's choice: reported without a warning, and not at
#      all on a machine without Codex.
H=$(new_home)
doctor_out=$(bash "$DOCTOR" --prefix "$H" 2>&1)
check "doctor-codex-no-instructions-is-info" "1" "$(printf '%s\n' "$doctor_out" | grep -c '\[info\].*Codex has no global instructions')"
check "doctor-codex-no-instructions-no-warning" "0" "$(printf '%s\n' "$doctor_out" | grep -c '\[warn\].*Codex has no global instructions')"
rmdir "$H/.codex"
doctor_out=$(bash "$DOCTOR" --prefix "$H" 2>&1)
check "doctor-without-codex-says-nothing-of-it" "0" "$(printf '%s\n' "$doctor_out" | grep -c 'Codex has no global instructions')"

# 21. doctor detects a skill name resolving to different targets across the two Codex roots.
#     Codex scans both roots, so an entry there that resolves elsewhere shadows the real link in
#     .agents/skills.
H=$(new_home)
bash "$INSTALL" --prefix "$H" >/dev/null 2>&1
mkdir -p "$H/.codex/skills"
ln -s "$SANDBOX/other-checkout/skills/testing" "$H/.codex/skills/testing"
doctor_out=$(bash "$DOCTOR" --prefix "$H" 2>&1)
check "doctor-detects-cross-root-shadow" "1" "$(printf '%s\n' "$doctor_out" | grep -c 'resolves to different targets across roots' || true)"
check "doctor-shadow-is-an-error" "1" "$(printf '%s\n' "$doctor_out" | grep -c '\[error\].*testing resolves to different targets' || true)"
# ...and stays quiet when every root agrees.
rm -f "$H/.codex/skills/testing"
doctor_out=$(bash "$DOCTOR" --prefix "$H" 2>&1)
check "doctor-no-false-shadow" "1" "$(printf '%s\n' "$doctor_out" | grep -c 'no skill name resolves to conflicting targets' || true)"

# 22. a refused --global-agents run is all-or-nothing. The four destinations are one mechanism:
#      writing the adapters while refusing the canonical file would point every harness at a
#      policy the run explicitly declined to install. Each case below puts a conflict at exactly
#      one destination and leaves the others absent, so a partial write cannot hide.
assert_nothing_written() {
  local label=$1 H=$2
  check "allornothing-$label-nothing-written" "$3" "$(policy_snapshot "$H")"
  check "allornothing-$label-no-backups" "0" "$(backup_count "$H")"
}

# 22a. conflict at the canonical file only
H=$(new_home)
printf 'THE USERS OWN PRIVATE POLICY\n' > "$H/.agents/AGENTS.md"
snap=$(policy_snapshot "$H")
bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
check "allornothing-canonical-exit" "1" "$?"
assert_nothing_written "canonical" "$H" "$snap"
check "allornothing-canonical-no-claude-adapter" "no" "$([ -e "$H/.claude/CLAUDE.md" ] && echo yes || echo no)"
check "allornothing-canonical-no-codex-adapter" "no" "$([ -e "$H/.codex/AGENTS.md" ] || [ -L "$H/.codex/AGENTS.md" ] && echo yes || echo no)"

# 22b. conflict at the Claude adapter only
H=$(new_home)
printf 'MY REAL GLOBAL POLICY\n' > "$H/.claude/CLAUDE.md"
snap=$(policy_snapshot "$H")
bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
check "allornothing-claude-exit" "1" "$?"
assert_nothing_written "claude" "$H" "$snap"
check "allornothing-claude-no-canonical" "no" "$([ -e "$H/.agents/AGENTS.md" ] && echo yes || echo no)"
check "allornothing-claude-no-codex-adapter" "no" "$([ -e "$H/.codex/AGENTS.md" ] || [ -L "$H/.codex/AGENTS.md" ] && echo yes || echo no)"

# 22c. conflict at the Codex adapter only
H=$(new_home)
printf 'MY EXISTING CODEX DOC\n' > "$H/.codex/AGENTS.md"
snap=$(policy_snapshot "$H")
bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
check "allornothing-codex-exit" "1" "$?"
assert_nothing_written "codex" "$H" "$snap"
check "allornothing-codex-no-canonical" "no" "$([ -e "$H/.agents/AGENTS.md" ] && echo yes || echo no)"
check "allornothing-codex-no-claude-adapter" "no" "$([ -e "$H/.claude/CLAUDE.md" ] && echo yes || echo no)"

# 22d. conflicts at all three: every one is reported, and still nothing is written
H=$(new_home)
printf 'A\n' > "$H/.agents/AGENTS.md"
printf 'B\n' > "$H/.claude/CLAUDE.md"
printf 'C\n' > "$H/.codex/AGENTS.md"
snap=$(policy_snapshot "$H")
out=$(bash "$INSTALL" --prefix "$H" --global-agents 2>&1)
assert_nothing_written "multi" "$H" "$snap"
check "allornothing-multi-reports-all-three" "3" "$(printf '%s\n' "$out" | grep -c 'already exists and differs\|does not hold exactly\|is not a link to')"

# 22e. the same conflicts under --replace-global are all applied, so the gate is not just refusing
bash "$INSTALL" --prefix "$H" --global-agents --replace-global >/dev/null 2>&1
check "allornothing-replace-applies-all" "3" "$(backup_count "$H")"
check "allornothing-replace-canonical" "" "$(diff -q "$REPO_ROOT/instructions/global-agents.md" "$H/.agents/AGENTS.md" >/dev/null 2>&1 || echo differs)"

# 23. the Claude adapter is a shim only when its one non-blank line is the @AGENTS.md import.
#      CLAUDE.md is Markdown with no comment syntax, so a '# note' line is a heading the model
#      reads, and a second import pulls in policy the bootstrap does not control. Both are
#      content of their own, and because the run is all-or-nothing each must leave every
#      destination untouched.
# $2 is the adapter body, with the token %%IMPORT%% standing in for the neutral import this
# sandbox expects -- the call sites cannot name it, because it contains the sandbox's own path.
shim_case() {
  local label=$1 body=$2 want_exit=$3 want_writes=$4 H before after writes
  H=$(new_home)
  body=${body//%%IMPORT%%/@$H/.agents/AGENTS.md}
  printf '%b' "$body" > "$H/.claude/CLAUDE.md"
  before=$(policy_snapshot "$H")
  bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
  check "shim-$label-exit" "$want_exit" "$?"
  after=$(policy_snapshot "$H")
  writes=$([ "$before" = "$after" ] && echo no || echo yes)
  check "shim-$label-writes" "$want_writes" "$writes"
  if [ "$want_writes" = no ]; then
    check "shim-$label-no-canonical" "no" "$([ -e "$H/.agents/AGENTS.md" ] && echo yes || echo no)"
    check "shim-$label-no-codex-adapter" "no" "$([ -e "$H/.codex/AGENTS.md" ] || [ -L "$H/.codex/AGENTS.md" ] && echo yes || echo no)"
    check "shim-$label-no-backups" "0" "$(backup_count "$H")"
  fi
}
shim_case "import-only"        '%%IMPORT%%\n'            "0" "yes"
shim_case "blank-lines"        '\n\n%%IMPORT%%\n\n'      "0" "yes"
shim_case "markdown-heading"   '# note\n%%IMPORT%%\n'    "1" "no"
shim_case "second-import"      '%%IMPORT%%\n@OTHER.md\n' "1" "no"
shim_case "foreign-import"     '@OTHER.md\n'             "1" "no"
# a relative import resolves against Claude's own directory, not the canonical policy
shim_case "relative-import"    '@AGENTS.md\n'            "1" "no"

# 24. the default bootstrapped policy must be usable before any customization: no unfilled
#     placeholder may survive as an active instruction, because an agent obeys what it says.
H=$(new_home)
bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
check "bootstrapped-policy-no-active-placeholders" "0" \
  "$(grep -cE '^[[:space:]]*[-*][^<]*<your ' "$H/.agents/AGENTS.md" 2>/dev/null || true)"

# 25. the two Claude destinations must be regular files, never symlinks, even when the bytes
#      behind the link are exactly what we would have written. The canonical policy is copied
#      rather than linked precisely so nothing outside the user's own file can change their live
#      instructions later; accepting a link into a checkout hands that control back to `git pull`.
#      `-f` follows symlinks, so this is the case a contents comparison alone cannot catch.
entry_type() { find "$1" -maxdepth 0 -printf '%y' 2>/dev/null || printf 'none'; }
# A byte-for-byte copy taken before the run, kept in the sandbox, is what proves the checkout was
# never written to. Asking git instead would conflate the two things it cannot tell apart: an
# installer that rewrote the file, and an ordinary uncommitted edit made before the suite started.
snapshot_file() {
  local dst
  dst=$(mktemp "$SANDBOX/snapshot.XXXXXX")
  cp -- "$1" "$dst"
  printf '%s' "$dst"
}
same_bytes() { cmp -s -- "$1" "$2" && printf 'identical' || printf 'differs'; }

H=$(new_home)
source_snap=$(snapshot_file "$REPO_ROOT/instructions/global-agents.md")
ln -s "$REPO_ROOT/instructions/global-agents.md" "$H/.agents/AGENTS.md"
printf '@AGENTS.md\n' > "$H/shim-target.md"
ln -s "$H/shim-target.md" "$H/.claude/CLAUDE.md"
snap=$(policy_snapshot "$H")
out=$(bash "$INSTALL" --prefix "$H" --global-agents 2>&1)
check "symlink-canonical-exit" "1" "$?"
check "symlink-canonical-still-a-link" "l" "$(entry_type "$H/.agents/AGENTS.md")"
check "symlink-shim-still-a-link" "l" "$(entry_type "$H/.claude/CLAUDE.md")"
check "symlink-nothing-written" "$snap" "$(policy_snapshot "$H")"
check "symlink-no-codex-adapter" "no" "$([ -e "$H/.codex/AGENTS.md" ] || [ -L "$H/.codex/AGENTS.md" ] && echo yes || echo no)"
check "symlink-no-backups" "0" "$(backup_count "$H")"
# install.sh runs doctor afterwards, and doctor reports the same two states, so count only
# within install's own Global policy section.
check "symlink-both-reported" "2" "$(printf '%s\n' "$out" | sed -n '/^Global policy/,/^Running doctor/p' | grep -c 'is a symlink ->')"
# doctor must report both states rather than following the links and calling them healthy
doctor_out=$(bash "$DOCTOR" --prefix "$H" 2>&1)
check "symlink-doctor-reports-both" "2" "$(printf '%s\n' "$doctor_out" | grep -c 'is a symlink ->.*must be a regular file')"
check "symlink-doctor-not-ok" "0" "$(printf '%s\n' "$doctor_out" | grep -c 'canonical global policy: ')"

# 25b. --replace-global turns both into regular files and keeps the old symlinks as backups
bash "$INSTALL" --prefix "$H" --global-agents --replace-global >/dev/null 2>&1
check "symlink-replaced-canonical-is-regular" "f" "$(entry_type "$H/.agents/AGENTS.md")"
check "symlink-replaced-shim-is-regular" "f" "$(entry_type "$H/.claude/CLAUDE.md")"
check "symlink-replaced-shim-content" "@$H/.agents/AGENTS.md" "$(cat "$H/.claude/CLAUDE.md" 2>/dev/null)"
check "symlink-replaced-canonical-matches" "" "$(diff -q "$REPO_ROOT/instructions/global-agents.md" "$H/.agents/AGENTS.md" >/dev/null 2>&1 || echo differs)"
check "symlink-backup-canonical-kept-as-link" "l" "$(entry_type "$H"/.agents/AGENTS.md.backup-*)"
check "symlink-backup-shim-kept-as-link" "l" "$(entry_type "$H"/.claude/CLAUDE.md.backup-*)"
check "symlink-backup-canonical-target" "$REPO_ROOT/instructions/global-agents.md" "$(readlink "$H"/.agents/AGENTS.md.backup-* 2>/dev/null)"
# the checkout the old link pointed into must be untouched by any of this
check "symlink-source-untouched" "identical" \
  "$(same_bytes "$source_snap" "$REPO_ROOT/instructions/global-agents.md")"
# ...and that comparison is only worth having if it can fail. A stand-in copy plays the part of
# the checkout, so the failing half is exercised without ever writing into the real one.
decoy=$(mktemp "$SANDBOX/decoy-source.XXXXXX")
cp -- "$REPO_ROOT/instructions/global-agents.md" "$decoy"
decoy_snap=$(snapshot_file "$decoy")
printf 'rewritten behind the symlink\n' >> "$decoy"
check "symlink-source-guard-detects-a-rewrite" "differs" "$(same_bytes "$decoy_snap" "$decoy")"
# and the one legitimate symlink in the layout is still the Codex adapter
check "symlink-codex-adapter-is-link" "l" "$(entry_type "$H/.codex/AGENTS.md")"

# 26. the canonical policy lives in neither harness's directory. A clean bootstrap must not
#      create ~/.claude/AGENTS.md, and both adapters must point at the neutral file.
H=$(new_home)
bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
check "neutral-canonical-is-regular" "f" "$(entry_type "$H/.agents/AGENTS.md")"
check "neutral-no-claude-canonical" "no" "$([ -e "$H/.claude/AGENTS.md" ] || [ -L "$H/.claude/AGENTS.md" ] && echo yes || echo no)"
check "neutral-claude-adapter-import" "@$H/.agents/AGENTS.md" "$(cat "$H/.claude/CLAUDE.md" 2>/dev/null)"
check "neutral-codex-resolves-to-canonical" "$H/.agents/AGENTS.md" "$(readlink -f -- "$H/.codex/AGENTS.md" 2>/dev/null)"
doctor_out=$(bash "$DOCTOR" --prefix "$H" 2>&1)
check "neutral-doctor-healthy" "0" "$(printf '%s\n' "$doctor_out" | grep -c '\[warn\].*\(canonical policy\|adapter\)')"
check "neutral-doctor-names-canonical" "1" "$(printf '%s\n' "$doctor_out" | grep -c "canonical global policy: $H/.agents/AGENTS.md")"

# 26b. doctor reports a wrong adapter import
printf '@~/somewhere-else.md\n' > "$H/.claude/CLAUDE.md"
check "doctor-detects-wrong-import" "1" "$(bash "$DOCTOR" --prefix "$H" 2>&1 | grep -c "imports '@~/somewhere-else.md'")"

# 28. backup feasibility is preflighted, not discovered mid-write. Backups are named from one
#      timestamp fixed at the start of the run, so every path the run needs is knowable before
#      the first write; finding a taken one halfway through would leave the policy half
#      installed -- canonical replaced, adapter not, the two harnesses on different rules.
# The run's timestamp is pinned through AGENTSKILLS_INSTALL_STAMP, so the collision is
# deterministic instead of a race with the clock (a slow runner once started past a window of
# occupied seconds and the clash never happened).
CLASH_STAMP=20260101T000000Z
occupy_backup_slots() {
  printf 'pre-existing backup\n' > "$1.backup-$CLASH_STAMP"
}

# 28a. a collision at the SECOND destination must stop the first from being touched
H=$(new_home)
printf 'MY CANONICAL\n' > "$H/.agents/AGENTS.md"
printf 'MY REAL CLAUDE POLICY\n' > "$H/.claude/CLAUDE.md"
occupy_backup_slots "$H/.claude/CLAUDE.md"
out=$(AGENTSKILLS_INSTALL_STAMP=$CLASH_STAMP bash "$INSTALL" --prefix "$H" --global-agents --replace-global 2>&1)
check "backupclash-exit" "1" "$?"
check "backupclash-canonical-untouched" "MY CANONICAL" "$(cat "$H/.agents/AGENTS.md" 2>/dev/null)"
check "backupclash-adapter-untouched" "MY REAL CLAUDE POLICY" "$(cat "$H/.claude/CLAUDE.md" 2>/dev/null)"
check "backupclash-no-codex-adapter" "no" "$([ -e "$H/.codex/AGENTS.md" ] || [ -L "$H/.codex/AGENTS.md" ] && echo yes || echo no)"
check "backupclash-reported" "1" "$(printf '%s\n' "$out" | grep -c "cannot be backed up under this run's timestamp")"
# the occupied backups are someone else's files and must survive untouched
check "backupclash-existing-backups-intact" "pre-existing backup" "$(cat "$H"/.claude/CLAUDE.md.backup-* 2>/dev/null | sort -u)"

# 28b2. a malformed pinned stamp is refused before anything is written
H=$(new_home)
printf 'MY CANONICAL\n' > "$H/.agents/AGENTS.md"
out=$(AGENTSKILLS_INSTALL_STAMP='../x' bash "$INSTALL" --prefix "$H" --global-agents --replace-global 2>&1)
check "badstamp-exit" "1" "$?"
check "badstamp-canonical-untouched" "MY CANONICAL" "$(cat "$H/.agents/AGENTS.md" 2>/dev/null)"
check "badstamp-reported" "1" "$(printf '%s\n' "$out" | grep -c 'AGENTSKILLS_INSTALL_STAMP must look like')"

# 28c. when every backup path is free, --replace-global still does the whole job, and every
#      backup shares the one timestamp the run fixed at the start
H=$(new_home)
printf 'OLD CANON\n' > "$H/.agents/AGENTS.md"
printf 'OLD ADAPTER\n' > "$H/.claude/CLAUDE.md"
printf 'OLD CODEX\n' > "$H/.codex/AGENTS.md"
bash "$INSTALL" --prefix "$H" --global-agents --replace-global >/dev/null 2>&1
check "backupfree-exit" "0" "$?"
check "backupfree-canonical-replaced" "" "$(diff -q "$REPO_ROOT/instructions/global-agents.md" "$H/.agents/AGENTS.md" >/dev/null 2>&1 || echo differs)"
check "backupfree-adapter" "@$H/.agents/AGENTS.md" "$(cat "$H/.claude/CLAUDE.md" 2>/dev/null)"
check "backupfree-three-backups" "3" "$(backup_count "$H")"
check "backupfree-one-timestamp" "1" "$(find "$H" -name '*.backup-*' -printf '%f\n' | sed 's/.*backup-//' | sort -u | wc -l | tr -d ' ')"

# 29. a directory or other special object at any destination is never moved, even with
#      --replace-global: renaming one is not the same operation as replacing a file, and nothing
#      here knows what it holds.
for tgt in .agents/AGENTS.md .claude/CLAUDE.md .codex/AGENTS.md; do
  H=$(new_home)
  mkdir -p "$H/$tgt"
  printf 'someone else\n' > "$H/$tgt/keep.txt"
  out=$(bash "$INSTALL" --prefix "$H" --global-agents --replace-global 2>&1)
  rc=$?
  label=${tgt//\//-}
  check "dirblock-$label-exit" "1" "$rc"
  check "dirblock-$label-still-a-dir" "yes" "$([ -d "$H/$tgt" ] && [ ! -L "$H/$tgt" ] && echo yes || echo no)"
  check "dirblock-$label-contents-kept" "someone else" "$(cat "$H/$tgt/keep.txt" 2>/dev/null)"
  check "dirblock-$label-reported" "1" "$(printf '%s\n' "$out" | grep -c 'directory or other special object')"
  check "dirblock-$label-no-backup" "0" "$(backup_count "$H")"
done

# 30. doctor reads Codex's system skills live and reports one sharing a name with ours; a clean
#     home reports no collision
H=$(new_home)
bash "$INSTALL" --prefix "$H" >/dev/null 2>&1
doctor_out=$(bash "$DOCTOR" --prefix "$H" 2>&1)
check "native-doctor-clean" "1" "$(printf '%s\n' "$doctor_out" | grep -c 'no skill of this plugin reuses a harness-native name')"
mkdir -p "$H/.codex/skills/.system/testing" "$H/.codex/skills/.system/imagegen"
printf -- '---\nname: "testing"\ndescription: x\n---\n' > "$H/.codex/skills/.system/testing/SKILL.md"
printf -- '---\nname: imagegen\ndescription: x\n---\n' > "$H/.codex/skills/.system/imagegen/SKILL.md"
doctor_out=$(bash "$DOCTOR" --prefix "$H" 2>&1)
check "native-doctor-detects-codex-system" "1" "$(printf '%s\n' "$doctor_out" | grep -c '\[error\] testing is also a Codex system skill')"
check "native-doctor-counts-codex-system" "1" "$(printf '%s\n' "$doctor_out" | grep -c 'read 2 Codex system skill(s)')"
check "native-doctor-no-false-codex" "0" "$(printf '%s\n' "$doctor_out" | grep -c 'imagegen is also')"

# 31. with this plugin installed and enabled in Claude Code, its skills already load as
#     <plugin>:<skill>: install makes no personal Claude links (they would load everything twice),
#     still links Codex, and doctor accepts the plugin and warns about a personal link that
#     duplicates it
plugin_home() {
  local h enabled=$1
  h=$(new_home)
  mkdir -p "$h/.claude/plugins"
  printf '{"version": 2, "plugins": {"%s@%s": [{"scope": "user"}]}}\n' "$OTHER_PLUGIN_NAME" "$OTHER_PLUGIN_NAME" \
    > "$h/.claude/plugins/installed_plugins.json"
  printf '{\n  "enabledPlugins": {\n    "%s@%s": %s\n  }\n}\n' "$OTHER_PLUGIN_NAME" "$OTHER_PLUGIN_NAME" "$enabled" \
    > "$h/.claude/settings.json"
  printf '%s' "$h"
}
H=$(plugin_home true)
bash "$INSTALL" --prefix "$H" >/dev/null 2>&1
check "plugin-install-no-claude-links" "0" "$(link_count "$H/.claude")"
check "plugin-install-still-links-codex" "${#SKILLS[@]}" "$(link_count "$H/.agents")"
doctor_out=$(bash "$DOCTOR" --prefix "$H" 2>&1)
check "plugin-doctor-accepts-plugin" "1" "$(printf '%s\n' "$doctor_out" | grep -c "installed as the $OTHER_PLUGIN_NAME plugin")"
check "plugin-doctor-no-missing-claude" "0" "$(printf '%s\n' "$doctor_out" | sed -n '/^Claude Code/,/^$/p' | grep -c 'is not installed')"
mkdir -p "$H/.claude/skills"
ln -s "$REPO_ROOT/skills/testing" "$H/.claude/skills/testing"
doctor_out=$(bash "$DOCTOR" --prefix "$H" 2>&1)
check "plugin-doctor-warns-duplicate" "1" "$(printf '%s\n' "$doctor_out" | grep -c "loads both $OTHER_PLUGIN_NAME:testing and testing")"

# 32. Claude Code loads a marketplace plugin only while enabledPlugins marks it true, so an installed
#     but disabled plugin loads nothing: install links the skills personally, and doctor says the
#     plugin is disabled rather than accepting it
H=$(plugin_home false)
bash "$INSTALL" --prefix "$H" >/dev/null 2>&1
check "plugin-disabled-install-links-claude" "${#SKILLS[@]}" "$(link_count "$H/.claude")"
doctor_out=$(bash "$DOCTOR" --prefix "$H" 2>&1)
check "plugin-disabled-doctor-not-accepted" "0" "$(printf '%s\n' "$doctor_out" | grep -c "installed as the $OTHER_PLUGIN_NAME plugin")"
check "plugin-disabled-doctor-reports" "1" "$(printf '%s\n' "$doctor_out" | grep -c "$OTHER_PLUGIN_NAME plugin is installed but not enabled")"
check "plugin-disabled-doctor-no-missing" "0" "$(printf '%s\n' "$doctor_out" | sed -n '/^Claude Code/,/^$/p' | grep -c 'is not installed')"

# 33. the recommended layout serves Codex from the enabled plugin's marketplace clone, so doctor run
#     from any other checkout accepts Codex links into that clone; a link into some other checkout
#     is still an error, and so is the clone once the plugin is disabled
marketplace_links() {
  local h=$1 clone=$1/.claude/plugins/marketplaces/$OTHER_PLUGIN_NAME s
  mkdir -p "$clone/.claude-plugin"
  cp "$REPO_ROOT/.claude-plugin/plugin.json" "$clone/.claude-plugin/plugin.json"
  for s in "${SKILLS[@]}"; do
    mkdir -p "$clone/skills/$s"
    printf 'marketplace clone skill\n' > "$clone/skills/$s/SKILL.md"
    ln -s "$clone/skills/$s" "$h/.agents/skills/$s"
  done
}
H=$(plugin_home true)
mkdir -p "$H/.agents/skills"
marketplace_links "$H"
doctor_out=$(bash "$DOCTOR" --prefix "$H" 2>&1)
check "marketplace-doctor-codex-accepted" "0" "$(printf '%s\n' "$doctor_out" | sed -n '/^Codex (user scope)/,/^$/p' | grep -c '\[error\]')"
check "marketplace-doctor-codex-named" "${#SKILLS[@]}" "$(printf '%s\n' "$doctor_out" | grep -c "marketplace clone")"
rm -f "$H/.agents/skills/testing"
ln -s "$SANDBOX/other-checkout/skills/testing" "$H/.agents/skills/testing"
doctor_out=$(bash "$DOCTOR" --prefix "$H" 2>&1)
check "marketplace-doctor-other-still-error" "1" "$(printf '%s\n' "$doctor_out" | grep -c 'testing points at a different agentic-setup-public checkout')"
H=$(plugin_home false)
mkdir -p "$H/.agents/skills"
marketplace_links "$H"
doctor_out=$(bash "$DOCTOR" --prefix "$H" 2>&1)
check "marketplace-disabled-doctor-error" "${#SKILLS[@]}" "$(printf '%s\n' "$doctor_out" | sed -n '/^Codex (user scope)/,/^$/p' | grep -c '\[error\]')"

# 33b. agents-skills-sync links Codex into the enabled plugin's installed copy, the versioned cache
#      folder installed_plugins.json records as its installPath; doctor accepts those links, and a
#      cache folder that is not the installed copy is still an error
cache_links() {
  local h=$1 copy=$1/.claude/plugins/cache/$OTHER_PLUGIN_NAME/$OTHER_PLUGIN_NAME/$2 s
  mkdir -p "$copy/.claude-plugin"
  cp "$REPO_ROOT/.claude-plugin/plugin.json" "$copy/.claude-plugin/plugin.json"
  for s in "${SKILLS[@]}"; do
    mkdir -p "$copy/skills/$s"
    printf 'installed copy skill\n' > "$copy/skills/$s/SKILL.md"
    rm -f "$h/.agents/skills/$s"
    ln -s "$copy/skills/$s" "$h/.agents/skills/$s"
  done
}
H=$(plugin_home true)
printf '{"version": 2, "plugins": {"%s@%s": [{"scope": "user", "installPath": "%s", "version": "9.9.9"}]}}\n' \
  "$OTHER_PLUGIN_NAME" "$OTHER_PLUGIN_NAME" "$H/.claude/plugins/cache/$OTHER_PLUGIN_NAME/$OTHER_PLUGIN_NAME/9.9.9" \
  > "$H/.claude/plugins/installed_plugins.json"
mkdir -p "$H/.agents/skills"
cache_links "$H" 9.9.9
doctor_out=$(bash "$DOCTOR" --prefix "$H" 2>&1)
check "cache-doctor-codex-accepted" "0" "$(printf '%s\n' "$doctor_out" | sed -n '/^Codex (user scope)/,/^$/p' | grep -c '\[error\]')"
check "cache-doctor-codex-named" "${#SKILLS[@]}" "$(printf '%s\n' "$doctor_out" | grep -c "plugin's installed copy")"
cache_links "$H" 9.9.8
doctor_out=$(bash "$DOCTOR" --prefix "$H" 2>&1)
check "cache-doctor-stale-copy-error" "${#SKILLS[@]}" "$(printf '%s\n' "$doctor_out" | sed -n '/^Codex (user scope)/,/^$/p' | grep -c '\[error\]')"

# 34. installed and enabled as a Codex plugin, the skills already load as <plugin>:<skill> in
#     Codex: install makes no Codex links (they would load everything twice), and doctor accepts
#     the plugin and warns about a link that duplicates it
codex_plugin_home() {
  local h
  h=$(new_home)
  mkdir -p "$h/.codex"
  printf '[plugins."%s@%s"]\nenabled = %s\n' "$OTHER_PLUGIN_NAME" "$OTHER_PLUGIN_NAME" "$1" > "$h/.codex/config.toml"
  printf '%s' "$h"
}
H=$(codex_plugin_home true)
bash "$INSTALL" --prefix "$H" >/dev/null 2>&1
check "codex-plugin-install-no-links" "0" "$(link_count "$H/.agents")"
doctor_out=$(bash "$DOCTOR" --prefix "$H" 2>&1)
check "codex-plugin-doctor-accepts" "1" "$(printf '%s\n' "$doctor_out" | grep -c "installed as the $OTHER_PLUGIN_NAME Codex plugin")"
check "codex-plugin-doctor-no-missing" "0" "$(printf '%s\n' "$doctor_out" | sed -n '/^Codex (user scope)/,/^$/p' | grep -c 'is not installed')"
mkdir -p "$H/.agents/skills"
ln -s "$REPO_ROOT/skills/testing" "$H/.agents/skills/testing"
doctor_out=$(bash "$DOCTOR" --prefix "$H" 2>&1)
check "codex-plugin-doctor-warns-duplicate" "1" "$(printf '%s\n' "$doctor_out" | grep -c "Codex loads both $OTHER_PLUGIN_NAME:testing")"
H=$(codex_plugin_home false)
bash "$INSTALL" --prefix "$H" >/dev/null 2>&1
check "codex-plugin-disabled-install-links" "${#SKILLS[@]}" "$(link_count "$H/.agents")"

# 35. an empty lint/ submodule folder is a warning that names what is missing and how to get it
lintless=$SANDBOX/lintless
mkdir -p "$lintless/scripts" "$lintless/skills" "$lintless/.claude-plugin" "$lintless/lint"
cp "$DOCTOR" "$REPO_ROOT/scripts/native-names.tsv" "$lintless/scripts/"
cp "$REPO_ROOT/.claude-plugin/plugin.json" "$lintless/.claude-plugin/"
H=$(new_home)
lint_warning() { grep -c '\[warn\].*lint/ is empty.*lint bundles.*git submodule update --init'; }
errors_in() { sed -n 's/^Result: \([0-9]*\) error.*/\1/p'; }
empty_out=$(bash "$lintless/scripts/doctor.sh" --prefix "$H" 2>&1)
check "doctor-empty-lint-warns" "1" "$(printf '%s\n' "$empty_out" | lint_warning)"
printf 'x\n' > "$lintless/lint/lint.py"
full_out=$(bash "$lintless/scripts/doctor.sh" --prefix "$H" 2>&1)
check "doctor-populated-lint-is-quiet" "0" "$(printf '%s\n' "$full_out" | lint_warning)"
check "doctor-empty-lint-is-no-error" "$(printf '%s\n' "$full_out" | errors_in)" "$(printf '%s\n' "$empty_out" | errors_in)"

# 36. what doctor says about native AGENTS.md loading follows the Claude Code version, and the
#     built-in plugin's settings are read under its current id and its earlier one
mkdir -p "$SANDBOX/fakeclaude"
printf '#!/bin/sh\necho "$FAKE_CLAUDE_VERSION (Claude Code)"\n' > "$SANDBOX/fakeclaude/claude"
chmod +x "$SANDBOX/fakeclaude/claude"
doctor_at() { FAKE_CLAUDE_VERSION=$1 PATH="$SANDBOX/fakeclaude:$PATH" bash "$DOCTOR" --prefix "$2" 2>&1; }
H=$(new_home)
out=$(doctor_at 2.1.300 "$H")
check "agentsmd-current-names-disabling" "1" "$(printf '%s\n' "$out" | grep -c '2.1.300.*built-in plugin.*disabled')"
check "agentsmd-current-names-first-session" "1" "$(printf '%s\n' "$out" | grep -c 'first session after an upgrade')"
check "agentsmd-no-feature-flag" "0" "$(printf '%s\n' "$out" | grep -ci 'feature flag')"
check "agentsmd-current-no-2.1.281-caveat" "0" "$(printf '%s\n' "$out" | grep -c '2\.1\.281')"
out=$(doctor_at 2.1.280 "$H")
check "agentsmd-before-281-caveat" "1" "$(printf '%s\n' "$out" | grep -c 'before 2\.1\.281')"
out=$(doctor_at 2.1.276 "$H")
check "agentsmd-old-version-warns" "1" "$(printf '%s\n' "$out" | grep -c '\[warn\].*2.1.276 predates native project AGENTS.md')"
for id in cc-plugin-agents-md@builtin agents-md@builtin; do
  H=$(new_home)
  printf '{"pluginConfigs": {"%s": {"options": {"instructionFiles": "claude-md-and-agents-md"}}}}\n' "$id" > "$H/.claude/settings.json"
  out=$(doctor_at 2.1.300 "$H")
  check "agentsmd-reads-$id" "1" "$(printf '%s\n' "$out" | grep -cF "pluginConfigs[\"$id\"].options.instructionFiles = claude-md-and-agents-md")"
done

# A version that ignores the current id is told so.
H=$(new_home)
printf '{"pluginConfigs": {"cc-plugin-agents-md@builtin": {"options": {"instructionFiles": "claude-md"}}}}\n' > "$H/.claude/settings.json"
check "agentsmd-new-id-on-old-version-warns" "1" "$(doctor_at 2.1.284 "$H" | grep -c '\[warn\].*2\.1\.285.*agents-md@builtin')"
check "agentsmd-new-id-on-new-version-quiet" "0" "$(doctor_at 2.1.285 "$H" | grep -c '\[warn\].*agents-md@builtin')"

# 37. --global-agents makes an adapter only for a harness that is there, by its config folder or its
#     command; Claude Code's is unconditional. A PATH without codex, opencode or agy makes this the
#     same on every machine.
bare=$SANDBOX/barebin
mkdir -p "$bare" "$SANDBOX/codexbin" "$SANDBOX/opencodebin" "$SANDBOX/agybin"
for tool in bash sh env cat cp mv rm ln mkdir readlink grep sed awk sort head wc date cmp tr git timeout; do
  ln -s "$(type -P "$tool")" "$bare/$tool"
done
printf '#!/bin/sh\necho 0\n' | tee "$SANDBOX/codexbin/codex" "$SANDBOX/agybin/agy" > "$SANDBOX/opencodebin/opencode"
chmod +x "$SANDBOX/codexbin/codex" "$SANDBOX/opencodebin/opencode" "$SANDBOX/agybin/agy"
claude_home() { local h; h=$(mktemp -d "$SANDBOX/home.XXXXXX"); mkdir -p "$h/.claude"; printf '%s' "$h"; }
has() { if [ -e "$1" ] || [ -L "$1" ]; then echo yes; else echo no; fi; }

H=$(claude_home)
out=$(PATH=$bare bash "$INSTALL" --prefix "$H" --global-agents 2>&1)
check "absent-harness-exit" "0" "$?"
check "absent-codex-no-folder" "no" "$(has "$H/.codex")"
check "absent-opencode-no-folder" "no" "$(has "$H/.config")"
check "absent-agy-no-folder" "no" "$(has "$H/.gemini")"
check "absent-claude-adapter-written" "@$H/.agents/AGENTS.md" "$(cat "$H/.claude/CLAUDE.md" 2>/dev/null)"
check "absent-canonical-written" "yes" "$(has "$H/.agents/AGENTS.md")"
check "absent-names-left-out" "3" "$(printf '%s\n' "$out" | grep -c 'left out.*\(Codex\|OpenCode\|Antigravity\)')"
bare_out=$(PATH=$bare bash "$DOCTOR" --prefix "$H" 2>&1)
check "absent-doctor-no-codex-errors" "0" "$(printf '%s\n' "$bare_out" | grep -c '\[error\]')"
check "absent-doctor-populated-lint-needs-no-ls" "0" "$(printf '%s\n' "$bare_out" | lint_warning)"
PATH=$bare bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
check "absent-rerun-links-no-codex-skills" "no" "$(has "$H/.agents/skills")"

# Claude Code's adapter does not wait for a .claude folder or a claude command.
H=$(mktemp -d "$SANDBOX/home.XXXXXX")
PATH=$bare bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
check "no-harness-claude-adapter-written" "@$H/.agents/AGENTS.md" "$(cat "$H/.claude/CLAUDE.md" 2>/dev/null)"

H=$(claude_home)
PATH=$SANDBOX/codexbin:$bare bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
check "codex-command-gets-adapter" "yes" "$(has "$H/.codex/AGENTS.md")"
check "codex-command-no-opencode" "no" "$(has "$H/.config")"

H=$(claude_home)
out=$(PATH=$SANDBOX/opencodebin:$bare bash "$INSTALL" --prefix "$H" --global-agents 2>&1)
check "opencode-command-gets-adapter" "yes" "$(has "$H/.config/opencode/AGENTS.md")"
check "opencode-command-no-codex" "no" "$(has "$H/.codex")"
check "opencode-command-names-codex-left-out" "1" "$(printf '%s\n' "$out" | grep -c 'left out.*Codex')"

# Gemini CLI's own ~/.gemini is no sign of Antigravity; the command is.
H=$(claude_home)
mkdir "$H/.gemini"
PATH=$bare bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
check "gemini-folder-alone-no-agy" "no" "$(has "$H/.gemini/config")"
PATH=$SANDBOX/agybin:$bare bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
check "agy-command-gets-adapter" "yes" "$(has "$H/.gemini/config/AGENTS.md")"
check "agy-command-no-others" "no no" "$(has "$H/.codex") $(has "$H/.config")"

H=$(claude_home)
mkdir -p "$H/.codex" "$H/.config/opencode" "$H/.gemini/config"
out=$(PATH=$bare bash "$INSTALL" --prefix "$H" --global-agents 2>&1)
check "config-folders-get-adapters" "yes yes yes" "$(has "$H/.codex/AGENTS.md") $(has "$H/.config/opencode/AGENTS.md") $(has "$H/.gemini/config/AGENTS.md")"
check "config-folders-nothing-left-out" "0" "$(printf '%s\n' "$out" | grep -c 'left out')"

# One conflict still writes nothing, and makes no folder for an absent harness.
H=$(claude_home)
printf 'MY REAL GLOBAL POLICY\n' > "$H/.claude/CLAUDE.md"
snap=$(policy_snapshot "$H")
PATH=$SANDBOX/opencodebin:$bare bash "$INSTALL" --prefix "$H" --global-agents >/dev/null 2>&1
check "absent-conflict-exit" "1" "$?"
check "absent-conflict-writes-nothing" "$snap" "$(policy_snapshot "$H")"
check "absent-conflict-makes-no-folder" "no no" "$(has "$H/.agents") $(has "$H/.config")"

# 38. a home reached through a symlink is still the user's own home: the adapter carries the
#     portable ~ import, and doctor expects the same
mkdir -p "$SANDBOX/real-home/.claude"
ln -s "$SANDBOX/real-home" "$SANDBOX/linked-home"
own_home() { env -u CODEX_HOME -u XDG_CONFIG_HOME HOME="$SANDBOX/linked-home" PATH="$bare" bash "$@" 2>&1; }
own_home "$INSTALL" --global-agents >/dev/null
check "linked-home-import-is-portable" "@~/.agents/AGENTS.md" "$(cat "$SANDBOX/real-home/.claude/CLAUDE.md" 2>/dev/null)"
for prefix in '' linked-home real-home; do
  out=$(own_home "$DOCTOR" ${prefix:+--prefix "$SANDBOX/$prefix"})
  check "linked-home-doctor-agrees-${prefix:-no-prefix}" "1" "$(printf '%s\n' "$out" | grep -c '\[ok\].*imports the canonical policy (@~/.agents/AGENTS.md)')"
done

printf '\nGuard summary: %d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
