#!/usr/bin/env bash
# Offloads work to another machine over SSH, in an unprivileged account made for it. The owner approves
# every offload in chat first: what starts work there takes their words in --approved and logs them.
#   remote-work.sh push  --approved "<owner's words>"               copy this repository's HEAD there
#   remote-work.sh run   --approved "<owner's words>" -- <command>  run it in this repository's copy
#   remote-work.sh start --approved "<owner's words>" -- <command>  the same, detached; prints a job name
#   remote-work.sh log|stop <job>   read a detached job's output and state, or end it
#   remote-work.sh fetch            bring its branches back as refs/remotes/<machine>/*
#   remote-work.sh clean [--with-ignored]  delete the copy there, once all of its commits are here
#   remote-work.sh status           load, memory, free space, jobs, T3 Code
#   remote-work.sh pair             print a one-time T3 Code pairing link (for the owner's own terminal)
# Only committed work travels: no uncommitted edits, ignored files (.env) or LFS contents.
# The machine is described in ~/.config/remote-work/config (REMOTE_WORK_CONFIG names another file), a
# shell file: REMOTE_HOST=user@host, and optionally REMOTE_NAME, REMOTE_KEY, REMOTE_PASSPHRASE_FILE and
# REMOTE_NOTE (Markdown on how that machine differs, put before the instructions agents there read).
set -euo pipefail

config=${REMOTE_WORK_CONFIG:-$HOME/.config/remote-work/config}
state=${XDG_STATE_HOME:-$HOME/.local/state}/remote-work

usage() {
  sed -n '2,/^set -/p' "${BASH_SOURCE[0]}" | sed '$d; s/^# \{0,1\}//' >&2
  exit 2
}

# ssh runs this script again as its askpass program, and git runs it as its ssh.
if [ -n "${REMOTE_WORK_ASKPASS:-}" ]; then exec cat "$REMOTE_WORK_ASKPASS"; fi
case ${1:-} in '' | -h | --help) usage ;; esac
if [ ! -r "$config" ]; then
  echo "remote-work: no machine is set up: $config is missing (the remote-worker skill, references/setup.md)" >&2
  exit 1
fi
# shellcheck source=/dev/null
. "$config"
host=${REMOTE_HOST:?missing in $config}
machine=${REMOTE_NAME:-${host#*@}}
[[ $machine =~ ^[A-Za-z0-9][A-Za-z0-9.-]*$ ]] || {
  echo "remote-work: REMOTE_NAME takes letters, digits, dots and hyphens" >&2
  exit 1
}
self=$(readlink -f "${BASH_SOURCE[0]}")
# shellcheck disable=SC2029  # what the remote side must expand arrives quoted
remote() {
  local options=(-o ConnectTimeout=10 -o ServerAliveInterval=30)
  [ -z "${REMOTE_KEY:-}" ] || options+=(-i "$REMOTE_KEY" -o IdentitiesOnly=yes)
  if [ -n "${REMOTE_PASSPHRASE_FILE:-}" ]; then
    # Keys only, or a refused key would send the passphrase to a password prompt.
    options+=(-o PasswordAuthentication=no -o KbdInteractiveAuthentication=no)
    REMOTE_WORK_ASKPASS=$REMOTE_PASSPHRASE_FILE SSH_ASKPASS=$self SSH_ASKPASS_REQUIRE=force ssh "${options[@]}" "$@"
  else
    ssh "${options[@]}" "$@"
  fi
}
if [ -n "${REMOTE_WORK_SSH:-}" ]; then
  unset REMOTE_WORK_SSH
  remote "$@"
  exit
fi
# GIT_SSH_COMMAND, since the owner's core.sshCommand would win over GIT_SSH.
GIT_SSH_COMMAND=$(printf %q "$self")
export GIT_SSH_COMMAND GIT_SSH_VARIANT=ssh

# A login shell there, so its tools are on PATH; the script comes on stdin, its arguments quoted.
remote_script() { remote "$host" "bash -l -s -- $(printf '%q ' "$@")"; }

host_note() {
  cat <<'NOTE'
# This machine takes offloaded work

You work in an unprivileged account on a machine that other services share, on work its owner approved for it. Where the
instructions below name something of the owner's own computer, this note wins.

- Work in `~/work/<project>`, with temporary files in `~/tmp`.
- Commit on a branch and stop there: the owner's computer fetches the branch, checks it and publishes it.
- There is no `sudo`. Report a missing system package instead of working around it.
- Leave every service, port and file outside this account alone, and do not offload work from here to another machine.

NOTE
  [ -z "${REMOTE_NOTE:-}" ] || cat "$REMOTE_NOTE"
}

verb=${1:-}
[ $# -gt 0 ] && shift
approved=
if [ "${1:-}" = --approved ]; then
  approved=${2:-}
  shift 2 || usage
fi
[ "${1:-}" = -- ] && shift

case $verb in
  push | run | start)
    if [ -z "${approved//[[:space:]]/}" ]; then
      echo "remote-work: the owner must approve this offload in chat; pass their words in --approved" >&2
      exit 3
    fi
    ;;
esac
case $verb in
  push | run | start | fetch | clean)
    top=$(git rev-parse --path-format=absolute --git-common-dir)
    name=$(basename "$(dirname "$top")" | tr -c 'A-Za-z0-9._\n-' '-')
    ;;
esac
case $verb in
  run | start) [ $# -gt 0 ] || usage ;;
  log | stop) [[ ${1:-} =~ ^rw-[0-9a-z-]+$ ]] || usage ;;
