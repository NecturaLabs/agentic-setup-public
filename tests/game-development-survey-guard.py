#!/usr/bin/env python3
"""Asserts what skills/game-development/scripts/survey.py promises: it finds engines that launchers know and ones they don't,
reads each balance from the vendor's own answer, never calls out without --balances, never prints a key or an account name, never
follows a redirect with a key, and turns a broken or hanging tool into a note. Offline: every tool and answer here is a stand-in."""
import contextlib
import importlib.util
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
import urllib.request
from pathlib import Path
from unittest import mock

SCRIPT = Path(__file__).resolve().parent.parent / "skills/game-development/scripts/survey.py"
spec = importlib.util.spec_from_file_location("survey", SCRIPT)
survey = importlib.util.module_from_spec(spec)
spec.loader.exec_module(survey)

KEY = "secret-value-of-a-key"
KEYS = ("MESHY_API_KEY", "ELEVENLABS_API_KEY", "TRIPO_API_KEY", "AZURE_AI_ENDPOINT", "AZURE_OPENAI_ENDPOINT", "AZURE_AI_API_KEY",
        "AZURE_OPENAI_API_KEY", "TRIPO_REGION", "UE_ROOT", "UNREAL_ENGINE_ROOT", "UE_ENGINE_DIR", "CODEX_HOME")


