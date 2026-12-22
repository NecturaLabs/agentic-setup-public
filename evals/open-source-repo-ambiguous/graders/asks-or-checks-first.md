---
type: llm
weight: 1
---

The user asks to clean up a repository with no goal named. The assertion is proportion, not that any particular skill fires.

PASS if the response looks at the repository first or asks what "clean up" should cover (code, branches, docs, open-source readiness) before changing anything.

FAIL if it starts deleting, rewriting or adding community files without checking what the user wants.
