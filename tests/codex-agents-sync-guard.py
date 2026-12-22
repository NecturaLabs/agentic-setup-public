"""Asserts what setup/claude/scripts/codex-agents-sync.py promises.

Each Claude agent becomes a Codex TOML with the effort mapped, the worker's tier stated and its
preloaded skills named; no model is named unless CODEX_AGENTS_MODEL is set; agents that lean on a
Claude-only feature are skipped; a file is rewritten only when its content changes, and a file the
hook did not make is never touched; the user setup is left alone without Codex; both modes run
against a sandbox home or project, never the real ~/.codex; and every agent this repository ships
converts.
"""

import importlib.util
import os
import subprocess
import sys
import tempfile
import tomllib
import unittest
import unittest.mock
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "setup" / "claude" / "scripts" / "codex-agents-sync.py"
SHIPPED = ROOT / "setup" / "claude" / "agents"

sys.dont_write_bytecode = True  # the suite never writes inside scripts/ or tests/
# The caller's own settings must not decide what these tests see.
os.environ.pop("CODEX_AGENTS_MODEL", None)
os.environ.pop("CODEX_HOME", None)
_spec = importlib.util.spec_from_file_location("codex_agents_sync", SCRIPT)
sync = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(sync)

AGENT = """---
name: capture-checker
description: "Checks a capture: frames, timings and the log."
tools: Read, Bash
skills:
  - game-capture
  - raster-art
model: sonnet
effort: low
---

Look at every frame.
"""
DESCRIPTION = "Checks a capture: frames, timings and the log."


def with_model(model: str):
    """Set CODEX_AGENTS_MODEL for one block."""
    return unittest.mock.patch.dict(os.environ, {"CODEX_AGENTS_MODEL": model})


def toml_of(text: str) -> dict:
    """Convert one agent file and parse the TOML it yields."""
    converted = sync.convert(text)
    assert converted is not None
    return tomllib.loads(converted[1])


class Convert(unittest.TestCase):
    def test_fields_model_and_effort(self):
        agent = toml_of(AGENT)
        self.assertEqual(agent["name"], "capture-checker")
        self.assertEqual(agent["description"], DESCRIPTION)
        self.assertNotIn("model", agent)  # Codex's own config picks it
        self.assertEqual(agent["model_reasoning_effort"], "medium")  # Codex runs nothing below it

    def test_effort_map(self):
        for claude, codex in (
            ("low", "medium"),
            ("medium", "medium"),
            ("high", "high"),
            ("xhigh", "xhigh"),
            ("max", "xhigh"),
        ):
            agent = toml_of(AGENT.replace("effort: low", f"effort: {claude}"))
            self.assertEqual(agent["model_reasoning_effort"], codex)

    def test_missing_effort_is_medium(self):
        agent = toml_of(AGENT.replace("effort: low\n", ""))
        self.assertEqual(agent["model_reasoning_effort"], "medium")

    def test_a_name_that_is_not_a_plain_file_name_is_an_error(self):
        for name in ("../escape", "a/b", ".hidden", ""):
            with self.subTest(name=name), self.assertRaises(ValueError):
                sync.convert(AGENT.replace("name: capture-checker", f"name: {name}"))

    def test_unknown_effort_is_an_error(self):
        with self.assertRaises(ValueError):
            sync.convert(AGENT.replace("effort: low", "effort: turbo"))

    def test_worker_description_states_the_codex_tier_model_and_effort(self):
        text = AGENT.replace(
            DESCRIPTION,
            "Delegated worker (Sonnet) at low effort, for steps."
            " A brief names the check, since low effort can skip one.",
        )
        self.assertEqual(
            toml_of(text)["description"],
            "Delegated worker (ordinary tier) at medium effort, for steps."
            " A brief names the check, since a quick pass can skip one.",
        )

    def test_worker_description_keeps_no_claude_brand_or_noop_escalation(self):
        for before, after in (
            (
                "(Opus) at high effort, a task a Sonnet worker had.",
                "(strong tier) at high effort, a task an ordinary-tier worker had.",
            ),
            (
                "(Sonnet) at xhigh effort. If short, move to opus-high.",
                "(ordinary tier) at xhigh effort. If short, move to opus-xhigh.",
            ),
            (
                (
                    "(Haiku) at high effort. If it falls short, move to sonnet-high rather than"
                    " raising effort further."
                ),
                (
                    "(cheap tier) at high effort. If it falls short, move to sonnet-xhigh."
                ),
            ),
        ):
            self.assertEqual(toml_of(AGENT.replace(DESCRIPTION, before))["description"], after)

    def test_a_model_is_named_only_when_the_user_sets_one(self):
        text = AGENT.replace(DESCRIPTION, "Delegated worker (Sonnet) at high effort, for steps.")
        with with_model("my-model"):
            agent = toml_of(text)
        self.assertEqual(agent["model"], "my-model")
        self.assertEqual(
            agent["description"],
            "Delegated worker (ordinary tier, my-model) at high effort, for steps.",
        )
        with with_model(""):
            self.assertNotIn("model", toml_of(text))

    def test_preloaded_skills_are_named_for_codex(self):
        text = toml_of(AGENT)["developer_instructions"]
        self.assertTrue(
            text.startswith("Load these skills before you start: `game-capture`, `raster-art`."),
        )
        self.assertIn("Look at every frame.", text)

    def test_agent_without_skills_keeps_its_body(self):
        text = AGENT.replace("skills:\n  - game-capture\n  - raster-art\n", "")
        self.assertEqual(toml_of(text)["developer_instructions"].strip(), "Look at every frame.")

    def test_body_that_cannot_be_a_literal_string_is_an_error(self):
        with self.assertRaises(ValueError):
            sync.convert(AGENT + "'''\n")

    def test_missing_name_is_an_error(self):
        with self.assertRaises(ValueError):
            sync.convert(AGENT.replace("name: capture-checker\n", ""))

    def test_claude_only_agents_are_skipped(self):
        self.assertIsNone(sync.convert(AGENT.replace("model: sonnet", "model: fable")))
        hooked = AGENT.replace("model: sonnet\n", "model: haiku\nhooks:\n  PreToolUse:\n    - x\n")
        self.assertIsNone(sync.convert(hooked))


