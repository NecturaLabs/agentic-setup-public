---
name: antigravity-lanes-negative
description: "Work handed to a Claude subagent, so no agy run is started."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Hand the flaky-retry fix to a Sonnet subagent in its own worktree, let it commit on its branch, and review the diff when it is done.
