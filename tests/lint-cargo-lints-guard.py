"""Asserts what lint/rust/check_cargo_lints.py promises: a Cargo.toml passes only when every managed
lint is present at the same or a stricter level (groups at the same priority), extras are free, and
a weaker level needs a named exception with a reason."""

import subprocess
import sys
import tempfile
import textwrap
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "lint" / "rust" / "check_cargo_lints.py"
REAL_TABLE = ROOT / "lint" / "rust" / "cargo-lints.toml"

MANAGED = """
[lints.rust]
unsafe_code = "deny"
rust_2018_idioms = { level = "warn", priority = -1 }
trivial_casts = "warn"

[lints.clippy]
all = { level = "warn", priority = -1 }
unwrap_used = "warn"
missing_errors_doc = "allow"
undocumented_unsafe_blocks = "deny"
"""

GOOD = """
[lints.rust]
unsafe_code = "deny"
rust_2018_idioms = { level = "warn", priority = -1 }
trivial_casts = "warn"

[lints.clippy]
all = { level = "warn", priority = -1 }
unwrap_used = "warn"
missing_errors_doc = "allow"
undocumented_unsafe_blocks = "deny"
"""

PACKAGE = '[package]\nname = "x"\nversion = "0.1.0"\nedition = "2024"\n'


def workspace_form(text: str) -> str:
    return text.replace("[lints.", "[workspace.lints.")


