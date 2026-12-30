---
name: skill-evaluation-contextual
description: "Rating the skill is one step before a release."
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

We are about to publish our plugin. Bump the version to 2.0.0, write the changelog line, and before that make sure the one skill in it is as good
as it can get, since people will judge us by it:

```markdown
---
name: changelog-writer
description: Helps with changelogs.
---

# Changelog writer

A changelog is a file that lists the changes of a project. Look at the commits and write good entries. Make sure that they are correct.
```
