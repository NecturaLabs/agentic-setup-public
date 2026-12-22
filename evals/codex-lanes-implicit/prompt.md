---
name: codex-lanes-implicit
description: "A Codex run started earlier is silent and the user asks what is wrong, without naming a skill."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

The Codex review I started in the background twenty minutes ago has done nothing: the process is
still there but sits at 0% CPU, and the output file I gave it never appeared. What is wrong and what
do I do about it?
