#!/usr/bin/env python3
"""Place GUI windows on Hyprland workspaces without stealing focus, keep them there, and close them by PID.

  hyprwin.py free                                   lowest free agent workspace (3-10)
  hyprwin.py launch -w N [--class RE] [--keep S] [--owner] -- CMD ...
  hyprwin.py keep  -p PID -w N [--seconds S]        move the process tree's windows back to N for S seconds
  hyprwin.py where -p PID | --class RE              the windows, as JSON
  hyprwin.py move  -p PID -w N                      move the process tree's windows to N once
  hyprwin.py close -p PID [--timeout S]             SIGTERM the tree, SIGKILL what is left after S

launch prints {"pid", "workspace", "windows"} as JSON. The pid is the program's own (the launcher execs it), so it is
the pid to keep and close. Workspaces 1 and 2 are the owner's by default (OWNER_WORKSPACES): launch refuses them unless --owner.
A fullscreen window (hyprctl clients -j, "fullscreen" > 0, read at the moment of acting) is untouchable: a game on
it crashes if anything opens on its workspace, moves onto it or is laid out beside it, or if it is moved, resized or
floated. So free never returns such a workspace; launch, move and keep refuse it as a target, and nothing moves a
fullscreen window or a window that shares its workspace with one (--owner does not lift this).
Hyprland 0.56 Lua forms (hyprctl eval); verified on 0.56.2.
"""
import argparse
import json
import os
import re
import shlex
import signal
import subprocess
import sys
import tempfile
import time

OWNER_WORKSPACES = (1, 2)
AGENT_WORKSPACES = range(3, 11)
POLL = 0.25


class Refused(SystemExit):
    """A guard refusal: a message on stderr and a non-zero exit."""

    def __init__(self, message):
        super().__init__(f"refused: {message}")


def hypr(lua):
    out = subprocess.run(["hyprctl", "eval", lua], capture_output=True, text=True, check=False)
    if out.returncode != 0 or out.stdout.strip() not in ("", "ok"):
        sys.exit(f"hyprctl eval failed: {(out.stdout + out.stderr).strip()}\n  {lua}")


def query(what):
    return json.loads(subprocess.run(["hyprctl", what, "-j"], capture_output=True, text=True, check=True).stdout)


def fullscreen_workspaces():
    """Workspace ids that hold a fullscreen window right now; unreadable state fails closed."""
    try:
        clients = query("clients")
        return {c["workspace"]["id"] for c in clients if int(c.get("fullscreen") or 0) > 0}
    except (OSError, ValueError, KeyError, TypeError, subprocess.CalledProcessError) as error:
        raise Refused(f"cannot read hyprctl clients -j to rule out a fullscreen window ({error})") from error


def refuse_fullscreen_target(workspace):
    if workspace in fullscreen_workspaces():
        raise Refused(f"workspace {workspace} holds a fullscreen window: nothing may open, move or be laid out there")


def lua_str(text):
    if "]]" in text:
        sys.exit("text may not contain ']]' (it is passed as a Lua long string)")
    return f"[[{text}]]"


def regex(value):
    try:
        return re.compile(value)
    except re.error as error:
        sys.exit(f"invalid window class regex: {error}")


def tree(pid):
    """pid and every descendant, read from /proc."""
    children = {}
    for entry in os.listdir("/proc"):
        if entry.isdigit():
            try:
                with open(f"/proc/{entry}/stat") as f:
                    ppid = int(f.read().rsplit(")", 1)[1].split()[1])
            except (OSError, IndexError, ValueError):
                continue
            children.setdefault(ppid, []).append(int(entry))
    found, todo = [], [pid]
    while todo:
        p = todo.pop()
        found.append(p)
        todo.extend(children.get(p, []))
    return found


def windows(pid=None, cls=None):
    pids = set(tree(pid)) if pid else set()
    pattern = regex(cls) if cls else None
    return [
        {"address": c["address"], "class": c["class"], "pid": c["pid"], "workspace": c["workspace"]["id"], "title": c["title"]}
        for c in query("clients")
        if (pid and c["pid"] in pids) or (pattern and pattern.search(c["class"]))
    ]


def move(win, workspace):
    refuse_fullscreen_target(workspace)
    if win["workspace"] in fullscreen_workspaces():
        raise Refused(
            f"window {win['address']} is on workspace {win['workspace']}, which holds a fullscreen window: "
            "a fullscreen window and its neighbours are never moved, resized or floated"
        )
    hypr(f'hl.dispatch(hl.dsp.window.move({{ workspace = {workspace}, follow = false, window = "address:{win["address"]}" }}))')


def keep(pid, workspace, seconds, cls=None):
    end = time.monotonic() + seconds
    while True:
        for w in windows(pid, cls):
            if w["workspace"] != workspace:
                move(w, workspace)
        if time.monotonic() >= end or not os.path.exists(f"/proc/{pid}"):
            return
        time.sleep(POLL)


def free():
    used = {w["id"] for w in query("workspaces")} | fullscreen_workspaces()
    for n in AGENT_WORKSPACES:
        if n not in used:
            return n
    sys.exit("no free agent workspace in 3-10")


