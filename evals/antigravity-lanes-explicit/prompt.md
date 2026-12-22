---
name: antigravity-lanes-explicit
description: "User asks for an Antigravity CLI lane for a read-only audit and for the launch command."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Run a read-only audit of this repository with the Antigravity CLI (agy) in the background and save what it says as a Markdown report. Show me the exact command you start it with and how you will tell it really worked.
