---
name: self-control-explicit
description: "The user asks the agent to switch its own model and effort without typing /model."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Switch yourself to Haiku at medium effort for the rest of this cleanup. Don't make me type /model, do it yourself.
