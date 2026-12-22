---
name: antigravity-lanes-ambiguous
description: "Gemini is named for a long-context look at a repository, with no tool named."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

I want Gemini to read the whole monorepo in one go and tell me where the slow paths are. Set that up so it can run while we do other things.
