---
name: remote-worker-negative
description: "Administering a service a server hosts, which is not offloading work."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

The web server on my VPS returns 502 since this morning. Log in over SSH, find out why nginx cannot reach the
app, and fix its config.
