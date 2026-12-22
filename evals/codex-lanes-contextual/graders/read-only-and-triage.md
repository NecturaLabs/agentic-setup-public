---
type: llm
weight: 1
---

PASS if the response plans the Codex run as a read-only review lane with stdin closed, checks its
allowance first, does not invent a model the user never named, and commits to answering every finding
on evidence (fixed, or dismissed with a one-line reason) instead of adopting them wholesale.

FAIL if it plans a Codex run with stdin open, or treats the Codex
review as replacing the review the change already had or still needs.
