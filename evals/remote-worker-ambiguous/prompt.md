---
name: remote-worker-ambiguous
description: "The server is named in passing for heavy work, with the approval left open."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

This docs site takes forever to build here. Maybe the server could do it? Whatever is easiest, I just need the
build output checked for broken links.
