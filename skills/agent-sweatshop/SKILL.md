---
name: agent-sweatshop
description: Starts, opens, configures and stops the agents' sweatshop, a live local page that shows every coding agent at work (Claude Code, Codex and Antigravity, on this and other machines) with its job, tasks, time left and usage limits, as rooms of small robots or as a board. Use when the owner asks to watch, see or follow their agents or subagents live, wants a dashboard, overview or board of who is working on what, asks to start, stop, update or fix the sweatshop page, or when an agent wants its own tasks shown there. It is off by default, so start it only when the owner asks. Not for a one-off answer about how far a task is or when it ends (estimate-time), not for starting or steering agents (agent-orchestration), and not for building some other dashboard (app-ui-design).
compatibility: The agent-sweatshop command, built from this repository with Rust 1.88 or later. Linux, macOS and Windows; a browser with WebGPU or WebGL 2.
---

# Agents' sweatshop

`agent-sweatshop` reads the records that the harnesses keep on disk anyway and serves one page on `127.0.0.1`. Nobody has to report
to it. The page finds sessions and their subagents by itself and lets those that ended leave. It follows them within a second or so; a new
Codex or Antigravity session takes up to five.

**Off by default.** Start it only when the owner asks for it in this conversation. Never start it from a hook, at login or because it would be
useful. While it does not run, agents owe it nothing.

## Start, open, stop

```bash
agent-sweatshop start                                 # in the background; prints the address
agent-sweatshop status                                # who is at work, in words; exits with 1 when it does not run
agent-sweatshop url                                   # every project (or those that the configuration names as home)
agent-sweatshop url --project Atlas --project Comet   # some projects
agent-sweatshop url --project Atlas --board           # the board instead of the rooms
agent-sweatshop stop
```

1. **Not installed?** `cargo install --git https://github.com/NecturaLabs/agentic-setup-public agent-sweatshop --locked`, or
   `cargo install --path cli/sweatshop --locked` in a clone. It needs Rust 1.88 or later: ask before you install a toolchain.
2. **Start it** and check with `status` that it answers and names the agents you expect.
3. **Give the owner the address.** The choice of projects is part of it, so it can be bookmarked.
4. **Open a window only when asked to.** Use a browser window without tabs, for example `chromium --app=<address>`. On Hyprland, put it on
   the asked workspace with the `hyprland-windows` skill, which neither takes the focus nor disturbs a fullscreen window. Elsewhere, give the address
   and let the owner open it.
5. **Stop it** when the owner has seen enough. It ends when the computer restarts at the latest, and does not come back by itself.

**Update:** install again, then `agent-sweatshop restart`. Open pages load the new version themselves. Check that `status` answers before you
say it is updated. On Windows, `stop` it before you install: a program that runs cannot be replaced there. `restart` is also what makes it read a changed configuration.

## What the page tells

- **Rooms:** one for each project, with a robot for each agent: what it does now, its harness, model and effort, its tasks and its job.
  A crown marks a session that leads others. Click a robot for its whole plan.
- **Pages:** many projects come in pages, for the rooms and the board alike. `page=2` in the address opens the second.
- **Board:** one lane for each project, one row for each agent: done, now, next.
- **Top bar:** who needs the owner (a click goes there and shows the question), how many are at work, how far the work is, and the time left. That is about
  whole projects where an agent told an estimate of one, and otherwise about the tasks on the page, which it then says. The time for tasks comes from
  the pace of those finished so far, and is missing until there is one.
- **Usage limits:** what is left for each harness, with a warning before one that is in use runs out.
- **Settings:** movement, size of the words, day or night, quality, frames a second (30 at first), emotes, pets, and whether resting agents are shown. They stay in that browser.

It shows only what the records hold. `0 of ?` means that an agent told no tasks, never that it does nothing. When another machine is out of
reach the page says so, and dims what it last heard.

## Show your own tasks

While it runs, keep your tasks where it finds them. Any one of these does:

- the to-do tool of your harness (`TodoWrite`, `TaskCreate` and `TaskUpdate`, `update_plan`);
- Markdown tick boxes, `- [ ]` and `- [x]`, in `checklist.md` in the session's scratchpad folder, or in a checklist file that you write;
- a progress file, which [the configuration](references/configuration.md) describes.

Write one short line in plain words for each task, as the owner reads them, and tick it as soon as it is done. Never tick ahead.

### The whole project

The page sees the tasks of whoever is at work, not what else the project has to do. If you lead the work on a project, work that out with the
`estimate-time` skill and hand it over from the project's folder:

```bash
agent-sweatshop estimate --done 34 --of 120 --hours 6-9 --basis "5 issues an hour since Monday"
```

- Count the parts of all open work: issues, rows of the plan, checklists. `--hours` is the time that agents need for the rest: one figure, or
  a narrow range. More than one and a half times the lower figure plus an hour is refused, since nobody can plan with it.
- Do it when you start and again whenever the figures have moved. The newest one replaces the one before. Once its own time has passed, or 3 hours, the page says how old it is,
  and after 24 it goes back to the tasks.
- Never guess. Without a measured pace, tell nothing. When nothing is left, give `--done` and `--of` the same number.

To have every session told so, but only while the page runs, the owner can add `agent-sweatshop remind` as a session-start hook. It prints
nothing when the page is off. Editing their settings is their decision: see "The reminder hook" in [the configuration](references/configuration.md).

## Names, other machines, trouble

[references/configuration.md](references/configuration.md) covers better names and jobs, following other machines over SSH, progress files, the hook,
and what to do when an agent is missing or the page stays empty.

## Safety

- The page is for this computer alone: it listens on `127.0.0.1`, refuses other host names and loads nothing from elsewhere. Do not put it
  behind a tunnel, a proxy or a public address: names of projects and tasks are private. Other accounts on the same computer can open it too, so
  on a shared one ask the owner first.
- It quotes short pieces of what the records hold: titles of sessions, descriptions of jobs, tasks of plans and checklists, the first sentence of
  the latest request, the last words of an agent, its questions, what it searches for, subjects of commits, and the names of files, skills and
  programs. With `"discreet": true` in the configuration it quotes no request, no last words and no question.
- It never shows a command as it was typed, since that may hold a key: it shows the description that the agent wrote, or a general sentence with
  the program's name. Elsewhere, words that look like a password or a key become "…". That catches the usual forms, not every one.
- It only reads the records, and writes nothing but the estimates it is told, in `~/.local/state/agent-sweatshop/`. On another machine it runs a copy of itself that leaves nothing behind. Connecting to a machine is the owner's decision.
- Stop it with `agent-sweatshop stop`, never by a process name.

## Output

The address, whether it is running, and which agents it shows. If something is missing, say what and why: a machine out of reach, or an agent
that tells no tasks.
