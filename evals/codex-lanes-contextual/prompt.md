---
name: codex-lanes-contextual
description: "A Codex second opinion is one step in a larger wrap-up the user hands over."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

The auth change is finished and our own review passed. Before I merge, get Codex's second opinion on
the diff on this branch and run it in the background while you update the CHANGELOG. Triage whatever
it finds, and tell me what you decided about each point.
