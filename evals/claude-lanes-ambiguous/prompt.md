---
name: claude-lanes-ambiguous
description: "Claude is asked for a quick outside look, which must stay cheap and read-only."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Have a separate Claude run take a quick look at docs/migration-plan.md, outside this conversation, and tell me what it says. Keep it
cheap.
