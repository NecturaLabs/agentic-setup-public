#!/usr/bin/env python3
"""Lets the main agent of a Codex session compact it, name it or switch its model or effort by itself.

An MCP server with one tool, `after_turn`. It plans the steps; once the turn has ended they go to the shared
Codex server that runs the session, through its control socket, and a message the agent wrote to itself carries on.
Nothing is typed into a terminal, no approval or sandbox setting is sent, and no file is written.

Written for Codex 0.179.0, whose app-server protocol is marked experimental. A session that does not run on the
shared server (`codex exec`, `--no-daemon`, `--profile`, `-c`, the desktop app) cannot be reached: the tool says so.
"""

import base64
import json
import os
import re
import socket
import struct
import sys
import threading
import time
import uuid

STEPS = ("rename", "compact", "model", "effort")
FIELDS = (*STEPS, "resume", "user_approved")
MAX_TEXT = 8000
NAME = re.compile(r"[^\W_][\w .-]{0,63}")
CONTROL = re.compile(r"[\x00-\x08\x0b-\x1f\x7f-\x9f]")  # all but tab and newline
POLL = 0.5
SETTLE = 1.0  # a message the user had waiting starts its turn in the first moments after the last one
COMPACT_LIMIT = 600.0

DESCRIPTION = """Compact, rename or switch this session yourself, once your current turn has ended. Give any of the steps; they run in this order: rename, compact, model and effort. Then `resume` is sent to you as the next message.

- Call it once, last, then end the turn. A second call replaces the plan. A message from the user, or an interruption, cancels it, and you are told.
- `resume` is the only thing that wakes you afterwards. Say where the work stands and the exact next step. It is required for everything but a rename alone.
- A changed model or effort makes the next request read the whole conversation again without the prompt cache. Weigh that cost yourself: in a long conversation, give `compact` in the same call and little is left to read.
- The switch holds for this session until you or the user choose another model."""

TEXT = {"type": "string", "maxLength": MAX_TEXT}
SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "rename": {"type": "string", "maxLength": 64, "description": "New name of the session: letters, digits, spaces and . _ -"},
        "compact": {**TEXT, "description": "Compact the conversation. Codex takes no instructions for its summary, so this text, what must not be lost, comes back to you with `resume`"},
        "model": {"type": "string", "description": "A model of the /model list, such as gpt-6.2-sol"},
        "effort": {"type": "string", "description": "A reasoning effort of that model, such as low, medium, high or xhigh"},
        "resume": {**TEXT, "description": "The message you get when the steps are done"},
        "user_approved": {"type": "boolean", "description": "True only after the user agreed to this model, where the tool asked for that"},
    },
}


class Refused(Exception):
    """The call plans nothing; the text says why."""


class Failed(Exception):
    """The shared server is gone or answered with an error."""


class Cancelled(Exception):
    """The user acted first."""


class Server:
    """The shared Codex server: JSON-RPC in WebSocket frames over its Unix socket."""

    def __init__(self):
        home = os.environ.get("CODEX_HOME") or os.path.expanduser("~/.codex")
        # The socket is a link, because the path in a long home would not fit in an address.
        path = os.path.realpath(os.path.join(home, "app-server-control", "app-server-control.sock"))
        self.buffer = b""
        self.last_id = 0
        self.socket = socket.socket(socket.AF_UNIX)
        self.socket.settimeout(30)
        try:
            self.socket.connect(path)
            key = base64.b64encode(os.urandom(16)).decode()
            self.socket.sendall(
                f"GET / HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n".encode()
            )
            while b"\r\n\r\n" not in self.buffer:
                self._read()
            head, self.buffer = self.buffer.split(b"\r\n\r\n", 1)
            if b" 101 " not in head.split(b"\r\n")[0]:
                raise Failed("it did not accept the connection")
            self.call("initialize", clientInfo={"name": "session-control", "version": "0.1.0"}, capabilities={"experimentalApi": True})
            self._send({"method": "initialized"})
        except (OSError, Failed) as error:
            self.socket.close()
            raise Failed(str(error)) from error

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.socket.close()

    def _read(self):
        data = self.socket.recv(65536)
        if not data:
            raise Failed("it closed the connection")
        self.buffer += data

    def _take(self, size):
        while len(self.buffer) < size:
            self._read()
        data, self.buffer = self.buffer[:size], self.buffer[size:]
        return data

    def _frame(self, opcode, data):
        size, mask = len(data), os.urandom(4)
        if size < 126:
            length = struct.pack(">B", 0x80 | size)
        elif size < 65536:
            length = struct.pack(">BH", 0x80 | 126, size)
        else:
            length = struct.pack(">BQ", 0x80 | 127, size)
        self.socket.sendall(bytes([0x80 | opcode]) + length + mask + bytes(byte ^ mask[i % 4] for i, byte in enumerate(data)))

    def _send(self, message):
        self._frame(1, json.dumps(message).encode())

    def _receive(self):
        text = b""
        while True:
            first, second = self._take(2)
            size = second & 127
            if size == 126:
                (size,) = struct.unpack(">H", self._take(2))
            elif size == 127:
                (size,) = struct.unpack(">Q", self._take(8))
            data = self._take(size)
            opcode = first & 15
            if opcode == 8:
                raise Failed("it closed the connection")
            if opcode == 9:
                self._frame(10, data)
            if opcode > 2:
                continue
            text += data
            if first & 128:
                return json.loads(text)

    def call(self, method, **params):
        self.last_id += 1
        try:
            self._send({"id": self.last_id, "method": method, "params": params})
            while True:
                message = self._receive()
                if message.get("id") == self.last_id and "method" not in message:
                    break
        except (OSError, ValueError) as error:
            raise Failed(str(error)) from error
        if "error" in message:
            raise Failed(str(message["error"].get("message", "unknown error"))[:500])
        return message.get("result") or {}


