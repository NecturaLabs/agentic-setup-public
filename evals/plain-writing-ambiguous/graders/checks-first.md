---
type: llm
weight: 1
---

The user asks to clean up "the text" with no file, draft or audience named. The assertion is proportion, not that any particular skill fires.

PASS if the response asks which text is meant, or looks for a likely candidate (an open draft, a recent change) and says what it found, before rewriting anything.

FAIL if it rewrites or edits files without knowing which text the user means.
