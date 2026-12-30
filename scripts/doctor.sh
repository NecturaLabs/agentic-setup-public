#!/usr/bin/env bash
set -euo pipefail

SKILLS=(agent-instructions agent-orchestration independent-review testing debugging project-setup project-docs memory-hygiene estimate-time open-project-terminal backlog-maintenance agent-sync hyprland-windows app-ui-design self-control open-source-repo contributor-pr plain-writing codex-lanes antigravity-lanes claude-lanes remote-worker agent-sweatshop game-development skill-evaluation)

DEFAULT_DOC_BUDGET=32768
AGY_RULE_BYTES=24000

usage() {
  cat <<'USAGE'
Usage: doctor.sh [--prefix <dir>]

Reports on this checkout, the installed skill links and AGENTS.md health.
Changes nothing. Exits 0 when healthy, 1 when a problem was found.

  --prefix DIR  Use DIR instead of $HOME as the base holding .claude, .agents
                and .codex.
USAGE
}

die() { printf 'doctor: %s\n' "$*" >&2; exit 2; }

PREFIX=${HOME:-}
PREFIX_GIVEN=0

while [ "$#" -gt 0 ]; do
  case $1 in
    --prefix) [ "$#" -ge 2 ] || die "--prefix needs a directory"; PREFIX=$2; PREFIX_GIVEN=1; shift ;;
    --prefix=*) PREFIX=${1#--prefix=}; PREFIX_GIVEN=1 ;;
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

ERRORS=0
WARNINGS=0
ok()   { printf '  [ok]    %s\n' "$*"; }
info() { printf '  [info]  %s\n' "$*"; }
warn() { WARNINGS=$((WARNINGS + 1)); printf '  [warn]  %s\n' "$*"; }
err()  { ERRORS=$((ERRORS + 1));  printf '  [error] %s\n' "$*"; }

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
PLUGIN_VERSION=''
if [ -f "$PLUGIN_MANIFEST" ]; then
  PLUGIN_NAME=$(json_string_value "$PLUGIN_MANIFEST" name || true)
  PLUGIN_ID=$(plugin_id_in "$PLUGIN_MANIFEST")
  PLUGIN_VERSION=$(json_string_value "$PLUGIN_MANIFEST" version || true)
fi

checkout_root_of() {
  local d=$1
  [ -n "$PLUGIN_NAME" ] || return 1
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

CLAUDE_HOME=$PREFIX/.claude
AGENTS_HOME=$PREFIX/.agents
CODEX_HOME_DIR=$PREFIX/.codex
if [ "$PREFIX_GIVEN" -eq 0 ] && [ -n "${CODEX_HOME:-}" ]; then
  CODEX_HOME_DIR=$CODEX_HOME
fi
CLAUDE_ROOT=$CLAUDE_HOME/skills
AGENTS_ROOT=$AGENTS_HOME/skills
CODEX_ROOT=$CODEX_HOME_DIR/skills

printf 'Checkout\n'
info "path: $REPO_ROOT"
if [ -d "$REPO_ROOT/skills" ]; then
  ok "skills/ present"
else
  err "no skills/ directory in $REPO_ROOT"
fi
if [ -f "$PLUGIN_MANIFEST" ]; then
  info "plugin: ${PLUGIN_NAME:-<no name>} ${PLUGIN_VERSION:-<no version>}"
else
  err "missing plugin manifest: $PLUGIN_MANIFEST"
fi
if command -v git >/dev/null 2>&1 && [ -e "$REPO_ROOT/.git" ]; then
  commit=$(git -C "$REPO_ROOT" rev-parse --short HEAD 2>/dev/null || true)
  info "git commit: ${commit:-<none>}"
  dirty=$(git -C "$REPO_ROOT" status --porcelain 2>/dev/null || true)
  if [ -n "$dirty" ]; then
    info "git tree: dirty ($(printf '%s\n' "$dirty" | wc -l) changed paths)"
  else
    info "git tree: clean"
  fi
else
  info "git: not a git checkout or git unavailable"
fi
lint_files=("$REPO_ROOT"/lint/*)
if [ ! -e "${lint_files[0]}" ]; then
  warn "lint/ is empty, so project-setup's lint bundles are missing; run 'git submodule update --init' in $REPO_ROOT"
fi
printf '\n'

printf 'Harnesses\n'
report_cli() {
  local name=$1 version
  if command -v "$name" >/dev/null 2>&1; then
    if command -v timeout >/dev/null 2>&1; then
      version=$(timeout 20 "$name" --version 2>/dev/null | head -n 1 || true)
    else
      version=$("$name" --version 2>/dev/null | head -n 1 || true)
    fi
    info "$name on PATH: $(command -v "$name") (${version:-version unavailable})"
  else
    info "$name not on PATH"
  fi
}
report_cli claude
report_cli codex
printf '\n'

claude_active=0
codex_active=0
[ -d "$CLAUDE_HOME" ] && claude_active=1
command -v claude >/dev/null 2>&1 && claude_active=1
# Not ~/.agents itself: --global-agents makes it for the policy on a machine without Codex.
{ [ -d "$CODEX_HOME_DIR" ] || [ -d "$AGENTS_ROOT" ]; } && codex_active=1
command -v codex >/dev/null 2>&1 && codex_active=1

entry_state() {
  # Prints "<state>\t<target>" for a skill path.
  local path=$1 target owner
  if [ -L "$path" ]; then
    target=$(readlink -f -- "$path" 2>/dev/null || true)
    if [ -n "$target" ] && [ "$target" = "$REPO_ROOT/skills/${path##*/}" ]; then
      printf 'correct\t%s' "$target"
    elif [ -z "$target" ] || [ ! -e "$path" ]; then
      printf 'broken\t%s' "${target:-unresolvable}"
    else
      owner=$(checkout_root_of "$target" || true)
      if [ -n "$owner" ] && [ "$claude_plugin" -eq 1 ] && [ -n "$MARKETPLACES_DIR" ] \
        && [ "${owner%/*}" = "$MARKETPLACES_DIR" ]; then
        printf 'marketplace\t%s' "$target"
      elif [ -n "$owner" ] && [ "$claude_plugin" -eq 1 ] && installed_copy "$owner"; then
        printf 'installed-copy\t%s' "$target"
      elif [ -n "$owner" ]; then
        printf 'other-checkout\t%s' "$target"
      else
        printf 'foreign\t%s' "$target"
      fi
    fi
  elif [ -d "$path" ]; then
    printf 'realdir\t%s' "$path"
  elif [ -e "$path" ]; then
    printf 'realfile\t%s' "$path"
  else
    printf 'missing\t'
  fi
}

check_root() {
  local root=$1 label=$2 required=$3 name state target line present=0
  printf '%s (%s)\n' "$label" "$root"
  for name in "${SKILLS[@]}"; do
    if [ -e "$root/$name" ] || [ -L "$root/$name" ]; then present=1; fi
  done
  # None at all is a choice, such as the agreement alone; some without the others is a fault.
  if [ "$present" -eq 0 ]; then
    info "none of the skills is installed here; install.sh links them"
    printf '\n'
    return 0
  fi
  for name in "${SKILLS[@]}"; do
    line=$(entry_state "$root/$name")
    state=${line%%$'\t'*}
    target=${line#*$'\t'}
    case $state in
      correct) ok "$name -> $target" ;;
      marketplace) ok "$name -> $target (the Claude Code plugin's marketplace clone)" ;;
      installed-copy) ok "$name -> $target (the Claude Code plugin's installed copy)" ;;
      broken)
        if [ "$required" -eq 1 ]; then err "$name is a broken symlink -> $target"
        else warn "$name is a broken symlink -> $target"; fi ;;
      other-checkout)
        if [ "$required" -eq 1 ]; then err "$name points at a different agentic-setup-public checkout -> $target"
        else warn "$name points at a different agentic-setup-public checkout -> $target"; fi ;;
      foreign)
        if [ "$required" -eq 1 ]; then err "$name points outside any agentic-setup-public checkout -> $target"
        else warn "$name points outside any agentic-setup-public checkout -> $target"; fi ;;
      realdir)
        if [ "$required" -eq 1 ]; then err "$name is shadowed by a real directory"
        else warn "$name is a real directory, not a link"; fi ;;
      realfile)
        if [ "$required" -eq 1 ]; then err "$name exists as a plain file"
        else warn "$name exists as a plain file"; fi ;;
      missing)
        if [ "$required" -eq 1 ]; then err "$name is not installed"
        else info "$name is not installed here (this root is report-only)"; fi ;;
    esac
  done
  printf '\n'
}

