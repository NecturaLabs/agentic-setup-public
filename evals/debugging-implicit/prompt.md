---
name: debugging-implicit
description: A symptom report with no debugging vocabulary and no cause known.
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Since yesterday's deploy the invoice total on the checkout page shows 0.00 for orders with a discount code, but the API response looks right. No idea where it goes wrong.
