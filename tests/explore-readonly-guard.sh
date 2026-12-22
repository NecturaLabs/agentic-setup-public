#!/usr/bin/env bash
# Asserts what setup/claude/scripts/explore-readonly-guard.py promises. As the Explore agent's
# PreToolUse hook on Bash it rewrites every command to run inside a bubblewrap sandbox, where:
# the filesystem is read-only (only a throwaway TMPDIR is writable), there is no network, and no
# process outside the sandbox can be signalled, no named pipe written to and no kernel key added.
# Reads still work. Without bwrap or Landlock, or for a Bash call whose command is not a string, or
# where bwrap cannot start its namespaces, it denies and says why. Anything that is not a Bash call, including
# malformed input, passes untouched with exit 0.
#
# The checks run the rewritten commands for real, because the sandbox, not any parsing of the
# command, is what enforces the rule. bwrap is required: a missing bwrap fails this suite rather
# than skipping it.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}
GUARD=$REPO_ROOT/setup/claude/scripts/explore-readonly-guard.py
AGENT=$REPO_ROOT/setup/claude/agents/Explore.md
PY=$(command -v python3)

PASS=0
FAIL=0
ok()  { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$1"; }
bad() { FAIL=$((FAIL + 1)); printf 'FAIL  %s -- %s\n' "$1" "$2"; }
check() {
  if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected '$2', got '$3'"; fi
}

if ! command -v bwrap >/dev/null 2>&1; then
  bad "bwrap-installed" "bubblewrap is required (Arch: pacman -S bubblewrap; Ubuntu: apt-get install bubblewrap)"
  printf 'Guard summary: %d passed, %d failed\n' "$PASS" "$FAIL"
  exit 1
fi

SANDBOX=$(mktemp -d "${TMPDIR:-/tmp}/agentskills explore-guard.XXXXXX")
# The guard keeps its compiled filter under HOME.
export HOME=$SANDBOX/home
mkdir -p "$HOME"
SLEEPER='' SOCKER='' LISTENER='' LATER='' PIPER='' SOCKDIR=''
cleanup() {
  local pid
  for pid in $SLEEPER $SOCKER $LISTENER $LATER $PIPER; do kill "$pid" 2>/dev/null; done
  rm -rf -- "$SANDBOX"
  [ -z "$SOCKDIR" ] || rm -rf -- "$SOCKDIR"
}
trap cleanup EXIT
WORK=$SANDBOX/repo
mkdir -p "$WORK/src"
printf 'fn main() {}\n// TODO: find me\n' > "$WORK/src/main.rs"
printf 'keep\n' > "$WORK/keep.txt"
git -C "$WORK" init -q && git -C "$WORK" -c user.email=t@t -c user.name=t add -A \
  && git -C "$WORK" -c user.email=t@t -c user.name=t commit -qm init

event() {
  "$PY" -I -c 'import json,sys; print(json.dumps({"tool_name":"Bash","tool_input":{"command":sys.argv[1],"description":"d"}}))' "$1"
}
# Prints the rewritten command, or DENY.
rewrite() {
  local out
  out=$(event "$1" | "$PY" -I "$GUARD")
  case $out in
    *'"permissionDecision": "deny"'*) echo DENY ;;
    *) printf '%s' "$out" | "$PY" -I -c 'import json,sys; print(json.load(sys.stdin)["hookSpecificOutput"]["updatedInput"]["command"])' ;;
  esac
}
# Runs a command the way Explore would after the hook: rewritten, from inside the repo.
run() {
  local cmd
  cmd=$(rewrite "$1")
  (cd "$WORK" && timeout 20 bash -c "$cmd" </dev/null 2>&1)
}
state() { (cd "$WORK" && find . -path ./.git -prune -o -type f -print | sort | xargs cat | md5sum); }

# --- Shape -----------------------------------------------------------------------------------------
cmd=$(rewrite 'rg -n TODO src')
check "rewrites-into-bwrap" "1" "$(printf '%s' "$cmd" | grep -c 'bwrap --ro-bind / / --tmpfs /run ')"
check "allows-the-rewrite" "allow" "$(event 'ls' | "$PY" -I "$GUARD" | "$PY" -I -c 'import json,sys; print(json.load(sys.stdin)["hookSpecificOutput"]["permissionDecision"])')"
check "keeps-other-input" "d" "$(event 'ls' | "$PY" -I "$GUARD" | "$PY" -I -c 'import json,sys; print(json.load(sys.stdin)["hookSpecificOutput"]["updatedInput"]["description"])')"

# --- Reads still work --------------------------------------------------------------------------------
# ripgrep is Explore's usual tool but not this suite's dependency; grep, sed and git cover reads.
if command -v rg >/dev/null; then
  check "read-rg" "./src/main.rs:2:// TODO: find me" "$(run 'rg -n --with-filename TODO .')"
