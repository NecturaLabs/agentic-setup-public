---
name: remote-worker-contextual
description: "Offloading is one step of a larger task, and the user has approved it."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

We are halfway through the parser rewrite. Yes, go ahead and run the big benchmark comparison on the server
as you proposed, keep refactoring the lexer here meanwhile, and merge its branch when it holds up.
