---
name: plain-writing-implicit
description: "Rewriting a review comment for tone and structure is plain-writing's job."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Here's my review comment for a teammate's PR. It reads like a robot wrote it. Rewrite it so a human sees the verdict up top and an agent gets the details: 'Great work!!! This is a pivotal improvement. Note that it's important to note the test fails on Windows.'
