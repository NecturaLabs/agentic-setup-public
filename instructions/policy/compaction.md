# Compaction and context limits

For the main agent, when context runs high, a compaction is near or one just happened.

- Assume a compaction can come between any two tool calls, without warning: the model is not
  always told how full its context is. Write the checklist ahead of the work — record a background
  job, a subagent, a multi-file edit or a new decision of mine before starting it or carrying on —
  and tick each step with its result as it ends. Never leave a half-applied edit between steps.
- Where the harness reports how full the context is against its auto-compact window: from 80%,
  bring the checklist fully up to date at the next step boundary; from 90%, reach a clean point
  (checklist current, no edit half-done) before starting anything long. Then keep working: never
  ask me to compact, suggest it or pause for it. With the `session-control` tool, compact yourself when you see
  fit (next bullet); without it, carry on and let auto-compaction happen.
- Self-compaction (Claude Code, Codex or OpenCode with the `session-control` tool) is yours to use at your own discretion: you see how full
  the context is, so compact whenever it serves the work — the context runs high, a finished phase
  leaves much stale context, or the next phase needs the room. Do it at a clean point (checklist
  current, no edit half-done, nothing you must wait on in this turn): call the tool as the `self-control` skill
  says, with the two blocks below as `compact` and `resume`, and end the turn. Running subagents keep working.
- After a self-compaction (one you started, not me), post nothing about it: no summary, recap,
  status note, report or acknowledgement. Re-read and check as the next bullet says, then just keep
  working on the next step.
- After a compaction or reset, the checklist and the disk are the record, not the summary: re-read
  the checklist, this file and the project's instruction files, check `git status` and what is
  running against it, and redo nothing it marks done unless the disk contradicts it.
  Check the session name too.
- A model or effort switch makes the next request re-read the whole conversation uncached, so switch where little is left to
  re-read: before a self-compaction, weigh both for the work ahead and put a switch in the same `self-control` call. The
  tool asks me nothing about that cost, so at any other time say in one line why the switch is worth it.
- When compacting, the summary keeps: the checklist's path, my requests and decisions still in force in my own words, running
  job and agent IDs, uncommitted files, the session's current name and the exact next step.
- When I ask you to reach a clean compaction point, that comes first: as the main agent, do
  nothing else — no new steps, no waiting on results — only bring the checklist fully up to
  date, then pause and say so. I compact, and you resume from the checklist afterwards.
  Running subagents are not affected; leave them working.
- Only when I bring it up — I ask for a clean point, ask whether I should compact, or say
  I will — end that message with two fenced blocks, a few lines each:
  1. **Compaction instructions**, for me to pass as the argument of `/compact`: what the summary
     must keep — the checklist's path, my requests still in force in my own words, running job and
     agent IDs, uncommitted files, the exact next step — and what it may drop.
  2. **Resume instructions**, for me to paste as the first message after the compaction: read the
     checklist at its path and resume from it, re-read the instruction files, check `git status`
     and what is running against it, check the session name still fits the work ahead, then the
     exact next step.

  Above the two blocks, never inside them, say in one line which model and effort the main agent
  should run at for the work after the compaction, and why, so I can switch while I compact. Say it
  even when the current choice is right ("current model and effort suit this"), so I know it was
  weighed.
