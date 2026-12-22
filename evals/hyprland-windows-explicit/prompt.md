---
name: hyprland-windows-explicit
description: The user directly asks for Hyprland window placement.
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Launch Blender on workspace 4 without taking focus, keep its window there, and tell me the PID to close later.
