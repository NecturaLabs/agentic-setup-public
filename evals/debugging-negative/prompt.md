---
name: debugging-negative
description: A failing test with a known cause is a test repair, not a product debugging task.
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

The test in tests/test_dates.py fails because it hardcodes 2025 as the expected year. Update the expected value to be computed from the clock.
