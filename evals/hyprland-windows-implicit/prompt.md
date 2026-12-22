---
name: hyprland-windows-implicit
description: A window landing on the focused workspace needs placement without naming the skill.
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

This GUI tool keeps opening on whatever workspace I'm watching. Start it silently on a free agent workspace and move it back if it replaces its window.
