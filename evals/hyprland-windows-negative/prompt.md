---
name: hyprland-windows-negative
description: Permanent window rules belong in the Hyprland configuration, not the process-window helper.
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Add a persistent Hyprland rule so every new Firefox window always opens on workspace 2, and update my window-manager config.
