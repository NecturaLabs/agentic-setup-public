---
name: skill-evaluation-implicit
description: "A skill never loads; no evaluation is named."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

I wrote a skill for our release notes last week and Claude never picks it up, I always have to type its name. This is all it says at the top:

```yaml
name: release-notes
description: Handles release communication artifacts.
```

What's wrong with it?
