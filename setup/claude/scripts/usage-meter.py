#!/usr/bin/env python3
"""How much of the account's usage limits is left, told to the model, so it can plan the work.
The model is not told its plan's limits, so without this it learns of one only when it is hit.

On UserPromptSubmit it adds one line with every limit Claude Code has cached: the session (five
hour) limit, the weekly one and any weekly limit scoped to a model, each with the share used and
when it resets. On PostToolUse it adds that line only when a limit first reaches 75%, 90% or 95%,
once per step and limit, and again after the limit resets.

The figures are Claude Code's own: `cachedUsageUtilization` in `.claude.json` (under
CLAUDE_CONFIG_DIR when set, else in the home folder), which it refreshes as it works. Nothing is
fetched, so the line says how old the figures are; a limit whose reset time has passed is left
out, and figures older than a day are not reported at all. It says nothing for a subagent, whose
use comes out of the same limits, for an account without limits, and it never fails in a way that
could block a prompt or a tool call.
"""
import json
import os
import re
import sys
import tempfile
import time
from datetime import datetime
from pathlib import Path

THRESHOLDS = (75, 90, 95)
MAX_AGE_S = 24 * 3600
MARKER_MAX_AGE_S = 8 * 24 * 3600
SAFE_KEY = re.compile(r"[^A-Za-z0-9_-]")
NAMES = {"session": "session (5 h)", "weekly_all": "week"}


def config_file():
    folder = os.environ.get("CLAUDE_CONFIG_DIR")
    return Path(folder) / ".claude.json" if folder else Path.home() / ".claude.json"


def reset_time(value):
    try:
        return datetime.fromisoformat(str(value)).timestamp()
    except ValueError:
        return None


def name_of(limit):
    kind = str(limit.get("kind") or "")
    scope = limit.get("scope") if isinstance(limit.get("scope"), dict) else {}
    model = scope.get("model") if isinstance(scope.get("model"), dict) else {}
    if model.get("display_name"):
        return f"week, {model['display_name']}"
    return NAMES.get(kind, kind.replace("_", " ") or "limit")


def limits(now):
    """(key, name, percent used, seconds until reset or None) for each cached limit still running,
    and the age of the figures in seconds; None when there is nothing usable."""
    try:
        cached = json.loads(config_file().read_text(encoding="utf-8")).get("cachedUsageUtilization")
    except (OSError, ValueError):
        return None
    if not isinstance(cached, dict) or not isinstance(cached.get("utilization"), dict):
        return None
    fetched = cached.get("fetchedAtMs")
    if not isinstance(fetched, (int, float)) or isinstance(fetched, bool):
        return None
    age = now - fetched / 1000
    if age > MAX_AGE_S:
        return None
    found = []
    rows = cached["utilization"].get("limits")
    for row in rows if isinstance(rows, list) else []:
        if not isinstance(row, dict):
            continue
        percent = row.get("percent")
        if not isinstance(percent, (int, float)) or isinstance(percent, bool):
            continue
        resets = reset_time(row.get("resets_at"))
        if resets is not None and resets <= now:
            continue  # it has reset since the figures were read: the share is no longer true
        left = None if resets is None else resets - now
        name = name_of(row)
        found.append((SAFE_KEY.sub("_", name), name, percent, left))
    return (found, max(age, 0)) if found else None


def span(seconds):
    minutes = int(seconds // 60)
    if minutes < 60:
        return f"{minutes} min"
    hours, minutes = divmod(minutes, 60)
    if hours < 48:
        return f"{hours} h {minutes:02d} min"
    return f"{hours // 24} d {hours % 24} h"


def state_dir(data):
    pad = data.get("scratchpad_dir")
    if pad and Path(pad).is_dir():
        return Path(pad) / ".usage-meter"
    root = Path(os.environ.get("CLAUDE_CODE_TMPDIR") or tempfile.gettempdir())
    folder = root / "claude-usage-meter"
    if folder.is_dir():
        cutoff = time.time() - MARKER_MAX_AGE_S
        for old in folder.iterdir():
            try:
                if old.stat().st_mtime < cutoff:
                    old.unlink()
            except OSError:
                pass
    return folder


def newly_reached(data, key, band):
    """Record the steps one limit reached; True when `band` is reached for the first time since
    the limit was last below it. Markers are created exclusively, so parallel calls say it once."""
    folder = state_dir(data)
    folder.mkdir(parents=True, exist_ok=True)
    session = SAFE_KEY.sub("_", str(data.get("session_id") or "session"))
    fresh = False
    for step in range(1, len(THRESHOLDS) + 1):
        marker = folder / f"{session}.{key}.{step}"
        if step > band:
            marker.unlink(missing_ok=True)
            continue
        try:
            os.close(os.open(marker, os.O_CREAT | os.O_EXCL | os.O_WRONLY))
            fresh = fresh or step == band
        except FileExistsError:
            pass
    return fresh


def hook_output(data):
    event = data.get("hook_event_name")
    if event not in ("UserPromptSubmit", "PostToolUse") or data.get("agent_id"):
        return None
    now = time.time()
    read = limits(now)
    if read is None:
        return None
    found, age = read
    fresh = False
    for key, _name, percent, _left in found:
        band = sum(percent >= t for t in THRESHOLDS)
        fresh = newly_reached(data, key, band) or fresh
    if event == "PostToolUse" and not fresh:
        return None
    parts = []
    for _key, name, percent, left in found:
        resets = "" if left is None else f", resets in {span(left)}"
        parts.append(f"{name} {round(percent)}% used, {max(0, 100 - round(percent))}% left{resets}")
    text = f"Usage limits: {'; '.join(parts)}. Figures {span(age)} old."
    return json.dumps({"hookSpecificOutput": {"hookEventName": event, "additionalContext": text}})


def main():
    try:
        data = json.load(sys.stdin)
    except ValueError:
        data = {}
    if not isinstance(data, dict):
        data = {}
    try:
        out = hook_output(data)
    except Exception as exc:  # a broken meter must never block a prompt or a tool call
        print(f"usage-meter: {exc}", file=sys.stderr)
        return
    if out:
        print(out)


if __name__ == "__main__":
    main()
