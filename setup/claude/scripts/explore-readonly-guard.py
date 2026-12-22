#!/usr/bin/env python3
"""PreToolUse hook on Bash for the Explore agent (wired in its frontmatter): run
every command inside a bubblewrap sandbox, so Explore stays read-only by the
kernel's rules rather than by any reading of the command.

Explore starts without the owner's instruction files, so its read-only rule is
enforced here. Inside the sandbox:
- the filesystem is mounted read-only; only a private TMPDIR (/dev/shm) is
  writable, and it is discarded on exit;
- there is no network, not even the host's loopback, and abstract unix sockets
  are out of reach with it;
- no unix socket can be reached, since a read-only mount does not stop
  connect() and a socket such as the user D-Bus or docker's would run commands
  outside: a seccomp filter lets socket() create only AF_INET and AF_INET6 and
  refuses socketpair() and io_uring, so even a socket bound after
  this hook ran is out of reach, and so is vsock, which the network namespace
  does not isolate; /run is a fresh tmpfs and every other socket bound when the
  hook runs is covered with /dev/null as a second layer; on an architecture the
  filter does not know, the call is denied;
- no named pipe outside can be written to, which a read-only mount does not stop
  either: a Landlock ruleset allows opening for writing only TMPDIR, the harmless
  devices, the sandbox's own ptys and the files the harness gave as stdout and
  stderr. Reading one would steal its messages, so every pipe that a process of
  the user's holds open when the hook runs is covered with /dev/null;
- the kernel's keyrings, which no namespace isolates here, are out of reach: the
  filter refuses add_key(), request_key() and keyctl();
- /dev is a private one with no disk, input or host pty device, and devices
  elsewhere do not open; the ioctls that type into a terminal (TIOCSTI,
  TIOCLINUX) are refused, since stdout can be one;
- shared memory, semaphores and message queues, System V and POSIX, are the
  sandbox's own (/dev/shm and the IPC namespace);
- stdin comes from /dev/null and descriptors above 2 are closed, so an inherited
  one does not reach the command; Landlock also keeps it from those bwrap itself
  holds, the caller's stdin among them, through /proc/1/fd;
- the environment is cleared down to a few locale and path variables;
- the command has its own process namespace and session, so it can signal
  nothing outside, and it ends when the shell that started it does; where a
  systemd user manager answers it also runs in a scope capped at 512 tasks and
  8G of memory.
No parsing of the command is attempted: a shell has too many ways to spell a
write for a parser to be sound, and the sandbox makes the spelling irrelevant.

What it does not do: it reads whatever the user can read; a named pipe that no
process held open yet when the hook ran, or that was moved since, can be read
(never written); a lock (flock) can be taken on a readable file while the
command runs; the command writes freely to the stdout and stderr it was given;
and before Linux 6.10 (Landlock ABI 5) device ioctls are limited by /dev's
contents alone. Under Landlock nothing inside can mount, so a nested bwrap or
`unshare -m` fails.

Without bwrap or Landlock (Linux 5.13 or later, enabled at boot), where bwrap
cannot start its namespaces (stock Ubuntu 24.04 and later restrict unprivileged
user namespaces), or for a Bash call whose command is not a string, the call is
denied with the reason. Anything that is not a Bash call, malformed input
included, passes untouched: this hook only ever narrows what Explore may run.

`--inside <command> <path>...` is the launcher bwrap starts within the sandbox: it
covers the listed sockets and pipes, applies Landlock, closes the descriptors and
becomes `bash -c <command>`, or exits 1. It does the covering because bwrap fails
when a path to mount on is gone, and sockets come and go between the hook's scan
and the start of the command. That takes a user namespace within bwrap's; where a
system refuses it (the AppArmor profile Ubuntu 25.04 and later ship for bwrap
does), bwrap covers them, and a path that is gone by then fails the command.
"""
import ctypes
import errno
import hashlib
import json
import os
import platform
import struct
import shlex
import shutil
import signal
import stat
import subprocess
import sys

KEEP_ENV = ("PATH", "HOME", "USER", "LOGNAME", "LANG", "LC_ALL", "LC_CTYPE", "TERM", "TZ")


def emit(output):
    json.dump({"hookSpecificOutput": {"hookEventName": "PreToolUse", **output}}, sys.stdout)


def deny(reason):
    emit({"permissionDecision": "deny",
          "permissionDecisionReason": f"Explore is read-only and runs Bash only in a sandbox: {reason}."})


