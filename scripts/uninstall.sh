#!/usr/bin/env bash
set -euo pipefail

SKILLS=(agent-instructions agent-orchestration independent-review testing debugging project-setup project-docs memory-hygiene estimate-time open-project-terminal backlog-maintenance agent-sync hyprland-windows app-ui-design self-control open-source-repo contributor-pr plain-writing codex-lanes antigravity-lanes claude-lanes remote-worker agent-sweatshop game-development skill-evaluation)

usage() {
  cat <<'USAGE'
Usage: uninstall.sh [--dry-run] [--prefix <dir>]

Removes only the skill symlinks this project created: a symlink in a skills
root whose name is one of this plugin's skills and whose target resolves
inside an agentic-setup-public checkout. Real directories, foreign links, unrelated
entries and the skills directories themselves are never touched.

  --dry-run     Print every action; change nothing.
  --prefix DIR  Use DIR instead of $HOME as the base holding .claude and
                .agents.
USAGE
}

die() { printf 'uninstall: %s\n' "$*" >&2; exit 2; }

DRY_RUN=0
PREFIX=${HOME:-}

while [ "$#" -gt 0 ]; do
  case $1 in
    --dry-run|-n) DRY_RUN=1 ;;
    --prefix) [ "$#" -ge 2 ] || die "--prefix needs a directory"; PREFIX=$2; shift ;;
    --prefix=*) PREFIX=${1#--prefix=} ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "unknown option: $1" ;;
  esac
  shift
done

[ -n "$PREFIX" ] || die "no HOME set; pass --prefix <dir>"
[ -d "$PREFIX" ] || die "prefix is not a directory: $PREFIX"
PREFIX=$(cd -- "$PREFIX" && pwd -P)

SCRIPT_DIR=$(cd -- "${BASH_SOURCE[0]%/*}" && pwd -P)
REPO_ROOT=${SCRIPT_DIR%/*}
PLUGIN_MANIFEST=$REPO_ROOT/.claude-plugin/plugin.json

# The first string value of a key in a plugin manifest; the top-level name precedes author.name.
json_string_value() {
  local file=$1 key=$2 line rest
  [ -f "$file" ] || return 1
  while IFS= read -r line || [ -n "$line" ]; do
    case $line in
      *"\"$key\""*)
        rest=${line#*"\"$key\""}
        rest=${rest#*:}
        case $rest in
          *'"'*) ;;
          *) continue ;;
        esac
        rest=${rest#*'"'}
        printf '%s' "${rest%%'"'*}"
        return 0
        ;;
    esac
  done < "$file"
  return 1
}

# A fork can keep the plugin's name, so ownership also needs the repository.
plugin_id_in() {
  printf '%s %s' "$(json_string_value "$1" name || true)" "$(json_string_value "$1" repository || true)"
}

PLUGIN_NAME=''
PLUGIN_ID=''
if [ -f "$PLUGIN_MANIFEST" ]; then
  PLUGIN_NAME=$(json_string_value "$PLUGIN_MANIFEST" name || true)
  PLUGIN_ID=$(plugin_id_in "$PLUGIN_MANIFEST")
fi
# Without a manifest nothing can be recognised as ours, and an unrecognised
# link is never removed, so refuse rather than appear to have uninstalled.
[ -n "$PLUGIN_NAME" ] || die "cannot read plugin name from $PLUGIN_MANIFEST; refusing to remove anything"

checkout_root_of() {
  local d=$1
  while [ -n "$d" ] && [ "$d" != "/" ]; do
    if [ -d "$d/skills" ] && [ -f "$d/.claude-plugin/plugin.json" ]; then
      if [ "$(plugin_id_in "$d/.claude-plugin/plugin.json")" = "$PLUGIN_ID" ]; then
        printf '%s' "$d"
        return 0
      fi
    fi
    d=${d%/*}
  done
  return 1
}

MANAGED=("${SKILLS[@]}")

is_managed_name() {
  local candidate=$1 n
  for n in "${MANAGED[@]}"; do
    [ "$n" = "$candidate" ] && return 0
  done
  return 1
}

REMOVED=()
KEPT=()

ROOTS=("$PREFIX/.claude/skills" "$PREFIX/.agents/skills")

status=0
shopt -s nullglob dotglob

for root in "${ROOTS[@]}"; do
  if [ ! -d "$root" ]; then
    printf 'skills root absent, nothing to do: %s\n' "$root"
    continue
  fi
  printf 'scanning %s\n' "$root"
  for entry in "$root"/*; do
    name=${entry##*/}
    if [ ! -L "$entry" ]; then
      if [ -d "$entry" ]; then
        KEPT+=("$entry (a real directory, never removed)")
      else
        KEPT+=("$entry (not a symlink, never removed)")
      fi
      continue
    fi
    if ! is_managed_name "$name"; then
      KEPT+=("$entry (not a skill of this plugin)")
      continue
    fi
    target=$(readlink -f -- "$entry" 2>/dev/null || true)
    owner=''
    if [ -n "$target" ]; then
      owner=$(checkout_root_of "$target" || true)
    fi
    if [ -z "$owner" ]; then
      KEPT+=("$entry (target ${target:-unresolvable} is outside any agentic-setup-public checkout)")
      continue
    fi
    if [ "$DRY_RUN" -eq 1 ]; then
      REMOVED+=("$entry -> $target (would remove)")
      continue
    fi
    # Re-check the type at the last possible moment; rm only ever unlinks a
    # symlink, so a directory swapped in underneath us survives.
    if [ ! -L "$entry" ]; then
      KEPT+=("$entry (changed type during the run; left alone)")
      status=1
      continue
    fi
    rm -- "$entry" || { KEPT+=("$entry (could not be unlinked; left alone)"); status=1; continue; }
    REMOVED+=("$entry -> $target")
  done
done

shopt -u nullglob dotglob

print_group() {
  local label=$1
  shift
  [ "$#" -gt 0 ] || return 0
  printf '%s\n' "$label"
  printf '  %s\n' "$@"
}

printf '\nSummary\n'
print_group "removed:" ${REMOVED[@]+"${REMOVED[@]}"}
print_group "left alone:" ${KEPT[@]+"${KEPT[@]}"}
if [ "${#REMOVED[@]}" -eq 0 ]; then
  printf 'removed: nothing\n'
fi

exit "$status"