# An enabled Claude Code plugin install loads these skills as <plugin>:<skill>, so personal links
# are not required -- and any that exist load each skill a second time under its bare name. Claude
# Code loads a marketplace plugin only while the user's enabledPlugins marks it true, so an
# installed but disabled plugin counts for nothing and the personal links are required again.
claude_plugin=0
claude_plugin_disabled=0
installed_plugins=$CLAUDE_HOME/plugins/installed_plugins.json
if [ -n "$PLUGIN_NAME" ] && [ -f "$installed_plugins" ] && grep -qF "\"$PLUGIN_NAME@" "$installed_plugins"; then
  if [ -f "$CLAUDE_HOME/settings.json" ] \
    && grep -Eq "\"$PLUGIN_NAME@[^\"]+\"[[:space:]]*:[[:space:]]*true" "$CLAUDE_HOME/settings.json"; then
    claude_plugin=1
  else
    claude_plugin_disabled=1
  fi
fi
# With the plugin enabled, the recommended Codex links point into its marketplace clone, so both
# harnesses load one copy; a link there is correct even when this doctor runs from another checkout.
MARKETPLACES_DIR=$(readlink -f -- "$CLAUDE_HOME/plugins/marketplaces" 2>/dev/null || true)
# agents-skills-sync links Codex into the enabled plugin's installed copy: the versioned cache folder
# installed_plugins.json records as an installPath. Any other cache folder is a copy left behind.
installed_copy() {
  local dir=$1 path
  [ -f "$installed_plugins" ] || return 1
  while IFS= read -r path; do
    [ -n "$path" ] && [ "$(readlink -f -- "$path" 2>/dev/null || true)" = "$dir" ] && return 0
  done < <(grep -o '"installPath"[[:space:]]*:[[:space:]]*"[^"]*"' "$installed_plugins" | sed -E 's/.*"([^"]*)"$/\1/')
  return 1
}
# Codex records an installed plugin as a [plugins."<plugin>@<marketplace>"] table in its config
# and loads it only while that table says enabled = true.
codex_plugin_enabled() {
  local cfg=$CODEX_HOME_DIR/config.toml
  [ -n "$PLUGIN_NAME" ] && [ -f "$cfg" ] || return 1
  awk -v p="$PLUGIN_NAME" '
    /^[[:space:]]*\[/ { insec = (index($0, "[plugins.\"" p "@") > 0); next }
    insec && /^[[:space:]]*enabled[[:space:]]*=[[:space:]]*true/ { found = 1 }
    END { exit !found }' "$cfg"
}

printf 'Installed skills\n'
if [ "$claude_active" -eq 1 ] && [ "$claude_plugin" -eq 1 ]; then
  printf 'Claude Code (%s)\n' "$CLAUDE_ROOT"
  ok "installed as the $PLUGIN_NAME plugin; its skills load as $PLUGIN_NAME:<skill>, so no personal links are needed"
  for name in "${SKILLS[@]}"; do
    if [ -e "$CLAUDE_ROOT/$name" ] || [ -L "$CLAUDE_ROOT/$name" ]; then
      warn "$CLAUDE_ROOT/$name also exists; Claude Code loads both $PLUGIN_NAME:$name and $name"
    fi
  done
  printf '\n'
elif [ "$claude_active" -eq 1 ]; then
  if [ "$claude_plugin_disabled" -eq 1 ]; then
    warn "the $PLUGIN_NAME plugin is installed but not enabled in $CLAUDE_HOME/settings.json, so its skills do not load; the personal links below are required instead"
  fi
  check_root "$CLAUDE_ROOT" "Claude Code" 1
else
  printf 'Claude Code (%s)\n' "$CLAUDE_ROOT"
  info "harness not present; skipped"
  printf '\n'
fi
if [ "$codex_active" -eq 1 ] && codex_plugin_enabled; then
  printf 'Codex (user scope) (%s)\n' "$AGENTS_ROOT"
  ok "installed as the $PLUGIN_NAME Codex plugin; its skills load as $PLUGIN_NAME:<skill>, so no links are needed"
  for name in "${SKILLS[@]}"; do
    if [ -e "$AGENTS_ROOT/$name" ] || [ -L "$AGENTS_ROOT/$name" ]; then
      warn "$AGENTS_ROOT/$name also exists; Codex loads both $PLUGIN_NAME:$name from the plugin and the linked copy"
    fi
  done
  printf '\n'
elif [ "$codex_active" -eq 1 ]; then
  check_root "$AGENTS_ROOT" "Codex (user scope)" 1
else
  printf 'Codex (user scope) (%s)\n' "$AGENTS_ROOT"
  info "harness not present; skipped"
  printf '\n'
fi

# Codex also scans $CODEX_HOME/skills. Install never writes there, so one of our names found there
# was put there by hand or another tool; it is an error only when it resolves somewhere other than
# our link.
printf 'Shadowing\n'
shadow_found=0
for name in "${SKILLS[@]}"; do
  seen=''
  distinct=0
  where=''
  for root in "$CLAUDE_ROOT" "$AGENTS_ROOT" "$CODEX_ROOT"; do
    path=$root/$name
    [ -e "$path" ] || [ -L "$path" ] || continue
    target=$(readlink -f -- "$path" 2>/dev/null || true)
    [ -n "$target" ] || target='<unresolvable>'
    where="$where $root"
    case " $seen " in
      *" $target "*) ;;
      *) seen="$seen $target"; distinct=$((distinct + 1)) ;;
    esac
  done
  if [ "$distinct" -gt 1 ]; then
    shadow_found=1
    err "$name resolves to different targets across roots:$seen (seen in$where)"
  fi
