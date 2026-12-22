"""Asserts what setup/codex/session-control.py promises, against a fake shared Codex server on a real Unix socket.

The steps run in one order and only after the turn; the resume message comes last and says what became of each; a
failed step does not stop the others; anything the user does first cancels the rest and is told to the agent; a
session or a caller that must not be changed is refused; and no request carries an approval or sandbox setting.
"""

import base64
import contextlib
import hashlib
import importlib.util
import io
import json
import os
import socket
import struct
import sys
import tempfile
import threading
import unittest
import unittest.mock
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "setup" / "codex" / "session-control.py"
sys.dont_write_bytecode = True
os.environ.pop("SELF_SWITCH_NEEDS_APPROVAL", None)
_spec = importlib.util.spec_from_file_location("codex_session_control", SCRIPT)
control = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(control)
control.POLL = control.SETTLE = 0.01

EFFORTS = [{"reasoningEffort": e} for e in ("low", "high")]
MODELS = [
    {"model": "gpt-a", "supportedReasoningEfforts": EFFORTS, "defaultReasoningEffort": "low"},
    {"model": "gpt-b", "supportedReasoningEfforts": [{"reasoningEffort": "high"}], "defaultReasoningEffort": "high"},
    {"model": "gpt-c-astra", "supportedReasoningEfforts": EFFORTS, "defaultReasoningEffort": "low"},
]

# What each request that changes something may carry: no approval, sandbox or folder setting is among it.
ALLOWED = {
    "thread/name/set": {"threadId", "name"},
    "thread/compact/start": {"threadId"},
    "thread/settings/update": {"threadId", "model", "effort"},
    "thread/queue/add": {"threadId", "clientUserMessageId", "input"},
    "thread/inject_items": {"threadId", "items"},
}
MESSAGE = {"type": "userMessage"}


