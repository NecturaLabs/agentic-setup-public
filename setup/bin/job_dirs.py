"""Where a project's Python tools keep temporary files, as heavy-job-lib.sh does for shell scripts.

scratch() is the folder temporary files go under: the runner's own under GitHub Actions
($RUNNER_TEMP), else $TMPDIR, else tmp/ in the project (git-ignored), never the system's /tmp. Pass
it as `dir=` to tempfile. The project is $JOB_ROOT, else the git top level of the working
directory, else the working directory.

runtime() is a short folder whose path holds no space, for what cannot live in scratch() (a Unix
socket's path must fit 107 bytes): the session's runtime folder ($XDG_RUNTIME_DIR), or /tmp where
a session has none (a CI runner's service).

It uses only the standard library, so an engine's embedded Python can import it.
"""

# ruff: noqa: INP001
# A standalone file copied into ~/.agents/bin and imported by path, not a package module.
import os
import subprocess
from pathlib import Path


def project_root() -> Path:
    """Return $JOB_ROOT, else the git top level of the working directory, else the directory."""
    if root := os.environ.get("JOB_ROOT"):
        return Path(root)
    try:
        top = subprocess.run(
            ["git", "rev-parse", "--show-toplevel"],
            capture_output=True,
            text=True,
            check=False,
        ).stdout.strip()
    except OSError:
        top = ""
    return Path(top) if top else Path.cwd()


def scratch() -> Path:
    """Return the scratch folder, made if missing."""
    base = os.environ.get("RUNNER_TEMP") or os.environ.get("TMPDIR")
    folder = Path(base) if base else project_root() / "tmp"
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def runtime() -> Path:
    """Return a short, writable folder for sockets."""
    folder = os.environ.get("XDG_RUNTIME_DIR")
    if folder and Path(folder).is_dir() and os.access(folder, os.W_OK):
        return Path(folder)
    return Path("/tmp")  # noqa: S108
