#!/usr/bin/env python3
"""Asserts what skills/game-development/scripts/survey.py promises: it finds engines that launchers know and ones they don't,
reads each balance from the vendor's own answer, never calls out without --balances, never prints a key or an account name, never
follows a redirect with a key, and turns a broken or hanging tool into a note. Offline: every tool and answer here is a stand-in."""
import contextlib
import http.server
import importlib.util
import io
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

SCRIPT = Path(__file__).resolve().parent.parent / "skills/game-development/scripts/survey.py"
spec = importlib.util.spec_from_file_location("survey", SCRIPT)
survey = importlib.util.module_from_spec(spec)
spec.loader.exec_module(survey)

KEY = "secret-value-of-a-key"
REAL_FETCH = survey.fetch
KEYS = ("MESHY_API_KEY", "ELEVENLABS_API_KEY", "TRIPO_API_KEY", "AZURE_AI_ENDPOINT", "AZURE_OPENAI_ENDPOINT", "AZURE_AI_API_KEY",
        "AZURE_OPENAI_API_KEY", "AZURE_ENDPOINT", "AZURE_API_KEY", "TRIPO_REGION", "UE_ROOT", "UNREAL_ENGINE_ROOT", "UE_ENGINE_DIR", "CODEX_HOME")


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
                      mock.patch.object(survey, "SHARED", ()), mock.patch.object(survey, "APPS", str(self.root / "none")),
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

    def test_a_failing_tool_is_not_called_signed_out_for_sure(self):
        for tool in ("tripo", "higgsfield", "codex", "az"):
            self.tool(tool, "no network", 1)
        for name in ("Tripo", "Higgsfield", "Codex", "Azure Foundry"):
            self.assertEqual(self.service(name)["status"], "check")
            self.assertIn("the user runs:", self.service(name)["note"])

    def test_a_signed_out_tool_falls_back_to_the_key(self):
        self.tool("tripo", "", 1)
        os.environ["TRIPO_API_KEY"] = KEY
        with mock.patch.object(survey, "fetch", return_value=({"balance": 5}, None)):
            self.assertEqual(self.service("Tripo")["left"], "5 credits")

    def test_nonsense_from_a_tool_does_not_break_the_report(self):
        for output in ("[1, 2]", "null", "<html>", '{"balance":"many"}', '{"data":[]}'):
            for tool in ("meshy", "tripo", "higgsfield", "az", "codex"):
                self.tool(tool, output)
            self.assertEqual(len(survey.survey(True)["services"]), len(survey.SERVICES))

    def test_a_hanging_tool_is_ended_with_its_children(self):
        path, note = self.bin / "tripo", self.root / "child"
        path.write_text(f"#!{sys.executable}\nimport subprocess, sys\nchild = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'])\n"
                        f"open({str(note)!r}, 'w').write(str(child.pid))\nchild.wait()\n")
        path.chmod(0o755)
        started = time.monotonic()
        with mock.patch.object(survey, "TIMEOUT", 2):
            self.assertEqual(self.service("Tripo")["status"], "check")
        self.assertLess(time.monotonic() - started, 20)
        for _ in range(50):  # the system reaps an orphan in its own time
            state = Path(f"/proc/{note.read_text()}/stat")
            if not state.exists() or state.read_text().rsplit(")", 1)[1].split()[0] == "Z":
                return
            time.sleep(0.1)
        self.fail("the child outlived the tool")

    def test_one_broken_lookup_leaves_the_rest(self):
        self.tool("codex", "Logged in")
        day = self.home / ".codex/sessions/2026/01/02"
        day.mkdir(parents=True)
        (day / "rollout-gone.jsonl").symlink_to(day / "nowhere")
        launcher = self.home / ".config/Epic/UnrealEngineLauncher"
        launcher.mkdir(parents=True)
        for listed in ('null', '[{"InstallLocation": 5}, 7]', '"text"'):
            (launcher / "LauncherInstalled.dat").write_text('{"InstallationList": %s}' % listed)
            self.assertEqual(self.service("Codex")["status"], "ready")
        broken = {**survey.SERVICES, "Meshy": lambda _balances: 1 / 0}
        with mock.patch.object(survey, "SERVICES", broken):
            self.assertIn("ZeroDivisionError", self.service("Meshy")["note"])
            self.assertEqual(self.service("Tripo")["status"], "not found")

    def test_a_tool_in_the_current_folder_is_not_started(self):
        with mock.patch.object(survey.shutil, "which", return_value="./tripo"):
            self.assertIsNone(survey.run("tripo", "balance"))

    def test_unpacked_copies_whatever_their_folder_is_called(self):
        apps = self.root / "apps"
        self.engine(apps / "Linux_Unreal_Engine_5.9.0")
        self.engine(apps / "unreal-engine", (5, 7, 1))
        for name in ("Godot_v4.8-stable_linux.x86_64", "Godot_v4.8-stable_linux.x86_64.zip", "blender-5.3.0-linux-x64.tar.xz"):
            (apps / name).touch()
            (apps / name).chmod(0o755)
        (apps / "blender-5.3.0-linux-x64").mkdir()
        (apps / "blender-5.3.0-linux-x64/blender").touch()
        (apps / "godot-4.3-tutorial").mkdir()
        report = survey.survey(False, [str(apps)])
        self.assertEqual([(entry["engine"], entry["version"]) for entry in report["engines"]],
                         [("Unreal Engine", "5.9.0"), ("Unreal Engine", "5.7.1"), ("Godot", "4.8-stable")])
        for folder in (apps, apps / "blender-5.3.0-linux-x64"):
            self.assertEqual([entry["version"] for entry in survey.survey(False, [str(folder)])["blender"]], ["5.3.0"])

    def test_unity_editors_added_to_the_hub_from_elsewhere(self):
        editor = self.root / "disk/6000.2.1f1/Editor"
        editor.mkdir(parents=True)
        (editor / "Unity").touch()
        hub = self.home / ".config/unityhub"
        hub.mkdir(parents=True)
        (hub / "editors-v2.json").write_text(json.dumps({"data": [{"version": "6000.2.1f1", "location": [str(editor / "Unity")]}]}))
        self.assertEqual([entry["version"] for entry in survey.engines([])], ["6000.2.1f1"])

    def test_the_hub_on_windows_writes_backslashes(self):
        hub = self.root / "roaming/UnityHub"
        hub.mkdir(parents=True)
        (hub / "editors-v2.json").write_text(json.dumps({"data": [{"location": ["D:\\Unity\\6000.2.1f1\\Editor\\Unity.exe"]}]}))
        os.environ["APPDATA"] = str(self.root / "roaming")
        with mock.patch.object(survey, "SYSTEM", "Windows"), mock.patch.object(survey, "found", side_effect=lambda _engine, roots, _version: roots):
            self.assertIn("D:\\Unity\\6000.2.1f1", survey.unity([]))

    def test_azure_names_from_the_vendor_samples(self):
        os.environ["AZURE_ENDPOINT"] = "https://example.com"
        self.assertEqual(self.service("Azure Foundry")["status"], "check")
        os.environ["AZURE_API_KEY"] = KEY
        self.assertEqual(self.service("Azure Foundry")["status"], "key set")

    def test_codex_reads_the_newest_allowance(self):
        self.tool("codex", "Logged in")
        day = self.home / ".codex/sessions/2026/01/02"
        day.mkdir(parents=True)
        line = '{"rate_limits":{"primary":{"used_percent":%s,"window_minutes":10080}}}\n'
        (day / "rollout-a.jsonl").write_text(line % "10.0" + line % "24.0")
        self.assertEqual(self.service("Codex")["left"], "76% of the week")
        (day / "rollout-a.jsonl").write_text(line % "100.0")
        self.assertEqual(self.service("Codex")["status"], "empty")
        ended = '{"used_percent":100.0,"window_minutes":300,"resets_at":%d}'
        (day / "rollout-a.jsonl").write_text(ended % (time.time() - 60))
        self.assertEqual((self.service("Codex")["status"], self.service("Codex")["left"]), ("ready", "100% of 5 hours"))
        (day / "rollout-a.jsonl").write_text(ended % (time.time() + 600))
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
        for tool in ("meshy", "tripo", "higgsfield", "az"):
            self.tool(tool, "{}")
        with mock.patch.object(survey, "run", side_effect=lambda *command: self.assertNotIn(command[0], ("meshy", "tripo", "higgsfield", "az"))):
            statuses = {entry["service"]: entry["status"] for entry in survey.survey(False)["services"]}
        self.assertEqual((statuses["Meshy"], statuses["ElevenLabs"], statuses["Tripo"], statuses["Azure Foundry"]), ("installed", "key set", "installed", "installed"))

    def test_a_key_does_not_follow_a_redirect_and_a_broken_answer_is_survived(self):
        asked = []

        class Vendor(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                asked.append((self.path, self.headers.get("xi-api-key")))
                if self.path == "/moved":
                    self.send_response(302)
                    self.send_header("Location", "/elsewhere")
                    self.end_headers()
                elif self.path == "/cut":
                    self.send_response(200)
                    self.send_header("Transfer-Encoding", "chunked")
                    self.end_headers()
                    self.wfile.write(b"ff\r\n{")
                elif self.path == "/noise":
                    self.wfile.write(b"not http at all\r\n\r\n")
                else:
                    self.send_response(200)
                    self.end_headers()
                    self.wfile.write(b'{"balance": 3}')

            def log_message(self, *_args):
                pass

        server = http.server.HTTPServer(("127.0.0.1", 0), Vendor)
        self.addCleanup(server.server_close)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.shutdown)
        os.environ["no_proxy"] = "127.0.0.1"
        here = f"http://127.0.0.1:{server.server_port}"
        self.assertEqual(REAL_FETCH(f"{here}/fine", {"xi-api-key": KEY}), ({"balance": 3}, None))
        for path in ("/moved", "/cut", "/noise"):
            data, problem = REAL_FETCH(here + path, {"xi-api-key": KEY})
            self.assertEqual((data, bool(problem)), ({}, True), path)
        self.assertNotIn("/elsewhere", [path for path, _key in asked])

    def test_the_command_prints_text_and_json(self):
        done = subprocess.run([sys.executable, "-I", str(SCRIPT), "--json"], capture_output=True, text=True, timeout=120, check=True)
        self.assertEqual(set(json.loads(done.stdout)), {"machine", "engines", "blender", "services", "helpers", "balances_read"})
        printed = io.StringIO()
        with contextlib.redirect_stdout(printed):
            survey.show(survey.survey(False))
        self.assertIn("Balances were not read", printed.getvalue())


if __name__ == "__main__":
    unittest.main()
