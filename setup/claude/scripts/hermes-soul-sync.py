#!/usr/bin/env python3
"""SessionStart hook: keep ~/.hermes/SOUL.md, Hermes Agent's only global instruction slot, a copy of
~/.agents/AGENTS.md. It is a separate file, never a link, because Hermes may write its SOUL.md and
must not reach the policy every other harness reads.

The copy is refreshed only while SOUL.md still holds what this hook last wrote (its SHA-256 is kept
in ~/.hermes/.soul-sync.sha256), or holds a SOUL.md Hermes seeded and nobody customized, as judged
by Hermes' own hermes_cli/default_soul.py. Any other SOUL.md is left alone and reported, so an edit
made in Hermes is never overwritten. Silent when ~/.hermes is absent or nothing changed.
"""
import fcntl
import hashlib
import os
import runpy
import sys
from pathlib import Path

HOME = Path.home()
POLICY = HOME / ".agents" / "AGENTS.md"
HERMES = HOME / ".hermes"
SOUL = HERMES / "SOUL.md"
RECORD = HERMES / ".soul-sync.sha256"
LOCK = HERMES / ".soul-sync.lock"
DEFAULT_SOUL = HERMES / "hermes-agent" / "hermes_cli" / "default_soul.py"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def write_atomic(path, data, mode):
    """Hermes keeps SOUL.md at 0600; the copy keeps that mode."""
    tmp = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    try:
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, mode)
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
        os.chmod(tmp, mode)
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def read_record():
    try:
        return RECORD.read_text(encoding="ascii").strip()
    except (OSError, UnicodeDecodeError):
        return None


def seeded_by_hermes(data):
    """True when Hermes' own check calls this SOUL.md its uncustomized default."""
    try:
        text = data.decode("utf-8-sig")
        module = runpy.run_path(str(DEFAULT_SOUL))
        normalize = module["_normalize_soul"]
        return normalize(text) == normalize(module["DEFAULT_SOUL_MD"]) or module["is_legacy_template_soul"](text)
    except Exception:
        return False


def sync():
    policy = POLICY.read_bytes()
    if SOUL.is_symlink():
        return f"{SOUL} is a link; left it (it should be a separate copy of {POLICY})"
    if SOUL.exists():
        soul = SOUL.read_bytes()
        if digest(soul) == digest(policy):
            if read_record() != digest(policy):
                write_atomic(RECORD, (digest(policy) + "\n").encode(), 0o600)
            return None
        if digest(soul) != read_record() and not seeded_by_hermes(soul):
            return (f"{SOUL} was changed outside this sync and differs from {POLICY}; left it. "
                    f"Compare them, then copy {POLICY} over it to resume syncing")
    write_atomic(SOUL, policy, 0o600)
    write_atomic(RECORD, (digest(policy) + "\n").encode(), 0o600)
    return f"refreshed {SOUL} from {POLICY}"


def main():
    if not HERMES.is_dir() or not POLICY.is_file():
        return None
    with open(LOCK, "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        return sync()


if __name__ == "__main__":
    try:
        line = main()
    except Exception as exc:  # a broken setup must never block a session
        line = f"skipped ({exc.__class__.__name__}: {exc})"
    if line:
        print(f"hermes-soul-sync: {line}")
    sys.exit(0)
