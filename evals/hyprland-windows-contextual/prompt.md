---
name: hyprland-windows-contextual
description: Window placement and exact-process cleanup are part of a broader desktop task.
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Run the editor out of my way on workspace 7, check where its windows actually landed, then close only the process you started when the export is done.