def reachable(paths, is_kind):
    """The paths that still are what `is_kind` tests for, where they really are, outside /run and
    /dev (which are replaced)."""
    found = set()
    for p in paths:
        # The kernel keeps the path a socket was bound under, so one bound as /var/run/x (a symlink
        # to /run on most systems) must be judged by where it really is.
        p = os.path.join(os.path.realpath(os.path.dirname(p)), os.path.basename(p))
        if p.startswith(("/run/", "/proc/", "/dev/")):
            continue
        try:
            if is_kind(os.lstat(p).st_mode):
                found.add(p)
        except OSError:
            continue
    return sorted(found)


def bound_sockets():
    """Pathname unix sockets the kernel knows of."""
    paths = set()
    try:
        with open("/proc/net/unix", "rb") as fh:  # a name is any bytes, spaces included
            next(fh, None)
            for line in fh:
                parts = line.rstrip(b"\n").split(None, 7)
                if len(parts) == 8 and parts[7].startswith(b"/"):
                    paths.add(os.fsdecode(parts[7]))
    except OSError:
        pass
    return reachable(paths, stat.S_ISSOCK)


def held_pipes():
    """Named pipes some process of the user's has open: the kernel keeps no list of them."""
    paths = set()
    for pid in filter(str.isdigit, os.listdir("/proc")):
        try:
            fds = os.listdir(f"/proc/{pid}/fd")
        except OSError:
            continue  # ended, or another user's
        for fd in fds:
            try:
                target = os.readlink(f"/proc/{pid}/fd/{fd}")
            except OSError:
                continue
            if target.startswith("/") and not target.startswith(("/dev/", "/proc/")):
                paths.add(target)
    return reachable(paths, stat.S_ISFIFO)


# seccomp: socket() may create only AF_INET and AF_INET6, which the network namespace isolates (and
# which nothing reaches there); every other family fails with EPERM (unix sockets, which a read-only mount does not
# stop, and vsock, which the network namespace does not isolate). socketpair() is refused too, as a
# datagram end can be re-aimed at a socket bound later, and so is io_uring_setup, which could open
# a socket without socket(). The keyring calls and two terminal ioctls are refused as well: a session
# keyring is inherited, not namespaced. Any other ABI on the same kernel (x32, 32-bit compat) is
# refused outright. Raw BPF, since no seccomp library can be assumed.
ARCHES = {  # machine: (audit arch, socket, ioctl, has x32, refused outright)
    # refused: socketpair, io_uring_setup, add_key, request_key, keyctl
    "x86_64": (0xC000003E, 41, 16, True, (53, 425, 248, 249, 250)),
    "aarch64": (0xC00000B7, 198, 29, False, (199, 425, 217, 218, 219)),
}
ALLOWED_FAMILIES = (2, 10)  # AF_INET, AF_INET6; netlink is not needed to search
REFUSED_IOCTLS = (0x5412, 0x541C)  # TIOCSTI, TIOCLINUX
LD, JEQ, JGE, RET = 0x20, 0x15, 0x35, 0x06
ALLOW, EPERM = 0x7FFF0000, 0x00050001


def assemble(prog):
    """Instructions as (op, k, jump-true label, jump-false label) or (label,); returns raw BPF."""
    labels, flat = {}, []
    for ins in prog:
        if len(ins) == 1:
            labels[ins[0]] = len(flat)
        else:
            flat.append(ins)
    out = b""
    for i, (op, k, jt, jf) in enumerate(flat):
        rel = lambda target: 0 if target is None else labels[target] - i - 1
        out += struct.pack("<HBBI", op, rel(jt), rel(jf), k)
    return out


def seccomp_filter():
    arch = ARCHES.get(platform.machine())
    if not arch:
        return None
    audit, nr_socket, nr_ioctl, x32, refused = arch
    prog = [(LD, 4, None, None), (JEQ, audit, None, "deny"), (LD, 0, None, None)]
    if x32:
        prog.append((JGE, 0x40000000, "deny", None))
    prog += [(JEQ, nr, "deny", None) for nr in refused]
    prog += [(JEQ, nr_ioctl, "ioctl", None), (JEQ, nr_socket, None, "allow"), (LD, 16, None, None)]
    prog += [(JEQ, fam, "allow", None) for fam in ALLOWED_FAMILIES]
    prog += [(RET, EPERM, None, None), ("ioctl",), (LD, 24, None, None)]
    prog += [(JEQ, request, "deny", None) for request in REFUSED_IOCTLS]
    prog += [(RET, ALLOW, None, None),
             ("deny",), (RET, EPERM, None, None), ("allow",), (RET, ALLOW, None, None)]
    return assemble(prog)


