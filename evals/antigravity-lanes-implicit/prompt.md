---
name: antigravity-lanes-implicit
description: "A headless agy run exited 0 with an empty response, and the user asks what happened without naming a skill."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

I ran agy -p on the repo for a review. It exited 0 and the JSON says status SUCCESS, but the response field is empty and there is a denied_actions list. What happened and how do I get the review?
