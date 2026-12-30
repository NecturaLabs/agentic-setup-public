---
name: claude-lanes
description: Runs Claude Code as a headless lane (`claude -p`) that another agent or script drives, so it gets the right account, model and permissions and finishes, instead of reporting success on a job it was not allowed to do. Covers the canonical command with the brief on stdin and JSON output, the permission mode for read-only, editing and committing jobs, the variables a lane must not inherit from its parent session, a worktree per lane, telling a live lane from a dead one, resuming by session ID, reading `is_error` and `permission_denials` rather than the exit code, a separate account through CLAUDE_CONFIG_DIR, and auditing what comes back. Use whenever an agent is about to start, check, resume or read a `claude -p` run, or when such a run ended without doing the work. Not for the harness's own subagents or whether to split work (agent-orchestration), not for Codex runs (codex-lanes) or Antigravity runs (antigravity-lanes), and not for an interactive session in its own window (open-project-terminal).
---

# Claude lanes

`claude -p` runs one job without a person at the keyboard. It does not hang on a question: what would need approval is **denied**,
the lane carries on without it, and the run still **exits 0 with `"is_error": false`**. A lane that was allowed too little
looks like a success, so permissions are chosen before the launch and `permission_denials` is read after it.

Checked on Claude Code 2.1.354. Confirm any flag with `claude --help` on the installed version.

## Before launching

- **Is it worth a lane?** Inside Claude Code, a subagent is simpler. A lane is for driving Claude from another harness or a script, for a
  job that must outlive the session, or for a run under another configuration or account. `agent-orchestration` decides how to split work.
- **Account.** `claude auth status` says which account a lane would use. An `ANTHROPIC_API_KEY` in the environment comes before the
  subscription login, and then every run is billed: unset it, or tell the user.
- **Allowance.** Lanes draw on the same allowance as the user's own sessions. Follow the limit the user set. Without one, start one lane and
  add more only for independent jobs.
- **Model and effort.** Use what the user names. Otherwise leave out `--model` and `--effort`, and the lane follows the user's settings.
- **One worktree and branch per lane that edits,** with files no other lane touches.
- **The brief is a file,** complete on its own, since the lane sees nothing of this conversation: the task and what is known, the files in
  scope and what not to touch, the checks to run, whether to commit, and the report wanted as the final message, with what was not done.

## The command

```bash
cd <worktree> && env -u ANTHROPIC_API_KEY -u CLAUDECODE -u CLAUDE_CODE_ENTRYPOINT -u CLAUDE_CODE_SESSION_ID -u CLAUDE_CODE_CHILD_SESSION \
  claude -p -n lane-<name> --permission-mode <mode> --allowedTools <rules> --output-format json \
  < <scratch>/brief.md > <scratch>/lane.json 2> <scratch>/lane.err
```

- **The brief goes in on stdin** (at most 10 MB): no quoting, no argument-length limit, and stdin ends at once. With the prompt as an
  argument, add `< /dev/null`, or the lane first waits 3 seconds for input and warns.
- **`env -u`** keeps the parent session's identity out of the lane. It matters when the lane starts from Claude Code; elsewhere it does
  nothing. Keep `ANTHROPIC_API_KEY` if the user means to pay by key.
- **`--allowedTools` takes several values** and swallows a prompt placed after it, one more reason for stdin.
- **`-n`** names the session, to find it in the process list and the resume list.
- The user's settings, hooks, plugins and instruction files load as in any session, and so do the project's own hooks and MCP servers,
  **without a trust question**. Never start a lane in a repository nobody has vetted. `--setting-sources user` leaves the project's settings out.
- `--bare` skips hooks, plugins and instruction files and starts faster, but works only with an API key or a cloud provider, not with
  a subscription login.

**When you cannot launch it yourself** (no shell, the wrong checkout), hand the user the whole launch: the account and
allowance check, the worktree, the brief written out with its gaps marked, the command with its permissions, the reading of
`permission_denials`, and the audit of the diff before the merge.

## Permissions

| Job | Flags | What it means |
|---|---|---|
| Reads and reports | `--permission-mode dontAsk --allowedTools Read Grep Glob 'Bash(git diff:*)' 'Bash(git log:*)'` | Everything not listed, and not harmless by itself, is denied |
| Edits files; the driver commits | `--permission-mode acceptEdits` and the project's checks, such as `'Bash(npm test:*)'` | File edits in the working directory pass; commands need a rule |
| Edits, runs and commits | `--permission-mode auto` | A classifier reviews each action in place of a person |
| Needs everything | `--permission-mode bypassPermissions`, only where the user allows it | No check at all. Name the one worktree and branch in the brief, and forbid pushes and deletes outside it |

Take the narrowest row that lets the job finish. Rules from the user's settings still apply, deny rules in every mode.

## Launch and record

Start `claude -p` itself as the harness's background command, and record the task ID or PID: it is the only handle you may stop the lane
by. Where the harness cuts background commands at a time limit, detach the lane with `setsid … &` and save `$!` to a file. Never stop a
lane by name or pattern, or one another session started.

A lane waits for background work that it started, and drops what is still running after 10 idle minutes. Tell it in the brief to run its
checks in the foreground.

## Liveness

With `json` output, nothing is written until the very end, so an empty file is normal. A lane is alive while its process exists and one of
these moves between two checks: its transcript, `find ~/.claude/projects -name '<session id>.jsonl'` (pass your own UUID with
`--session-id` to know it beforehand), the worktree, or its CPU time. To follow it live, use `--output-format stream-json --verbose`. Check
when it is overdue, not on a timer. A lane that is slow but alive is left alone.

## Reading the result

```bash
jq '{is_error, denied: .permission_denials, session_id, turns: .num_turns, models: (.modelUsage | keys), earlier_results, result}' lane.json
```

- **`permission_denials` is not empty:** the lane was stopped from doing something. Read `result` to see whether the job got done. If not,
  add the missing rule and resume; never jump to `bypassPermissions` to get past it.
- **`is_error: true`, or a non-zero exit:** the run failed, for example on sign-in, a usage limit or an unknown model. `subtype` still says
  `success`, so don't go by it. A limit or a sign-in is the user's to resolve: report it, and don't switch the model quietly or retry in a loop.
- **The process is gone and the file is empty:** the lane was killed. Resume it.
- **`result` looks like a short afterthought:** background work started another turn. The real answer is in `earlier_results`.
- **Resume** from the same directory, with the same flags and a short prompt: `claude -p --resume <session_id> … < more.md`. Failing twice on
  the same job: change the request, or stop and report.

## Another account or configuration

`CLAUDE_CONFIG_DIR=<absolute path> claude …` gives a lane its own settings, sign-in, history and plugins, for example a work account beside a
personal one. The user signs in there once with `CLAUDE_CONFIG_DIR=<path> claude auth login`. Never copy or link `.credentials.json` or
`.claude.json` between two folders. Which account a job runs on is the user's decision, never a way around a limit.

## Audit before it lands

A lane's report is a claim. Read the whole diff against the brief (`git diff <base>...<branch>`), run the affected tests and lint yourself,
and check that no test was weakened and nothing outside the brief changed. Fix small things directly and send larger ones back with
`--resume`. Then land it through the project's own flow and remove the worktree. The lane's own review never replaces the independent
review the change needs.
