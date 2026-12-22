---
name: agent-sync-contextual
description: After a plugin update, the other harnesses should follow now.
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

I just updated the necturalabs plugin. Make sure Hermes and Codex use the new skill versions right away, not tomorrow.
