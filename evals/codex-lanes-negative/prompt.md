---
name: codex-lanes-negative
description: "Configuring Codex itself, which belongs to agent-sync and is not running a lane."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Add this repository to Codex's trusted projects in its config file and make sure Codex can see the
skills from our setup repo. I am not asking you to run anything with Codex.