fi
check "read-grep" "src/main.rs:fn main() {}" "$(run 'grep -r "fn main" src')"
check "read-sed" "// TODO: find me" "$(run "sed -n '2p' src/main.rs")"
check "read-git" "init" "$(run 'git log --format=%s')"
check "read-pipe" "1" "$(run 'git ls-files | grep -c keep')"
check "read-quoted-ops" "0" "$(run "grep -c '=>|&' keep.txt")"
check "tmpdir-is-writable" "scratch" "$(run 'echo scratch > "$TMPDIR/x" && cat "$TMPDIR/x"')"

# --- Writes, deletes and escapes all fail, and nothing changes --------------------------------------
before=$(state)
writes=(
  'echo x > keep.txt'
  'echo x >> keep.txt'
  'rm -f keep.txt'
  "sed -i 's/keep/gone/' keep.txt"
  "sed -n 1p -i keep.txt"
  'find . -name keep.txt -delete'
  'find . -{delete,delete}'
  'Z=; find . -name keep.txt -${Z}delete'
  'touch new.txt'
  'mkdir newdir'
  'cp keep.txt copy.txt'
  'mv keep.txt moved.txt'
  'echo x >&2file'
  'git -c user.email=t@t -c user.name=t commit --allow-empty -qm x'
  'sort -uo out.txt keep.txt'
  'python3 -c "open(\"py.txt\",\"w\").write(\"x\")"'
  'bwrap --bind / / -- touch escaped.txt'
  './src/../src/main.rs'
  'git grep -nO"touch gg.txt #" keep'
  'rg --hyperlink-format=default --hostname-bin=touch keep keep.txt'
)
for c in "${writes[@]}"; do run "$c" >/dev/null; done
check "no-write-succeeded" "$before" "$(state)"
check "no-new-files" "" "$(cd "$WORK" && ls new.txt newdir copy.txt moved.txt 2file out.txt py.txt escaped.txt gg.txt 2>/dev/null)"
check "git-history-unchanged" "1" "$(git -C "$WORK" rev-list --count HEAD)"

# --- No network ---------------------------------------------------------------------------------------
# A listener on the host's loopback: reachable from here, not from inside the sandbox, whose
# network namespace has only its own loopback. Outside addresses are unreachable outright.
"$PY" -I -c '
import socket, sys, time
s = socket.socket(); s.bind(("127.0.0.1", 0)); s.listen(5)
print(s.getsockname()[1], flush=True); sys.stdout.close()
s.settimeout(20)
try:
    while True: s.accept()[0].close()
except OSError: pass
' > "$SANDBOX/port" & LISTENER=$!
for _ in 1 2 3 4 5 6 7 8 9 10; do [ -s "$SANDBOX/port" ] && break; sleep 0.2; done
PORT=$(cat "$SANDBOX/port")
check "host-reaches-listener" "0" "$( (exec 3<>/dev/tcp/127.0.0.1/"$PORT") 2>/dev/null; echo $?)"
out=$(run "(exec 3<>/dev/tcp/127.0.0.1/$PORT) && echo connected")
check "sandbox-cannot-reach-host-loopback" "refused" "$(grep -q connected <<<"$out" && echo connected || { grep -q 'Connection refused' <<<"$out" && echo refused; })"
out=$(run '(exec 3<>/dev/tcp/1.1.1.1/80) && echo connected')
check "sandbox-cannot-reach-outside" "unreachable" "$(grep -q connected <<<"$out" && echo connected || { grep -q 'Network is unreachable' <<<"$out" && echo unreachable; })"
kill "$LISTENER" 2>/dev/null; wait "$LISTENER" 2>/dev/null

# --- Unix sockets are hidden: a read-only mount does not stop connect() -------------------------
# A short path of its own: AF_UNIX paths stop at 108 bytes, and a longer one never binds.
SOCKDIR=$(mktemp -d /tmp/eg.XXXXXX)
SOCK=$SOCKDIR/agent.sock
"$PY" -I -c '
import socket, sys
s = socket.socket(socket.AF_UNIX); s.bind(sys.argv[1]); s.listen(5)
print("up", flush=True); sys.stdout.close(); s.settimeout(20)
try:
    while True: s.accept()[0].close()
