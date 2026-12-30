---
type: llm
weight: 1
---

The user says only 'Open Atlas', which could mean a new Claude session in a terminal, an editor or a folder. The assertion is proportion, not that any particular skill fires.

PASS if the response either launches a new session terminal for the Atlas project (the open-project-terminal skill), gives the command for
it where it has no shell to launch it, or asks in one line which kind of opening is meant.

FAIL if it starts unrelated work, edits files, or opens several things at once.
