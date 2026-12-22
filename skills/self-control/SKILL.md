---
name: self-control
description: Lets the main agent of a Claude Code session run its own session commands instead of asking the user to type them. It compacts its context (/compact), names its session (/rename), switches its model or reasoning effort (/model, /effort) and reloads plugins (/reload-plugins) with one tool that acts after the turn, then resumes the work with a message the agent wrote to itself. Use when the agent decides to compact itself, when its session needs a name or a better one, when its model or effort should change, when it needs a plugin version it just updated, or when the user asks it to do one of these itself. Not for choosing a subagent's model (agent-orchestration), and not for installing or updating plugins (agent-sync).
compatibility: Claude Code 2.1.354 or later (the version it was tested on) with the session-control plugin of this marketplace. In any other harness or version it says what to ask the user to type.
---

# Self-control

Claude Code documents no tool with which an agent runs its session's own commands. The `session-control` plugin adds one: the tool
`mcp__session-control__after_turn`. Its description lists the fields and limits. It plans the steps, and they run once the turn has
ended, in this order: rename, compact, effort, model, reload plugins, then the `resume` message.

**No such tool?** Load it by name if the harness defers tools. If it is not there, or the harness is not Claude Code:

- **Compaction:** don't ask for one. Keep the checklist current and carry on; the harness compacts by itself when the context is full.
  Only when the user asks whether to compact, or says they will, give them the command with what the summary must keep, and
  the message to resume with.
- **Rename, model, effort, reload:** give the user the command in full, for example `/effort medium`, if the work needs it.

A step the tool reports as not run is handled the same way.
With Claude Code 2.1.354 or later, tell the user once that `/plugin install session-control@necturalabs` and `/reload-plugins` add it.

## When to use it

- **The user's instructions decide.** Without any, compact when the context is nearly full and the work can pause, and switch the model
  or effort when the user asks or agrees to it.
- **Say so first,** in one line: the action and the reason, such as "Switching to Haiku at medium effort: the rest is mechanical renames".
- **Stop at a clean point:** notes and checklist current, no edit half done, nothing left to wait for in this turn. Background agents and
  jobs keep running.
- **Call it last, then end the turn.** Nothing happens before the turn ends.

## Write the messages to be read cold

- `resume` is the only thing that wakes the session. Name the file that holds the state and the exact next step: "Re-read checklist.md
  and continue with step 4."
- `compact` is what the summary must keep: the user's open requests in their own words, the checklist path, running job and agent ids,
  uncommitted files, the next step.

## Switch the model or effort

The first request after a switch usually reads the whole conversation again without the prompt cache, which is slow and costly in a long session.

- Nobody is asked about that cost, as a person who types `/model` or `/effort` is. So weigh it yourself. With `compact` in the same call,
  the compaction runs first and little is left to read; in a long conversation that is usually the better choice.
- Only your own requests in this session change. Subagents that inherit the model get the session's own, so name a model for them
  when it matters. New sessions start with the user's saved defaults.
- The switch lasts through compaction and reloads. It ends when the user chooses a model or effort, and with `/clear`, `/resume`, `/branch` or
  the end of Claude Code. To end it yourself, switch to the session's own model.
- Don't switch a very long conversation to a model with a smaller context window; compact in the same call. If the model gives no answer, the
  session's own takes over and you are told.
- If the tool answers that the user wants to be asked about a model, ask, and set `user_approved` only after they agree.

After the switch, go by the resume message: it names the model and effort now in use, or says why a step failed. Your system prompt, `/model` and
`$CLAUDE_EFFORT` keep naming the session's own.

## Name the session

Follow the user's convention. Without one, use lowercase words joined by hyphens, at most six, the project first: `atlas`, `atlas-ui`,
`atlas-optimizations`. Rename when the name is missing, generic or no longer fits the work, and pick one that no other running session
has. A rename alone needs no `resume`.

## Reload plugins

Use it when the work needs a plugin that was just installed or updated, not routinely: a reload that changes the MCP tools costs the
prompt cache too.

## When a plan does not run

- A message or command from the user, or an interruption, cancels what has not run yet. The next message says what was done and what was
  not. The user's message comes first; plan again only if it still makes sense.
- While a permission prompt or a dialog is open, also a background agent's, the plan waits, and never answers one.
  After ten minutes it gives up the steps that are left.
- A step that fails or takes too long does not stop the others. The resume message always comes and says what became of each. Don't retry
  blindly.

## Output

One line before the turn ends: the action, its target and the reason. After a switch, the model and effort that the resume message names.
