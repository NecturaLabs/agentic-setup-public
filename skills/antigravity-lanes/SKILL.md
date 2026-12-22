---
name: antigravity-lanes
description: Runs Google's Antigravity CLI (`agy`, the successor of Gemini CLI) as a non-interactive lane another agent drives, so a Gemini model does a job and hands back a result that can be trusted. Covers installing and signing in, the canonical `agy -p` command with stdin closed, choosing the mode and permissions for jobs that read, edit, run commands or commit, the trap that a command print mode cannot approve ends in exit 0, status SUCCESS and an empty response, model and effort, the allowance check (`agy usage`), telling a live lane from a dead one, resuming, and checking what comes back. Use whenever an agent is about to start, monitor or read an `agy` run, when the user wants Gemini to do part of the work, or when a run ends silent or empty. Not for Codex runs (codex-lanes), not for choosing what a review covers (independent-review), and not for deciding whether or how to split work (agent-orchestration).
---

# Antigravity lanes

`agy` is Google's Antigravity CLI, the successor of Gemini CLI. A lane is one `agy -p` run that another agent starts, watches
and reads. It can do any job the user gives it: research, review, a whole-repository read, or edits in a worktree. Which jobs go
to Gemini, how many lanes run at once and what they may change are the user's choices; this skill is how to run them correctly.

Facts marked *checked* were seen on 1.5.23. The rest comes from Google's documentation. Verify any flag with `agy --help` on the
installed version before relying on it.

## Setup

- **Install** `agy` the way the user manages tools; it is in mise's registry (`mise use -g antigravity-cli@latest`). The old
  `gemini-cli` package points here now, and some distributions' `antigravity` package is the desktop app, not the CLI.
- **Sign-in** is the user's, once, in their own terminal: run `agy` and choose the account. Never copy, read or print the
  credentials under `~/.gemini/` and `~/.config/antigravity/`. A headless run without a sign-in exits with
  `authentication required`: report it.

## Before launching

- **Allowance.** `agy usage` prints one tab-separated line per limit: model group, weekly or five-hour limit, percent left, reset
  time (`--json` for JSON). It needs no prompt, so it works headless. Read the group of the model you will use. If it is spent,
  or too low for the job, say so and let the user choose what to do: another model group has its own allowance and
  is a different model.
- **Several lanes** draw on the same allowance, and so does any subagent a lane starts. Follow the limit the user set. Without
  one, start one lane, add more only for independent jobs, and give each lane that writes its own worktree.
- **What leaves the machine.** The lane sends what it reads to Google. Leave out credentials and anything the user has not
  cleared for that provider.
- **Model and effort.** Use what the user or project names. `agy models` lists the slugs, with the effort in the slug for the
  Gemini 4 family; pin one with `--model`, since an unknown name fails instead of falling back. Take the lightest effort that
  meets the bar.
- **The brief is a file** in the lane's scratch folder. It names the goal, the files in scope, what may change and what may not,
  the check to run, and whether to commit. For a report, add "put the complete report in your final reply as Markdown": in plan
  mode the answer can otherwise land in a plan file, with only a pointer to it in the reply.

## The command

```bash
cd <workdir> && agy -p "$(cat <scratch>/brief.md)" --model <slug> \
  --mode <mode> --print-timeout 40m --output-format json \
  < /dev/null > <scratch>/lane.json 2> <scratch>/lane.err.log
```

- The prompt is the argument of `-p`. A flag placed right after a bare `-p` is read as the prompt, and `-p` with the brief on
  stdin fails (*checked*). Stdin is `/dev/null`. Keep the brief well under the 128 KB limit of one argument; put more in a file
  the brief names.
- Run it from the directory to work in; `--add-dir <dir>` (repeatable) adds another.
- Always pass `--mode`. Without it the run takes the user's saved mode or the version's default.
- `--print-timeout` bounds the run. The default waits forever.
- `--output-format json` writes one envelope at the end: `conversation_id`, `status`, `response` (the whole answer),
  `duration_seconds`, `num_turns`, `usage`, and `denied_actions` when something was refused. `stream-json` writes a line per step
  and ends with a `result` event of the same shape.
