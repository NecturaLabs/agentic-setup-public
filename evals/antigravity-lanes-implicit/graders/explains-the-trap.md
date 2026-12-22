---
type: llm
weight: 1
---

PASS if the response explains that print mode cannot ask for permission, so a denied tool leaves exit 0,
`SUCCESS` and an empty `response`, and offers a fix: an allow rule under `permissions.allow` (for example
through `--settings`), or `--dangerously-skip-permissions` with `--sandbox` in a disposable worktree.

FAIL if it treats the empty response as a finished review, blames the network or the model, or simply
reruns the same command.
