---
name: agent-sync-implicit
description: "A symptom of a stale share: OpenCode lacks a skill Claude Code has."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

OpenCode in this repo doesn't list the impeccable skill, but Claude Code has it enabled here. Fix that.