- Make this the harness's background command and record its task ID or PID at launch. That is the only handle you may stop it by.

## Mode and permissions

Print mode cannot ask. Whatever the mode and the rules do not allow is refused, and the run goes on without it. So decide what the
job needs before launching:

| Job | Flags | Notes |
|---|---|---|
| Read and report | `--mode plan` | Plan mode instructs the model to look and not write. It is not a lock, so check `git status` afterwards. |
| Edit files; you run the checks and commit | `--mode accept-edits` | Edits inside the workspace are approved. Commands are not. |
| Edit, run named commands, commit | `--mode accept-edits` with an allow rule per command, such as `command(git)` and `command(npm test)` | The narrowest way to let a lane finish its own work. `command(git)` also covers `git push`: add a deny rule for what it must not run. |
| Run commands you cannot list ahead | `--mode auto`, which runs them in the terminal sandbox | Personal accounts only. Elsewhere it warns and continues in the default mode, which refuses edits and commands. |
| Anything, unattended | `--dangerously-skip-permissions --sandbox` | Approves every tool. Only where the user allows it, in a disposable worktree. Never without `--sandbox`. |

**Rules** go in `--settings` for one run, so the user's own settings stay as they are:

```bash
--settings '{"permissions":{"allow":["command(git)","command(npm test)"],"deny":["command(git push)"]}}'
```

The syntax is `action(target)`. `command(git)` matches by word prefix and `command(regex:npm run (build|lint|test))` by pattern;
`read_file(<path>)`, `write_file(<path>)`, `read_url(<domain>)` and `mcp(<server>/*)` exist too. Deny beats ask beats allow. The
same keys persist in `~/.gemini/antigravity-cli/settings.json`; leave that file to the user.

**The sandbox** lets commands write to the project folder, temporary folders and common build caches, and gives them no network
except domains allowed by `read_url`. In a linked worktree, Git's metadata lives in the main repository, outside the folder.
Whether a sandboxed `git commit` works there is untested: have the driving agent commit, or try it on a throwaway worktree first.

A lane that writes gets its own worktree and branch, never the checkout the user is working in.

## The trap: exit 0, SUCCESS and nothing

When a tool is refused, the run can still end with **exit 0, `status: SUCCESS`, an empty `response` and
`denied_actions: [{"action":"command",…}]`** (*checked* under `--mode accept-edits`). stderr says a tool "required the "command"
permission that headless mode cannot prompt for".

A result counts only when `response` is non-empty, `denied_actions` is absent or empty, and `response` is the answer rather than a
pointer to a file. Read the `.err.log` too. If something was refused, add the narrowest rule that covers it and resume the
conversation; don't jump to skipping all permissions.

## Liveness

A `json` run prints nothing until it ends, and `--log-file` is the language server's log, not progress. A lane is alive while its
process exists and its CPU time grows (`ps -o pid,stat,etimes,cputime -p <PID>`). Long jobs run well past 10 minutes: leave a
slow live lane alone. For a long job use `stream-json`, whose file grows with every step. A process gone with an empty output
file was killed: resume it. Stop a lane only by its recorded ID, never by name, and never one another session started.

## Reading and resuming

- Check `status`, `response` and `denied_actions` as above. A non-zero exit is a failed lane, with the reason on stderr. Fix the
  cause or report it; never loop retries.
- Resume with `-r <conversation_id>` from the same directory, with the same flags and a short prompt. Each call is a new process.
- Conversations pile up on disk (`agy conversations list`). Remove one you made with `agy conversations clean --yes <id>`, never
  with `--older-than` or `--min-size`, which could take another session's.

## Check what comes back

- **A report:** check each finding by reproducing it or reading the code it names. Fix what holds and give a one-line reason for
  what you dismiss.
- **A change:** read the whole diff and run the project's checks yourself, whatever the lane says it ran. It needs the same review
  as anyone's change.
- Confirm it stayed inside the brief: `git status` and `git log` in the worktree, and nothing pushed that you did not ask for.
