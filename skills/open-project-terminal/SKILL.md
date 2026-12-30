---
name: open-project-terminal
description: Opens a new Claude Code session in its own terminal window for a named project, when the user asks to open up a session, terminal or Claude for a project (for example "open a terminal for Atlas", or only "open Atlas"). Launches the terminal in the project's directory, on a workspace when one is named, with the project's name and an optional first message. Not for opening files, an editor, a website or another app, not for running commands in the current session, and not for starting subagents (agent-orchestration).
compatibility: Claude Code, launched from a Hyprland desktop with kitty; adapt the launch command for another terminal or window manager.
---

# Open a project session terminal

A value the user states overrides its default. Ask once for the projects root if you don't know it.

| Setting | Default |
|---|---|
| Terminal | `kitty`, window title = project name |
| Directory | the project's path under your projects root, `<projects-root>/<Name>` (find it with `ls <projects-root>`; if no folder matches, say so and stop) |
| Permissions | the user's own default; add `--dangerously-skip-permissions` only when they ask for a bypass-permissions session |
| Model, effort | the user's own defaults: leave both flags out; add `--model` and `--effort` only when they name one, or the work the session was opened for calls for one |
| Session name | `--name <session-name>`: lowercase words joined by hyphens, the project's short name first (`atlas`, `atlas-api`), then what sets this session apart when one is needed (`atlas-ui`); distinct from every running session's name (`self-control` has the convention) |
| First message | none; when the user gives the session a task, pass it as the prompt argument |
| Workspace | the current one; on another, open it silently so focus does not move |

## A new project directory

When the user names a project that has no folder yet and says it is new, create the empty folder under
the projects root (never `git init` unasked). Claude Code then stops at its folder-trust prompt, and a first message
waits behind it. That prompt is the user's security decision: tell them it is waiting. Never answer it for them, neither by
sending a key to the window nor by editing `~/.claude.json`.

## Fullscreen guard

A fullscreen window (a game, a video) can crash if a window opens on its workspace, so check before every
launch, at that moment. If any window of the target workspace has `fullscreen` above 0, do not launch there and
do not move or touch any window: stop and report that the workspace holds a fullscreen window.

```bash
hyprctl clients -j | python3 -c "import json,sys;ws=int(sys.argv[1]);sys.exit(any(c['workspace']['id']==ws and int(c.get('fullscreen') or 0)>0 for c in json.load(sys.stdin)))" <N> || echo "refused: fullscreen window on workspace <N>"
```

## Command

Recent Hyprland takes Lua dispatch (the old `exec [workspace 1 silent] ...` syntax errors):

```bash
hyprctl dispatch 'hl.dsp.exec_cmd("kitty --title <Name> --directory <path> claude --name <session-name>", {workspace="<N> silent"})'
```

Leave out the `{workspace=...}` table for the current workspace. Add `--model`, `--effort` and a quoted first message after
`claude` when the table above calls for them.

Kill a window you must close by its exact PID, never `pkill -f` with a pattern that also appears in your
own command line, which kills your shell. Then confirm the window exists on the workspace:

```bash
hyprctl clients -j | python3 -c "import json,sys;[print(c['class'],c['workspace']['id'],c['title']) for c in json.load(sys.stdin) if c['class']=='kitty']"
```

When you passed a first message, a `.jsonl` file newer than the launch appears in
`~/.claude/projects/<path with / as ->/` once it went through. Report the project, path and workspace in one line. Do not touch other windows.