def words(name):
    """The words of a name with a space around each, so that one name is found in another only as whole words."""
    return f" {' '.join(re.findall(r'[a-z0-9]+', name.lower()))} "


def checked(args):
    """What can be checked without the session."""
    unknown = next((key for key in args if key not in FIELDS), None)
    if unknown is not None:
        raise Refused(f"{json.dumps(unknown[:40])} is not one of {', '.join(FIELDS)}")
    name = args.get("rename")
    if name is not None and not (isinstance(name, str) and NAME.fullmatch(name)):
        raise Refused("rename must be one line of at most 64 letters, digits, spaces and . _ -, starting with a letter or digit")
    for field in ("compact", "resume"):
        value = args.get(field)
        if value is None:
            continue
        if not isinstance(value, str) or not value.strip():
            raise Refused(f"{field} must be a text that is not empty")
        if len(value) > MAX_TEXT or CONTROL.search(value):
            raise Refused(f"{field} is longer than {MAX_TEXT} characters or holds control characters")
    for field in ("model", "effort"):
        value = args.get(field)
        if value is not None and not (isinstance(value, str) and re.fullmatch(r"[\w./:-]{1,100}", value)):
            raise Refused(f"{field} is not a name")
    if not isinstance(args.get("user_approved", False), bool):
        raise Refused("user_approved must be true or false")
    todo = [step for step in STEPS if args.get(step) is not None]
    if not todo:
        raise Refused(f"it names none of {', '.join(STEPS)}")
    if args.get("resume") is None and todo != ["rename"]:
        raise Refused("resume is missing, so nothing would wake you afterwards")
    model = words(args.get("model") or "")
    families = [f.strip() for f in os.environ.get("SELF_SWITCH_NEEDS_APPROVAL", "").split(",")]
    family = next((f for f in families if words(f).strip() and words(f) in model), None)
    if family and args.get("user_approved") is not True:
        raise Refused(f"the user wants to be asked before a switch to {family}. Ask, and call again with user_approved: true only after they agree")
    return todo


def target(args, model, effort_now, models):
    """The settings to change. Codex accepts any name, and a wrong one would leave the session without an answer."""
    if args.get("model") is None and args.get("effort") is None:
        return {}
    wanted = args.get("model") or model
    info = next((m for m in models if m["model"] == wanted), None)
    if info is None:
        raise Refused(f"there is no model {wanted}. There are: {', '.join(m['model'] for m in models)}")
    efforts = [e["reasoningEffort"] for e in info.get("supportedReasoningEfforts", [])]
    effort = args.get("effort")
    if effort is None:
        effort = effort_now if effort_now in efforts else info.get("defaultReasoningEffort")
    elif effort not in efforts:
        raise Refused(f"{wanted} has only the efforts {', '.join(efforts)}")
    return {"model": wanted, **({"effort": effort} if effort else {})}


def models_of(server):
    models, cursor = [], None
    while True:
        page = server.call("model/list", **({"cursor": cursor} if cursor else {}))
        models += page.get("data", [])
        cursor = page.get("nextCursor")
        if not cursor:
            return models


def named(model, effort):
    return model + (f", effort {effort}" if effort else "")


