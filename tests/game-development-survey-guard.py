#!/usr/bin/env python3
"""Asserts what the two scripts of skills/game-development promise. survey.py finds engines that launchers know and ones they don't,
reads each balance from the vendor's own answer, never calls out without --balances, never prints a key or an account name, never
follows a redirect with a key, and turns a broken or hanging tool into a note. acceptance.py never lets green numbers, a missing or hidden
view, an open fault or a judge who approves everything pass for a look that was accepted. Offline: every tool, picture and answer here is a
stand-in."""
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

ACCEPTANCE = SCRIPT.with_name("acceptance.py")
spec = importlib.util.spec_from_file_location("acceptance", ACCEPTANCE)
acceptance = importlib.util.module_from_spec(spec)
spec.loader.exec_module(acceptance)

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


class Acceptance(unittest.TestCase):
    """A reload of 40 frames: a jointed left hand, a rigid right one and the body, at rest and with the hand on the magazine."""

    def setUp(self):
        sandbox = tempfile.TemporaryDirectory()
        self.addCleanup(sandbox.cleanup)
        self.root = Path(sandbox.name).resolve()
        self.path = self.root / "docs/reload.json"
        self.pictures = 0
        code, out, _ = self.run_script("new", self.path, "--part", "left hand=articulated hand", "--part", "right hand=rigid hand",
                                       "--part", "body=body", "--stage", "at rest=0-4", "--stage", "hand on magazine=5-39")
        self.assertEqual(code, 0)
        self.assertIn("11 pictures", out)
        record = self.read()
        record.update(subject="guard reloads", actor="guard", item="carbine", input="reload.rec", build="b1",
                      technical={"result": "passed", "report": self.picture("numbers")})
        for part in record["parts"]:
            part["design"], part["sheet"] = "as on the sheet", "shots/numbers-1.png" if part["name"] == "left hand" else ""
            if "digits" in part:
                part["digits"] = 5 if part["name"] == "left hand" else 4
        for stage in record["stages"]:
            stage["expect"] = "as in the brief"
        for look in record["looks"]:
            look["picture"], look["camera"] = self.picture("look"), "gameplay" if look["views"] == ["gameplay"] else "fixed"
            if "every" in look:
                look["every"] = 1
            look["frames"] = look["frames"] or [3 if look["stage"] == "at rest" else 20] * 2
        record["controls"] = [{"part": "left hand", "stage": "hand on magazine", "views": ["palm", "underside", "back", "contact"], "frames": [20, 20],
                               "picture": self.picture("known"), "codes": ["contact"]}]
        self.write(record)

    def run_script(self, *arguments):
        out, err = io.StringIO(), io.StringIO()
        with mock.patch("sys.argv", ["acceptance.py", *map(str, arguments)]), contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = acceptance.main()
        return code, out.getvalue(), err.getvalue()

    def read(self):
        return json.loads(self.path.read_text())

    def write(self, record):
        self.path.write_text(json.dumps(record))

    def picture(self, name):
        self.pictures += 1
        path = self.root / f"docs/shots/{name}-{self.pictures}.png"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(f"picture {self.pictures}".encode())
        return path.relative_to(self.path.parent).as_posix()

    def change(self, edit):
        record = self.read()
        edit(record)
        self.write(record)

    def judge(self, sees_the_control=True, faults=(), unclear=(), name="a", tips=4):
        """One reading; `faults` and `unclear` are about the left hand on the magazine, `tips` are what the right hand shows from its palm."""
        folder = self.root / f"reading-{len(self.read()['rounds']) + 1}"
        code, _, err = self.run_script("blind", self.path, folder)
        self.assertEqual((code, err), (0, ""))
        answers = {}
        for number, entry in self.read()["rounds"][-1]["key"].items():
            answers[number] = {"saw": "a hand", "faults": [], "unclear": []}
            if entry["digits"]:
                views = [view for view in entry["views"] if view != "contact"]
                answers[number]["digits"] = {view: tips if entry["digits"] == 4 and view == "palm" else entry["digits"] for view in views}
            if entry["codes"] and sees_the_control:
                answers[number]["faults"] = [{"code": "contact", "view": "contact", "frame": 20, "what": "three fingers float"}]
            elif (entry["part"], entry["stage"]) == ("left hand", "hand on magazine") and not entry["codes"]:
                answers[number].update(faults=list(faults), unclear=list(unclear))
                for view in unclear:
                    del answers[number]["digits"][view]
        (folder / "answers.json").write_text(json.dumps(answers))
        return self.run_script("take", self.path, folder / "answers.json", "--judge", name)

    def refused(self, *reasons):
        code, out, _ = self.run_script("check", self.path)
        self.assertEqual(code, 1, out)
        self.assertIn("visual: NOT ACCEPTED", out)
        for reason in reasons:
            self.assertIn(reason, out)

    def accepted(self):
        code, out, _ = self.run_script("check", self.path)
        self.assertEqual(code, 0, out)
        return out

    FLOATS = {"code": "contact", "view": "palm", "frame": 20, "what": "only the index tip touches the bar"}

    def test_green_numbers_alone_are_no_acceptance(self):
        self.change(lambda record: record.update(looks=[]))
        self.refused("technical: passed", "left hand, hand on magazine: no look for 'palm'", "no blind reading")

    def test_a_complete_set_read_by_a_judge_who_saw_the_known_failure_is_accepted_for_its_scope_only(self):
        self.refused("no blind reading")
        self.assertEqual(self.judge()[0], 0)
        self.assertIn("ACCEPTED, for left hand, right hand, body in frames 0 to 39 only", self.accepted())

    def test_a_judge_who_approves_everything_does_not_count(self):
        code, out, _ = self.judge(sees_the_control=False)
        self.assertEqual(code, 1)
        self.assertIn("does not count", out)
        self.refused("did not see the known failure")

    def test_seeing_something_else_in_the_known_failure_does_not_count(self):
        self.change(lambda record: record["controls"][0].update(codes=["wrist"]))
        self.assertEqual(self.judge()[0], 1)
        self.refused("did not see the known failure")

    def test_failed_numbers_stay_failed_when_the_look_is_accepted(self):
        self.judge()
        for technical in ({"result": "failed", "report": "shots/numbers-1.png"}, {"result": "passed", "report": "gone.json"}):
            self.change(lambda record, technical=technical: record.update(technical=technical))
            code, out, _ = self.run_script("check", self.path)
            self.assertEqual(code, 1)
            self.assertIn("visual: ACCEPTED", out)

    def test_every_fault_a_judge_names_is_open_and_keeps_its_picture(self):
        self.judge(faults=[self.FLOATS])
        self.refused("F1 contact: left hand, hand on magazine, palm, frame 20: only the index tip touches the bar")
        fault = self.read()["faults"][0]
        kept = (self.path.parent / fault["found"]).read_bytes()
        look = next(look for look in self.read()["looks"] if look["part"] == "left hand" and look["stage"] == "hand on magazine")
        self.assertEqual(kept, (self.path.parent / look["picture"]).read_bytes())

    def test_a_fault_seen_by_the_maker_is_open_before_any_judge(self):
        code, out, err = self.run_script("fault", self.path, "--part", "body", "--stage", "hand on magazine", "--view", "motion", "--frame", 37,
                                         "--code", "through", "--what", "elbow through the head")
        self.assertEqual((code, err), (0, ""))
        self.judge()
        self.refused("F1 through", "frame 37: elbow through the head")
        self.assertIn("F1", out)

    def test_a_fault_closes_only_on_the_same_input_view_and_frame_with_new_pictures_and_a_new_reading(self):
        self.judge(faults=[self.FLOATS])

        def renew(record):
            look = next(look for look in record["looks"] if look["part"] == "left hand" and look["stage"] == "hand on magazine")
            look["picture"], record["build"] = self.picture("after"), "b2"
            record["faults"][0].update(status="fixed", cause="target on the wrong bone", fix="target moved in the source clip", recheck={
                "input": "reload.rec", "view": "palm", "frame": 20, "same": look["picture"], "around": self.picture("around"),
                "gameplay": self.picture("play")})

        self.change(renew)
        self.refused("no blind reading since it was opened", "the pictures changed")
        self.assertEqual(self.judge()[0], 0)
        self.accepted()
        good = self.read()
        found = good["faults"][0]["found"]
        for change, reason in (({"input": "other.rec"}, "another input"), ({"view": "back"}, "another view"), ({"frame": 21}, "another frame"),
                               ({"around": ""}, "no picture 'around'"), ({"gameplay": "gone.png"}, "no picture 'gameplay'"),
                               ({"same": found}, "same picture used twice"), ({"same": self.picture("elsewhere")}, "not the picture of this view and frame"),
                               ({"frame": 22, "moved": "slower now"}, "not the picture of this view and frame")):
            with self.subTest(reason):
                self.write(good)
                self.change(lambda record, change=change: record["faults"][0]["recheck"].update(change))
                self.refused(reason)
        for key in ("cause", "fix"):
            self.write(good)
            self.change(lambda record, key=key: record["faults"][0].update({key: ""}))
            self.refused(f"no '{key}'")

    def test_a_fault_is_not_fixed_while_its_picture_or_build_is_still_the_one_judged(self):
        self.judge(faults=[self.FLOATS])
        self.change(lambda record: record["faults"][0].update(status="fixed", cause="c", fix="f", recheck={
            "input": "reload.rec", "view": "palm", "frame": 20, "same": record["looks"][1]["picture"], "around": self.picture("around"),
            "gameplay": self.picture("play")}))
        self.assertEqual(self.judge(name="b")[0], 0)
        self.refused("the picture of the fault is still under judgment", "'build' is still the one with the fault")

    def test_a_crop_given_with_a_fault_does_not_hide_that_the_judged_picture_is_the_old_one(self):
        self.run_script("fault", self.path, "--part", "left hand", "--stage", "hand on magazine", "--view", "palm", "--frame", 20, "--code", "contact",
                        "--what", "floats", "--picture", self.path.parent / self.picture("crop"))

        def close(record):
            look = next(look for look in record["looks"] if look["part"] == "left hand" and look["stage"] == "hand on magazine")
            record["build"] = "b2"
            record["faults"][0].update(status="fixed", cause="c", fix="f", recheck={
                "input": "reload.rec", "view": "palm", "frame": 20, "same": look["picture"], "around": self.picture("around"),
                "gameplay": self.picture("play")})

        self.change(close)
        self.assertEqual(self.judge()[0], 0)
        self.refused("the picture of the fault is still under judgment")

    def test_a_sheet_serves_several_parts_but_nothing_else_is_shown_twice(self):
        def share(record, view):
            record["parts"].append({"name": "feet", "kind": "other", "design": "boots", "sheet": ""})
            record["looks"] += [{**look, "part": "feet"} for look in record["looks"] if look["part"] == "body" and look["views"] in (["motion"], [view])]

        self.change(lambda record: share(record, "gameplay"))
        self.assertNotIn("the same picture as", self.run_script("check", self.path)[1])
        self.change(lambda record: record["looks"][-1].update(frames=[6, 39]))
        self.refused("the same picture as")

    def test_a_fault_is_left_only_by_an_earlier_design_or_by_a_person(self):
        self.judge(faults=[self.FLOATS])
        for status, half, whole in (("explained", {"reason": ""}, {"reason": "rigid by design"}),
                                    ("accepted", {"reason": "far away", "by": ""}, {"by": "the user"})):
            with self.subTest(status):
                self.change(lambda record, status=status, half=half: record["faults"][0].update(status=status, **half))
                self.refused(f"({status}, but needs")
                self.change(lambda record, whole=whole: record["faults"][0].update(whole))
                self.assertIn(f"left     F1 only the index tip touches the bar: {status}", self.accepted())
        self.change(lambda record: record["faults"][0].update(status="fine"))
        self.refused("unknown status 'fine'")

    def test_a_design_named_after_the_reading_was_prepared_explains_nothing(self):
        folder = self.root / "reading-1"
        self.run_script("blind", self.path, folder)
        key = self.read()["rounds"][0]["key"]
        (folder / "answers.json").write_text(json.dumps({number: {
            "saw": "a hand", "faults": [], "unclear": [],
            "digits": {view: 7 for view in entry["views"] if view != "contact" and entry["digits"]}} for number, entry in key.items()}))
        self.change(lambda record: record["parts"][1].update(sheet=self.picture("late")))
        self.run_script("take", self.path, folder / "answers.json", "--judge", "a")
        self.assertIsNone(next(fault for fault in self.read()["faults"] if fault["part"] == "right hand")["sheet"])

    def test_a_design_named_or_changed_after_the_fault_explains_nothing(self):
        self.judge(tips=7)
        self.change(lambda record: [fault.update(status="explained", reason="meant so") for fault in record["faults"]])
        self.change(lambda record: record["parts"][1].update(sheet=self.picture("late")))
        self.refused("F1 count", "before the fault was found")

    def test_a_fault_taken_out_of_the_record_is_missed(self):
        self.judge(faults=[self.FLOATS])
        kept = self.read()["faults"][0]["found"]
        before = (self.path.parent / kept).read_bytes()
        self.change(lambda record: record.update(faults=[]))
        self.refused("F1 is gone from the record")
        self.run_script("fault", self.path, "--part", "body", "--stage", "at rest", "--view", "front", "--frame", 3, "--code", "other", "--what", "x")
        self.assertEqual([fault["id"] for fault in self.read()["faults"]], ["F2"])
        self.assertEqual((self.path.parent / kept).read_bytes(), before)
        self.refused("F1 is gone from the record")

    def test_a_fault_lies_in_its_stage(self):
        code, _, err = self.run_script("fault", self.path, "--part", "body", "--stage", "at rest", "--view", "front", "--frame", 9, "--code", "other",
                                       "--what", "x", "--picture", self.path)
        self.assertEqual(code, 2)
        self.assertIn("frame 9 is not in the stage", err)

    def test_a_stage_that_moves_is_shown_frame_by_frame_whatever_the_parts(self):
        path = self.root / "docs/hands.json"
        self.run_script("new", path, "--part", "left hand=articulated hand", "--stage", "draw=0-90")
        self.assertIn("draw: no part shows every frame", self.run_script("check", path)[1])
        path.unlink()
        self.run_script("new", path, "--part", "left hand=articulated hand", "--part", "gun=held item", "--stage", "draw=0-90", "--stage", "pose=91-91")
        out = self.run_script("check", path)[1]
        self.assertNotIn("no part shows every frame", out)
        self.assertEqual(sum(look["views"] == ["motion"] for look in json.loads(path.read_text())["looks"]), 5)

    def test_a_count_that_differs_from_the_design_is_a_fault_although_the_judge_calls_nothing_wrong(self):
        self.assertEqual(self.judge(tips=7)[0], 0)
        self.refused("F1 count: right hand, at rest, palm, frame 3: digits counted: palm 7; the design has 4",
                     "F2 count: right hand, hand on magazine")
        self.assertNotIn("design has", (self.root / "reading-1/brief.md").read_text())

    def test_what_the_judge_could_not_see_is_missing(self):
        self.judge(unclear=["underside"])
        self.refused("could not see left hand, hand on magazine, underside")
        self.assertEqual(self.judge(name="b")[0], 0)
        self.refused("judge a could not see left hand, hand on magazine, underside")

    def test_a_reading_is_only_of_the_pictures_and_the_action_it_saw(self):
        self.judge()
        good = self.read()
        for change, reason in ((lambda record: record.update(item="rifle"), "changed after the newest reading"),
                               (lambda record: record.update(build="b2"), "changed after the newest reading"),
                               (lambda record: record["looks"][0].update(picture=self.picture("other")), "the pictures changed")):
            self.write(good)
            self.change(change)
            self.refused(reason)

    def test_pictures_that_prove_nothing_are_named(self):
        good = self.read()

        def motion(record, **changed):
            next(look for look in record["looks"] if look["views"] == ["motion"] and look["stage"] == "hand on magazine").update(changed)

        cases = ((lambda record: record["looks"][0].update(hidden=["palm"]), "'palm' cannot be seen"),
                 (lambda record: record["looks"][0].update(picture="gone.png"), "no picture"),
                 (lambda record: record["looks"][0].update(picture=record["looks"][1]["picture"]), "the same picture as"),
                 (lambda record: record["looks"][2].update(picture=record["looks"][0]["picture"]), "the same picture as left hand, at rest"),
                 (lambda record: record["looks"][0].update(camera=""), "'camera' must say"),
                 (lambda record: record["looks"][0].update(frames=[9, 9]), "outside the stage"),
                 (lambda record: record["looks"][0].update(frames=3), "'frames' must be [first, last]"),
                 (lambda record: record["looks"][0].update(without_item=["contact"]), "contact is judged with the item"),
                 (lambda record: next(look for look in record["looks"] if look["views"] == ["gameplay"]).update(camera="fixed"), "gameplay camera"),
                 (lambda record: motion(record, camera="attached"), "hides sliding"),
                 (lambda record: motion(record, every=2), "needs every frame"),
                 (lambda record: motion(record, frames=[5, 39]), "more than 30 frames"),
                 (lambda record: motion(record, frames=[6, 34]), "1 frames on no motion sheet, first 5"),
                 (lambda record: record["stages"][1].update(frames=[8, 39]), "frames 5 to 7 belong to no stage"),
                 (lambda record: record["parts"][0].update(design=""), "has no design"),
                 (lambda record: record["parts"][1].update(digits=None), "part 'right hand' needs 'digits'"),
                 (lambda record: record["stages"][0].update(expect=""), "does not say what is expected"),
                 (lambda record: record.update(item=""), "'item' is empty"))
        for change, reason in cases:
            with self.subTest(reason):
                self.write(good)
                self.change(change)
                self.refused(reason)
                self.assertEqual(self.run_script("blind", self.path, self.root / "never")[0], 2)
                self.assertFalse((self.root / "never").exists())

    def test_the_judge_is_told_where_the_item_was_hidden_on_purpose(self):
        self.change(lambda record: record["looks"][0].update(without_item=["palm"]))
        self.judge()
        self.assertEqual((self.root / "reading-1/brief.md").read_text().count("palm (item hidden), underside, back, contact"), 1)

    def test_the_judge_is_told_nothing_that_gives_the_known_failure_away(self):
        self.judge()
        folder = self.root / "reading-1"
        brief = (folder / "brief.md").read_text()
        self.assertEqual({path.name for path in folder.iterdir()}, {"brief.md", "answers.json", *(f"{number:02}.png" for number in range(1, 13))})
        for word in ("known", "control", "passed", "numbers", str(self.path.parent), "shots"):
            self.assertNotIn(word, brief)
        for code in acceptance.CODES:
            self.assertIn(f"`{code}`", brief)
        self.assertEqual(brief.count("| as on the sheet |"), 12)

    def test_a_reading_needs_a_known_failure_that_stands_out_by_nothing(self):
        good = self.read()
        for change, reason in ((lambda record: record.update(controls=[]), "no known failure"),
                               (lambda record: record["controls"][0].update(picture=record["looks"][0]["picture"]), "one of the pictures to judge"),
                               (lambda record: record["controls"][0].update(codes=["ugly"]), "needs 'codes'"),
                               (lambda record: record["controls"][0].update(views=["contact"]), "the same views as a look"),
                               (lambda record: record["controls"][0].update(stage="earlier"), "part and stage of this record")):
            self.write(good)
            self.change(change)
            code, _, err = self.run_script("blind", self.path, self.root / "never")
            self.assertEqual(code, 2)
            self.assertIn(reason, err)

    def test_half_an_answer_is_refused_and_changes_nothing(self):
        self.run_script("blind", self.path, self.root / "reading")
        key, answers = self.read()["rounds"][0]["key"], self.root / "reading/answers.json"
        whole = {number: {"saw": "a hand", "faults": [], "unclear": [], "digits": {
            view: entry["digits"] for view in entry["views"] if view != "contact" and entry["digits"]}} for number, entry in key.items()}
        left = next(number for number, entry in key.items() if entry["part"] == "left hand" and entry["stage"] == "hand on magazine")
        before = self.path.read_text()
        for broken in ({number: whole[number] for number in list(whole)[1:]}, {**whole, left: {**whole[left], "saw": ""}},
                       {**whole, left: {"saw": "a hand", "faults": []}}, {**whole, left: {**whole[left], "unclear": ["knee"]}},
                       {**whole, left: {**whole[left], "digits": {"palm": 5}}}, {**whole, left: {**whole[left], "digits": 5}},
                       *({**whole, left: {**whole[left], "faults": [{**self.FLOATS, **wrong}]}}
                         for wrong in ({"code": "ugly"}, {"view": "knee"}, {"frame": 21}, {"frame": "20"}, {"what": ""}))):
            answers.write_text(json.dumps(broken))
            self.assertEqual(self.run_script("take", self.path, answers, "--judge", "a")[0], 2, broken)
            self.assertEqual(self.path.read_text(), before)
        answers.write_text(json.dumps(whole))
        self.assertEqual(self.run_script("take", self.path, answers, "--judge", "a")[0], 1, "a whole answer is taken, but misses the known failure")

    def test_the_command_exits_2_on_a_broken_record(self):
        odd = json.dumps({**self.read(), "technical": {"result": "pass", "report": ""}})
        for text in ("{", "[]", "{}", odd):
            self.path.write_text(text)
            done = subprocess.run([sys.executable, "-I", str(ACCEPTANCE), "check", str(self.path)], capture_output=True, text=True, timeout=120, check=False)
            self.assertEqual((done.returncode, done.stdout), (2, ""))
            self.assertNotIn("Traceback", done.stderr)
        self.assertEqual(self.run_script("new", self.path, "--part", "a=feet", "--stage", "b=0-1")[0], 2)


if __name__ == "__main__":
    unittest.main()
