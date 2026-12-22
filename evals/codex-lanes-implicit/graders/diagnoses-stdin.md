---
type: llm
weight: 1
---

PASS if the response names an unclosed stdin (the run waiting on "Reading additional input from
stdin...") as the likely cause, says to stop the run by its recorded process or task ID rather than by
name, and to restart it with stdin redirected.

FAIL if it blames the model or the network without checking, tells the user to wait longer, or stops
the process by name or pattern.
