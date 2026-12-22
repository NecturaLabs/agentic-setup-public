---
name: claude-lanes-implicit
description: "A headless Claude run ended successfully without doing the work, and no skill is named."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Our nightly script runs Claude with -p to update the snapshots. It exits 0 every time and the JSON says is_error false, but the
snapshot files never change. What is going on, and how do I fix the script?
