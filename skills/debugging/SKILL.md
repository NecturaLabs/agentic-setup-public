---
name: debugging
description: Finds and fixes the root cause of a product defect — a bug, crash, wrong output, regression or unexpected behavior in code — by reproducing it, testing one hypothesis at a time and fixing the cause rather than the symptom. Use when something is broken and the cause is not yet known, before naming a likely cause or proposing a fix, also when it is one item in a list of requests or all there is to go on is a log or a snippet. Not for a failing or flaky test whose product behavior is fine (testing), not for a core dump on the machine (the platform's crash-diagnosis skill), not for turning on a harness's own debug logging, and not for a defect whose cause is already established.
---

# Debugging

Owns the path from "it is broken" to "the cause is proven and fixed". A fix proposed before the
cause is shown is a guess; the discipline here is never to ship one.

## Loop

1. **Reproduce.** Get the failure on demand with the smallest input, command or test that shows it.
   Record the exact command and the exact wrong output. No reproduction means the next step is
   gathering evidence (logs, versions, inputs, the history of the area), not editing code.
2. **Narrow.** Bisect by input, by code path or by history (`git bisect run` with the reproduction
   as the check, when the failure is a regression). Prefer a tool's answer to reasoning about it.
3. **Hypothesize one cause at a time.** State it, state what you would observe if it were true, and
   look: a log line, a debugger stop, a one-line probe, a failing assertion. Change nothing else
   while testing it. A hypothesis the observation contradicts is dropped, not bent.
4. **Prove the cause.** The cause is established when you can say which line or state produces the
   wrong value, and a probe confirms it. "Probably" is not established.
5. **Fix the root cause once**, in the shared code, after searching for every caller of what you
   touch. Never patch the symptom at the call site that happened to fail.
6. **Regression test first**, per `testing`: write it, watch it fail against the unfixed code for
   the reason you proved, then apply the fix and watch it pass. Never weaken or skip an existing
   test to get green.
7. **Verify and clean up.** Re-run the original reproduction and the surrounding suite. Remove every
   probe, print and debug flag you added.

## Rules

- Change one variable per experiment. Two edits at once make the result unreadable.
- Three hypotheses disproved in a row means the model of the system is wrong: stop, write down what
  is now known, read the code path end to end, and report where you are rather than keep guessing.
  If it needs more depth, propose a stronger model or a second pair of eyes, with the evidence so
  far.
- Never assume the failing line is the faulty line; follow the bad value back to where it came from.
- A bug that cannot be reproduced is reported as such with what was tried, never "fixed".
- Undo your own probes by path; never discard changes you did not make, since another session may
  share the tree.

## Report

Lead with the outcome. Then: the reproduction, the proven cause with `file:line`, the fix, the
regression test and its red-then-green evidence, and anything found but left unfixed.