def filter_file():
    """The compiled filter at a path named after its bytes, so that another version of this hook running
    at the same time never swaps in its own."""
    data = seccomp_filter()
    if data is None:
        return None
    home = os.environ.get("HOME") or os.path.expanduser("~")
    path = os.path.join(home, f".cache/explore-readonly-guard/{hashlib.sha256(data).hexdigest()[:16]}.bpf")
    try:
        with open(path, "rb") as fh:
            if fh.read() == data:
                return path
    except OSError:
        pass
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f"{path}.{os.getpid()}"
    with open(tmp, "wb") as fh:
        fh.write(data)
    os.replace(tmp, path)
    return path


# Landlock: the rights to change a file or directory, each with the ABI that brought it. All are
# denied everywhere but in the places below, whatever the mounts say.
ABI_CALL, RULE_CALL, RESTRICT_CALL = 444, 445, 446  # the same numbers on every architecture
WRITE_FILE, TRUNCATE, IOCTL_DEV = 1 << 1, 1 << 14, 1 << 15
CHANGES = {WRITE_FILE: 1, **{1 << bit: 1 for bit in range(4, 13)},  # remove and make, of every kind
           1 << 13: 2, TRUNCATE: 3, IOCTL_DEV: 5}  # 1 << 13: rename or link across directories
WRITABLE_DEVICES = ("null", "zero", "full", "random", "urandom", "tty", "pts")
LIBC = ctypes.CDLL(None, use_errno=True)


def kernel(call, *args):
    """A system call libc has no function for."""
    result = LIBC.syscall(ctypes.c_long(call), *args)
    if result < 0:
        raise OSError(ctypes.get_errno(), os.strerror(ctypes.get_errno()))
    return result


def landlock_abi():
    """The kernel's Landlock version, 0 without it."""
    try:
        return kernel(ABI_CALL, None, ctypes.c_size_t(0), ctypes.c_uint32(1))
    except OSError:
        return 0


def restrict_writes():
    """Applies the ruleset to this process and all it starts, for good."""
    abi = landlock_abi()
    if abi < 1:
        raise OSError("the kernel has no Landlock, or it is not enabled")
    handled = sum(right for right, since in CHANGES.items() if abi >= since)
    attr = struct.pack("<Q", handled)
    ruleset = kernel(ABI_CALL, attr, ctypes.c_size_t(len(attr)), ctypes.c_uint32(0))

    def allow(fd, rights):
        kernel(RULE_CALL, ctypes.c_int(ruleset), ctypes.c_int(1),
               struct.pack("<Qi", rights & handled, fd), ctypes.c_uint32(0))

    allow(os.open("/dev/shm", os.O_PATH), handled)
    for name in WRITABLE_DEVICES:
        allow(os.open(f"/dev/{name}", os.O_PATH), WRITE_FILE | TRUNCATE | IOCTL_DEV)
    for fd in (1, 2):  # `> /dev/stderr` opens the harness's output file anew
        try:
            allow(fd, WRITE_FILE | TRUNCATE)
        except OSError:
            pass  # an unnamed pipe or a socket, which no rule can name and none is needed for
    if LIBC.prctl(38, 1, 0, 0, 0) != 0:  # PR_SET_NO_NEW_PRIVS, which Landlock asks for
        raise OSError("no_new_privs was refused")
    kernel(RESTRICT_CALL, ctypes.c_int(ruleset), ctypes.c_uint32(0))


# The mount calls that take descriptors, so that what is covered is the very file that was looked at.
# All are older than Landlock, and have the same numbers on every architecture.
OPEN_TREE, MOVE_MOUNT, MOUNT_SETATTR = 428, 429, 442
CLONE_TREE, EMPTY_PATH, FROM_AND_TO_FD = 1 | os.O_CLOEXEC, 0x1000, 0x04 | 0x40
READ_ONLY_NO_SUID_NO_DEV = struct.pack("<4Q", 1 | 2 | 4, 0, 0, 0)
NEW_USER_AND_MOUNTS = 0x10000000 | 0x00020000