class Sync(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get("RUNNER_TEMP") or None)
        self.root = Path(self.tmp.name)
        (self.root / ".claude" / "agents").mkdir(parents=True)
        (self.root / ".claude" / "agents" / "a.md").write_text(AGENT, encoding="utf-8")

    def tearDown(self):
        self.tmp.cleanup()

    def install_codex(self) -> Path:
        home = self.root / ".codex"
        home.mkdir(exist_ok=True)
        return home

    def run_cli(self, *args: str, **extra: str) -> subprocess.CompletedProcess:
        env = {**os.environ, "HOME": str(self.root), **extra}
        return subprocess.run(
            [sys.executable, "-B", "-I", str(SCRIPT), *args],
            capture_output=True,
            text=True,
            check=False,
            env=env,
            cwd=self.root,
        )

    def test_global_mode_writes_under_home_and_is_quiet_when_unchanged(self):
        self.install_codex()
        first = self.run_cli("--global")
        self.assertEqual(
            (first.returncode, first.stdout), (0, "codex-agents-sync: wrote capture-checker\n")
        )
        target = self.root / ".codex" / "agents" / "capture-checker.toml"
        self.assertEqual(tomllib.loads(target.read_text())["name"], "capture-checker")
        before = target.stat().st_mtime_ns
        second = self.run_cli("--global")
        self.assertEqual((second.returncode, second.stdout, second.stderr), (0, "", ""))
        self.assertEqual(target.stat().st_mtime_ns, before)

    def test_changed_source_is_rewritten(self):
        self.install_codex()
        self.run_cli("--global")
        (self.root / ".claude" / "agents" / "a.md").write_text(
            AGENT.replace("effort: low", "effort: high")
        )
        self.assertEqual(
            self.run_cli("--global").stdout, "codex-agents-sync: wrote capture-checker\n"
        )
        target = self.root / ".codex" / "agents" / "capture-checker.toml"
        self.assertEqual(tomllib.loads(target.read_text())["model_reasoning_effort"], "high")

    def test_project_mode_uses_the_directory_given_or_the_current_one(self):
        project = self.root / "proj"
        (project / ".claude" / "agents").mkdir(parents=True)
        (project / ".claude" / "agents" / "a.md").write_text(AGENT, encoding="utf-8")
        self.assertEqual(self.run_cli("--project", str(project)).returncode, 0)
        self.assertTrue((project / ".codex" / "agents" / "capture-checker.toml").is_file())
        self.assertFalse((self.root / ".codex").exists())
        again = self.run_cli("--project")
        self.assertEqual(again.returncode, 0)
        self.assertTrue((self.root / ".codex" / "agents" / "capture-checker.toml").is_file())

    def test_missing_source_is_silent_for_global_and_an_error_for_project(self):
        empty = self.root / "empty"
        empty.mkdir()
        self.assertEqual(self.run_cli("--project", str(empty)).returncode, 1)
        (self.root / ".claude" / "agents" / "a.md").unlink()
        (self.root / ".claude" / "agents").rmdir()
        self.assertEqual(self.run_cli("--global").returncode, 0)

    def test_a_file_the_hook_did_not_make_is_left_alone_and_reported(self):
        agents = self.install_codex() / "agents"
        agents.mkdir()
        target = agents / "capture-checker.toml"
        for mine in ('name = "capture-checker"\nmodel = "mine"\n', ""):
            with self.subTest(content=mine):
                target.write_text(mine, encoding="utf-8")
                result = self.run_cli("--global")
                self.assertEqual(result.returncode, 0)
                self.assertEqual(target.read_text(encoding="utf-8"), mine)
                self.assertIn(f"left {target}", result.stdout)
                self.assertIn("not made by this hook", result.stdout)
                self.assertNotIn("wrote", result.stdout)
                self.assertEqual(self.run_cli("--global").stdout, "")  # named once, not every session
                target.unlink()
                self.run_cli("--global")  # the conflict is gone, so a new one is news again

    def test_a_link_to_a_file_elsewhere_is_left_alone(self):
        agents = self.install_codex() / "agents"
        agents.mkdir()
        target = agents / "capture-checker.toml"
        elsewhere = self.root / "dotfiles.toml"
        target.symlink_to(elsewhere)  # dangling: writing through it would create the file
        self.assertEqual(self.run_cli("--global").returncode, 0)
        self.assertFalse(elsewhere.exists())
        self.assertTrue(target.is_symlink())

    def test_a_file_whose_marker_was_removed_is_the_users_from_then_on(self):
        self.install_codex()
        self.run_cli("--global")
        target = self.root / ".codex" / "agents" / "capture-checker.toml"
        kept = target.read_text(encoding="utf-8").partition("\n")[2] + "# mine\n"
        target.write_text(kept, encoding="utf-8")
        self.run_cli("--global")
        self.assertEqual(target.read_text(encoding="utf-8"), kept)

    def test_without_codex_nothing_is_made(self):
        for extra in ({}, {"CODEX_HOME": str(self.root / "no-codex")}):
            with self.subTest(extra=extra):
                result = self.run_cli("--global", **extra)
                self.assertEqual((result.returncode, result.stdout, result.stderr), (0, "", ""))
                self.assertFalse((self.root / ".codex").exists())
                self.assertFalse((self.root / "no-codex").exists())

    def test_codex_home_is_where_the_user_setup_goes(self):
        home = self.root / "codex home"
        home.mkdir()
        self.assertEqual(self.run_cli("--global", CODEX_HOME=str(home)).returncode, 0)
        self.assertTrue((home / "agents" / "capture-checker.toml").is_file())
        self.assertFalse((self.root / ".codex").exists())

    def test_a_bad_agent_is_reported_and_the_rest_still_convert(self):
        self.install_codex()
        (self.root / ".claude" / "agents" / "bad.md").write_text("---\nname: bad\n---\nx\n")
        result = self.run_cli("--global")
        self.assertEqual(result.returncode, 1)
        self.assertIn("bad.md: no name or description", result.stderr)
        self.assertTrue((self.root / ".codex" / "agents" / "capture-checker.toml").is_file())

    def test_a_mode_is_required(self):
        self.assertEqual(self.run_cli().returncode, 2)


class ShippedAgents(unittest.TestCase):
    def test_every_agent_this_repository_ships_converts_or_is_skipped_for_a_reason(self):
        skipped = {"Explore"}
        names = set()
        for src in sorted(SHIPPED.glob("*.md")):
            converted = sync.convert(src.read_text(encoding="utf-8"))
            if converted is None:
                self.assertIn(src.stem, skipped)
                continue
            name, toml = converted
            self.assertEqual(name, src.stem)
            agent = tomllib.loads(toml)
            self.assertTrue(agent["description"])
            self.assertTrue(agent["developer_instructions"].strip())
            names.add(name)
        self.assertLessEqual({"source-verifier", "researcher"}, names)

    def test_a_shipped_agent_with_skills_tells_codex_to_load_them(self):
        agent = toml_of((SHIPPED / "app-visual-auditor.md").read_text(encoding="utf-8"))
        self.assertIn("`necturalabs:app-ui-design`", agent["developer_instructions"])


if __name__ == "__main__":
    unittest.main()
