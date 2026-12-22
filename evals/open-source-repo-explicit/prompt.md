---
name: open-source-repo-explicit
description: "The user names the job: audit a public repository's open-source readiness."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Audit this public repository for open-source readiness against the OpenSSF and GitHub community standards, and fix or file every gap.