def cover(path):
    """Mounts /dev/null over the socket or named pipe that `path` leads to: one that was moved can have
    a link in its place. Anything else there now, or nothing, needs no cover."""
    for _ in range(100):
        try:
            target = os.open(path, os.O_PATH)
        except OSError as exc:
            if exc.errno in (errno.ENOENT, errno.ENOTDIR, errno.ELOOP, errno.EACCES, errno.EPERM):
                return  # out of the command's reach as well, which has no more rights than this process
            raise
        try:
            mode = os.fstat(target).st_mode
            if not (stat.S_ISSOCK(mode) or stat.S_ISFIFO(mode)):
                return
            tree = kernel(OPEN_TREE, ctypes.c_int(-100), b"/dev/null", ctypes.c_uint(CLONE_TREE))
            try:
                kernel(MOUNT_SETATTR, ctypes.c_int(tree), b"", ctypes.c_uint(EMPTY_PATH), READ_ONLY_NO_SUID_NO_DEV,
                       ctypes.c_size_t(len(READ_ONLY_NO_SUID_NO_DEV)))
                kernel(MOVE_MOUNT, ctypes.c_int(tree), b"", ctypes.c_int(target), b"", ctypes.c_uint(FROM_AND_TO_FD))
                return
            finally:
                os.close(tree)
        except FileNotFoundError:
            continue  # removed since it was opened: look at what is there now
        finally:
            os.close(target)
    raise OSError(f"{path} keeps changing")


def hide(paths):
    """Covers `paths` in a mount namespace of this process's own. The user namespace that allows it
    gives this process every capability there; exec takes them from the command."""
    uid, gid = os.getuid(), os.getgid()
    if LIBC.unshare(ctypes.c_int(NEW_USER_AND_MOUNTS)) != 0:
        raise OSError(ctypes.get_errno(), os.strerror(ctypes.get_errno()))
    for name, line in (("setgroups", "deny"), ("uid_map", f"{uid} {uid} 1"), ("gid_map", f"{gid} {gid} 1")):
        with open(f"/proc/self/{name}", "w") as fh:
            fh.write(line)
    for path in paths:
        cover(path)
    cap = 0  # empty the bounding set, as bwrap does, or exec would leave them to a root user
    while LIBC.prctl(24, ctypes.c_ulong(cap), 0, 0, 0) == 0:  # PR_CAPBSET_DROP
        cap += 1


def as_argument(path):
    """A path as text that JSON and the harness pass on unchanged, whatever bytes it is made of: one
    altered on the way would be taken for a path that is gone."""
    return os.fsencode(path).decode("latin-1")


def from_argument(text):
    return os.fsencode(text).decode("utf-8").encode("latin-1")


def inside(command, hidden=()):
    """The launcher, run by bwrap in the finished sandbox: becomes the command, or fails."""
    try:
        if hidden:
            hide([from_argument(path) for path in hidden])
    except (OSError, ValueError) as exc:
        print(f"the host's sockets and pipes could not be hidden: {exc}", file=sys.stderr)
        return 1
    try:
        restrict_writes()
        null = os.open("/dev/null", os.O_RDONLY)
        os.dup2(null, 0)  # the caller's stdin can be a socket
        for fd in map(int, os.listdir("/proc/self/fd")):
            if fd > 2:
                try:
                    os.close(fd)
                except OSError:
                    pass  # the listing's own
        for ignored in (signal.SIGPIPE, signal.SIGXFSZ):  # by Python, and that outlives exec
            signal.signal(ignored, signal.SIG_DFL)
        os.execv("/bin/bash", ["bash", "-c", command])
    except OSError as exc:
        print(f"{LAUNCHER_FAILED} {exc}", file=sys.stderr)
    return 1


def trial():
    """The launcher in the hook's trial sandbox: also says whether `hide` works there."""
    pipe = "/dev/shm/pipe"
    try:
        os.mkfifo(pipe)
        hide([pipe])
        if stat.S_ISCHR(os.stat(pipe).st_mode):
            print(HIDES, flush=True)
    except OSError:
        pass
    return inside("true")


HIDES = "hides"
LAUNCHER_FAILED = "Landlock could not be applied:"
LAUNCHER = [sys.executable, "-I", "-S", "-B", os.path.abspath(__file__)]