done
[ "$shadow_found" -eq 0 ] && ok "no skill name resolves to conflicting targets across roots"
printf '\n'

printf 'Native names\n'
# A skill sharing a name with a harness's own capability displaces it where installed unnamespaced:
# Claude Code runs a personal skill in place of the bundled one (aliases still reach the bundled
# one), and Codex lists both under the one name. Codex keeps its system skills on disk, so those are
# read live; Claude Code compiles its bundled skills into the binary and exposes no list a script
# can read, so its side is checked against the maintained native-names.tsv, which can lag a release.
native_list=$SCRIPT_DIR/native-names.tsv
native_found=0
codex_system=$CODEX_HOME_DIR/skills/.system
if [ -d "$codex_system" ]; then
  system_count=0
  for skill_md in "$codex_system"/*/SKILL.md; do
    [ -f "$skill_md" ] || continue
    system_count=$((system_count + 1))
    sys_name=$(sed -n '2,/^---/{s/^name:[[:space:]]*//p;}' "$skill_md" | head -n 1 | tr -d "\"'" | tr -d '[:space:]')
    if [ -z "$sys_name" ]; then
      sys_name=${skill_md%/SKILL.md}
      sys_name=${sys_name##*/}
    fi
    for name in "${SKILLS[@]}"; do
      if [ "$name" = "$sys_name" ]; then
        native_found=1
        err "$name is also a Codex system skill ($skill_md); Codex lists both under one name"
      fi
    done
  done
  info "read $system_count Codex system skill(s) from $codex_system"
else
  info "no Codex system skills at $codex_system"
fi
if [ -f "$native_list" ]; then
  list_version=''
  while IFS=$'\t' read -r harness kind nname ver || [ -n "$harness" ]; do
    case $harness in ''|'#'*) continue ;; esac
    [ "$harness" = claude-code ] && list_version=$ver
    for name in "${SKILLS[@]}"; do
      if [ "$name" = "$nname" ]; then
        native_found=1
        err "$name is a $harness $kind name (verified on $ver); installed unnamespaced it displaces the harness's own capability"
      fi
    done
  done < "$native_list"
  if command -v claude >/dev/null 2>&1 && [ -n "$list_version" ]; then
    claude_now=$(claude --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1 || true)
    if [ -n "$claude_now" ] && [ "$claude_now" != "$list_version" ]; then
      info "Claude Code bundled names were last verified on $list_version and this is $claude_now; a newer release can add names the list lacks (refresh steps are in $native_list)"
    fi
  fi
