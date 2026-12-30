---
name: remote-worker
description: Offloads agent work from the owner's computer to another machine of theirs (home server, spare PC, VPS), only with the owner's approval each time, and brings the result back checked. Covers deciding what is worth moving, proposing it, sending the committed code over SSH, running builds, tests, batch jobs or a headless agent there, handing it a T3 Code thread, and verifying what comes back before merging. Also covers setting such a machine up - an unprivileged, capped account, its tools, the network (Tailscale by default), and Claude, Codex, Antigravity or T3 Code connected to it - and its upkeep and removal. Use when the owner asks to run something on their server or another machine, when a heavy job would tie up the computer they are using, or when a machine should be prepared for this. Not for deploying or administering what a server hosts, not for splitting work between subagents on one machine (agent-orchestration), not for the flags of a `claude -p` run itself (claude-lanes), and not for CI runners.
compatibility: Tailscale between the machines is the default. The scripts need bash, git and ssh here, and Linux with systemd and OpenSSH on the other machine.
---

# Remote worker

Another machine does the heavy part, and the owner's computer stays in charge: it sends the code, fetches the result, checks it
and publishes it. The work runs in an unprivileged account with a cap on CPU and memory, so whatever else that machine serves comes first.

## Ask first, every time

Offloading is something to **offer**. Say in a line or two what would move, why, and roughly how long it runs, then wait for the
owner's yes in chat, and carry on with other work here meanwhile.

- A yes covers that piece of work. An earlier yes, a linked machine or a line in a brief is not one.
- The owner asking for the work to run there is the yes.
- It holds for every route: the script, a T3 Code delegate, thread or handoff, and an agent started over SSH.
- `status`, `log`, `stop` and `fetch` start nothing and need no approval.

## What to move

| Good to move | Keep here |
|---|---|
| Long builds, full test suites, benchmarks that only compare runs on that machine | Anything that finishes here in a few minutes: the round trip costs more |
| Batch jobs: conversions, dataset work, scans, fuzzing | Work that needs the desktop, a browser the owner is signed in to, or hardware only this computer has |
| A self-contained task for an agent, with a branch as its result | Work that changes with every answer from the owner |
| | Secrets, private data and production access, unless the owner names them |

## Before the first job

`scripts/remote-work.sh status` says whether a machine is set up and how busy it is. If it reports that none is set up, read
[references/setup.md](references/setup.md) and propose the setup; it also covers upkeep and removal. For the setup itself, and whenever the
network or a connected agent or app changes later, read [references/network.md](references/network.md) for the network and its SSH alias
(Tailscale unless the owner wants another), and in [references/apps.md](references/apps.md) the part on the agents and apps the owner chose
(Claude, Codex, Antigravity, T3 Code).

## Choose the route

- **T3 Code comes first when this session runs in it**, or the owner works in it, and the machine is linked (`t3_environment_links`): delegate the
  task to that environment, launch a thread there or hand this one over. The owner can follow it live, and the link's access level is a limit
  that holds. The project must exist there (`t3_project_list` with that environment): `push` it first if it does not. Never start a headless
  agent over SSH in its place. If the link is missing or expired, ask for it with T3's own card before falling back to the script, and say so.
- **The script**, for a plain command, for moving commits, and for any other harness.
- **A headless agent through the script**, for a whole task without T3 Code. Put the brief in a committed file, or in the command, and take the flags
  from `claude-lanes`, `codex-lanes` or `antigravity-lanes`: `run --approved "…" -- bash -c 'claude -p … < brief.md'`.

## Run it

From the repository, on the branch to work from, with everything the job needs committed:

```bash
remote-work.sh push  --approved "<the owner's words>"
remote-work.sh start --approved "<the owner's words>" -- bash -c 'npm ci && npm test'   # prints a job name
remote-work.sh log <job>
remote-work.sh fetch                      # branches arrive as refs/remotes/<machine>/*
```

- `run` instead of `start` waits, prints the output and returns the command's exit code. Use it for short commands; `start` survives a lost connection.
- `--approved` takes the owner's actual words and logs them with the command. It is a reminder and a record, not a lock: never fill it in without a yes.
- Of the project, only commits travel (with your Git name and the address of `origin`), and the instructions agents there read. Ignored files such as `.env`, LFS contents and submodules do not. If a job needs one, say so instead of copying it over.
- Give parallel jobs separate worktrees there (`git worktree add ../<project>-<task> <branch>`): one checkout holds one branch.
- Check a detached job when it should be done, not on a tight timer. In `log`, `SubState=exited` with `Result=success` means it finished,
  `failed` gives the exit status, `running` means it is still going. Then `stop` it, which clears its entry.

## Bring it back

1. `fetch`, then read the whole diff: `git diff <base>...<machine>/<branch>`. A report from there is a claim.
2. Run the change's own checks here or in CI. That machine has other versions of things, and passing there does not show it passes here.
3. Merge and publish from here, through the project's normal flow. The remote account holds no credentials to publish with.
4. `clean` deletes the copy once every commit in it is here. It refuses over uncommitted files, stashes, worktrees, a running job, and ignored files,
   which it lists: fetch or name what is wanted there before `clean --with-ignored`.

A later `fetch` moves `<machine>/<branch>` to what that branch is there. Merge or branch off a result before reusing its name.

Report what ran there, how long it took, and what was checked again here.

## When something goes wrong

- **It cannot connect:** with Tailscale, `tailscale status` here shows whether this computer is on the tailnet and the other machine is online; its key may have expired. Tell the owner and do the work here. Don't try other addresses or accounts.
- **`push` refuses:** the copy has uncommitted edits, or its branch moved on. Look at what is there and `fetch` it; never force it.
- **A job was killed or crawls:** it reached the account's memory cap. Lower its parallelism; raising the cap is the owner's decision.
- **A tool is missing:** add it to `~/.config/mise/config.toml` there. A system package needs root: give the owner the command.
- **Never** use an administrator's account for offloaded work, stop a service to make room, or start work there from work already running there.
