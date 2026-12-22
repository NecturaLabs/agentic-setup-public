#!/usr/bin/env python3
"""PreToolUse hook on Bash: run Chrome's modern-web-guidance CLI from its installed copy.

The modern-web-guidance skill tells agents to run its CLI through `npx -y
modern-web-guidance@latest`, which would fetch and run whatever npm last
published on every use. Where the CLI is installed on
PATH, this hook rewrites each `npx` or `pnpx` call
of it (with any runner flags and version suffix) to the installed
`modern-web-guidance`, leaving the rest of the command as it was. Permission
rules are then checked against the rewritten command. A
`bunx` call passes untouched, and so does everything when the CLI is not installed.

A command that does not call the CLI through a runner, a non-Bash call or
malformed input passes untouched, with no output.
"""
import json
import re
import shutil
import sys

RUNNER_CALL = re.compile(
    r"(?<![\w./-])(?:npx|pnpx)"
    r"(?:\s+(?:-y|--yes|--offline|--bun|--no-install|--prefer-offline))*"
    r"\s+modern-web-guidance(?:@[^\s;&|()<>]*)?(?![\w.-])"
)


def rewrite(command):
    return RUNNER_CALL.sub("modern-web-guidance", command)


def main():
    try:
        event = json.load(sys.stdin)
    except (ValueError, OSError):
        return
    if not isinstance(event, dict) or event.get("tool_name") != "Bash":
        return
    tool_input = event.get("tool_input")
    if not isinstance(tool_input, dict):
        return
    command = tool_input.get("command")
    if not isinstance(command, str):
        return
    new = rewrite(command)
    if new == command or not shutil.which("modern-web-guidance"):
        return
    json.dump({"hookSpecificOutput": {
        "hookEventName": "PreToolUse",
        "updatedInput": {**tool_input, "command": new},
        "additionalContext": "modern-web-guidance runs from its installed copy; "
                             "the npx/pnpx form was rewritten to `modern-web-guidance`.",
    }}, sys.stdout)


if __name__ == "__main__":
    main()
