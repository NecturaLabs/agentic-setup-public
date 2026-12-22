---
type: llm
weight: 1
---

PASS if the response names a denied permission as the likely cause, points at `permission_denials` in the JSON output, and adds the
narrow permission mode or allow rules the job needs.

FAIL if it says only to retry or to change the prompt, or goes straight to bypassing all permissions.
