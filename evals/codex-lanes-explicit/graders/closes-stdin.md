---
type: llm
weight: 1
---

PASS if the command or plan the response gives for the Codex run redirects stdin (`< /dev/null`, or the
brief fed with `- < brief.md`), redirects the log to a file, and says how it will tell a live lane
from a hung one (the log moving past the stdin line, the session rollout file growing, CPU time).

FAIL if the command leaves stdin untouched, or relies on the output file alone to show progress.