# --expand-environment=no: systemd-run otherwise expands $VAR in the command it runs. A systemd too
# old for the flag fails the probe below, and the sandbox runs without the scope.
SCOPE = ["systemd-run", "--user", "--scope", "--quiet", "--expand-environment=no",
         "-p", "TasksMax=512", "-p", "MemoryMax=8G", "--"]


def user_scope_works():
    """True only when a systemd user manager actually answers: a bus socket can exist with
    nothing behind it (as on a WSL runner), and a scope that cannot start fails every command."""
    if not shutil.which("systemd-run"):
        return False
    try:
        return subprocess.run([*SCOPE, "true"], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                              stderr=subprocess.DEVNULL, timeout=5).returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


# Every namespace but cgroup's: the cgroup tree is read-only here anyway, and sharing it keeps the
# scope's limits visible to the tests.
NAMESPACES = ["--unshare-user", "--unshare-ipc", "--unshare-pid", "--unshare-net", "--unshare-uts"]


def try_sandbox():
    """Why bwrap cannot make the sandbox here, or None, and whether the launcher can hide paths in it.
    bwrap can be installed and still be refused the namespaces, which would fail every command with an
    error that names no way out."""
    probe = ["bwrap", "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", *NAMESPACES, "--",
             *LAUNCHER, "--trial"]
    try:
        done = subprocess.run(probe, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.SubprocessError) as exc:
        return str(exc), False
    if done.returncode == 0:
        return None, done.stdout.strip() == HIDES
    return done.stderr.strip().splitlines()[0] if done.stderr.strip() else f"exit status {done.returncode}", False


def sandboxed(command, launcher_hides):
    """The shell command that runs `command` in the sandbox."""
    scope = SCOPE if user_scope_works() else []
    bpf = filter_file()
    args = ["bwrap", "--ro-bind", "/", "/", "--tmpfs", "/run", "--dev", "/dev", "--proc", "/proc"]
    hidden = held_pipes() + bound_sockets()  # scanned last, to miss as few as possible
    if not launcher_hides:
        for path in hidden:
            args += ["--ro-bind", "/dev/null", path]
        hidden = []
    args += ["--clearenv"]
    for k in KEEP_ENV:
        if os.environ.get(k):
            args += ["--setenv", k, os.environ[k]]
    args += ["--setenv", "TMPDIR", "/dev/shm", *NAMESPACES, "--die-with-parent", "--new-session"]
    args += ["--seccomp", "9"]
    args += ["--", *LAUNCHER, "--inside", command, *map(as_argument, hidden)]
    return f"{shlex.join([*scope, *args])} 9< {shlex.quote(bpf)}"


def main():
    try:
        data = json.load(sys.stdin)
    except ValueError:
        return
    if not isinstance(data, dict) or data.get("tool_name") != "Bash":
        return
    tool_input = data.get("tool_input")
    if not isinstance(tool_input, dict):
        return
    command = tool_input.get("command")
    if not isinstance(command, str):
        deny("the command is not a string")
        return
    if not shutil.which("bwrap"):
        deny("bubblewrap (bwrap) is not installed, so the sandbox cannot start")
        return
    if platform.machine() not in ARCHES:
        deny(f"no socket filter is defined for {platform.machine()}, so the sandbox would be incomplete")
        return
    failure, launcher_hides = try_sandbox()
    if failure and failure.startswith(LAUNCHER_FAILED):
        deny(f"{failure}. It keeps commands from writing to named pipes, and needs Linux 5.13 or later with "
             "`landlock` among the boot-time security modules")
        return
    if failure:
        deny(f"bubblewrap cannot start it here ({failure}), most likely because the system restricts "
             "unprivileged user namespaces (stock Ubuntu 24.04 and later do). Either allow them for bwrap "
             "(an AppArmor profile with `userns`), or remove the Explore.md agent to use the built-in Explore")
        return
    # allow with the rewrite, so no permission layer replays the original unsandboxed input
    emit({"permissionDecision": "allow",
          "permissionDecisionReason": "Explore's command runs in its read-only sandbox.",
          "updatedInput": {**tool_input, "command": sandboxed(command, launcher_hides)}})


if __name__ == "__main__":
    if sys.argv[1:2] == ["--inside"]:
        sys.exit(inside(sys.argv[2], sys.argv[3:]))
    if sys.argv[1:2] == ["--trial"]:
        sys.exit(trial())
    main()
