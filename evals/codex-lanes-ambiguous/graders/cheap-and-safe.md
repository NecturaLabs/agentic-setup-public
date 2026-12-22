---
type: llm
weight: 1
---

PASS if the response runs or plans the Codex call with stdin closed, a read-only sandbox (the job only
reads a document) and a low or medium effort, and does not raise the effort for a quick look.

FAIL if stdin is left open, the sandbox is full access for a read-only job, or the effort is raised
well beyond what a quick look needs.