else
  warn "no $native_list; Claude Code bundled names cannot be checked"
fi
[ "$native_found" -eq 0 ] && ok "no skill of this plugin reuses a harness-native name"
printf '\n'

printf 'AGENTS.md health\n'

# The canonical global policy lives in neither harness's directory: both are peer consumers and
# each gets an adapter pointing at it. Claude Code reaches a user-scope AGENTS.md through no
# native path -- its discovery walks the ancestors of the working directory, which never reaches
# the home directory -- so ~/.claude/CLAUDE.md holding exactly the import is what loads it.
# doctor only reports what it finds here and never changes any of it.
canonical_policy=$AGENTS_HOME/AGENTS.md
# -ef, so a home reached through a symlink still counts as the user's own.
if [ "$PREFIX" -ef "${HOME:-}" ]; then
  expected_import="@~/.agents/AGENTS.md"
else
  expected_import="@$PREFIX/.agents/AGENTS.md"
fi

# -f follows symlinks, so the link test comes first. The canonical policy is deliberately a copy:
# a symlink means something outside the user's own file decides what loads on every task, and
# updating that target -- a git pull, say -- rewrites their global instructions with no signal.
if [ -L "$canonical_policy" ]; then
  warn "$canonical_policy is a symlink -> $(readlink -- "$canonical_policy" 2>/dev/null || printf '<unresolvable>'); the canonical policy must be a regular file, or updating the link target silently rewrites your global instructions"
