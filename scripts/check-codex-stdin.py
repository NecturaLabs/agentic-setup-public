#!/usr/bin/env python3
"""Fails on any documented `codex exec` command that leaves stdin open.

An agent harness gives a background child a stdin that never closes. `codex exec` then prints
"Reading additional input from stdin..." and waits for end-of-file forever, with no session file and no
output, whether or not a prompt argument or `-` was given. Every command shown in the repository's
skills, instructions, docs and setup files must therefore redirect stdin (`< /dev/null`, `< brief.md`),
read a heredoc (`<<`) or sit behind a pipe.

Usage: check-codex-stdin.py <repo_root>
Prints one `path<TAB>line<TAB>command` per offender and exits 1; exits 0 when there are none.
"""

import re
import sys
from pathlib import Path

SCAN_DIRS = ("skills", "instructions", "docs", "setup")

FENCE = re.compile(r"^[ \t]*(```|~~~)[^\n]*\n(.*?)^[ \t]*\1[ \t]*$", re.S | re.M)
INLINE = re.compile(r"(?<!`)`([^`\n]+(?:\n[^`\n]+)*)`(?!`)")
CODEX_EXEC = re.compile(r"\bcodex\s+exec\b")
# Asking for help or the version starts no lane and reads no stdin.
INFO_ONLY = re.compile(r"\bcodex\s+exec(?:\s+\S+)*?\s+(?:--help|-h|--version|-V)\b")
# `< file` and `< /dev/null` (whitespace on both sides, so `=<effort>` and `-i <png>` do not count),
# a heredoc, or something piped in.
CLOSES_STDIN = re.compile(r"(?:^|\s)<\s+\S|<<-?\s*\S|\|[^|]*\bcodex\s+exec\b")


def line_of(text: str, offset: int) -> int:
    return text.count("\n", 0, offset) + 1


def commands(text: str):
    """Yield (offset, command) for every fenced command and inline code span."""
    masked = list(text)
    for fence in FENCE.finditer(text):
        body, start = fence.group(2), fence.start(2)
        # A trailing backslash continues the command on the next line.
        joined = re.sub(r"\\\n", " ", body)
        for part in joined.split("\n"):
            if CODEX_EXEC.search(part):
                yield start, part
        for i in range(fence.start(), fence.end()):
            masked[i] = " " if text[i] != "\n" else "\n"
    rest = "".join(masked)
    for span in INLINE.finditer(rest):
        yield span.start(1), span.group(1)


def offenders(path: Path, root: Path):
    text = path.read_text(encoding="utf-8")
    for offset, command in commands(text):
        flat = " ".join(command.split())
        if not CODEX_EXEC.search(flat):
            continue
        # The bare name of the command, as in "make `codex exec` itself the background command".
        if CODEX_EXEC.sub("", flat).strip(" .,;:") == "":
            continue
        if INFO_ONLY.search(flat) or CLOSES_STDIN.search(flat):
            continue
        yield path.relative_to(root), line_of(text, offset), flat


def main(argv):
    if len(argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    root = Path(argv[1]).resolve()
    found = 0
    for name in SCAN_DIRS:
        base = root / name
        if not base.is_dir():
            continue
        for path in sorted(base.rglob("*.md")):
            if path.is_symlink():
                continue
            for rel, line, command in offenders(path, root):
                print(f"{rel}\t{line}\t{command}")
                found += 1
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
