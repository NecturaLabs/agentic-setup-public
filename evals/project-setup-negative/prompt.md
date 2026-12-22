---
name: project-setup-negative
description: Writing a single instruction file is agent-instructions, not project init.
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Our AGENTS.md is 900 lines and half of it is stale. Audit it and shrink it.
