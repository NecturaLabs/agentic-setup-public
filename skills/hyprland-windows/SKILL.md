---
name: hyprland-windows
description: Launches, finds, moves, pins and closes GUI application windows on specific Hyprland workspaces without stealing focus. Use whenever an agent needs to put an app, terminal, editor, Blender or other GUI process on a workspace, keep it there, inspect its PID/windows or close only what it launched. Includes a tested hyprwin.py helper. Not for permanent Hyprland configuration or window-rule files (edit the user's Hyprland config, or use their desktop's own skill), non-Hyprland systems, or opening a Claude project terminal (use open-project-terminal).
compatibility: Hyprland 0.56+ with the hl.* Lua API, hyprctl, Python 3 and Linux /proc; tested on Hyprland 0.56.2.
---

# Hyprland windows

Use `scripts/hyprwin.py` rather than reconstructing workspace dispatch, PID discovery and process-tree cleanup. Its commands return JSON where automation needs it.

## Choose and launch

1. Pick a free agent workspace, normally 3–10. Workspaces 1 and 2 are reserved for the owner by default (`OWNER_WORKSPACES` in the helper); `launch` refuses them unless the owner explicitly requested one and `--owner` is present.

   ```bash
   ws=$(python3 scripts/hyprwin.py free)
   ```

2. Launch with an absolute command and capture the JSON. `--class` is a window-class regular expression; use it when a splash or launcher can replace the initial window. `--keep` also corrects replacement windows for that many seconds.

   ```bash
   result=$(python3 scripts/hyprwin.py launch -w "$ws" --class '^foot$' --keep 120 -- /usr/bin/foot)
   pid=$(python3 -c 'import json,sys; print(json.loads(sys.argv[1])["pid"])' "$result")
   ```

   A successful launch prints `{"pid", "workspace", "windows"}` and exits 0 only when a window mapped on the requested workspace. The PID is the launched program's own, not a shell wrapper's. Keep that PID and the window addresses for all later operations.

3. Inspect or correct placement without focusing the window:

   ```bash
   python3 scripts/hyprwin.py where -p "$pid"
   python3 scripts/hyprwin.py move -p "$pid" -w "$ws"
   python3 scripts/hyprwin.py keep -p "$pid" -w "$ws" --seconds 120
   ```

4. Close only the process tree launched by this task, then confirm it is gone:

   ```bash
   python3 scripts/hyprwin.py close -p "$pid"
   ```

   `close` sends SIGTERM first and SIGKILL only to processes left after the timeout. Never use `pkill -f` or a broad name pattern: it can match the agent's own shell or another session's work.

## Guardrails

- Never disturb a fullscreen window. Any window with `fullscreen` above 0 in `hyprctl clients -j` (read at the moment of acting, on any workspace) can crash some programs if a window opens on its workspace, moves onto it or is laid out beside it, or if it is moved, resized or toggled between fullscreen and floating. `free` never returns such a workspace; `launch`, `move` and `keep` refuse it as a target with a clear error and a non-zero exit (`--owner` does not lift this); nothing moves a fullscreen window or a window sharing its workspace with one; an unreadable client list refuses too. Do the same in anything you run by hand: no `hyprctl dispatch`, `hl.exec_cmd` or window rule aimed at such a workspace, and no layout, resize or float command on those windows. A `--class` rule persists after `launch`, so use it only on a workspace `free` just returned.
- Use the current official [Hyprland window-rule documentation](https://wiki.hypr.land/configuring/core/rules/window-rules/) before changing the helper's Lua rule syntax or writing rules elsewhere. Hyprland 0.55+ uses Lua; older config examples do not apply.
- A launch failure is not proof the application failed: the program may still be starting or may have exited. Inspect its log and `where` output; do not retry into duplicate instances.
- A `keep` interval is for applications that remap or replace windows, not a permanent watcher. Stop it when its work finishes.
- Treat PIDs as task-owned capabilities: use the PID printed at launch, never a guessed or pattern-matched PID, and do not close a window another session owns.
- Persistent configuration (keybindings, monitors, authored window rules) belongs in the user's Hyprland config, not here. Use `open-project-terminal` when the actual goal is a new Claude Code session terminal.

Report the workspace, PID and observed window placement. Name any process that failed to map, exited early or was killed after the grace period.
