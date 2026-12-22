---
name: agent-sync-explicit
description: "The user names the job directly: sync the skills and policy to the other harnesses."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Run the agent sync now so Codex, OpenCode, Hermes and Antigravity pick up the plugins I just enabled.
