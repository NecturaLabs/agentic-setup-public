#!/usr/bin/env python3
"""SessionStart hook: when a session starts in a directory that looks like a new project, tell the
model to start the project-setup skill. Deterministic, read-only and silent everywhere else.

A directory counts as a new project when none of AGENTS.md, CLAUDE.md or .claude/settings*.json
exists in it or in any parent up to its git root or the home directory, and it is empty or in a young git repository: at
most 3 commits and at most 20 files that git does not ignore, and not a shallow clone. Anything
older or larger is an existing project, perhaps someone else's. A repository git cannot read (git
missing, or another user's folder) stays silent. It also stays silent in the home directory and a
repository rooted there, inside .claude/worktrees, on resume, clear and compact, and where
.claude/project-setup.skip exists (the skill writes it when the user chooses not to be asked again).
"""
import json
import os
import subprocess
import sys
from pathlib import Path

MARKERS = ("AGENTS.md", "CLAUDE.md", ".claude/settings.json", ".claude/settings.local.json")
FEW_COMMITS = 3
FEW_FILES = 20
GIT_TIMEOUT_S = 2


def configured(d):
    return any((d / m).exists() for m in MARKERS)


def git(cwd, *args):
    """git's output, or None when it cannot answer. A repository's file monitor, a program its own
    config names, is turned off: reading a folder must not run anything from it."""
    command = ["git", "-c", "core.fsmonitor=false", "-C", str(cwd), *args]
    try:
        done = subprocess.run(command, capture_output=True, timeout=GIT_TIMEOUT_S, check=False)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return done.stdout if done.returncode == 0 else None


def young_repository(cwd, home):
    found = git(cwd, "rev-parse", "--show-toplevel", "--is-shallow-repository")
    if found is None:
        return False
    top, shallow = os.fsdecode(found).rstrip("\n").rsplit("\n", 1)
    if shallow != "false" or Path(top).resolve() == home:
        return False
    commits = git(top, "rev-list", "--all", f"--max-count={FEW_COMMITS + 1}")
    if commits is None or len(commits.split()) > FEW_COMMITS:
        return False
    files = git(top, "ls-files", "-z", "--cached", "--others", "--exclude-standard")
    return files is not None and files.count(b"\0") <= FEW_FILES


def new_project(cwd, home):
    if cwd == home or cwd == cwd.parent or ".claude/worktrees" in cwd.as_posix():
        return False
    if (cwd / ".claude" / "project-setup.skip").exists():
        return False
    d = cwd
    while d not in (home, d.parent):  # the home directory's settings are the user's, not a project's
        if configured(d):
            return False
        if (d / ".git").exists():
            break
        d = d.parent
    return not any(cwd.iterdir()) or young_repository(cwd, home)


def main():
    try:
        data = json.load(sys.stdin)
    except ValueError:
        return
    if data.get("source") not in (None, "startup"):
        return
    cwd = Path(data.get("cwd") or os.getcwd())
    if cwd.is_dir() and new_project(cwd.resolve(), Path.home().resolve()):
        print(f"Project check: {cwd} has no AGENTS.md or project settings and looks like a new"
              " project. The project-setup skill (necturalabs:project-setup) sets it up: it runs first unless the"
              " user's first message asks for something else, and is then offered once.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # a broken check must never block a session from starting
        print(f"project-setup-check: {exc}", file=sys.stderr)
