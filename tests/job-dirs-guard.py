"""Asserts what setup/bin/job_dirs.py promises, offline: the scratch folder's order of precedence,
the project root's fallbacks and the short runtime folder, in a sandbox under mktemp.
"""

import importlib.util
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "setup" / "bin" / "job_dirs.py"

sys.dont_write_bytecode = True  # the suite never writes inside setup/ or tests/
_spec = importlib.util.spec_from_file_location("job_dirs", SCRIPT)
job_dirs = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(job_dirs)

BASE = os.environ.get("RUNNER_TEMP") or os.environ.get("TMPDIR") or "/tmp"
VARS = ("RUNNER_TEMP", "TMPDIR", "JOB_ROOT", "XDG_RUNTIME_DIR")


class JobDirsTest(unittest.TestCase):
    def setUp(self) -> None:
        Path(BASE).mkdir(parents=True, exist_ok=True)
        tmp = tempfile.TemporaryDirectory(dir=BASE, prefix="job-dirs-test-")
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        env = {k: v for k, v in os.environ.items() if k not in VARS}
        # No git repository above the sandbox may answer for the working directory.
        env["GIT_CEILING_DIRECTORIES"] = str(self.tmp)
        patcher = mock.patch.dict(os.environ, env, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)
        cwd = Path.cwd()
        self.addCleanup(os.chdir, cwd)
        os.chdir(self.tmp)

    def test_runner_temp_comes_first(self) -> None:
        os.environ["RUNNER_TEMP"] = str(self.tmp / "runner")
        os.environ["TMPDIR"] = str(self.tmp / "tmpdir")
        self.assertEqual(job_dirs.scratch(), self.tmp / "runner")

    def test_tmpdir_comes_second(self) -> None:
        os.environ["TMPDIR"] = str(self.tmp / "tmpdir")
        self.assertEqual(job_dirs.scratch(), self.tmp / "tmpdir")

    def test_the_folder_is_made(self) -> None:
        os.environ["TMPDIR"] = str(self.tmp / "a" / "b")
        self.assertTrue(job_dirs.scratch().is_dir())

    def test_job_root_is_the_last_fallback(self) -> None:
        os.environ["JOB_ROOT"] = str(self.tmp / "project")
        self.assertEqual(job_dirs.scratch(), self.tmp / "project" / "tmp")

    def test_working_directory_outside_git(self) -> None:
        self.assertEqual(job_dirs.scratch(), Path.cwd() / "tmp")

    def test_git_top_level(self) -> None:
        (self.tmp / "repo" / "sub").mkdir(parents=True)
        os.mkdir(self.tmp / "repo" / ".git")  # noqa: PTH102
        (self.tmp / "repo" / ".git" / "HEAD").write_text("ref: refs/heads/main\n")
        (self.tmp / "repo" / ".git" / "objects").mkdir()
        (self.tmp / "repo" / ".git" / "refs").mkdir()
        os.environ["GIT_CEILING_DIRECTORIES"] = str(self.tmp.parent)
        os.chdir(self.tmp / "repo" / "sub")
        self.assertEqual(job_dirs.project_root().resolve(), (self.tmp / "repo").resolve())

    def test_runtime_prefers_the_session_folder(self) -> None:
        os.environ["XDG_RUNTIME_DIR"] = str(self.tmp)
        self.assertEqual(job_dirs.runtime(), self.tmp)

    def test_runtime_falls_back_to_tmp(self) -> None:
        os.environ["XDG_RUNTIME_DIR"] = str(self.tmp / "missing")
        self.assertEqual(job_dirs.runtime(), Path("/tmp"))  # noqa: S108
        del os.environ["XDG_RUNTIME_DIR"]
        self.assertEqual(job_dirs.runtime(), Path("/tmp"))  # noqa: S108


if __name__ == "__main__":
    unittest.main()
