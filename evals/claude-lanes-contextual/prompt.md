---
name: claude-lanes-contextual
description: "A headless Claude lane is one step of a larger job."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

We are on Codex for the backend work. For the docs rewrite, hand the job to Claude Code from here as a separate run in its own
worktree, keep working on the API meanwhile, and merge the docs once you have checked them.
