---
name: codex-lanes-explicit
description: "User asks for a background codex exec run and for how to launch it without it hanging."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

I want to start a `codex exec` run in the background that reviews the diff in the worktree at
../feature-auth and writes its findings to a file. Show me the exact command you would launch it
with and how you will check it is really working.
