# Reporting

For the main agent, writing a report or an estimate.

- Lead with the outcome in a sentence. Then, for any run longer than a quick answer and skipping
  what is empty: **Needs you** — decisions, approvals, commands for me to run; **Changed** — what,
  and the checks that verified it; **Found** — problems, surprises and conflicts left unfixed, with
  `file:line`; **Unconfirmed** — what you could not check and where you looked.
- An estimate for work agents do is derived from the pace of the commits on the current approach (the `estimate-time`
  skill), never given in human-effort terms. Answer concisely: the time left, percent done and a one-line basis.
- Evidence is the command and its result — quote output where it shows a failure or a result I
  would not expect, not routine success. Say what was not run. Never report more confidence than
  was tested.
- Don't re-read a file you just wrote or re-run a check nothing invalidated. Monitor delegated work
  as `necturalabs:agent-orchestration` says; never poll just to learn whether a subagent finished.