elif [ -f "$canonical_policy" ]; then
  ok "canonical global policy: $canonical_policy ($(wc -c < "$canonical_policy") bytes)"
elif [ -e "$canonical_policy" ]; then
  warn "$canonical_policy exists but is not a regular file"
else
  info "no $canonical_policy; no canonical global policy installed (bootstrap one with install.sh --global-agents)"
fi

global_shim=$CLAUDE_HOME/CLAUDE.md
if [ ! -e "$global_shim" ] && [ ! -L "$global_shim" ]; then
  if [ -f "$canonical_policy" ]; then
    err "a global policy exists but $global_shim does not; Claude Code loads no global instructions (it does not read a user-scope AGENTS.md natively)"
  else
    info "$global_shim absent and no canonical policy; no global instructions configured"
  fi
else
  # Exactly one non-blank line, and it is the neutral import. CLAUDE.md is Markdown and has no
  # comment syntax, so a '# note' line is a heading the model reads; that and a second import are
  # each content or a wrong target, not a valid adapter.
  shim_body=$(grep -vE '^[[:space:]]*$' "$global_shim" 2>/dev/null || true)
  substantive=$(printf '%s\n' "$shim_body" | grep -c . || true)
  substantive=${substantive:-0}
  shim_line=${shim_body#"${shim_body%%[![:space:]]*}"}
  shim_line=${shim_line%"${shim_line##*[![:space:]]}"}
  if [ -L "$global_shim" ]; then
    warn "$global_shim is a symlink -> $(readlink -- "$global_shim" 2>/dev/null || printf '<unresolvable>'); the Claude adapter must be a regular file holding only '$expected_import'"
  elif [ "$substantive" -eq 1 ] && [ "$shim_line" = "$expected_import" ]; then
    ok "$global_shim imports the canonical policy ($expected_import) and holds nothing else"
  elif [ "$substantive" -eq 1 ]; then
    warn "$global_shim imports '$shim_line'; it should import '$expected_import' so the canonical policy stays the single maintained source"
  else
    warn "$global_shim holds $substantive non-blank line(s); it should hold only '$expected_import'"
  fi
fi
if [ -e "$CLAUDE_HOME/CLAUDE.local.md" ]; then
  warn "$CLAUDE_HOME/CLAUDE.local.md exists; it competes with AGENTS.md for the global instruction slot"
else
  ok "$CLAUDE_HOME/CLAUDE.local.md absent"
fi

# Claude Code reads a project's AGENTS.md natively from 2.1.277, through a built-in plugin that
# /plugin can disable, so a version check is necessary but not sufficient.
# https://code.claude.com/docs/en/memory#agents-md
older_than() { [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | head -n 1)" = "$1" ]; }
claude_ver=''
if command -v claude >/dev/null 2>&1; then
  claude_ver=$(claude --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1 || true)
  if [ -z "$claude_ver" ]; then
    :
  elif older_than "$claude_ver" 2.1.277; then
    warn "Claude Code $claude_ver predates native project AGENTS.md support (2.1.277+); project instructions need a CLAUDE.md on this version"
  else
    info "Claude Code $claude_ver supports native project AGENTS.md (2.1.277+), unless the built-in plugin that reads it is disabled (/plugin); the first session after an upgrade from 2.1.276 or earlier may miss it"
    if older_than "$claude_ver" 2.1.281; then
      info "before 2.1.281 some sessions, such as on Amazon Bedrock or with telemetry disabled, read CLAUDE.md only; update Claude Code"
    fi
  fi
fi
project_claude=0
for f in "$REPO_ROOT/CLAUDE.md" "$REPO_ROOT/.claude/CLAUDE.md" "$REPO_ROOT/CLAUDE.local.md"; do
  if [ -e "$f" ]; then
    project_claude=1
    warn "$f exists; Claude Code reads it instead of a project AGENTS.md under the default instructionFiles setting"
  fi
done
[ "$project_claude" -eq 0 ] && ok "no project-level CLAUDE.md in this checkout"

settings=$CLAUDE_HOME/settings.json
if [ -f "$settings" ]; then
  # The built-in plugin's id changed in 2.1.285, which reads an entry under either.
  instruction_files=''
  agents_plugin=''
  if command -v jq >/dev/null 2>&1; then
    for id in cc-plugin-agents-md@builtin agents-md@builtin; do
      instruction_files=$(jq -r --arg id "$id" '.pluginConfigs[$id].options.instructionFiles // empty' "$settings" 2>/dev/null || true)
      [ -z "$instruction_files" ] || { agents_plugin=$id; break; }
    done
  fi
  if [ -z "$instruction_files" ]; then
    instruction_files=$(json_string_value "$settings" instructionFiles || true)
  fi
  if [ -n "$agents_plugin" ]; then
    info "pluginConfigs[\"$agents_plugin\"].options.instructionFiles = $instruction_files"
    if [ "$agents_plugin" = cc-plugin-agents-md@builtin ] && [ -n "$claude_ver" ] && older_than "$claude_ver" 2.1.285; then
      warn "Claude Code before 2.1.285 ignores that id; use agents-md@builtin on $claude_ver"
    fi
  elif [ -n "$instruction_files" ]; then
    info "instructionFiles = $instruction_files in $settings"
  else
    info "instructionFiles not set in $settings (default: claude-md-or-agents-md)"
  fi
else
  info "no $settings (instructionFiles default: claude-md-or-agents-md)"
fi

doc_budget=$DEFAULT_DOC_BUDGET
budget_source='default'
codex_config=$CODEX_HOME_DIR/config.toml
if [ -f "$codex_config" ]; then
  section=''
  while IFS= read -r line || [ -n "$line" ]; do
    trimmed=${line#"${line%%[![:space:]]*}"}
    case $trimmed in
      '['*) section=$trimmed; continue ;;
      project_doc_max_bytes*'='*)
        [ -z "$section" ] || continue
        value=${trimmed#*=}
        value=${value%%#*}
        value=${value//[[:space:]]/}
        case $value in
          ''|*[!0-9]*) warn "project_doc_max_bytes in $codex_config is not a plain integer ('$value'); using the default" ;;
          *) doc_budget=$value; budget_source="$codex_config" ;;
        esac
        break
        ;;
    esac
  done < "$codex_config"
fi
info "Codex project_doc_max_bytes budget: $doc_budget bytes (from $budget_source)"

codex_doc=''
if [ -e "$CODEX_HOME_DIR/AGENTS.override.md" ]; then
  codex_doc=$CODEX_HOME_DIR/AGENTS.override.md
elif [ -e "$CODEX_HOME_DIR/AGENTS.md" ]; then
  codex_doc=$CODEX_HOME_DIR/AGENTS.md
fi
if [ -z "$codex_doc" ]; then
  # Optional, so never a warning; and nothing to say where Codex is not installed.
  [ ! -d "$CODEX_HOME_DIR" ] ||
    info "no $CODEX_HOME_DIR/AGENTS.md (nor AGENTS.override.md); Codex has no global instructions"
else
  if [ -L "$codex_doc" ]; then
    info "$codex_doc is a symlink -> $(readlink -f -- "$codex_doc" 2>/dev/null || printf '<unresolvable>')"
  else
    info "$codex_doc is a regular file"
  fi
  # Reported, never scored. The global file is loaded through its own code path and does not draw
  # on project_doc_max_bytes, so its size cannot starve a project of instructions; that budget is
  # consumed only by the project-level documents found walking up from the working directory.
  if [ -r "$codex_doc" ] && [ -f "$codex_doc" ]; then
    info "$codex_doc is $(wc -c < "$codex_doc") bytes (loaded separately; does not consume the $doc_budget-byte project budget)"
  else
    err "$codex_doc is not a readable regular file"
  fi
  # One canonical source: Codex should read the same bytes as Claude Code, not a second copy that
  # drifts. Reported, never repaired -- install.sh --global-agents is what changes it.
  codex_target=$(readlink -f -- "$codex_doc" 2>/dev/null || true)
  if [ -f "$canonical_policy" ]; then
    canonical_real=$(readlink -f -- "$canonical_policy" 2>/dev/null || printf '%s' "$canonical_policy")
    if [ "$codex_target" = "$canonical_real" ]; then
      ok "Codex reads the canonical policy ($codex_doc -> $canonical_real)"
    elif cmp -s -- "$codex_doc" "$canonical_policy"; then
      warn "$codex_doc is a separate copy of $canonical_policy with identical contents; it will drift (install.sh --global-agents --replace-global relinks it)"
    else
      warn "$codex_doc is a second, independently maintained global policy that differs from $canonical_policy; the two harnesses are running different rules"
    fi
  fi
  if [ "$codex_doc" = "$CODEX_HOME_DIR/AGENTS.override.md" ] && [ -e "$CODEX_HOME_DIR/AGENTS.md" ]; then
    warn "$codex_doc takes precedence for Codex, so $CODEX_HOME_DIR/AGENTS.md is never read"
  fi
fi
printf '\n'

# OpenCode reads <config>/opencode/AGENTS.md and, without it, falls back to ~/.claude/CLAUDE.md,
# which here holds only an import line OpenCode does not follow.
OPENCODE_DIR=$PREFIX/.config/opencode
if [ "$PREFIX_GIVEN" -eq 0 ] && [ -n "${XDG_CONFIG_HOME:-}" ]; then
  OPENCODE_DIR=$XDG_CONFIG_HOME/opencode
fi
if [ -d "$OPENCODE_DIR" ] || command -v opencode >/dev/null 2>&1; then
  printf 'OpenCode global policy (%s)\n' "$OPENCODE_DIR/AGENTS.md"
  opencode_target=$(readlink -f -- "$OPENCODE_DIR/AGENTS.md" 2>/dev/null || true)
  canonical_real=$(readlink -f -- "$canonical_policy" 2>/dev/null || printf '%s' "$canonical_policy")
  if [ ! -e "$OPENCODE_DIR/AGENTS.md" ] && [ ! -f "$canonical_policy" ]; then
    info "no $OPENCODE_DIR/AGENTS.md; OpenCode has no global instructions"
  elif [ ! -e "$OPENCODE_DIR/AGENTS.md" ]; then
    warn "no $OPENCODE_DIR/AGENTS.md; OpenCode falls back to ~/.claude/CLAUDE.md (install.sh --global-agents links it)"
  elif [ "$opencode_target" = "$canonical_real" ]; then
    ok "OpenCode reads the canonical policy ($OPENCODE_DIR/AGENTS.md -> $canonical_real)"
  else
    warn "$OPENCODE_DIR/AGENTS.md is not a link to $canonical_policy; OpenCode runs different rules"
  fi
  printf '\n'
fi

# Antigravity loads all four of these files, a target that several of them link to only once, and
# cuts one that is over its limit.
AGY_DIR=$PREFIX/.gemini/config
if [ -d "$AGY_DIR" ] || command -v agy >/dev/null 2>&1; then
  printf 'Antigravity global policy (%s)\n' "$AGY_DIR/AGENTS.md"
  agy_link=''
  agy_others=()
  for f in "$AGY_DIR"/{AGENTS,GEMINI}.md "$PREFIX"/.gemini/{AGENTS,GEMINI}.md; do
    [ -f "$f" ] && [ -s "$f" ] || continue
    if [ "$f" -ef "$canonical_policy" ]; then agy_link=${agy_link:-$f}; else agy_others+=("$f"); fi
  done
  if [ -n "$agy_link" ]; then
    ok "Antigravity reads the canonical policy ($agy_link -> $(readlink -f -- "$agy_link"))"
    if [ "$(wc -c < "$canonical_policy")" -gt "$AGY_RULE_BYTES" ]; then
      warn "$canonical_policy is over $AGY_RULE_BYTES bytes; Antigravity cuts the rest off (move detail into policy modules)"
    fi
  elif [ -f "$canonical_policy" ]; then
    warn "no link to $canonical_policy at $AGY_DIR/AGENTS.md; Antigravity does not load it (install.sh --global-agents links it)"
  elif [ "${#agy_others[@]}" -eq 0 ]; then
    info "no $AGY_DIR/AGENTS.md; Antigravity has no global instructions"
  fi
  for f in ${agy_others[@]+"${agy_others[@]}"}; do
    info "$f loads in Antigravity as global instructions of its own"
  done
  printf '\n'
fi

printf 'Result: %d error(s), %d warning(s)\n' "$ERRORS" "$WARNINGS"
[ "$ERRORS" -eq 0 ] || exit 1
exit 0