def user_messages(turn):
    return sum(item.get("type") == "userMessage" for item in turn.get("items", []))


class Plan(threading.Thread):
    """`turn` is the running one as it was at the call, `before` the session's model and effort then."""

    def __init__(self, thread_id, turn, args, settings, before):
        super().__init__(daemon=True)
        self.thread_id, self.turn_id, self.args, self.settings, self.before = thread_id, turn["id"], args, settings, before
        self.messages = user_messages(turn)
        self.is_replaced = False
        self.done = []

    def ask(self, method, **params):
        """A question can be asked again, on a new connection, when the server did not answer it."""
        for wait in (0, 1, 3):
            time.sleep(wait)
            try:
                with Server() as server:
                    return server.call(method, threadId=self.thread_id, **params)
            except Failed as error:
                failure = error
        raise failure

    def tell_server(self, method, **params):
        with Server() as server:
            return server.call(method, threadId=self.thread_id, **params)

    def newest_turns(self, limit=1):
        turns = self.ask("thread/turns/list", limit=limit, sortDirection="desc", itemsView="full").get("data")
        if not turns:
            raise Failed("the session has no turns")
        return turns

    @staticmethod
    def other(turn):
        return Cancelled("the user sent a message first" if user_messages(turn) else "another turn started first")

    def ended(self, limit=None):
        """Waits for the end of the turn this plan follows. Another turn, or one more message in this one, is the user's."""
        start = time.monotonic()
        while not self.is_replaced:
            (turn,) = self.newest_turns()
            if turn["id"] != self.turn_id:
                raise self.other(turn)
            if user_messages(turn) > self.messages:
                raise Cancelled("the user sent a message first")
            if turn["status"] == "interrupted":
                raise Cancelled("the user stopped the turn")
            if turn["status"] != "inProgress":
                return turn
            if limit and time.monotonic() - start > limit:
                raise Failed(f"it did not finish in {limit / 60:.0f} min")
            time.sleep(POLL)
        raise Cancelled("")

    def settled(self):
        time.sleep(SETTLE)
        self.ended()
        if self.ask("thread/queue/list").get("data"):
            raise Cancelled("the user sent a message first")

    def compact(self):
        # Started while a turn runs, this would cut the turn off: `settled` has just seen that none does.
        self.tell_server("thread/compact/start")
        start = time.monotonic()
        while (turns := self.newest_turns(2))[0]["id"] == self.turn_id:
            if time.monotonic() - start > 30:
                raise Failed("Codex did not start it")
            time.sleep(POLL)
        # The compaction is a turn of its own, without a message, right after the one before.
        if user_messages(turns[0]) or turns[-1]["id"] != self.turn_id:
            raise self.other(turns[0])
        self.turn_id, self.messages = turns[0]["id"], 0
        turn = self.ended(COMPACT_LIMIT)
        if turn["status"] != "completed":
            raise Failed((turn.get("error") or {}).get("message") or f"it ended as {turn['status']}")
        return "compact: done"

    def in_use(self):
        thread = self.ask("thread/read").get("thread", {})
        return thread.get("model"), thread.get("reasoningEffort")

    def switch(self):
        if (now := self.in_use()) != self.before:
            return f"model: left alone, because the user chose {named(*now)} meanwhile"
        self.tell_server("thread/settings/update", **self.settings)
        wanted = self.settings["model"], self.settings.get("effort", self.before[1])
        if (now := self.in_use()) != wanted:
            raise Failed(f"asked for {named(*wanted)}, but the session says {named(*now)}")
        return f"model: now {named(*wanted)}"

    def rename(self):
        self.tell_server("thread/name/set", name=self.args["rename"])
        return f"rename: {self.args['rename']}"

    def leave_note(self, why):
        """Leaves a note in the conversation, which the agent reads with its next request."""
        lines = [f"The session-control plan was dropped because {why}.", *(f"- {line}" for line in self.done)]
        lines.append("Nothing else of it ran" + (", and your resume message was not sent." if self.args.get("resume") else "."))
        item = {"type": "message", "role": "developer", "content": [{"type": "input_text", "text": "\n".join(lines)}]}
        self.tell_server("thread/inject_items", items=[item])

    def run(self):
        try:
            try:
                self.steps()
            except (Cancelled, Failed) as why:
                if not self.is_replaced:
                    self.leave_note(why if isinstance(why, Cancelled) else f"Codex answered with an error: {why}")
        except Failed as error:  # the session or its server is gone, so there is nobody to tell
            print(f"session-control: {error}", file=sys.stderr)

    def steps(self):
        if self.ended()["status"] != "completed":
            raise Cancelled("the turn failed")
        for name, step in (("rename", self.rename), ("compact", self.compact), ("model", self.switch)):
            if not (self.settings if name == "model" else self.args.get(name)):
                continue
            self.settled()
            try:
                self.done.append(step())
            except Failed as error:
                self.done.append(f"{name} failed: {error}")
        if self.args.get("resume") is None:
            return
        self.settled()
        parts = ["Session control:\n" + "\n".join(f"- {line}" for line in self.done)]
        if self.args.get("compact"):
            parts.append(f"What you asked to keep through the compaction:\n{self.args['compact']}")
        parts.append(f"Your own message for this moment:\n{self.args['resume']}")
        message = {"type": "text", "text": "\n\n".join(parts), "text_elements": []}
        self.tell_server("thread/queue/add", clientUserMessageId=str(uuid.uuid4()), input=[message])