class Case(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory(prefix="lint-cargo-lints-")
        self.addCleanup(self._tmp.cleanup)
        self.dir = Path(self._tmp.name)
        self.managed = self.dir / "managed.toml"
        self.managed.write_text(MANAGED)

    def write(self, rel: str, text: str) -> Path:
        path = self.dir / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(textwrap.dedent(text))
        return path

    def run_check(self, target: Path, managed: Path | None = None):
        cmd = [
            sys.executable,
            "-I",
            str(SCRIPT),
            "--managed",
            str(managed or self.managed),
            str(target),
        ]
        done = subprocess.run(cmd, capture_output=True, text=True, check=False)
        return done.returncode, done.stdout + done.stderr

    def project(self, body: str) -> Path:
        return self.write("proj/Cargo.toml", PACKAGE + body)

    # --- levels -------------------------------------------------------------------------------

    def test_identical_table_passes(self):
        rc, out = self.run_check(self.project(GOOD))
        self.assertEqual(rc, 0, out)

    def test_missing_lint_fails_and_says_what_to_add(self):
        rc, out = self.run_check(self.project(GOOD.replace('unwrap_used = "warn"\n', "")))
        self.assertEqual(rc, 1, out)
        self.assertIn("unwrap_used", out)
        self.assertIn('unwrap_used = "warn"', out)
        self.assertIn("[lints.clippy]", out)

    def test_weaker_level_fails(self):
        rc, out = self.run_check(
            self.project(GOOD.replace('trivial_casts = "warn"', 'trivial_casts = "allow"'))
        )
        self.assertEqual(rc, 1, out)
        self.assertIn("trivial_casts", out)
        self.assertIn("allow", out)

    def test_stricter_level_passes(self):
        body = GOOD.replace('unsafe_code = "deny"', 'unsafe_code = "forbid"').replace(
            'unwrap_used = "warn"', 'unwrap_used = "deny"'
        )
        rc, out = self.run_check(self.project(body))
        self.assertEqual(rc, 0, out)

    def test_managed_allow_accepts_any_level(self):
        rc, out = self.run_check(
            self.project(
                GOOD.replace('missing_errors_doc = "allow"', 'missing_errors_doc = "deny"')
            )
        )
        self.assertEqual(rc, 0, out)

    def test_extra_lints_are_free(self):
        rc, out = self.run_check(
            self.project(GOOD + 'panic = "warn"\n[lints.rustdoc]\nbare_urls = "deny"\n')
        )
        self.assertEqual(rc, 0, out)

    def test_no_lints_at_all_lists_every_managed_lint(self):
        rc, out = self.run_check(self.project(""))
        self.assertEqual(rc, 1, out)
        for name in (
            "unsafe_code",
            "rust_2018_idioms",
            "trivial_casts",
            "all",
            "unwrap_used",
            "missing_errors_doc",
        ):
            self.assertIn(name, out)

    def test_table_form_level_is_read(self):
        body = GOOD.replace('trivial_casts = "warn"', 'trivial_casts = { level = "allow" }')
        rc, out = self.run_check(self.project(body))
        self.assertEqual(rc, 1, out)

    def test_unknown_level_is_reported(self):
        rc, out = self.run_check(
            self.project(GOOD.replace('trivial_casts = "warn"', 'trivial_casts = "loud"'))
        )
        self.assertEqual(rc, 1, out)
        self.assertIn("loud", out)

    # --- priority -----------------------------------------------------------------------------

    def test_group_priority_must_match(self):
        body = GOOD.replace(
            'all = { level = "warn", priority = -1 }', 'all = { level = "warn", priority = 0 }'
        )
        rc, out = self.run_check(self.project(body))
        self.assertEqual(rc, 1, out)
        self.assertIn("priority", out)

    def test_group_without_priority_fails(self):
        rc, out = self.run_check(
            self.project(GOOD.replace('all = { level = "warn", priority = -1 }', 'all = "warn"'))
        )
        self.assertEqual(rc, 1, out)
        self.assertIn("priority", out)

    def test_stricter_group_with_same_priority_passes(self):
        body = GOOD.replace(
            'all = { level = "warn", priority = -1 }', 'all = { level = "deny", priority = -1 }'
        )
        rc, out = self.run_check(self.project(body))
        self.assertEqual(rc, 0, out)

    def test_non_integer_priority_is_reported(self):
        body = GOOD.replace("priority = -1 }", 'priority = "low" }', 1)
        rc, out = self.run_check(self.project(body))
        self.assertEqual(rc, 1, out)
        self.assertIn("not an integer", out)

    # --- exceptions ---------------------------------------------------------------------------

    def test_exception_with_reason_is_honoured_and_printed(self):
        body = GOOD.replace('trivial_casts = "warn"', "") + (
            "\n[workspace.metadata.lint-exceptions]\n"
            'trivial_casts = "generated code casts on purpose"\n'
        )
        rc, out = self.run_check(self.project(body))
        self.assertEqual(rc, 0, out)
        self.assertIn("trivial_casts", out)
        self.assertIn("generated code casts on purpose", out)

    def test_exception_applies_to_a_weaker_level_too(self):
        body = GOOD.replace('unwrap_used = "warn"', 'unwrap_used = "allow"') + (
            '\n[package.metadata.lint-exceptions]\n"clippy::unwrap_used" = "scripts may unwrap"\n'
        )
        rc, out = self.run_check(self.project(body))
        self.assertEqual(rc, 0, out)
        self.assertIn("scripts may unwrap", out)

    def test_exception_with_empty_reason_fails(self):
        body = (
            GOOD.replace('trivial_casts = "warn"', "")
            + '\n[package.metadata.lint-exceptions]\ntrivial_casts = "  "\n'
        )
        rc, out = self.run_check(self.project(body))
        self.assertEqual(rc, 1, out)
        self.assertIn("reason", out)

    def test_exception_with_non_string_reason_fails(self):
        body = (
            GOOD.replace('trivial_casts = "warn"', "")
            + "\n[package.metadata.lint-exceptions]\ntrivial_casts = true\n"
        )
        rc, out = self.run_check(self.project(body))
        self.assertEqual(rc, 1, out)

    def test_exception_for_another_lint_does_not_cover_this_one(self):
        body = (
            GOOD.replace('trivial_casts = "warn"', "")
            + '\n[package.metadata.lint-exceptions]\npanic = "x"\n'
        )
        rc, out = self.run_check(self.project(body))
        self.assertEqual(rc, 1, out)

    # --- workspace, package and members -------------------------------------------------------

    def test_workspace_tables_are_read(self):
        root = self.write(
            "ws/Cargo.toml", '[workspace]\nmembers = []\nresolver = "3"\n' + workspace_form(GOOD)
        )
        rc, out = self.run_check(root)
        self.assertEqual(rc, 0, out)

    def test_workspace_tables_win_over_package_tables(self):
        weak = GOOD.replace('trivial_casts = "warn"', 'trivial_casts = "allow"')
        root = self.write(
            "ws/Cargo.toml",
            PACKAGE
            + '[workspace]\nresolver = "3"\n[lints]\nworkspace = true\n'
            + workspace_form(weak),
        )
        rc, out = self.run_check(root)
        self.assertEqual(rc, 1, out)

    def test_workspace_exceptions_win_over_package_exceptions(self):
        weak = workspace_form(GOOD.replace('trivial_casts = "warn"', ""))
        root = self.write(
            "ws/Cargo.toml",
            '[workspace]\nmembers = []\nresolver = "3"\n'
            + weak
            + '[package.metadata.lint-exceptions]\ntrivial_casts = "package says so"\n',
        )
        rc, out = self.run_check(root)
        self.assertEqual(rc, 1, out)

    def test_member_inheriting_the_workspace_passes(self):
        self.write(
            "ws/Cargo.toml",
            '[workspace]\nmembers = ["crates/*"]\nresolver = "3"\n' + workspace_form(GOOD),
        )
        self.write("ws/crates/a/Cargo.toml", PACKAGE + "[lints]\nworkspace = true\n")
        rc, out = self.run_check(self.dir / "ws")
        self.assertEqual(rc, 0, out)

    def test_member_without_the_lints_table_fails(self):
        self.write(
            "ws/Cargo.toml",
            '[workspace]\nmembers = ["crates/*"]\nresolver = "3"\n' + workspace_form(GOOD),
        )
        self.write("ws/crates/a/Cargo.toml", PACKAGE)
        rc, out = self.run_check(self.dir / "ws")
        self.assertEqual(rc, 1, out)
        self.assertIn("crates/a", out)
        self.assertIn("workspace = true", out)

    def test_member_with_its_own_complete_table_passes(self):
        self.write(
            "ws/Cargo.toml",
            '[workspace]\nmembers = ["crates/*"]\nresolver = "3"\n' + workspace_form(GOOD),
        )
        self.write("ws/crates/a/Cargo.toml", PACKAGE + GOOD)
        rc, out = self.run_check(self.dir / "ws")
        self.assertEqual(rc, 0, out)

    def test_excluded_member_is_skipped(self):
        self.write(
            "ws/Cargo.toml",
            '[workspace]\nmembers = ["crates/*"]\nexclude = ["crates/vendored"]\nresolver = "3"\n'
            + workspace_form(GOOD),
        )
        self.write("ws/crates/vendored/Cargo.toml", PACKAGE)
        rc, out = self.run_check(self.dir / "ws")
        self.assertEqual(rc, 0, out)

    def test_root_package_of_a_workspace_must_inherit_too(self):
        self.write(
            "ws/Cargo.toml",
            PACKAGE + '[workspace]\nmembers = []\nresolver = "3"\n' + workspace_form(GOOD),
        )
        rc, out = self.run_check(self.dir / "ws")
        self.assertEqual(rc, 1, out)

    def test_inheriting_crate_alone_is_fine(self):
        rc, out = self.run_check(self.project("[lints]\nworkspace = true\n"))
        self.assertEqual(rc, 0, out)
        self.assertIn("workspace", out)

    # --- invocation ---------------------------------------------------------------------------

    def test_a_directory_argument_means_its_cargo_toml(self):
        self.project(GOOD)
        rc, out = self.run_check(self.dir / "proj")
        self.assertEqual(rc, 0, out)

    def test_missing_cargo_toml_is_a_usage_error(self):
        rc, out = self.run_check(self.dir / "nowhere")
        self.assertEqual(rc, 2, out)

    def test_unparsable_cargo_toml_is_a_usage_error(self):
        rc, out = self.run_check(self.write("bad/Cargo.toml", "[lints\n"))
        self.assertEqual(rc, 2, out)

    def test_default_managed_table_sits_next_to_the_script(self):
        done = subprocess.run(
            [sys.executable, "-I", str(SCRIPT), str(self.project(GOOD))],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(
            done.returncode, 1, "the real managed table is far larger than the test table"
        )
        self.assertIn("missing", done.stdout + done.stderr)

    # --- the shipped table ----------------------------------------------------------------------

    def test_the_shipped_table_passes_against_itself(self):
        text = REAL_TABLE.read_text()
        self.assertIn("[lints.clippy]", text)
        rc, out = self.run_check(self.project(text), managed=REAL_TABLE)
        self.assertEqual(rc, 0, out)

    def test_the_shipped_table_in_workspace_form_passes(self):
        root = self.write(
            "ws/Cargo.toml",
            '[workspace]\nmembers = []\nresolver = "3"\n' + workspace_form(REAL_TABLE.read_text()),
        )
        rc, out = self.run_check(root, managed=REAL_TABLE)
        self.assertEqual(rc, 0, out)

    def test_the_shipped_table_has_a_reason_comment_on_every_allow(self):
        lines = REAL_TABLE.read_text().splitlines()
        for i, line in enumerate(lines):
            if line.rstrip().endswith('= "allow"') and not line.lstrip().startswith("#"):
                above = lines[i - 1].lstrip() if i else ""
                self.assertTrue(
                    "#" in line or above.startswith("#"), f"allow without a reason: {line}"
                )


if __name__ == "__main__":
    unittest.main(verbosity=1)
