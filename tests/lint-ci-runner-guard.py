"""Asserts what lint/common/ci_runner_guard.py promises.

A workflow job passes only when every form its runs-on can take requires self-hosted, in the
scalar, flow-list, block-list, labels-mapping and fromJSON spellings. Anything conditional,
indirect or hosted fails, and comments are ignored. The command line reports path:line and exits
1, or 2 for a path that is not there.
"""

import importlib.util
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "lint" / "common" / "ci_runner_guard.py"
sys.dont_write_bytecode = True  # the guard lives in lint/, which a test must not write to
SPEC = importlib.util.spec_from_file_location("ci_runner_guard", SCRIPT)
guard = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(guard)


def job(runs_on: str) -> str:
    """A workflow with one job whose runs-on is the given text, which may span lines."""
    return f"jobs:\n  host:\n    runs-on:{runs_on}\n    steps: []\n"


class RunnerGuard(unittest.TestCase):
    """The guard's verdict on each runs-on spelling."""

    def setUp(self) -> None:
        """Make a folder for the workflow files."""
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)

    def check(self, text: str) -> list[int]:
        """Return the lines the guard rejects in a workflow with this text."""
        path = self.dir / "workflow.yml"
        path.write_text(text, encoding="utf-8")
        return guard.violations(path)

    def test_accepts_every_self_hosted_form(self) -> None:
        """Each spelling that always lands on a self-hosted runner passes."""
        for value in (
            " self-hosted",
            ' "self-hosted"',
            " [self-hosted, linux, x64]",
            " [self-hosted,\n      linux]",
            " ${{ fromJSON('\"self-hosted\"') }}",
            ' ${{ fromJSON(\'["self-hosted", "linux"]\') }}',
            "\n      - self-hosted\n      - linux",
            "\n      - 'linux'\n      - \"self-hosted\"  # the label",
            "\n      group: runners\n      labels: [self-hosted, linux]",
            "\n      group: runners\n      labels:\n        - self-hosted",
        ):
            with self.subTest(value=value):
                self.assertEqual(self.check(job(value)), [])

    def test_rejects_hosted_conditional_and_indirect_runners(self) -> None:
        """A label list without self-hosted, or a value that may resolve elsewhere, fails."""
        for value in (
            " ubuntu-latest",
            " [linux, x64]",
            " not-self-hosted",
            " ${{ matrix.os }}",
            " ${{ github.ref == 'main' && 'self-hosted' || 'ubuntu-latest' }}",
            " ${{ vars.X == '0' && 'ubuntu-latest' || fromJSON('[\"self-hosted\"]') }}",
            " ${{ fromJSON('[\"linux\"]') }}",
            " ${{ fromJSON('not json') }}",
            " ubuntu-latest # self-hosted is not applied",
            "\n      - linux\n      - x64",
            "\n      group: runners\n      labels: [linux]",
            " [self-hosted-ish]",
            "",
        ):
            with self.subTest(value=value):
                self.assertEqual(len(self.check(job(value))), 1)

    def test_checks_every_job_and_ignores_comments(self) -> None:
        """Every runs-on is judged, a commented one is not, and the line number is the key's."""
        text = (
            "# runs-on: ubuntu-latest\n"
            "jobs:\n"
            "  one:\n"
            "    runs-on: self-hosted\n"
            "  two:\n"
            "    # runs-on: ubuntu-latest\n"
            "    runs-on: ubuntu-latest\n"
            "  three:\n"
            "    runs-on: [self-hosted]\n"
        )
        self.assertEqual(self.check(text), [7])

    def test_a_following_key_is_not_part_of_the_value(self) -> None:
        """The value ends at the first line indented no deeper than the key."""
        text = "jobs:\n  a:\n    runs-on: ubuntu-latest\n    name: self-hosted\n"
        self.assertEqual(self.check(text), [3])


class CommandLine(unittest.TestCase):
    """The script as the check runs it: from the repository root, over .github/workflows."""

    def setUp(self) -> None:
        """Make a project folder with a workflows folder."""
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root / ".github" / "workflows").mkdir(parents=True)

    def run_guard(self, *args: str) -> subprocess.CompletedProcess[str]:
        """Run the guard in the project folder."""
        return subprocess.run(
            [sys.executable, "-I", str(SCRIPT), *args],
            cwd=self.root,
            capture_output=True,
            text=True,
            check=False,
        )

    def write(self, name: str, runs_on: str) -> None:
        """Write a workflow whose one job has this runs-on."""
        (self.root / ".github" / "workflows" / name).write_text(job(runs_on), encoding="utf-8")

    def test_passes_and_fails_by_default_folder(self) -> None:
        """Both .yml and .yaml files are read; a failure names the file and line, and exits 1."""
        self.write("a.yml", " self-hosted")
        self.assertEqual(self.run_guard().returncode, 0)
        self.write("b.yaml", " ubuntu-latest")
        result = self.run_guard()
        self.assertEqual(result.returncode, 1)
        self.assertIn(".github/workflows/b.yaml:3: runs-on must require self-hosted", result.stdout)
        self.assertNotIn("a.yml", result.stdout)

    def test_no_workflows_folder_passes_but_a_named_missing_path_is_an_error(self) -> None:
        """A project with no workflows has nothing to fail; a path the caller named must exist."""
        (self.root / ".github" / "workflows").rmdir()
        self.assertEqual(self.run_guard().returncode, 0)
        self.assertEqual(self.run_guard("nowhere").returncode, 2)

    def test_a_named_file_is_checked(self) -> None:
        """A file argument is judged on its own."""
        self.write("a.yml", " ubuntu-latest")
        self.assertEqual(self.run_guard(".github/workflows/a.yml").returncode, 1)


if __name__ == "__main__":
    unittest.main()
