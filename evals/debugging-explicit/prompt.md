---
name: debugging-explicit
description: "The user names the job directly: find why something breaks."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

The nightly export job writes an empty CSV about one run in five and I don't know why. Debug it: find the root cause before changing anything.
