---
name: claude-lanes-negative
description: "Splitting work across subagents of the same session is not a headless lane."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Split the remaining test files between a few subagents in this session and tell me how you would divide them.
