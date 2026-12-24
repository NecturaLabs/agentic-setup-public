#!/usr/bin/env bash
# Tests skills/remote-worker/scripts/remote-work.sh offline: a stand-in ssh runs the remote side here
# under a second HOME, and a stand-in systemd-run expands variables the way the real one does.
# SC2016: the single-quoted programs are for the remote shell, which expands them.
# shellcheck disable=SC2016
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
CMD=${SCRIPT_DIR%/*}/skills/remote-worker/scripts/remote-work.sh
base=${RUNNER_TEMP:-${TMPDIR:-/tmp}}
mkdir -p "$base"
work=$(mktemp -d "$base/remote-work-test.XXXXXX")
trap 'rm -rf "$work"' EXIT

pass=0
failn=0
check() { # check <what> <got> <want>
  if [ "$2" = "$3" ]; then
    pass=$((pass + 1))
  else
    failn=$((failn + 1))
    printf 'FAIL %s: got %q, want %q\n' "$1" "$2" "$3" >&2
  fi
}

far=$work/far
mkdir -p "$work/bin" "$work/near/.agents/policy" "$far/tmp" "$work/project"
cat >"$work/bin/ssh" <<'STUB'
#!/usr/bin/env bash
# Drops the options and the host, then runs the command as the far machine's login shell would.
while [ $# -gt 0 ]; do
  case $1 in
    -o | -i | -p) shift 2 ;;
    -*) shift ;;
    *) break ;;
  esac
done
shift
export HOME=$FAR_HOME TMPDIR=$FAR_HOME/tmp
unset GIT_SSH_COMMAND GIT_SSH_VARIANT REMOTE_WORK_SSH
cd "$HOME" || exit 1
exec bash -c "$*"
STUB
cat >"$work/bin/systemd-run" <<'STUB'
#!/usr/bin/env bash
while [ $# -gt 0 ]; do
  case $1 in
    --) shift; break ;;
    --working-directory=*) cd "${1#*=}" || exit 1 ;;
    -p) shift ;;
  esac
  shift
done
args=()
for a in "$@"; do args+=("$(perl -pe 's/\$\$|\$\{\w+\}/$& eq "\$\$" ? "\$" : ""/ge' <<<"$a")"); done
exec "${args[@]}"
STUB
chmod +x "$work/bin/ssh" "$work/bin/systemd-run"
export PATH="$work/bin:$PATH" FAR_HOME=$far HOME=$work/near XDG_STATE_HOME=$work/state
export REMOTE_WORK_CONFIG=$work/config GIT_CONFIG_GLOBAL=$work/gitconfig GIT_CONFIG_NOSYSTEM=1
printf '[user]\n\tname = Test\n\temail = test@example.com\n[init]\n\tdefaultBranch = main\n[fetch]\n\tprune = true\n[core]\n\tsshCommand = false\n' >"$work/gitconfig"
# Ubuntu's clears the console when a login shell exits, which fails without a terminal.
echo '[ -x /bin/sh ] && false' >"$far/.bash_logout"
echo 'the rules' >"$HOME/.agents/AGENTS.md"
echo 'this machine has no GPU' >"$work/note.md"
cd "$work/project" || exit 1
git init -q
echo one >a.txt
git add a.txt
git commit -qm one
git remote add origin https://name:secret@git.example.com/project.git

"$CMD" status >/dev/null 2>"$work/err"
check 'no config: refuses' $? 1
check 'no config: names the guide' "$(grep -c 'references/setup.md' "$work/err")" 1
printf 'REMOTE_HOST=agent@worker\nREMOTE_NAME=worker\nREMOTE_NOTE=%q\n' "$work/note.md" >"$REMOTE_WORK_CONFIG"

for verb in push run start; do
  "$CMD" $verb -- touch "$work/ran" 2>/dev/null
  check "$verb without approval" $? 3
  "$CMD" $verb --approved '  ' -- touch "$work/ran" 2>/dev/null
  check "$verb with blank approval" $? 3
done
check 'nothing ran or was sent' "$(ls "$far")" tmp

"$CMD" push --approved 'yes, run it there' >/dev/null 2>&1
check 'push' $? 0
check 'push: the files are there' "$(cat "$far/work/project/a.txt")" one
check 'push: no password in the address' "$(git -C "$far/work/project" remote get-url origin)" https://git.example.com/project.git
check 'push: note, then rules' "$(grep -nE 'takes offloaded work|no GPU|the rules' "$far/.claude/CLAUDE.md" | cut -d: -f2 | tr '\n' '|')" \
  '# This machine takes offloaded work|this machine has no GPU|the rules|'
check 'push: nothing for agents that are not there' "$(ls -d "$far/.codex" "$far/.gemini" 2>/dev/null)" ''
check 'approval is logged' "$(cut -f2-4 "$XDG_STATE_HOME/remote-work/approvals.tsv")" "$(printf 'push\tproject\tyes, run it there')"
check 'the log is private' "$(stat -c %a "$XDG_STATE_HOME/remote-work/approvals.tsv")" 600

got=$("$CMD" run --approved yes -- bash -c 'x=1; echo "[${x}] a  b"; exit 7' 2>/dev/null)
check 'run: exit status' $? 7
check 'run: arguments arrive unchanged' "$got" '[1] a  b'

mkdir "$far/.codex" "$far/.gemini"
git checkout -qb feat
echo two >a.txt
git commit -qam two
"$CMD" push --approved yes >/dev/null 2>&1
check 'push: Codex and Antigravity get the same' "$(cat "$far/.codex/AGENTS.md" "$far/.gemini/config/AGENTS.md" | grep -c 'the rules')" 2
check 'push of another branch checks it out' "$(cat "$far/work/project/a.txt")" two
echo edit >"$far/work/project/a.txt"
git checkout -q main
"$CMD" push --approved yes >/dev/null 2>&1
check 'push over uncommitted edits refuses' $? 1
check 'and keeps them' "$(cat "$far/work/project/a.txt")" edit

"$CMD" clean >/dev/null 2>&1
check 'clean with uncommitted edits refuses' $? 1
git -C "$far/work/project" commit -qam three
"$CMD" clean >/dev/null 2>&1
check 'clean with an unfetched commit refuses' $? 1
check 'and the copy is still there' "$(cat "$far/work/project/a.txt")" edit
git -C "$far/work/project" commit -q --amend -m rewritten
"$CMD" fetch 2>/dev/null
check 'fetch' "$(git log -1 --format=%s worker/feat)" rewritten
git -C "$far/work/project" commit -q --amend -m again
"$CMD" fetch 2>/dev/null
check 'fetch of a rewritten branch' "$(git log -1 --format=%s worker/feat)" again
git -C "$far/work/project" tag -am x only-there
"$CMD" clean >/dev/null 2>&1
check 'clean with a tag that is only there refuses' $? 1
git -C "$far/work/project" tag -d only-there >/dev/null
git -C "$far/work/project" checkout -q --detach
git -C "$far/work/project" commit -q --allow-empty -m detached
"$CMD" clean >/dev/null 2>&1
check 'clean with a detached commit refuses' $? 1
git -C "$far/work/project" checkout -q feat
echo out >"$far/work/project/.git/info/exclude"
echo result >"$far/work/project/out"
"$CMD" clean >/dev/null 2>"$work/err"
check 'clean with ignored files refuses' $? 1
check 'and lists them' "$(grep -c '^  out$' "$work/err")" 1
"$CMD" clean --with-ignored >/dev/null 2>&1
check 'clean once all is fetched' "$?$(ls "$far/work")" 0
"$CMD" push --approved yes >/dev/null 2>&1
"$CMD" fetch 2>/dev/null
check 'a fetched branch outlives the copy it came from' "$(git log -1 --format=%s worker/feat)" again

echo "remote-work-guard: $pass passed, $failn failed"
[ "$failn" -eq 0 ]
