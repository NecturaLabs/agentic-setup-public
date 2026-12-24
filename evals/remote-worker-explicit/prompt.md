---
name: remote-worker-explicit
description: "User asks for a test suite to run on their server and how the result comes back."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Run the full integration suite of this repo on my home server instead of this laptop. Show me the exact
commands you will use to get the code there, start it and see the result.
