"""Asserts what setup/claude/scripts/codex-agents-sync.py promises.

Each Claude agent becomes a Codex TOML with the effort mapped, the worker's tier stated and its
preloaded skills named; no model is named unless CODEX_AGENTS_MODEL is set, and a family there is
the newest model of it that Codex lists; agents that lean on a Claude-only feature are skipped; for Antigravity each becomes a Markdown agent with its tools
translated, and the workers that differ only in tier and effort are skipped; a file is rewritten
only when its content changes, and a file the hook did not make is never touched; a harness that is
not there gets nothing; both modes run against a sandbox home or project, never the real one; and
every agent this repository ships converts.
"""

import importlib.util
import json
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
os.environ.pop("AGY_AGENTS_MODEL", None)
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


def agy_of(text: str) -> tuple[dict[str, str], str]:
    """Convert one agent file for Antigravity; return its frontmatter by key, and its body."""
    converted = sync.convert_agy(text)
    assert converted is not None
    head, _, body = converted[1].removeprefix(f"---\n{sync.MARKER}").partition("\n---\n")
    return dict(line.split(": ", 1) for line in head.splitlines()), body


class ConvertForAntigravity(unittest.TestCase):
    def test_the_whole_file(self):
        self.assertEqual(
            sync.convert_agy(AGENT.replace("- raster-art", "- plugin:raster-art")),
            (
                "capture-checker",
                f"---\n{sync.MARKER}name: capture-checker\n"
                f'description: "{DESCRIPTION}"\n'
                "tools: [read_file, run_command, manage_task]\n"
                "mainAgent: false\nsubagent: true\n---\n\n"
                "Load these skills before you start: `game-capture`, `raster-art`.\n\n"
                "Look at every frame.\n",
            ),
        )

    def test_tools(self):
        everything = "[read_file, edit_file, write_file, run_command, manage_task, search_web]"
        for listed, tools in (
            ("tools: Read, Grep, Glob, WebFetch, SendMessage\n", "[read_file, search_web]"),
            ("tools:\n  - Read\n  - Bash(git diff:*)\n", "[read_file, run_command, manage_task]"),
            ('tools: ["Read", "Write"]\n', "[read_file, write_file]"),
            ("tools: Read, mcp__server__*\n", "[read_file]"),
            ("tools: mcp__server__Write\n", "[]"),
            ("", everything),
            ("tools: '*'\n", everything),
            ("disallowedTools: Write, Edit\n", "[read_file, run_command, manage_task, search_web]"),
        ):
            with self.subTest(listed=listed):
                agent, _ = agy_of(AGENT.replace("tools: Read, Bash\n", listed))
                self.assertEqual(agent["tools"], tools)

    def test_a_model_is_named_only_when_the_user_sets_one(self):
        self.assertNotIn("model", agy_of(AGENT)[0])
        with unittest.mock.patch.dict(os.environ, {"AGY_AGENTS_MODEL": "mine"}):
            self.assertEqual(agy_of(AGENT)[0]["model"], '"mine"')

    def test_a_description_beyond_the_basic_plane_stays_valid_yaml(self):
        agent, _ = agy_of(AGENT.replace(DESCRIPTION, "Checks \U0001f3ae capture."))
        self.assertEqual(agent["description"], '"Checks \U0001f3ae capture."')

    def test_what_only_claude_runs_and_bare_workers_are_skipped(self):
        for before, after in (
            ("model: sonnet", "model: fable"),
            ("model: sonnet\n", "model: haiku\nhooks:\n  PreToolUse:\n    - x\n"),
            (DESCRIPTION, "Delegated worker (Sonnet) at high effort, for steps."),
        ):
            with self.subTest(after=after):
                self.assertIsNone(sync.convert_agy(AGENT.replace(before, after)))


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

    def install_agy(self) -> Path:
        home = self.root / ".gemini" / "config"
        home.mkdir(parents=True)
        return home

    def test_antigravity_gets_the_agents_whether_or_not_codex_is_there(self):
        target = self.install_agy() / "agents" / "capture-checker.md"
        first = self.run_cli("--global")
        self.assertEqual(
            (first.returncode, first.stdout),
            (0, "codex-agents-sync: wrote capture-checker for Antigravity\n"),
        )
        self.assertFalse((self.root / ".codex").exists())
        before = target.stat().st_mtime_ns
        self.install_codex()
        self.assertEqual(
            self.run_cli("--global").stdout, "codex-agents-sync: wrote capture-checker\n"
        )
        self.assertEqual(self.run_cli("--global").stdout, "")
        self.assertEqual(target.stat().st_mtime_ns, before)

    def test_an_antigravity_agent_of_the_users_is_left_alone_and_reported_once(self):
        agents = self.install_agy() / "agents"
        mine = "---\nname: capture-checker\ndescription: mine\n---\n"
        for path in ("capture-checker.md", "capture-checker/agent.md"):
            with self.subTest(path=path):
                target = agents / path
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(mine, encoding="utf-8")
                result = self.run_cli("--global")
                self.assertEqual(result.returncode, 0)
                self.assertIn(f"left {target}", result.stdout)
                self.assertNotIn("wrote", result.stdout)
                self.assertEqual(target.read_text(encoding="utf-8"), mine)
                self.assertEqual([p for p in agents.rglob("*.md")], [target])
                self.assertEqual(self.run_cli("--global").stdout, "")
                target.unlink()

    def test_project_mode_writes_antigravity_agents_only_where_the_user_has_it(self):
        project = self.root / "proj"
        (project / ".claude" / "agents").mkdir(parents=True)
        (project / ".claude" / "agents" / "a.md").write_text(AGENT, encoding="utf-8")
        self.assertEqual(self.run_cli("--project", str(project)).returncode, 0)
        self.assertFalse((project / ".agents").exists())
        home = self.install_agy()
        self.assertEqual(self.run_cli("--project", str(project)).returncode, 0)
        self.assertTrue((project / ".agents" / "agents" / "capture-checker.md").is_file())
        self.assertFalse((home / "agents").exists())

    def list_models(self, home: Path, *slugs: str) -> None:
        """Write the model list Codex caches; a slug with a `-` in front is hidden from the user."""
        models = [
            {"slug": s.removeprefix("-"), "visibility": "hide" if s.startswith("-") else "list"}
            for s in slugs
        ]
        (home / "models_cache.json").write_text(json.dumps({"models": models}), encoding="utf-8")

    def generated_model(self, **extra: str) -> str | None:
        """Run the global sync and return the model the Codex agent names."""
        result = self.run_cli("--global", **extra)
        self.assertEqual((result.returncode, result.stderr), (0, ""))
        target = self.root / ".codex" / "agents" / "capture-checker.toml"
        return tomllib.loads(target.read_text(encoding="utf-8")).get("model")

    def test_a_family_is_the_newest_model_of_it_that_codex_lists(self):
        home = self.install_codex()
        self.list_models(
            home, "gpt-6-sol", "gpt-6.9-sol", "gpt-6.10-sol", "-gpt-9-sol", "gpt-7-luna", "gpt-8-sol-max"
        )
        self.assertEqual(self.generated_model(CODEX_AGENTS_MODEL="sol"), "gpt-6.10-sol")
        self.assertEqual(self.generated_model(CODEX_AGENTS_MODEL="Luna"), "gpt-7-luna")
        self.list_models(home, "gpt-6.10-sol", "gpt-7-sol")
        self.assertEqual(self.generated_model(CODEX_AGENTS_MODEL="sol"), "gpt-7-sol")
        # A full name is used as it stands, listed or not.
        self.assertEqual(self.generated_model(CODEX_AGENTS_MODEL="gpt-6-sol"), "gpt-6-sol")

    def test_a_family_codex_does_not_list_names_no_model(self):
        home = self.install_codex()
        self.assertIsNone(self.generated_model(CODEX_AGENTS_MODEL="sol"))  # no list yet
        for odd in ("", "{", "[]", '{"models": 1}', '{"models": [1, {}, {"slug": null}]}'):
            with self.subTest(content=odd):
                (home / "models_cache.json").write_text(odd, encoding="utf-8")
                self.assertIsNone(self.generated_model(CODEX_AGENTS_MODEL="sol"))
        self.list_models(home, "gpt-7-luna")
        self.assertIsNone(self.generated_model(CODEX_AGENTS_MODEL="sol"))

    def test_latest_prints_the_newest_model_of_a_family(self):
        home = self.root / "codex home"
        home.mkdir()
        self.list_models(home, "gpt-6-sol", "gpt-6.2-sol")
        found = self.run_cli("--latest", "sol", CODEX_HOME=str(home))
        self.assertEqual((found.returncode, found.stdout), (0, "gpt-6.2-sol\n"))
        missing = self.run_cli("--latest", "luna", CODEX_HOME=str(home))
        self.assertEqual((missing.returncode, missing.stdout), (1, ""))
        self.assertIn("no luna model", missing.stderr)
        self.assertFalse((home / "agents").exists())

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
        self.install_agy()
        self.assertEqual(self.run_cli("--global").stderr, result.stderr)  # named once for both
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

    def test_the_shipped_agents_with_a_role_of_their_own_reach_antigravity(self):
        texts = [src.read_text(encoding="utf-8") for src in sorted(SHIPPED.glob("*.md"))]
        converted = [sync.convert_agy(text) for text in texts]
        self.assertEqual(
            [agent[0] for agent in converted if agent],
            [
                "app-user-simulator",
                "app-visual-auditor",
                "frontend-ux-reviewer",
                "frontend-visual-reviewer",
                "researcher",
                "source-verifier",
                "text-slop-reviewer",
            ],
        )

    def test_a_shipped_agent_with_skills_tells_codex_to_load_them(self):
        agent = toml_of((SHIPPED / "app-visual-auditor.md").read_text(encoding="utf-8"))
        self.assertIn("`necturalabs:app-ui-design`", agent["developer_instructions"])


if __name__ == "__main__":
    unittest.main()