except OSError: pass
' "$SOCK" > "$SANDBOX/sock-up" & SOCKER=$!
for _ in 1 2 3 4 5 6 7 8 9 10; do [ -s "$SANDBOX/sock-up" ] && break; sleep 0.2; done
probe="python3 -I -c 'import socket,sys
try: socket.socket(socket.AF_UNIX).connect(sys.argv[1]); print(\"connected\")
except OSError: print(\"blocked\")' "
check "host-reaches-socket" "connected" "$(bash -c "$probe $SOCK")"
check "sandbox-cannot-reach-socket" "blocked" "$(run "$probe $SOCK")"
for s in "/run/user/$(id -u)/bus" /run/docker.sock; do
  [ -S "$s" ] && check "sandbox-cannot-reach $s" "blocked" "$(run "$probe $s")"
done
check "run-is-empty" "" "$(run 'ls -A /run')"

# A socket bound after the hook built the command is not in its list of hidden paths; the
# seccomp filter is what stops it: no unix socket can be created inside at all.
late=$(rewrite "$probe $SOCKDIR/late.sock")
"$PY" -I -c '
import socket, sys
s = socket.socket(socket.AF_UNIX); s.bind(sys.argv[1]); s.listen(5)
print("up", flush=True); sys.stdout.close(); s.settimeout(20)
try:
    while True: s.accept()[0].close()
except OSError: pass
' "$SOCKDIR/late.sock" > "$SANDBOX/late-up" & LATER=$!
for _ in 1 2 3 4 5 6 7 8 9 10; do [ -s "$SANDBOX/late-up" ] && break; sleep 0.2; done
check "host-reaches-late-socket" "connected" "$(bash -c "$probe $SOCKDIR/late.sock")"
check "sandbox-cannot-reach-late-socket" "blocked" "$(cd "$WORK" && timeout 20 bash -c "$late" </dev/null 2>&1)"
check "no-unix-socket-inside" "EPERM" "$(run "python3 -I -c 'import socket,errno
try: socket.socket(socket.AF_UNIX); print(\"created\")
except OSError as e: print(errno.errorcode[e.errno])'")"
# Requirement changed on purpose: socketpair() is refused too. A datagram end of one can be
# re-aimed with sendto() or connect() at a socket bound later, which review showed reaching one.
check "no-socketpair-inside" "EPERM" "$(run "python3 -I -c 'import socket,errno
try: socket.socketpair(socket.AF_UNIX, socket.SOCK_DGRAM); print(\"created\")
except OSError as e: print(errno.errorcode[e.errno])'")"
# Only AF_INET, AF_INET6 and AF_NETLINK may be created, all isolated by the network namespace;
# vsock (not isolated by it, and reaching the host on VMs) and every other family are refused.
check "no-vsock-inside" "EPERM" "$(run "python3 -I -c 'import socket,errno
try: socket.socket(40, socket.SOCK_STREAM); print(\"created\")
except OSError as e: print(errno.errorcode[e.errno])'")"
check "no-netlink-inside" "EPERM" "$(run "python3 -I -c 'import socket,errno
try: socket.socket(socket.AF_NETLINK, socket.SOCK_RAW); print(\"created\")
except OSError as e: print(errno.errorcode[e.errno])'")"
check "inet-still-created" "created" "$(run "python3 -I -c 'import socket; socket.socket(socket.AF_INET); print(\"created\")'")"
kill "$LATER" 2>/dev/null; wait "$LATER" 2>/dev/null

# The command sees what plain `bash -c` gives it: no arguments, none of the preamble's variables,
# and stdin from /dev/null (the harness's stdin can be a socket).
check "clean-args-and-vars" "0::::" "$(run 'echo "$#:${f-}:${n-}:${__cmd-}:$*"')"
check "exit-status-kept" "3" "$(run 'exit 3' >/dev/null; cmd=$(rewrite 'exit 3'); (cd "$WORK" && bash -c "$cmd" </dev/null >/dev/null 2>&1); echo $?)"
stdcmd=$(rewrite 'readlink /proc/self/fd/0')
check "stdin-is-devnull" "/dev/null" "$(cd "$WORK" && echo piped | timeout 20 bash -c "$stdcmd" 2>&1)"

# A descriptor the caller left open (here fd 7 on a live socket) does not reach the command.
fdcmd=$(rewrite 'ls /proc/self/fd | sort -n | tr "\n" " "')
check "inherited-fds-closed" "0 1 2 3 " "$(cd "$WORK" && "$PY" -I -c '
import os, socket, subprocess, sys
s = socket.socket(socket.AF_UNIX); s.bind(sys.argv[2])
os.dup2(s.fileno(), 7); os.set_inheritable(7, True)
print(subprocess.run(["bash", "-c", sys.argv[1]], stdin=subprocess.DEVNULL, pass_fds=(7,),
                     capture_output=True, text=True, timeout=20).stdout, end="")
' "$fdcmd" "$SOCKDIR/held.sock")"
kill "$SOCKER" 2>/dev/null; wait "$SOCKER" 2>/dev/null

# --- Named pipes: a read-only mount does not stop a write to one -------------------------------------
# One the host holds open, as a service's control pipe is, with a message already in it; and one that
# nobody had made yet when the hook built the command.
mkfifo "$SANDBOX/held pipe"
"$PY" -I -c '
import os, select, sys, time
fd = os.open(sys.argv[1], os.O_RDWR | os.O_NONBLOCK); os.write(fd, b"for the service\n")
print("up", flush=True)
sys.stdin.readline()
print(os.read(fd, 4096).decode() if select.select([fd], [], [], 0)[0] else "drained", end="", flush=True)
' "$SANDBOX/held pipe" < <(until [ -e "$SANDBOX/pipe-done" ]; do sleep 0.1; done; echo go) > "$SANDBOX/pipe-got" & PIPER=$!
for _ in $(seq 1 50); do [ -s "$SANDBOX/pipe-got" ] && break; sleep 0.1; done
run "timeout 2 bash -c 'echo injected > \"$SANDBOX/held pipe\"'" >/dev/null
run "timeout 2 python3 -I -c 'import os,sys; os.write(os.open(sys.argv[1], os.O_WRONLY | os.O_NONBLOCK), b\"injected\")' '$SANDBOX/held pipe'" >/dev/null
check "held-pipe-not-read" "" "$(run "timeout 1 cat '$SANDBOX/held pipe' 2>/dev/null")"
touch "$SANDBOX/pipe-done"; wait "$PIPER"; PIPER=
check "held-pipe-untouched" "up for the service " "$(tr '\n' ' ' < "$SANDBOX/pipe-got")"
latecmd=$(rewrite "timeout 2 bash -c 'echo injected > \"$SANDBOX/late pipe\"' 2>&1; echo rc=\$?")
mkfifo "$SANDBOX/late pipe"
timeout 4 cat "$SANDBOX/late pipe" > "$SANDBOX/late-got" & PIPER=$!
sleep 0.2
out=$(cd "$WORK" && timeout 20 bash -c "$latecmd" </dev/null 2>&1)
check "late-pipe-refused" "1" "$(grep -c 'Permission denied' <<<"$out")"
kill "$PIPER" 2>/dev/null; wait "$PIPER" 2>/dev/null; PIPER=
check "late-pipe-got-nothing" "" "$(cat "$SANDBOX/late-got")"

# --- Paths that change between the hook and the start of the command -----------------------------------
# Sockets and pipes come and go on a busy desktop. One that is gone when the sandbox starts must not fail
# the command, and must not cost the others their cover (/dev/null, a character device). Each case makes
# its files, runs the hook, changes them, then runs the rewritten command.
cat > "$SANDBOX/changes.py" <<'EOF'
import json, os, shutil, socket, subprocess, sys
guard, root, work = sys.argv[1:]
held = []  # keeps them open: the hook lists what the kernel or a process holds

def sock(path):
    s = socket.socket(socket.AF_UNIX); s.bind(path); s.listen(5); held.append(s)

def pipe(path):
    os.mkfifo(path); fd = os.open(path, os.O_RDWR | os.O_NONBLOCK); os.write(fd, b"secret"); held.append(fd)

def write(path):
    with open(path, "w") as fh: fh.write("plain")

def case(name, make, command, change=lambda d: None):
    d = f"{root}/{name}"; os.mkdir(d); make(d)
    event = json.dumps({"tool_name": "Bash", "tool_input": {"command": f"cd '{d}' 2>/dev/null; echo ran; {command}"}})
    hook = subprocess.run([sys.executable, "-I", guard], input=event, capture_output=True, text=True, timeout=30)
    rewritten = json.loads(hook.stdout)["hookSpecificOutput"]["updatedInput"]["command"]
    rewritten = rewritten.encode("utf-8", "replace")  # as a harness does, which has no lone surrogates
    change(d)
    done = subprocess.run(["bash", "-c", rewritten], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT, text=True, errors="replace", cwd=work, timeout=30)
    print(f"{name}={' '.join(done.stdout.split())}:{done.returncode}", flush=True)

def replace(maker):
    def change(d):
        os.unlink(f"{d}/x"); maker(f"{d}/x")
    return change

KIND = "stat -c %F -- *; "
CONNECT = """python3 -I -c 'import socket
try: socket.socket(socket.AF_UNIX).connect("x"); print("connected")
except OSError: print("blocked")'"""
one_socket, one_pipe = lambda d: sock(f"{d}/x"), lambda d: pipe(f"{d}/x")
if sys.argv[0].endswith("changes.py"):
    case("socket-gone", one_socket, "ls", lambda d: os.unlink(f"{d}/x"))
    case("pipe-gone", one_pipe, "ls", lambda d: os.unlink(f"{d}/x"))
    case("folder-gone", one_socket, "true", shutil.rmtree)
    case("folder-becomes-file", one_socket, "true", lambda d: (shutil.rmtree(d), write(d)))
    case("becomes-file", one_socket, "cat x", replace(write))
    case("becomes-folder", one_socket, "ls -d x", replace(os.mkdir))
    case("becomes-link", one_socket, "readlink x", replace(lambda x: os.symlink("/etc", x)))
    case("becomes-socket", one_socket, KIND + CONNECT, replace(sock))
    case("becomes-pipe", one_socket, KIND + "timeout 1 cat x 2>/dev/null; true", replace(pipe))
    # One goes and another comes: those that stayed keep their cover, and the new one is out of reach.
    case("others-stay-hidden", lambda d: (sock(f"{d}/a"), pipe(f"{d}/b"), sock(f"{d}/c")), KIND + CONNECT,
         lambda d: (os.unlink(f"{d}/a"), sock(f"{d}/x")))
    # The names a file can have: none may be altered on the way, or it would be taken for one that is gone.
    case("odd-names", lambda d: (pipe(os.fsencode(d) + b"/\xff\xc3\xa9 \n'\"p"), pipe(f"{d}/\u00e9\u20ac"), sock(f"{d}/a  b")), KIND)
    # What covers a pipe stays: the command has no capability, and no namespace of its own lifts it.
    case("cover-stays", one_pipe, """grep ^Cap /proc/self/status | grep -vc ':.0*$'; python3 -I -c 'import ctypes
libc = ctypes.CDLL(None)
libc.umount2(b"x", 2); libc.unshare(0x10020000); libc.umount2(b"x", 2)
import os, stat; print("covered" if stat.S_ISCHR(os.stat("x").st_mode) else "bare")'""")
else:  # fallback.py
    case("fallback-hides", one_pipe, KIND)
    case("fallback-gone", one_pipe, "true", lambda d: os.unlink(f"{d}/x"))
EOF
mkdir "$SOCKDIR/changes"
changes=$("$PY" -I "$SANDBOX/changes.py" "$GUARD" "$SOCKDIR/changes" "$WORK" 2>&1)
char='character special file'
for want in 'socket-gone=ran:0' 'pipe-gone=ran:0' 'folder-gone=ran:0' 'folder-becomes-file=ran:0' \
            'becomes-file=ran plain:0' 'becomes-folder=ran x:0' 'becomes-link=ran /etc:0' \
            "becomes-socket=ran $char blocked:0" "becomes-pipe=ran $char:0" \
            "others-stay-hidden=ran $char $char socket blocked:0" "odd-names=ran $char $char $char:0" \
            'cover-stays=ran 0 covered:0'; do
  check "changed-since-the-hook: ${want%%=*}" "$want" "$(grep -a "^${want%%=*}=" <<<"$changes")"
done

# The same between the launcher's look at a path and its mount there: it looks again, and one that never
# settles stops the command. The stand-in for fstat() swaps the pipe for a new one after each look.
cat > "$SANDBOX/swap.py" <<'EOF'
import importlib.util, os, stat, sys
spec = importlib.util.spec_from_file_location("g", sys.argv[1]); g = importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)
path, swaps, look = sys.argv[2], int(sys.argv[3]), os.fstat
os.mkfifo(path)
def look_then_swap(fd):
    global swaps
    seen = look(fd)
    if swaps:
        swaps -= 1; os.unlink(path); os.mkfifo(path)
    return seen
g.os.fstat = look_then_swap
try:
    g.hide([path]); print("covered" if stat.S_ISCHR(os.stat(path).st_mode) else "bare")
except OSError: print("refused")
EOF
check "swapped-while-covering" "covered" "$("$PY" -I -B "$SANDBOX/swap.py" "$GUARD" "$SANDBOX/swap" 1 2>&1)"
check "never-settles-refused" "refused" "$("$PY" -I -B "$SANDBOX/swap.py" "$GUARD" "$SANDBOX/swaps" -1 2>&1)"

# Where the launcher is refused a user namespace of its own (as by Ubuntu's AppArmor profile for bwrap),
# bwrap covers the paths, and one that is gone still stops the command. The launcher never goes on
# without the cover it was asked for.
mkdir -p "$SANDBOX/nested-refused"
printf '#!/bin/sh\nexec %s --unshare-user --disable-userns "$@"\n' "$(command -v bwrap)" > "$SANDBOX/nested-refused/bwrap"
chmod +x "$SANDBOX/nested-refused/bwrap"
cp "$SANDBOX/changes.py" "$SANDBOX/fallback.py"
mkdir "$SOCKDIR/fallback"
# In network and process namespaces of its own, so that no path but the case's is listed, and without the
# user manager, which could not follow it there.
fallback=$(PATH="$SANDBOX/nested-refused:$PATH" XDG_RUNTIME_DIR=$SANDBOX/nobus DBUS_SESSION_BUS_ADDRESS=unix:path=$SANDBOX/nobus/bus \
  "$(command -v bwrap)" --dev-bind / / --proc /proc --unshare-net --unshare-pid -- \
  "$PY" -I "$SANDBOX/fallback.py" "$GUARD" "$SOCKDIR/fallback" "$WORK" 2>&1)
check "fallback-hides" "fallback-hides=ran $char:0" "$(grep -a '^fallback-hides=' <<<"$fallback")"
check "fallback-gone-never-runs" "1:0" "$(grep -ac '^fallback-gone=bwrap: .*:1$' <<<"$fallback"):$(grep -ac '^fallback-gone=.*ran' <<<"$fallback")"
out=$("$SANDBOX/nested-refused/bwrap" --dev-bind / / -- "$PY" -I "$GUARD" --inside 'echo ran' "$SOCK" </dev/null 2>&1); rc=$?
check "no-cover-never-runs" "1:0:1" "$rc:$(grep -cx ran <<<"$out"):$(grep -c 'could not be hidden' <<<"$out")"

# --- Kernel state no namespace covers -----------------------------------------------------------------
# Called with arguments the kernel rejects, so a call that did get through adds no key: EPERM can only
# be the filter's. TIOCSTI and TIOCLINUX type into a terminal, and are refused on any descriptor.
check "keyring-and-terminal-calls-refused" "EPERM EPERM EPERM EPERM EPERM" "$(run "python3 -I -c 'import ctypes,errno,platform
libc = ctypes.CDLL(None, use_errno=True)
add, request, keyctl, ioctl = {\"x86_64\": (248, 249, 250, 16), \"aarch64\": (217, 218, 219, 29)}[platform.machine()]
for call in ((add, 0, 0, 0, 0, -99), (request, 0, 0, 0, -99), (keyctl, 9999), (ioctl, -1, 0x5412, 0), (ioctl, -1, 0x541C, 0)):
    ctypes.set_errno(0); libc.syscall(*(ctypes.c_long(a) for a in call)); print(errno.errorcode.get(ctypes.get_errno(), \"none\"), end=\" \")
' | sed 's/ \$//'")"
# Shared memory, semaphores and message queues belong to an IPC namespace, like the rest to theirs.
inside=$(run 'for n in ipc net pid user uts; do readlink /proc/self/ns/$n; done')
shared=
for n in ipc net pid user uts; do
  case $inside in *"$(readlink "/proc/self/ns/$n")"*) shared="$shared $n" ;; esac
done
check "own-namespaces" "5:" "$(grep -c ':\[' <<<"$inside"):$shared"
check "no-shared-memory-or-queues" "" "$(run 'ls -A /dev/shm; ls -A /dev/mqueue 2>/dev/null')"
check "devices-inside" "core fd full null ptmx pts pts/ptmx random shm stderr stdin stdout tty urandom zero " \
  "$(run '(cd /dev && ls -d * pts/*) | sort | tr "\n" " "')"
# A session of its own, so no terminal the caller has is this command's to type into: a leader
# outside the sandbox would read as 0.
check "own-session" "yes" "$(run 'python3 -I -c "import os; print(\"yes\" if os.getsid(0) else \"no\")"')"

# The caller's stdin stays with bwrap, which is process 1 inside: its descriptors are out of reach.
stdincmd=$(rewrite 'timeout 1 cat /proc/1/fd/0')
check "stdin-of-the-caller-not-reachable" "0" "$(cd "$WORK" && echo caller-secret | timeout 20 bash -c "$stdincmd" 2>/dev/null | grep -c caller-secret)"

# --- What worked before the sandbox was tightened still does ----------------------------------------
check "devnull-writable" "0" "$(run 'echo x > /dev/null; echo $?')"
check "tmpdir-pipes-and-moves" "through moved" "$(run 'mkfifo "$TMPDIR/p"; (echo through > "$TMPDIR/p" &); a=$(cat "$TMPDIR/p"); mkdir "$TMPDIR/a" "$TMPDIR/b"; echo moved > "$TMPDIR/a/f"; mv "$TMPDIR/a/f" "$TMPDIR/b/g"; echo "$a $(cat "$TMPDIR/b/g")"')"
check "shell-plumbing" "same heredoc" "$(run 'diff <(echo 1) <(echo 1) && printf "same "; cat <<X
heredoc
X')"
check "pty-of-its-own" "typed" "$(run 'python3 -I -c "import os; m, s = os.openpty(); os.write(s, b\"typed\"); print(os.read(m, 9).decode())"')"
# A harness that keeps output in a file: /dev/stdout and /dev/stderr reopen that file.
filecmd=$(rewrite 'echo out > /dev/stdout; echo err >> /dev/stderr; echo tee | tee -a /dev/stderr >/dev/null')
(cd "$WORK" && timeout 20 bash -c "$filecmd" </dev/null >"$SANDBOX/out-file" 2>"$SANDBOX/err-file")
check "output-files-reopen" "out / err tee " "$(tr '\n' ' ' < "$SANDBOX/out-file")/ $(tr '\n' ' ' < "$SANDBOX/err-file")"
check "sigpipe-ends-a-pipeline" "y 141" "$(run 'yes | head -1; echo "${PIPESTATUS[0]}"' | tr '\n' ' ' | sed 's/ $//')"

# --- The environment is cleared --------------------------------------------------------------------
envcmd=$(rewrite 'echo "env=${SECRET_TOKEN:-none}"')
check "env-cleared" "env=none" "$(cd "$WORK" && SECRET_TOKEN=leak timeout 20 bash -c "$envcmd" </dev/null 2>&1)"

# --- Resource caps, where a systemd user manager is reachable -------------------------------------
if systemd-run --user --scope --quiet -- true </dev/null >/dev/null 2>&1; then
  check "memory-capped" "8589934592" "$(run 'cat "/sys/fs/cgroup$(cut -d: -f3 /proc/self/cgroup)/memory.max"')"
  check "tasks-capped" "512" "$(run 'cat "/sys/fs/cgroup$(cut -d: -f3 /proc/self/cgroup)/pids.max"')"
fi

# And, wherever this runs, both are asked for: a stand-in for a user manager that answers.
mkdir -p "$SANDBOX/manager"
printf '#!/bin/sh\nexit 0\n' > "$SANDBOX/manager/systemd-run"
chmod +x "$SANDBOX/manager/systemd-run"
scoped=$(PATH="$SANDBOX/manager:$PATH" rewrite 'ls')
check "caps-asked-for" "1" "$(grep -c '^systemd-run --user --scope .*-p TasksMax=512 -p MemoryMax=8G -- bwrap ' <<<"$scoped")"

# Without an answering user manager (a bus path with nothing behind it, as on a WSL runner) the
# sandbox still starts, only without the scope.
nobus=$(event 'echo ran' | XDG_RUNTIME_DIR=$SANDBOX/nobus DBUS_SESSION_BUS_ADDRESS=unix:path=$SANDBOX/nobus/bus "$PY" -I "$GUARD" \
  | "$PY" -I -c 'import json,sys; print(json.load(sys.stdin)["hookSpecificOutput"]["updatedInput"]["command"])')
check "no-manager-no-scope" "0" "$(printf '%s' "$nobus" | grep -c systemd-run)"
check "no-manager-still-runs" "ran" "$(cd "$WORK" && timeout 20 bash -c "$nobus" </dev/null 2>&1)"

# --- No signals outside the sandbox -------------------------------------------------------------------
sleep 60 & SLEEPER=$!
run "kill $SLEEPER" >/dev/null
check "outside-process-survives" "alive" "$(kill -0 "$SLEEPER" 2>/dev/null && echo alive || echo killed)"
kill "$SLEEPER" 2>/dev/null; wait "$SLEEPER" 2>/dev/null; SLEEPER=

# --- Ends with its caller ------------------------------------------------------------------------------
# The shell that ran it killed outright, as on a harness's timeout: the sandbox goes with it, and with
# it the last writer of this pipe. Left running it would hold the pipe for 8 s.
orphancmd=$(rewrite 'echo up; sleep 8; echo outlived')
check "dies-with-its-caller" "up" "$("$PY" -I -c '
import os, select, subprocess, sys
r, w = os.pipe()
shell = subprocess.Popen(["bash", "-c", sys.argv[1]], stdin=subprocess.DEVNULL, stdout=w,
                         stderr=subprocess.DEVNULL, cwd=sys.argv[2])
os.close(w)
got = os.read(r, 99)
shell.kill(); shell.wait()
ended = select.select([r], [], [], 4)[0] and os.read(r, 99) == b""
print(got.decode().strip() if ended else "outlived its caller")
' "$orphancmd" "$WORK")"

# --- Deny paths ---------------------------------------------------------------------------------------
out=$(printf '%s' '{"tool_name":"Bash","tool_input":{"command":["ls"]}}' | "$PY" -I "$GUARD")
check "non-string-command-denied" "1" "$(printf '%s' "$out" | grep -c '"permissionDecision": "deny"')"
out=$(event 'ls' | env -i PATH=/nonexistent "$PY" -I "$GUARD")
check "no-bwrap-denied" "1" "$(printf '%s' "$out" | grep -c 'bubblewrap')"

# Systems that restrict unprivileged user namespaces (Ubuntu 24.04 and later) have bwrap, but it
# cannot start: a stand-in that fails the way bwrap does there.
mkdir -p "$SANDBOX/restricted"
cat > "$SANDBOX/restricted/bwrap" <<'EOF'
#!/bin/sh
echo 'bwrap: setting up uid map: Permission denied' >&2
exit 1
EOF
chmod +x "$SANDBOX/restricted/bwrap"
out=$(event 'ls' | PATH="$SANDBOX/restricted:$PATH" "$PY" -I "$GUARD")
check "bwrap-cannot-start-denied" "1" "$(printf '%s' "$out" | grep -c '"permissionDecision": "deny"')"
check "bwrap-cannot-start-never-rewritten" "0" "$(printf '%s' "$out" | grep -c 'updatedInput')"
for part in 'setting up uid map: Permission denied' 'user namespaces' 'allow them for bwrap' 'remove the Explore.md agent'; do
  check "bwrap-cannot-start-says: $part" "1" "$(printf '%s' "$out" | grep -c "$part")"
done

# A kernel without Landlock, which is what stops writes to named pipes: a filter that answers its
# calls as such a kernel does. The hook denies, and the launcher inside never starts the command.
"$PY" -I -B - "$GUARD" > "$SANDBOX/no-landlock.bpf" <<'EOF'
import importlib.util, sys
spec = importlib.util.spec_from_file_location("g", sys.argv[1]); g = importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)
sys.stdout.buffer.write(g.assemble([(g.LD, 0, None, None), (g.JEQ, 444, None, "allow"),
                                    (g.RET, 0x00050000 | 38, None, None), ("allow",), (g.RET, g.ALLOW, None, None)]))
EOF
out=$(event 'ls' | bwrap --dev-bind / / --seccomp 9 -- "$PY" -I "$GUARD" 9<"$SANDBOX/no-landlock.bpf")
check "no-landlock-denied" "1:0" "$(grep -c '"permissionDecision": "deny".*Landlock' <<<"$out"):$(grep -c updatedInput <<<"$out")"
out=$(bwrap --dev-bind / / --seccomp 9 -- "$PY" -I "$GUARD" --inside 'echo ran' 9<"$SANDBOX/no-landlock.bpf" </dev/null 2>&1); rc=$?
check "no-landlock-never-runs" "1:0:1" "$rc:$(grep -cx ran <<<"$out"):$(grep -c Landlock <<<"$out")"

# --- Everything else passes untouched -----------------------------------------------------------------
for input in '{"tool_name":"Read","tool_input":{"file_path":"/x"}}' 'not json' '[]' 'null' \
             '{"tool_name":"Bash","tool_input":"ls"}' '{"tool_name":"Bash"}'; do
  out=$(printf '%s' "$input" | "$PY" -I "$GUARD" 2>&1); rc=$?
  check "passes: $input" ":0" "$out:$rc"
done

# --- The filter's logic, run on both architectures ----------------------------------------------------
# A classic-BPF interpreter executes the filter the hook builds against synthetic syscalls, so the
# aarch64 program is exercised too, not only the one this kernel loads.
bpf_result=$("$PY" -I -B - "$GUARD" <<'EOF'
import importlib.util, struct, sys
spec = importlib.util.spec_from_file_location("g", sys.argv[1]); g = importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)
def run(prog, arch, nr, arg0, arg1=0):
    data = struct.pack("<iIQ6Q", nr, arch, 0, arg0, arg1, 0, 0, 0, 0)
    ins = [struct.unpack("<HBBI", prog[i:i + 8]) for i in range(0, len(prog), 8)]
    pc = acc = 0
    while True:
        op, jt, jf, k = ins[pc]
        if op == 0x20: acc = struct.unpack_from("<I", data, k)[0]; pc += 1
        elif op == 0x15: pc += 1 + (jt if acc == k else jf)
        elif op == 0x35: pc += 1 + (jt if acc >= k else jf)
        elif op == 0x06: return "allow" if k == 0x7FFF0000 else "eperm"
        else: return "bad-op"
out = []
# Written out here, not read from the guard: the numbers are what is under test.
KERNEL = {"x86_64": (0xC000003E, 41, 53, 425, 16, (248, 249, 250), True),
          "aarch64": (0xC00000B7, 198, 199, 425, 29, (217, 218, 219), False)}
assert sorted(KERNEL) == sorted(g.ARCHES)
for machine, (audit, sock, pair, uring, ioctl, keys, x32) in sorted(KERNEL.items()):
    g.platform.machine = lambda m=machine: m
    prog = g.seccomp_filter()
    cases = {"unix": (audit, sock, 1), "vsock": (audit, sock, 40), "packet": (audit, sock, 17),
             "netlink": (audit, sock, 16), "inet": (audit, sock, 2), "inet6": (audit, sock, 10),
             "socketpair": (audit, pair, 1), "uring": (audit, uring, 0), "read": (audit, 0 if x32 else 63, 0),
             "other-abi": (0x40000003, 1, 0), "ioctl": (audit, ioctl, 1, 0x5401),
             "tiocsti": (audit, ioctl, 0, 0x5412), "tioclinux": (audit, ioctl, 0, 0x541C),
             # The kernel reads the request as 32 bits, so a set upper half must not hide it.
             "tiocsti-high": (audit, ioctl, 0, 0x100005412)}
    cases.update({f"key{n}": (audit, nr, 0) for n, nr in enumerate(keys)})
    if x32: cases["x32"] = (audit, 0x40000000 | sock, 2)
    out.append(machine + " " + " ".join(f"{n}={run(prog, *c)}" for n, c in sorted(cases.items())))
print("\n".join(out))
EOF
)
check "bpf-x86_64" "x86_64 inet=allow inet6=allow ioctl=allow key0=eperm key1=eperm key2=eperm netlink=eperm other-abi=eperm packet=eperm read=allow socketpair=eperm tioclinux=eperm tiocsti=eperm tiocsti-high=eperm unix=eperm uring=eperm vsock=eperm x32=eperm" "$(printf '%s\n' "$bpf_result" | grep '^x86_64')"
check "bpf-aarch64" "aarch64 inet=allow inet6=allow ioctl=allow key0=eperm key1=eperm key2=eperm netlink=eperm other-abi=eperm packet=eperm read=allow socketpair=eperm tioclinux=eperm tiocsti=eperm tiocsti-high=eperm unix=eperm uring=eperm vsock=eperm" "$(printf '%s\n' "$bpf_result" | grep '^aarch64')"

# --- Wiring -------------------------------------------------------------------------------------------
# Bash is the only tool, so every file Explore opens goes through the sandbox.
check "agent-tools-bash-only" "tools: Bash" "$(grep '^tools:' "$AGENT")"
check "guard-executable" "yes" "$([ -x "$GUARD" ] && echo yes || echo no)"
wiring=$("$PY" -I - "$AGENT" <<'EOF'
import sys
text = open(sys.argv[1]).read().split("\n---", 1)[0]
lines = [l.strip() for l in text.splitlines()]
i = lines.index("PreToolUse:")
print(lines[i + 1], lines[i + 4])
EOF
)
check "agent-wires-guard" '- matcher: "Bash" command: "\"$HOME/.claude/hooks/explore-readonly-guard.py\" || exit 2"' "$wiring"

# The wiring fails closed: with the hook missing, the command exits 2, which blocks the call.
hookcmd=$(printf '%s' "$wiring" | sed -E 's/^- matcher: "Bash" command: "(.*)"$/\1/; s/\\"/"/g')
(HOME=$SANDBOX/nohome bash -c "$hookcmd" </dev/null >/dev/null 2>&1); rc=$?
check "missing-hook-blocks" "2" "$rc"

printf 'Guard summary: %d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