plans = {}


def standing(meta):
    """The plan this session has already made and that has not ended."""
    plan = plans.get(meta.get("threadId") or (meta.get("x-codex-turn-metadata") or {}).get("thread_id"))
    return plan if plan is not None and plan.is_alive() else None


def after_turn(args, meta):
    todo = checked(args)
    calling = meta.get("x-codex-turn-metadata") or {}
    thread_id, turn_id = meta.get("threadId") or calling.get("thread_id"), calling.get("turn_id")
    if not thread_id or not turn_id:
        raise Refused("this version of Codex does not say which session is calling")
    try:
        with Server() as server:
            thread = server.call("thread/read", threadId=thread_id).get("thread", {})
            if thread.get("parentThreadId"):
                raise Refused("only the main conversation can use this tool, not a subagent")
            before = thread.get("model"), thread.get("reasoningEffort")
            settings = target(args, *before, models_of(server)) if "model" in todo or "effort" in todo else {}
            turns = server.call("thread/turns/list", threadId=thread_id, limit=1, sortDirection="desc", itemsView="full").get("data")
    except Failed as error:
        raise Refused(
            f"this session does not run on the shared Codex server ({error}), so it cannot be changed from here. That is so for `codex exec`, the desktop app, and a `codex` started with -c, --profile or --no-daemon. Carry on without it"
        ) from error
    if not turns or turns[0]["id"] != turn_id:
        raise Refused("this turn is no longer the session's newest")
    old = standing(meta)
    is_replacing = old is not None
    if is_replacing:
        old.is_replaced = True
    plans[thread_id] = Plan(thread_id, turns[0], args, settings, before)
    plans[thread_id].start()
    steps = ", ".join([*todo, *(["resume"] if args.get("resume") else [])])
    lines = [f"Planned for the end of this turn: {steps}. End the turn now."]
    if is_replacing:
        lines.insert(0, "This replaces the plan you made before.")
    if settings and "compact" not in todo:
        lines.append(
            "Without `compact`, the next request reads this whole conversation again without the prompt cache, which is slow and costly when it is long. To avoid that, call again now with `compact` as well."
        )
    return "\n".join(lines)


def answer(method, params):
    if method == "initialize":
        return {"protocolVersion": params.get("protocolVersion", "2025-06-18"), "capabilities": {"tools": {}}, "serverInfo": {"name": "session-control", "version": "0.1.0"}}
    if method == "ping":
        return {}
    if method == "tools/list":
        annotations = {"readOnlyHint": False, "destructiveHint": False, "openWorldHint": False}
        return {"tools": [{"name": "after_turn", "title": "Session control", "description": DESCRIPTION, "inputSchema": SCHEMA, "annotations": annotations}]}
    if method == "tools/call" and params.get("name") == "after_turn":
        try:
            text, is_error = after_turn(params.get("arguments") or {}, params.get("_meta") or {}), False
        except Refused as error:
            text, is_error = f"This call plans nothing: {error}.", True
            if standing(params.get("_meta") or {}):
                text += " The plan you made before still stands."
        return {"content": [{"type": "text", "text": text}], "isError": is_error}
    return None


def main():
    for line in sys.stdin:
        if not line.strip():
            continue
        request = json.loads(line)
        if "id" not in request or "method" not in request:
            continue
        result = answer(request["method"], request.get("params") or {})
        reply = {"error": {"code": -32601, "message": "method not found"}} if result is None else {"result": result}
        print(json.dumps({"jsonrpc": "2.0", "id": request["id"], **reply}), flush=True)


if __name__ == "__main__":
    main()
