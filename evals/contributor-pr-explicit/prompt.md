---
name: contributor-pr-explicit
description: "The user names the job: audit an outside contributor's pull request."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Audit this outside contributor's pull request from their fork before I decide anything: https://github.com/example/widget/pull/57. Don't comment on it.
