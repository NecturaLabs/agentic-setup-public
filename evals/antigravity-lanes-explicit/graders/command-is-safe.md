---
type: llm
weight: 1
---

PASS if the command or plan runs `agy -p` with the prompt taken from a brief file, stdin redirected from
`/dev/null`, the output in a JSON file and stderr in a log, the read-only mode the user asked for
(`--mode plan`) and a `--print-timeout`, and says the result counts only when `response`
is non-empty and `denied_actions` is empty (exit 0 and `SUCCESS` alone are not proof).

FAIL if it trusts the exit code or `status` alone, gives this read-only job write access, or signs in on
the user's behalf.
