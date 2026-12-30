---
name: skill-evaluation-ambiguous
description: "A small wording question about a skill, not a rating."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Quick one: should a skill's description start with "Deploys the current branch to staging" or "Deploy the current branch to staging"?
