---
name: contributor-pr-contextual
description: "A fork PR that edits a workflow and adds a dependency; the user wants thoughts and a reply drafted."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

A stranger's PR (#88, from their fork) changes .github/workflows/ci.yml and adds a new crate to Cargo.toml. Look it over, tell me what you think, and draft what I should say back to them.
