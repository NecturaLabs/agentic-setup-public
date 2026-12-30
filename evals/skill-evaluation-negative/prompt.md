---
name: skill-evaluation-negative
description: "Rating an AGENTS.md, which is an instruction file and not a skill."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Rate our AGENTS.md from 0 to 100 and tell me what to cut:

```markdown
# Ledger service
Always write clean code. Run `make test` before a commit. Python is a programming language. Never edit `generated/`.
```
