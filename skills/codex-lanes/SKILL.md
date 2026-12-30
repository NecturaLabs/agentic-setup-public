---
name: codex-lanes
description: Runs OpenAI Codex CLI (`codex exec`) as a non-interactive lane another agent drives, so it starts, makes progress and reports instead of hanging. Covers the one canonical command with stdin closed (a lane started from an agent harness otherwise waits on "Reading additional input from stdin..." forever, with no session file and no output), the sandbox choice for read-only, writing and committing jobs, recording the lane at launch, telling a live lane from a hung one, stopping it by its recorded ID, reading the exit code and final message, the allowance check, and triaging and auditing what comes back. Use whenever an agent is about to start, restart, monitor or read the result of a `codex exec` run, or finds a Codex lane silent. Not for choosing review effort or what a review covers (independent-review), not for configuring Codex or syncing its skills and policy (agent-sync), not for Antigravity `agy` runs (antigravity-lanes) or `claude -p` runs (claude-lanes).
---

# Codex lanes

`codex exec` reads instructions from stdin when no prompt is given or when the prompt is `-`, and
appends stdin as a `<stdin>` block when both are present. An agent harness gives a background child
a stdin that never closes, so a lane started without redirecting it prints
`Reading additional input from stdin...` and waits for an end-of-file that never comes: 0% CPU, no
session file under `~/.codex/sessions/`, no `-o` file, no error. **Every lane starts with stdin redirected.**

## Before launching

- **Allowance.** `codex login status` says how Codex is signed in. On a ChatGPT plan, read the
  `rate_limits` lines in the newest `~/.codex/sessions/<date>/rollout-*.jsonl` (`used_percent` per
  window); at a limit, say so and let the user choose what to do instead of switching model quietly.
  With an API key there is no such window and every run is billed: tell the user before a large job.
- **Several lanes** draw on the same allowance, lanes other sessions started included. Follow the limit
  the user set. Without one, start one lane and add more only for independent jobs.
- **Model and effort.** Use what the user names. Otherwise leave out `-m` and the effort override, and the
  lane inherits the user's own Codex configuration. Raise or lower the effort to fit the job, taking the
  lightest that meets the bar.
- **The brief is a file**, written to the lane's scratch folder, naming the files in scope, what to
  change or look for, what not to touch, the path of the report and the line "finish with a written
  final message" (otherwise a lane can end on a one-line plan).

## The command

```bash
codex exec -m <model> --effort <effort> -s <sandbox> -C <workdir> \
  -o <scratch>/final.md - < <scratch>/brief.md > <scratch>/lane.log 2>&1
```

- `- < brief.md` reads the brief from the file: stdin reaches end-of-file at once, with no quoting,
  argument-length or leading-dash trouble. To pass the prompt as an argument instead, put the prompt
  first and still redirect: `codex exec ... "$(cat brief.md)" < /dev/null > lane.log 2>&1`.
- `-i a.png,b.png` takes several values and swallows a prompt placed after it: put the prompt first,
  then `-i`.
- `-o` is written only at the very end. The live progress channels are the redirected log and the
  session rollout file.
- Leave `--skip-git-repo-check` out unless `-C` is deliberately not a repository.
- `--effort` needs Codex 0.180.0; before it, the effort is `-c model_reasoning_effort=<effort>`. `-c` still works and is called
  deprecated: the same keys can live in a profile file, `~/.codex/<name>.config.toml`, chosen with `-p <name>`.
- Verify any other flag with `codex exec --help` on the installed version before using it.

**When you cannot launch it yourself** (no shell, the wrong checkout), the plan you give the user is the
whole launch: the allowance check, the brief, and the command above with its sandbox and stdin redirected.

## Sandbox

Codex's own configuration (`~/.codex/config.toml`) may already set the sandbox and approval policy; a
lane inherits it unless `-s` overrides.

| Job | Flag | Why |
|---|---|---|
| Review or read-only investigation of local files | `-s read-only` | Nothing can change. It has **no network**: `gh` and web calls fail and a review that needs them comes back blocked. |
| Edits files in the tree but the driving agent commits | `-s workspace-write` with `-C <worktree>` | Writes only under `-C`, and never to Git's own metadata, so `git add` and `git commit` fail in a plain checkout and in a linked worktree. Caches under `~/.cache` (`uv run`, `npm`, `cargo`) fail too: see the next row. Neither `--add-dir` nor a writable root lifts this for `.git` (checked on 0.179.0: "Read-only file system"). |
| Edits, builds or tests that need the network or a cache | `-s workspace-write` with `-c sandbox_workspace_write.network_access=true`, and `-c 'sandbox_workspace_write.writable_roots=["<cache dir>"]'` for each folder it must write | Adds only what the job needs and keeps the rest of the disk read-only. |
| Commits, in any checkout, or a job the row above still blocks | `-s danger-full-access`, only where the user allows it | No sandbox at all. Bound the scope in the brief, name the one worktree and branch it may touch, and forbid pushes, deletes outside it and anything the brief does not list. |

Full access is a decision the brief states, never a default for convenience: prefer the narrowest row
that lets the job finish.

## Launch and record

Make the `codex exec` itself the harness's background command, never `&` inside an already
backgrounded shell: that child dies with its shell and its rollout just stops. Record the task ID
or PID at launch; it is the only handle you may stop it by. Where `systemd-run --user --scope
--unit=lane-<name>` is available, running the lane in its own scope lets `systemctl --user stop
lane-<name>.scope` end the whole tree, because stopping a background shell does not kill a
re-parented child.

## Liveness

Check after 30 seconds and again at 2 minutes. A lane is alive when all hold:

1. The log has moved past the stdin line: it shows the header with `session id: <id>` and later lines.
   A log that is only `Reading additional input from stdin...` with no header is hung on stdin. (A
   correctly redirected lane prints that line too and then continues at once.)
2. Its rollout grows: `find ~/.codex/sessions -name "rollout-*<id>.jsonl"` names it, and its size or
   last line changes between checks.
3. Its CPU time or its child processes change (`ps -o pid,stat,etimes,cputime -p <PID>`).

A lane with none of these after about 2 minutes is hung. Stop it by its recorded ID, confirm the
process is gone, check the cause (an unredirected stdin first), and restart it with the command above.
Never stop a lane by name or pattern, and never one another session started. A lane that is alive but
slow is left alone; a long review can run well past 10 minutes.

## Reading the result

- Exit 0 means the run completed, not that the answer is right: read `-o`'s final message. A refusal,
  a blocked task or a one-line plan also exits 0.
- A non-zero exit, or a missing or empty `-o` file, is a failed lane. Read the tail of the log. Exit 2
  is a usage error (a bad flag or argument, with the usage text in the log). An allowance or
  authentication error is the user's to resolve: report it, and never retry in a loop.
- Failing twice on the same job: change the request, or stop and report.

## Triage

The driving agent answers every finding on evidence: reproduce it or read the code it names, fix what
holds, give a one-line reason for each dismissal, and never adopt one only because Codex said it.
Every diff a lane produced is audited by the driver before it merges, whether
or not Codex says it ran the tests, and a Codex review never replaces the independent review the
change needs.
