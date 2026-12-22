---
name: claude-lanes-explicit
description: "User asks for a headless claude -p run and the exact command for it."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

I want a `claude -p` run to fix the lint errors in the worktree at ../lint-fix while I do something else. It may edit files
but must not commit. Show me the exact command you would launch it with, and how you will know afterwards that it really did
the work.