esac
if [ -n "$approved" ]; then
  umask 077 # a logged command can hold something private
  mkdir -p "$state"
  printf '%s\t%s\t%s\t%s\t%s\n' "$(date -u +%FT%TZ)" "$verb" "${name:-}" "${approved//[$'\t\n']/ }" "$*" >>"$state/approvals.tsv"
fi

case $verb in
  push)
    branch=$(git symbolic-ref --quiet --short HEAD) || {
      echo "remote-work: check out a branch first" >&2
      exit 1
    }
    [ -z "$(git status --porcelain)" ] || echo "remote-work: uncommitted changes stay here" >&2
    remote_script "$name" "$branch" "$(git config user.name)" "$(git config user.email)" \
      "$(git remote get-url origin 2>/dev/null | sed -E 's#^(https?://)[^/@]*@#\1#')" <<'REMOTE'
set -e
dir=$HOME/work/$1
[ -d "$dir/.git" ] || git init -q -b "$2" "$dir"
cd "$dir"
git config user.name "$3"
git config user.email "$4"
git config receive.denyCurrentBranch updateInstead
# The address only identifies the project (T3 Code matches on it): no GitHub login is kept there.
[ -z "$5" ] || git remote get-url origin >/dev/null 2>&1 || git remote add origin "$5"
REMOTE
    # send-pack, not push: hooks and LFS uploads are for publishing, and this is a copy to our own machine.
    REMOTE_WORK_SSH=1 git send-pack "$host:work/$name" "refs/heads/$branch:refs/heads/$branch"
    # The push moves only the branch: check it out too, unless edits left there would be mixed in.
    remote_script "$name" "$branch" <<'REMOTE'
set -e
cd ~/work/"$1"
# No early `exit 0`: a login shell then runs ~/.bash_logout, whose status would replace it.
if [ "$(git symbolic-ref --quiet --short HEAD)" != "$2" ]; then
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    echo "remote-work: the copy there has uncommitted edits on another branch: commit them there first" >&2
    exit 1
  fi
  git checkout -q "$2" --
fi
REMOTE
    echo "$machine:~/work/$name is at $(git rev-parse --short HEAD) ($branch)"
    # Agents there read the note first, then the owner's own instructions.
    mkdir -p "$state/instructions"
    host_note >"$state/instructions/HOST.md"
    files=(-C "$state/instructions" HOST.md)
    [ ! -f "$HOME/.agents/AGENTS.md" ] || files+=(-C "$HOME/.agents" AGENTS.md)
    [ ! -d "$HOME/.agents/policy" ] || files+=(-C "$HOME/.agents" policy)
    tar -chf - "${files[@]}" | remote "$host" 'set -e
      mkdir -p ~/.agents ~/.claude
      tar -C ~/.agents -xf -
      touch ~/.agents/AGENTS.md
      cat ~/.agents/HOST.md ~/.agents/AGENTS.md >~/.claude/CLAUDE.md
      if [ -d ~/.codex ]; then cp ~/.claude/CLAUDE.md ~/.codex/AGENTS.md; fi
      if [ -d ~/.gemini ]; then mkdir -p ~/.gemini/config && cp ~/.claude/CLAUDE.md ~/.gemini/config/AGENTS.md; fi'
    ;;
  run | start)
    job=rw-$(date -u +%m%d-%H%M%S)-$$
    remote_script "$verb" "$job" "$name" "$@" <<'REMOTE'