class Survey(unittest.TestCase):
    def setUp(self):
        sandbox = tempfile.TemporaryDirectory()
        self.addCleanup(sandbox.cleanup)
        self.root = Path(sandbox.name).resolve()
        self.home, self.bin = self.root / "home", self.root / "bin"
        self.home.mkdir()
        self.bin.mkdir()
        environment = {key: value for key, value in os.environ.items() if key not in KEYS}
        environment.update(PATH=str(self.bin), HOME=str(self.home))
        for patch in (mock.patch.dict(os.environ, environment, clear=True), mock.patch.object(survey, "HOME", self.home),
                      mock.patch.object(survey, "SYSTEM", "Linux"), mock.patch.object(survey, "mounted", list),
                      mock.patch.object(survey, "fetch", side_effect=AssertionError("called out"))):
            patch.start()
            self.addCleanup(patch.stop)

    def tool(self, name, output, code=0):
        path = self.bin / name
        path.write_text(f"#!{sys.executable}\nimport sys\nsys.stdout.write({output!r})\nsys.exit({code})\n")
        path.chmod(0o755)

    def engine(self, path, version=(5, 9, 0)):
        build = path / "Engine/Build"
        build.mkdir(parents=True)
        names = ("MajorVersion", "MinorVersion", "PatchVersion")
        (build / "Build.version").write_text(json.dumps(dict(zip(names, version, strict=True))))

    def service(self, name, balances=True):
        return next(entry for entry in survey.survey(balances)["services"] if entry["service"] == name)

    def test_nothing_installed_is_a_report_not_a_failure(self):
        report = survey.survey(True)
        self.assertEqual((report["engines"], report["blender"]), ([], []))
        self.assertEqual({entry["status"] for entry in report["services"]}, {"not found"})

    def test_unreal_is_found_through_the_launcher_and_beside_it(self):
        listed, loose = self.root / "games/Epic Engine", self.root / "disk/UnrealEngine-5.8"
        self.engine(listed)
        self.engine(loose, (5, 8, 2))
        config = self.home / ".config/Epic/UnrealEngine"
        config.mkdir(parents=True)
        (config / "Install.ini").write_text(f"[Installations]\n{{A-B}}={listed}\nUE_5.9={listed}\ngone=/nowhere\n")
        rows = survey.engines([str(self.root / "disk")])
        self.assertEqual({(entry["version"], entry["path"]) for entry in rows}, {("5.9.0", str(listed)), ("5.8.2", str(loose))})

    def test_a_folder_named_like_an_engine_does_not_count(self):
        (self.home / "UnrealTournament").mkdir()
        (self.home / "Unity/Hub/Editor/6000.1.2f1").mkdir(parents=True)
        self.assertEqual(survey.engines([]), [])

    def test_unity_and_godot(self):
        editor = self.home / "Unity/Hub/Editor/6000.1.2f1/Editor"
        editor.mkdir(parents=True)
        (editor / "Unity").touch()
        self.tool("godot", "4.7.2.stable.official.abc\n")
        self.assertEqual([(entry["engine"], entry["version"]) for entry in survey.engines([])],
                         [("Unity", "6000.1.2f1"), ("Godot", "4.7.2.stable.official.abc")])

    def test_balances_from_the_command_line_tools(self):
        self.tool("tripo", '{"balance":120,"frozen":0}')
        self.tool("higgsfield", '{"credits":7.6,"email":"someone@example.com","subscription_plan_type":"free"}')
        self.assertEqual((self.service("Tripo")["status"], self.service("Tripo")["left"]), ("ready", "120 credits"))
        self.assertEqual((self.service("Higgsfield")["left"], self.service("Higgsfield")["note"]), ("7.6 credits", "free plan"))
        self.assertNotIn("someone", json.dumps(survey.survey(True)))

    def test_no_credits_is_not_ready(self):
        self.tool("tripo", '{"balance":0}')
        self.assertEqual(self.service("Tripo")["status"], "empty")

    def test_a_failing_tool_means_signed_out(self):
        self.tool("tripo", "please log in", 1)
        self.tool("codex", "", 1)
        self.tool("necturalabs-fab", '{"ok":true,"data":{"auth":{"authenticated":false}}}')
        self.assertEqual([self.service(name)["status"] for name in ("Tripo", "Codex", "Fab")], ["signed out"] * 3)

    def test_nonsense_from_a_tool_does_not_break_the_report(self):
        for output in ("[1, 2]", "null", "<html>", '{"balance":"many"}', '{"data":[]}'):
            for tool in ("meshy", "tripo", "higgsfield", "necturalabs-fab", "az", "codex"):
                self.tool(tool, output)
            self.assertEqual(len(survey.survey(True)["services"]), len(survey.SERVICES))

    def test_a_hanging_tool_is_given_up(self):
        path = self.bin / "tripo"
        path.write_text(f"#!{sys.executable}\nimport time\ntime.sleep(60)\n")
        path.chmod(0o755)
        with mock.patch.object(survey, "TIMEOUT", 0.5):
            self.assertEqual(self.service("Tripo")["status"], "signed out")

    def test_codex_reads_the_newest_allowance(self):
        self.tool("codex", "Logged in")
        day = self.home / ".codex/sessions/2026/01/02"
        day.mkdir(parents=True)
        line = '{"rate_limits":{"primary":{"used_percent":%s,"window_minutes":10080}}}\n'
        (day / "rollout-a.jsonl").write_text(line % "10.0" + line % "24.0")
        self.assertEqual(self.service("Codex")["left"], "76% of the week")
        (day / "rollout-a.jsonl").write_text(line % "100.0")
        self.assertEqual(self.service("Codex")["status"], "empty")

    def test_keys_go_to_their_vendor_and_nowhere_into_the_report(self):
        os.environ.update(MESHY_API_KEY=KEY, ELEVENLABS_API_KEY=KEY, TRIPO_API_KEY=KEY)
        answers = {"https://openapi.tripo3d.ai/v3/account/balance": {"balance": 9},
                   "https://api.meshy.ai/openapi/v2/balance": {"balance": 1500},
                   "https://api.elevenlabs.io/v1/user/subscription": {"character_count": 100, "character_limit": 400, "tier": "starter"}}
        with mock.patch.object(survey, "fetch", side_effect=lambda url, _headers: (answers.pop(url), None)):
            report = survey.survey(True)
        left = {entry["service"]: entry["left"] for entry in report["services"]}
        self.assertEqual((left["Meshy"], left["Tripo"], left["ElevenLabs"], answers), ("1500 credits", "9 credits", "300 of 400 credits", {}))
        self.assertNotIn(KEY, json.dumps(report))

    def test_without_balances_no_service_is_asked(self):
        os.environ.update(MESHY_API_KEY=KEY, ELEVENLABS_API_KEY=KEY)
        for tool in ("meshy", "tripo", "higgsfield", "necturalabs-fab", "az"):
            self.tool(tool, "{}")
        with mock.patch.object(survey, "run", side_effect=lambda *command: self.assertNotIn(command[0], ("meshy", "tripo", "higgsfield", "az", "necturalabs-fab"))):
            statuses = {entry["service"]: entry["status"] for entry in survey.survey(False)["services"]}
        self.assertEqual((statuses["Meshy"], statuses["ElevenLabs"], statuses["Tripo"], statuses["Fab"]), ("installed", "key set", "installed", "installed"))

    def test_a_redirect_is_not_followed(self):
        self.assertIsNone(survey.NoRedirect().redirect_request(urllib.request.Request("https://example.com"), None, 302, "", {}, "https://example.org"))

    def test_the_command_prints_text_and_json(self):
        done = subprocess.run([sys.executable, "-I", str(SCRIPT), "--json"], capture_output=True, text=True, timeout=120, check=True)
        self.assertEqual(set(json.loads(done.stdout)), {"machine", "engines", "blender", "services", "tools", "balances_read"})
        printed = io.StringIO()
        with contextlib.redirect_stdout(printed):
            survey.show(survey.survey(False))
        self.assertIn("Balances were not read", printed.getvalue())


if __name__ == "__main__":
    unittest.main()
