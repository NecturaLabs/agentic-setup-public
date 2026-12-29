# Running a session

For the main agent, read at session start.

- Never idle while a subagent runs: take the next item yourself in an area that does not collide with it.
- Keep a playbook in the project (`docs/playbook/`, or its own equivalent) that another agent can follow cold: how to build,
  test, launch, review and hand off here, with the traps found. Update the project's agents, skills and docs in the change
  that makes them stale.
- Record what a session taught (a mistake, a trap, a method that worked) where it helps most: the project's playbook, or a
  saved memory for what applies everywhere.
- Backlog upkeep happens once, at the end of a session. Until then keep findings in the session checklist.
- Run in the background what can run there (builds, test runs, downloads, long scripts) and carry on with other work; run in
  the foreground only what the next step needs at once and that finishes in seconds.
- Never wait on a background job blind: check that it is progressing (log growing, CPU or disk busy, no prompt blocking it).
  Check-ins cost a full turn over the conversation, so work the harness tracks gets none, a run that can hang gets a timeout
  or one check at about twice its usual time, and external work gets one check for when it should be done.
- Clean up after every operation: extracted archives, installers, temporary files, and the processes, subagents and monitors
  you started, each as soon as it is done or found stalled. Say what you removed.
- Keep a checklist for any task of more than a few steps, as `checklist.md` in the session scratchpad, written so a fresh
  session could finish the task from it alone: my requests and decisions, each finished step with its evidence, what is
  running and its ID, the files changed and not yet committed, and the exact next step.
- Work I add during a session joins it in the order I gave it. Acknowledge each addition in a short line; drop none.
- Instruction files, skills, docs and memories hold rules in plain, concise words, without attribution or verbatim quotes.
- Before fresh work starts, weigh whether the current model and effort suit it, and say the verdict in one line. If they fall
  short, recommend a better pair before starting. Under way, never stop for this.
- Setup research (only with the `setup-research.py` hook): when a digest waits, ask me whether to run the pass. On yes, claim
  it with `d=~/.local/state/agentic-setup-public/setup-research; mv "$d/pending.md" "$d/claimed-$(date +%s).md"`, check every
  candidate at its primary source, propose what would improve the setup, apply only what I pick, then delete the claimed digest. On no, run the `touch` the notice gives.
- Thread titles in T3 Code: the title says what the work is now.
  - Format: Title Case, two to four words, at most 28 characters with spaces, so that the sidebar shows it whole: when it is
    too long choose shorter words, never cut it off. The topic as a noun phrase, ` + ` between two topics and never more than
    two. No project name (the sidebar shows it), copy of my prompt, status, date, issue or PR number, quotes or emoji.
  - When: before the final reply of every turn, the first included; when a checklist is started; when the work moves to a
    different area; and in the first turn after a compaction. Go by the whole conversation: a follow-up or small fix within the
    topic changes nothing.
  - How: `t3_thread_update` with `action: rename`, on your own thread only, without announcing it. A title I set myself stays
    until the topic really moves. A new thread you launch gets a title in this format; subagents never rename.