set -e
verb=$1 job=$2 dir=$HOME/work/$3
shift 3
[ -d "$dir" ] || { echo "no copy of this repository there: push first" >&2; exit 1; }
export XDG_RUNTIME_DIR=/run/user/$(id -u)
# systemd expands $NAME in the arguments and turns $$ into $ (--expand-environment=no needs version 254).
set -- "${@//\$/\$\$}"
unit=(systemd-run --user --quiet --unit="$job" --working-directory="$dir" --setenv=PATH="$PATH" --setenv=TMPDIR="$TMPDIR")
if [ "$verb" = run ]; then
  echo "remote-work: job $job (if the connection drops, end it with: stop $job)" >&2
  exec "${unit[@]}" --collect --wait --pipe -- "$@" </dev/null
fi
mkdir -p ~/jobs
"${unit[@]}" --remain-after-exit -p StandardOutput="append:$HOME/jobs/$job.log" -p StandardError="append:$HOME/jobs/$job.log" -- "$@"
echo "$job"
REMOTE
    ;;
  log)
    remote_script "$1" <<'REMOTE'
export XDG_RUNTIME_DIR=/run/user/$(id -u)
[ -f ~/jobs/"$1".log ] || { echo "no detached job named $1 there" >&2; exit 1; }
tail -n 200 ~/jobs/"$1".log
if [ "$(systemctl --user show "$1" -p LoadState --value)" != loaded ]; then
  echo "its unit is gone: it was stopped, or the machine restarted. The log above is all there is"
  exit 1
fi
systemctl --user show "$1" -p ActiveState,SubState,Result,ExecMainStatus | tr '\n' ' '
echo
REMOTE
    ;;
  stop)
    remote_script "$1" <<'REMOTE'
export XDG_RUNTIME_DIR=/run/user/$(id -u)
systemctl --user stop "$1" || exit
systemctl --user reset-failed "$1" 2>/dev/null
echo "stopped $1"
REMOTE
    ;;
  # --no-prune: after a clean, a fetched branch exists only here.
  fetch) REMOTE_WORK_SSH=1 git fetch --no-tags --no-prune "$host:work/$name" "+refs/heads/*:refs/remotes/$machine/*" ;;
  clean)
    # Asks what is there, and deletes only when nothing would be lost. Ignored files (build output, but
    # also results) are listed first and go only with --with-ignored.
    tips=$(remote_script "$name" "${1:-}" <<'REMOTE'
set -e
cd ~/work/"$1"
keep() {
  echo "remote-work: nothing deleted: the copy there $1" >&2
  exit 1
}
export XDG_RUNTIME_DIR=/run/user/$(id -u)
for unit in $(systemctl --user list-units 'rw-*' --state=running --no-legend --plain 2>/dev/null | awk '{print $1}'); do
  [ "$(systemctl --user show "$unit" -p WorkingDirectory --value)" != "$PWD" ] || keep "is in use by $unit"
done
[ -z "$(git status --porcelain --untracked-files=all)" ] || keep "holds uncommitted files"
[ -z "$(git stash list)" ] || keep "holds a stash"
[ "$(git worktree list | wc -l)" -eq 1 ] || keep "has worktrees"
ignored=$(git status --porcelain --ignored | sed -n 's/^!! /  /p')
if [ -n "$ignored" ] && [ "$2" != --with-ignored ]; then
  printf '%s\n' "$ignored" | head -20 >&2
  keep "holds the ignored files above; if none is wanted: clean --with-ignored"
fi
{
  git rev-parse HEAD
  git for-each-ref --format='%(objectname)'
} | sort -u
REMOTE
    )
    for tip in $tips; do
      git cat-file -e "$tip" 2>/dev/null || {
        echo "remote-work: nothing deleted: $tip is only there (fetch brings branches; a tag or a detached commit needs a branch first)" >&2
        exit 1
      }
    done
    remote_script "$name" <<'REMOTE'
rm -rf -- ~/work/"${1:?}"
REMOTE
    echo "deleted $machine:~/work/$name"
    ;;
  status)
    remote_script <<'REMOTE'
export XDG_RUNTIME_DIR=/run/user/$(id -u)
uptime
free -g | sed -n '1,2p'
df -h ~ | cat
[ ! -d ~/bulk/ ] || df -h ~/bulk/ | tail -1
systemctl --user list-units 'rw-*' --all --no-legend --plain
echo "t3code: $(systemctl --user is-active t3code.service || true)"
ls ~/work 2>/dev/null || true
REMOTE
    ;;
  pair)
    # t3 prints an address of its own choice: put the one this computer reaches in its place.
    remote "$host" 'bash -lc "t3 pair --ttl 15m"' |
      sed -nE "s#^(Pairing URL: http://)[^:/]+#\\1${host#*@}#p; /^(Token|Expires):/p"
    ;;
  *) usage ;;
esac
