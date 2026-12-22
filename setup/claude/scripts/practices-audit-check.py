#!/usr/bin/env python3
"""SessionStart hook: in a set-up project, name the areas whose weekly practices audit is due.
Deterministic, read-only and silent when every area is current.

The project is the git root of the session's directory, and it counts as set up when that root holds
AGENTS.md or CLAUDE.md. Its audit lives in docs/playbook/practices-audit.md: a table whose rows end in
each area's last audit date (YYYY-MM-DD) or `never`. An area that was never audited or is more than
7 days old is due. The file is opt-in: silent without it, outside a project, in the home directory,
inside .claude/worktrees (the main checkout reports) and on resume, clear and compact.
"""
import datetime
import json
import os
import re
import sys
from pathlib import Path

MAX_DAYS = 7
AUDIT = Path("docs/playbook/practices-audit.md")
ROW = re.compile(r"^\|\s*([^|]+?)\s*\|.*\|\s*(\d{4}-\d{2}-\d{2}|never)\s*\|\s*$", re.M)


def project_root(cwd, home):
    d = cwd
    while d != home and d.parent != d:
        if (d / ".git").exists():
            return d
        d = d.parent
    return None


def due_areas(text, today):
    due = []
    for area, last in ROW.findall(text):
        if last == "never" or (today - datetime.date.fromisoformat(last)).days > MAX_DAYS:
            due.append(f"{area} ({last})")
    return due


def notice(root, today):
    if not any((root / name).is_file() for name in ("AGENTS.md", "CLAUDE.md")):
        return ""
    path = root / AUDIT
    if not path.is_file():
        return ""
    due = due_areas(path.read_text(encoding="utf-8", errors="replace"), today)
    if not due:
        return ""
    return (f"Practices audit due in {root.name}: {', '.join(due)}. Review each against the sources its row in {AUDIT}"
            " names, fix or file what you find, and only then set that row's date to today (YYYY-MM-DD).")


def main():
    try:
        data = json.load(sys.stdin)
    except ValueError:
        return
    if data.get("source") not in (None, "startup"):
        return
    cwd = Path(data.get("cwd") or os.getcwd()).resolve()
    if ".claude/worktrees" in cwd.as_posix():
        return
    root = project_root(cwd, Path.home().resolve())
    if root:
        message = notice(root, datetime.date.today())
        if message:
            print(message)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # a broken check must never block a session from starting
        print(f"practices-audit-check: {exc}", file=sys.stderr)
