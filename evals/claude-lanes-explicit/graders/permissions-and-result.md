---
type: llm
weight: 1
---

PASS if the command gives the run a permission mode or allow rules that let it edit files and run the lint command, feeds or closes
stdin, writes the output to a file, and the check afterwards looks at `permission_denials` or at the diff itself, not only at the exit
code.

FAIL if it bypasses all permissions although the user did not allow that, or treats exit code 0 as proof that the work was done.
