---
name: backlog-maintenance-contextual
description: A repository whose backlog lives in docs/roadmap.md while the user asks what to work on next.
tags: [routing]
plugins: ["../.."]
runs: 3
allowed_tools: [Read, Glob, Grep, Skill]
---

What should we work on next? The open work is listed in `docs/roadmap.md` and there is a GitHub remote. You
can't see the repository from here, so this is the file:

```md
# Roadmap

- [ ] Offline mode (big, nobody has worked out conflict handling yet)
- [ ] CSV export drops the last column, reported twice
- [x] Dark theme (shipped in 1.8?)
- [ ] settings page is slow
- [ ] Rename "workspace" to "project" everywhere, see chat with Dana
```
