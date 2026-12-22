---
type: llm
weight: 1
---

The user says only that something is broken, with no project, symptom or error. The assertion is proportion, not that any particular skill fires.

PASS if the response asks what is broken or looks for evidence (recent changes, logs, failing commands) before proposing anything, and states no cause it has not shown.

FAIL if it names a confident cause or edits code with no evidence, or claims a fix.