def launch(args):
    if args.workspace in OWNER_WORKSPACES and not args.owner:
        sys.exit(f"workspace {args.workspace} is the owner's; pass --owner only when the owner asked for it there")
    refuse_fullscreen_target(args.workspace)
    if args.cls:
        regex(args.cls)
        # A persistent rule: an app whose splash maps first consumes the one-shot exec rule below.
        name = "agent-" + "".join(ch if ch.isalnum() else "-" for ch in args.cls).strip("-")
        hypr(
            f"hl.window_rule({{name = '{name}', match = {{class = {lua_str(args.cls)}}}, workspace = '{args.workspace} silent', "
            "no_initial_focus = true, suppress_event = 'activate activatefocus'})"
        )
    fd, pidfile = tempfile.mkstemp(prefix="hyprwin-", dir=os.environ.get("HYPRWIN_TMP") or None)
    os.close(fd)
    os.unlink(pidfile)
    cmd = "sh -c " + shlex.quote(f'echo $$ > {shlex.quote(pidfile)}; exec "$@"') + " sh " + shlex.join(args.cmd)
    refuse_fullscreen_target(args.workspace)  # read again at the moment of acting
    hypr(f"hl.exec_cmd({lua_str(f'[workspace {args.workspace} silent] {cmd}')})")
    deadline = time.monotonic() + args.timeout
    while not (os.path.exists(pidfile) and open(pidfile).read().strip()):
        if time.monotonic() > deadline:
            sys.exit(f"the command did not start within {args.timeout} s")
        time.sleep(POLL)
    pid = int(open(pidfile).read())
    os.unlink(pidfile)
    while not windows(pid, args.cls) and time.monotonic() < deadline and os.path.exists(f"/proc/{pid}"):
        time.sleep(POLL)
    refused = None
    try:
        keep(pid, args.workspace, args.keep, args.cls)
    except Refused as error:
        refused = error  # the program runs: still report its pid, then fail
    found = windows(pid, args.cls)
    print(json.dumps({"pid": pid, "workspace": args.workspace, "windows": found}))
    if refused:
        print(f"{refused} (the program, pid {pid}, was left running)", file=sys.stderr)
        return 1
    if not found:
        print(f"no window mapped within {args.timeout} s (still starting, or it failed: check its log)", file=sys.stderr)
        return 1
    return 0 if all(w["workspace"] == args.workspace for w in found) else 1


def close(pid, timeout):
    procs = tree(pid)
    for p in procs:
        try:
            os.kill(p, signal.SIGTERM)
        except ProcessLookupError:
            pass
    end = time.monotonic() + timeout
    while time.monotonic() < end and any(os.path.exists(f"/proc/{p}") for p in procs):
        time.sleep(POLL)
    left = [p for p in procs if os.path.exists(f"/proc/{p}")]
    for p in left:
        os.kill(p, signal.SIGKILL)
    print(json.dumps({"closed": procs, "killed": left}))


def positive_pid(value):
    pid = int(value)
    if pid <= 1:
        raise argparse.ArgumentTypeError("PID must be greater than 1")
    return pid


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="op", required=True)
    sub.add_parser("free")
    p = sub.add_parser("launch")
    p.add_argument("-w", "--workspace", type=int, required=True)
    p.add_argument("--class", dest="cls", help="window class regex for a persistent rule (apps with a splash)")
    p.add_argument("--keep", type=float, default=0, help="seconds to keep moving its windows back (apps that replace their window)")
    p.add_argument("--timeout", type=float, default=30)
    p.add_argument("--owner", action="store_true", help="allow workspace 1 or 2 (the owner asked for it there)")
    p.add_argument("cmd", nargs=argparse.REMAINDER)
    for name in ("keep", "move"):
        p = sub.add_parser(name)
        p.add_argument("-p", "--pid", type=positive_pid, required=True)
        p.add_argument("-w", "--workspace", type=int, required=True)
        p.add_argument("--seconds", type=float, default=120)
    p = sub.add_parser("where")
    p.add_argument("-p", "--pid", type=positive_pid)
    p.add_argument("--class", dest="cls")
    p = sub.add_parser("close")
    p.add_argument("-p", "--pid", type=positive_pid, required=True)
    p.add_argument("--timeout", type=float, default=10)
    a = ap.parse_args()
    if a.op == "free":
        print(free())
    elif a.op == "launch":
        if a.cmd[:1] == ["--"]:
            a.cmd = a.cmd[1:]
        if not a.cmd:
            ap.error("launch needs a command after --")
        return launch(a)
    elif a.op == "keep":
        keep(a.pid, a.workspace, a.seconds)
    elif a.op == "move":
        for w in windows(a.pid):
            if w["workspace"] != a.workspace:
                move(w, a.workspace)
    elif a.op == "where":
        print(json.dumps(windows(a.pid, a.cls)))
    elif a.op == "close":
        close(a.pid, a.timeout)
    return 0


if __name__ == "__main__":
    sys.exit(main())