class FakeCodex:
    """One session, `t`, whose turns a test sets. Each connection is served by its own thread."""

    def __init__(self, home):
        self.turns = [{"id": "turn-1", "status": "completed", "items": [MESSAGE]}]
        self.queue, self.sent, self.model, self.effort = [], [], "gpt-a", "low"
        self.keeps_settings = False
        self.parent = None
        self.pongs = []
        self.on = {}  # method -> what a test does when it arrives, before the answer
        self.compaction = {"status": "completed", "items": []}
        folder = Path(home) / "app-server-control"
        folder.mkdir()
        self.listener = socket.socket(socket.AF_UNIX)
        self.listener.bind(str(folder / "real"))
        (folder / "app-server-control.sock").symlink_to("real")
        self.listener.listen()
        threading.Thread(target=self.accept, daemon=True).start()

    def close(self):
        self.listener.shutdown(socket.SHUT_RDWR)  # wakes accept, which a close alone does not
        self.listener.close()

    def accept(self):
        while True:
            try:
                link, _ = self.listener.accept()
            except OSError:
                return
            threading.Thread(target=self.serve, args=(link,), daemon=True).start()

    def serve(self, connection):
        with connection, connection.makefile("rwb") as link:
            self.talk(link)

    def talk(self, link):
        key = b""
        while (line := link.readline().strip()):
            if line.lower().startswith(b"sec-websocket-key:"):
                key = line.split(b":", 1)[1].strip()
        accept = base64.b64encode(hashlib.sha1(key + b"258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest())
        link.write(b"HTTP/1.1 101 Switching Protocols\r\nSec-WebSocket-Accept: " + accept + b"\r\n\r\n")
        link.flush()
        while head := link.read(2):
            size = head[1] & 127
            if size == 126:
                (size,) = struct.unpack(">H", link.read(2))
            elif size == 127:
                (size,) = struct.unpack(">Q", link.read(8))
            assert head[1] & 128, "a client masks what it sends"
            mask = link.read(4)
            text = bytes(b ^ mask[i % 4] for i, b in enumerate(link.read(size)))
            if head[0] & 15 == 10:
                self.pongs.append(text)
                continue
            message = json.loads(text)
            if "id" not in message:
                continue
            # A notice and a ping before each answer, and an answer in two frames: all of that is allowed.
            notice = json.dumps({"method": "thread/status/changed", "params": {"filler": "x" * 200}}).encode()
            link.write(b"\x81" + self.length(notice) + notice + b"\x89\x02hi")
            reply = json.dumps({"id": message["id"], **self.answer(message["method"], message["params"])}).encode()
            half = len(reply) // 2
            link.write(b"\x01" + self.length(reply[:half]) + reply[:half] + b"\x80" + self.length(reply[half:]) + reply[half:])
            link.flush()

    @staticmethod
    def length(data):
        if len(data) < 126:
            return bytes([len(data)])
        return b"\x7e" + struct.pack(">H", len(data)) if len(data) < 65536 else b"\x7f" + struct.pack(">Q", len(data))

    def answer(self, method, params):
        if method not in ("initialize", "model/list", "thread/read", "thread/turns/list", "thread/queue/list"):
            assert set(params) <= ALLOWED[method], f"{method} carries {set(params)}"
            self.sent.append((method, params))
        if method in self.on:
            failure = self.on[method]()
            if failure:
                return {"error": {"code": -1, "message": failure}}
        if method == "model/list":  # in two pages
            return {"result": {"data": MODELS[1:]} if params.get("cursor") else {"data": MODELS[:1], "nextCursor": "2"}}
        if method == "thread/read":
            if params["threadId"] != "t":
                return {"error": {"code": -32600, "message": "thread not loaded"}}
            return {"result": {"thread": {"model": self.model, "reasoningEffort": self.effort, "parentThreadId": self.parent}}}
        if method == "thread/turns/list":
            return {"result": {"data": [dict(turn) for turn in self.turns[: -1 - params["limit"] : -1]]}}
        if method == "thread/queue/list":
            return {"result": {"data": self.queue}}
        if method == "thread/compact/start":
            self.turns.append({"id": "compaction", **self.compaction})
        if method == "thread/settings/update":
            if not self.keeps_settings:
                self.model, self.effort = params["model"], params["effort"]
        return {"result": {}}


class SessionControl(unittest.TestCase):
    def setUp(self):
        self.home = tempfile.TemporaryDirectory()
        self.addCleanup(self.home.cleanup)
        os.environ["CODEX_HOME"] = self.home.name
        self.addCleanup(os.environ.pop, "CODEX_HOME", None)
        self.addCleanup(os.environ.pop, "SELF_SWITCH_NEEDS_APPROVAL", None)
        self.codex = FakeCodex(self.home.name)
        self.addCleanup(self.codex.close)
        control.plans.clear()

    def call(self, thread="t", **args):
        turn = {"turn_id": "turn-1"}
        result = control.answer("tools/call", {"name": "after_turn", "arguments": args, "_meta": {"threadId": thread, "x-codex-turn-metadata": turn}})
        return result["content"][0]["text"], result["isError"]

    def plan(self, **args):
        text, is_error = self.call(**args)
        self.assertFalse(is_error, text)
        return text

    def finish(self):
        plan = control.plans["t"]
        with contextlib.redirect_stderr(io.StringIO()) as err:
            plan.join(20)
        self.assertFalse(plan.is_alive(), "the plan ends")
        self.assertEqual(err.getvalue(), "")
        return [method for method, _ in self.codex.sent]

    def refused(self, why, **args):
        text, is_error = self.call(**args)
        self.assertTrue(is_error, text)
        self.assertIn(why, text)
        self.assertEqual((self.codex.sent, control.plans), ([], {}))

    def resume(self):
        (message,) = [p for m, p in self.codex.sent if m == "thread/queue/add"]
        return message["input"][0]["text"]

    def test_all_steps_in_order(self):
        self.plan(resume="step 5", effort="high", model="gpt-b", compact="the checklist", rename="atlas ui")
        self.assertEqual(self.finish(), ["thread/name/set", "thread/compact/start", "thread/settings/update", "thread/queue/add"])
        self.assertEqual(self.codex.sent[2][1], {"threadId": "t", "model": "gpt-b", "effort": "high"})
        text = self.resume()
        for part in ("- rename: atlas ui\n- compact: done\n- model: now gpt-b, effort high", "the checklist", "step 5"):
            self.assertIn(part, text)
        self.assertEqual(set(self.codex.pongs), {b"hi"})  # a ping left without its pong ends a connection

    def test_waits_for_the_turn(self):
        self.codex.turns[-1]["status"] = "inProgress"
        self.plan(rename="atlas")
        plan = control.plans["t"]
        plan.join(0.3)
        self.assertTrue(plan.is_alive())
        self.assertEqual(self.codex.sent, [])
        self.codex.turns[-1]["status"] = "completed"
        self.assertEqual(self.finish(), ["thread/name/set"])

    def test_failed_step_does_not_stop_the_rest(self):
        self.codex.compaction = {"status": "failed", "items": [], "error": {"message": "too long"}}
        self.codex.on["thread/name/set"] = lambda: "no names today"
        self.plan(rename="atlas", compact="x", effort="high", resume="go on")
        self.assertEqual(self.finish()[-1], "thread/queue/add")
        self.assertIn("- rename failed: no names today\n- compact failed: too long\n- model: now gpt-a, effort high", self.resume())

    def cancelled(self, why, *done):
        methods = self.finish()
        self.assertEqual(methods[-1], "thread/inject_items")
        self.assertNotIn("thread/queue/add", methods)
        note = self.codex.sent[-1][1]["items"][0]["content"][0]["text"]
        for part in (why, *done):
            self.assertIn(part, note)
        return methods

    def test_new_turn_cancels(self):
        self.plan(compact="x", resume="go on")
        self.codex.turns.append({"id": "user", "status": "inProgress", "items": [MESSAGE]})
        self.assertEqual(self.cancelled("the user sent a message first"), ["thread/inject_items"])

    def test_waiting_message_cancels(self):
        self.codex.queue = [{"id": "q"}]
        self.plan(compact="x", resume="go on")
        self.assertEqual(self.cancelled("the user sent a message first"), ["thread/inject_items"])

    def test_interruption_cancels(self):
        self.codex.turns[-1]["status"] = "interrupted"
        self.plan(compact="x", resume="go on")
        self.assertEqual(self.cancelled("the user stopped the turn"), ["thread/inject_items"])

    def test_message_during_compaction_cancels_the_rest(self):
        self.codex.compaction = {"status": "inProgress", "items": []}
        self.codex.on["thread/compact/start"] = lambda: threading.Timer(
            0.2, lambda: self.codex.turns.append({"id": "user", "status": "inProgress", "items": [MESSAGE]})
        ).start()
        self.plan(rename="atlas", compact="x", model="gpt-b", resume="go on")
        methods = self.cancelled("the user sent a message first", "- rename: atlas")
        self.assertNotIn("thread/settings/update", methods)

    def test_users_turn_in_place_of_the_compaction_cancels(self):
        self.codex.compaction = {"status": "inProgress", "items": [MESSAGE]}
        self.plan(compact="x", resume="go on")
        self.cancelled("the user sent a message first")

    def test_second_call_replaces_the_first(self):
        self.codex.turns[-1]["status"] = "inProgress"
        self.plan(rename="first")
        first = control.plans["t"]
        self.assertIn("replaces", self.plan(rename="second"))
        first.join(20)
        self.codex.turns[-1]["status"] = "completed"
        self.assertEqual(self.finish(), ["thread/name/set"])
        self.assertEqual(self.codex.sent[0][1]["name"], "second")

    def test_effort_follows_the_model(self):
        self.plan(model="gpt-b", resume="x")  # it has no "low", which is in use
        self.finish()
        self.assertEqual(self.codex.sent[0][1], {"threadId": "t", "model": "gpt-b", "effort": "high"})

    def test_cost_of_a_switch_alone(self):
        self.assertIn("without the prompt cache", self.plan(effort="high", resume="x"))
        self.finish()
        self.assertNotIn("without the prompt cache", self.plan(effort="high", compact="x", resume="x"))
        control.plans["t"].join(20)

    def test_refusals(self):
        self.refused("names none")
        self.refused("names none", resume="x")
        for step in ({"compact": "x"}, {"model": "gpt-b"}, {"effort": "high"}):
            self.refused("resume is missing", **step)
        self.refused('"command"', command="clear")
        for name in ("", "/clear", "-x", "a\n/clear", "a;b", "$(x)", "a" * 65, 7):
            self.refused("rename", rename=name)
        for text in ("", " \n", "x" * 8001, "a\x1b[2J", 1):
            self.refused("compact", compact=text, resume="x")
            self.refused("resume", compact="x", resume=text)
        self.refused("there is no model gpt-z", model="gpt-z", resume="x")
        self.refused("only the efforts high", model="gpt-b", effort="low", resume="x")
        self.refused("is not a name", model="gpt b", resume="x")
        self.refused("user_approved must be", model="gpt-b", user_approved="yes", resume="x")

    def test_approval(self):
        os.environ["SELF_SWITCH_NEEDS_APPROVAL"] = " Astra, sol"
        self.refused("wants to be asked before a switch to Astra", model="gpt-c-astra", resume="x")
        self.refused("wants to be asked", model="gpt-c-astra", user_approved=False, resume="x")
        os.environ["SELF_SWITCH_NEEDS_APPROVAL"] = "gpt-c-astra"
        self.refused("wants to be asked", model="gpt-c-astra", resume="x")
        os.environ["SELF_SWITCH_NEEDS_APPROVAL"] = ", str,c-gpt"
        self.plan(model="gpt-c-astra", resume="x")
        self.finish()
        os.environ["SELF_SWITCH_NEEDS_APPROVAL"] = "astra"
        self.plan(model="gpt-c-astra", user_approved=True, resume="x")
        control.plans["t"].join(20)

    def test_sessions_it_cannot_or_must_not_change(self):
        self.refused("does not run on the shared Codex server", thread="other", rename="atlas")
        self.codex.parent = "main"
        self.refused("not a subagent", rename="atlas")
        self.codex.parent = None
        self.codex.turns.append({"id": "user", "status": "inProgress", "items": [MESSAGE]})
        self.refused("no longer the session's newest", rename="atlas")
        os.environ["CODEX_HOME"] = self.home.name + "/none"
        self.refused("does not run on the shared Codex server", rename="atlas")

    def test_message_steered_into_the_turn_cancels(self):
        self.codex.turns[-1]["status"] = "inProgress"
        self.plan(compact="x", resume="go on")
        self.codex.turns[-1].update(status="completed", items=[MESSAGE, {"type": "agentMessage"}, MESSAGE])
        self.assertEqual(self.cancelled("the user sent a message first"), ["thread/inject_items"])

    def test_message_steered_into_the_compaction_cancels(self):
        self.codex.compaction = {"status": "inProgress", "items": []}
        self.codex.on["thread/compact/start"] = lambda: threading.Timer(
            0.2, lambda: self.codex.turns[-1].update(status="completed", items=[MESSAGE])
        ).start()
        self.plan(compact="x", resume="go on")
        self.cancelled("the user sent a message first")

    def test_turn_just_before_the_compaction_cancels(self):
        self.codex.on["thread/compact/start"] = lambda: self.codex.turns.append({"id": "user", "status": "interrupted", "items": [MESSAGE]})
        self.plan(compact="x", resume="go on")
        self.cancelled("another turn started first")

    def test_a_turn_without_a_message_is_not_called_one(self):
        self.plan(compact="x", resume="go on")
        self.codex.turns.append({"id": "other", "status": "completed", "items": []})
        self.cancelled("another turn started first")

    def test_refused_second_call_keeps_the_plan_and_says_so(self):
        self.codex.turns[-1]["status"] = "inProgress"
        self.plan(rename="first")
        text, is_error = self.call(rename="/clear")
        self.assertTrue(is_error)
        self.assertIn("The plan you made before still stands.", text)
        self.codex.turns[-1]["status"] = "completed"
        self.assertEqual(self.finish(), ["thread/name/set"])
        self.assertNotIn("still stands", self.call(rename="/clear")[0])

    def test_users_own_choice_of_model_stays(self):
        self.codex.turns[-1]["status"] = "inProgress"
        self.plan(effort="high", resume="go on")
        self.codex.model = "gpt-c-astra"
        self.codex.turns[-1]["status"] = "completed"
        self.assertEqual(self.finish(), ["thread/queue/add"])
        self.assertIn("left alone, because the user chose gpt-c-astra", self.resume())

    def test_switch_that_did_not_take_is_reported(self):
        self.codex.keeps_settings = True
        self.plan(effort="high", resume="go on")
        self.finish()
        self.assertIn("model failed: asked for gpt-a, effort high, but the session says gpt-a, effort low", self.resume())

    def test_a_question_that_fails_is_asked_again(self):
        failures = ["try later"] * 2
        self.codex.on["thread/queue/list"] = lambda: failures.pop() if failures else None
        with unittest.mock.patch.object(control.time, "sleep", lambda _: threading.Event().wait(0.01)):
            self.plan(compact="x", resume="go on")
            self.assertEqual(self.finish(), ["thread/compact/start", "thread/queue/add"])

    def test_a_plan_that_errors_out_leaves_a_note(self):
        self.codex.on["thread/queue/list"] = lambda: "broken"
        with unittest.mock.patch.object(control.time, "sleep", lambda _: threading.Event().wait(0.01)):
            self.plan(compact="x", resume="go on")
            self.assertEqual(self.cancelled("Codex answered with an error: broken"), ["thread/inject_items"])

    def test_protocol(self):
        requests = [
            {"id": 0, "method": "server/discover", "params": {}},
            {"id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}},
            {"method": "notifications/initialized"},
            {"id": 2, "method": "tools/list"},
        ]
        stdin, sys.stdin = sys.stdin, io.StringIO("".join(json.dumps(r) + "\n" for r in requests))
        try:
            with contextlib.redirect_stdout(io.StringIO()) as out:
                control.main()
        finally:
            sys.stdin = stdin
        first, second, third = map(json.loads, out.getvalue().splitlines())
        self.assertEqual(first["error"]["code"], -32601)
        self.assertEqual(second["result"]["protocolVersion"], "2025-06-18")
        (tool,) = third["result"]["tools"]
        self.assertEqual(set(tool["inputSchema"]["properties"]), set(control.FIELDS))


if __name__ == "__main__":
    unittest.main()
