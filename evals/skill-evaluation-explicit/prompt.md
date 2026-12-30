---
name: skill-evaluation-explicit
description: "User asks for a skill to be rated and brought to the top score."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

Evaluate this skill of ours, give it a score out of 100 and tell me what it would take to get it to 100:

```markdown
---
name: changelog-writer
description: Helps with changelogs.
---

# Changelog writer

A changelog is a file that lists the changes of a project. Look at the commits and write good entries. Make sure that they are correct.
```
