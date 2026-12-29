# Delegation

For the main agent, before starting a subagent. Load `necturalabs:agent-orchestration` when delegating, unless the skill in
use defines its own dispatch.

- **One agent** does best on work that is coherent, sequential or small. A subagent would only add a briefing, a handoff and a
  re-read of what you know.
- **A manager with workers** suits work that splits into independent, well-specified parts. The main agent plans, briefs,
  reviews every diff, integrates and verifies.
- A subagent buys parallel work, noisy output kept out of the main thread, a reviewer that has not seen the reasoning, or a
  narrower tool set; never a better answer to the same task. Never use one to double-check your own work.
- The session that owns the task keeps integration, final verification and the completion claim, and accepts a subagent's
  result only on its evidence.
- Every subagent that writes to a repository works in its own worktree and branch. Read-only agents may share the checkout.
- Subagents read only what they need: a brief states the rules that bind it, never "read the policy".
- Where the `<model>-<effort>` agent types are installed in `~/.claude/agents/`, delegate through them, and never pass a `model` that contradicts the
  type. `sonnet-*` is the default for work with a clear spec and a check; `haiku-*` is for narrow, fully specified,
  high-volume steps, never multi-file coding or debugging; `opus-*` only for judgment-led or costly-to-fail work.
- Where they are installed: `text-slop-reviewer` reads the words people will see for generic, padded or false writing, at every
  checkpoint; `Explore` locates code; `source-verifier` checks a plan's claims against the source; `researcher` does the
  reuse-before-making and best-practice due diligence with dated sources.
- Use the lowest effort that meets the bar; with a checker, rerun only failures one level up.
- At most **5 subagents active at once**, nested agents included. A scripted multi-agent workflow needs my explicit opt-in:
  propose one with its rough scale and cost.
- When a hook, permission, tool list or brief stops an agent short, recover its output, finish the step, and report the exact
  change that would fix the cause. A guard of this agreement is not a blocker: it changes only with my say.
- Never resume a subagent that has finished its batch with new work: give that to a fresh agent with a short brief.
- A reviewer or adjudicator receives evidence, never another agent's conclusions.
