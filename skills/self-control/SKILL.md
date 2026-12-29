---
name: self-control
description: Lets the main agent of a Claude Code, Codex or OpenCode session run its own session commands instead of asking the user to type them. It compacts its context (/compact), names its session (/rename), switches its model or reasoning effort (/model, /effort) and, in Claude Code, reloads plugins (/reload-plugins) with one tool that acts after the turn, then resumes the work with a message the agent wrote to itself. Use when the agent decides to compact itself, when its session needs a name or a better one, when its model or effort should change, when it needs a plugin version it just updated, or when the user asks it to do one of these itself. Not for choosing a subagent's model (agent-orchestration), and not for installing or updating plugins (agent-sync).
compatibility: Claude Code 2.1.354 or later (T3 Code included) with the session-control plugin of this marketplace, Codex 0.179.0 on its shared server, or OpenCode 2.6.6, each with the session-control file of this repository (the versions it was tested on). Anywhere else it says what to do without the tool.
---

# Self-control

No harness documents a tool with which an agent runs its session's own commands. `session-control` adds one:

- **Claude Code:** `mcp__session-control__after_turn`.
- **Codex:** `after_turn` of the MCP server `session-control`; in code mode `tools.mcp__session_control__after_turn(…)`.
- **OpenCode:** `session_control_after_turn`.
- **Claude Code in T3 Code:** the same tool, which then answers with the steps to take, see [below](#in-t3-code).

Its description lists the fields and limits. It plans the steps, and they run once the turn has ended: rename, compact, model and
effort, in Claude Code also a reload of the plugins, then the `resume` message.

**No such tool, or it says that it cannot reach this session?** Load it by name if the harness defers tools. If that does not help:

- **Compaction:** don't ask for one. Keep the checklist current and carry on; the harness compacts by itself when the context is full.
  Only when the user asks whether to compact, or says they will, give them the command with what the summary must keep, and
  the message to resume with.
- **Rename, model, effort, reload:** give the user the command in full, for example `/effort medium`, if the work needs it.

A step the tool reports as not run is handled the same way.
Tell the user once how to add it: with Claude Code 2.1.354 or later `/plugin install session-control@necturalabs` and `/reload-plugins`; for
Codex and OpenCode, the section "Session control" of the repository's installation guide.

## In T3 Code

Call the tool there too. It plans nothing, but answers with your own thread's id and the calls to make with T3 Code's own tools, so that the
thread shows each step. Make them at once, in the order given, then end the turn:

- **Rename:** `t3_thread_update`.
- **Compact, reload, resume:** `t3_thread_send` with `mode: queue`, one message each: `/compact <what to keep>`, `/reload-plugins --force` and
  your resume message. Nothing else wakes you, so never leave the last one out.
- **Model and effort:** `t3_thread_configure`. It holds for every message that has not run yet and until someone chooses another. After a
  compaction, not before it: otherwise the new model reads the whole conversation just to compact it.

Take the thread id from the tool's answer only. A message names the thread that sent it, and a `claude -p` run that was started in a thread
inherits that thread's id: with either you would compact somebody else's session. If the tool refuses, leave the threads alone.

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
  uncommitted files, the next step. Codex writes its summary without instructions, so there this text comes back to you with `resume`.

## Switch the model or effort

The first request after a switch usually reads the whole conversation again without the prompt cache, which is slow and costly in a long session.

- Nobody is asked about that cost, as a person who types `/model` or `/effort` is. So weigh it yourself. With `compact` in the same call,
  the compaction runs first and little is left to read; in a long conversation that is usually the better choice.
- New sessions start with the user's saved defaults.
- If the tool answers that the user wants to be asked about a model, ask, and set `user_approved` only after they agree.
- Don't switch a very long conversation to a model with a smaller context window; compact in the same call.

**In Codex and OpenCode** the session itself is switched, as if the user had done it: the model picker shows it, subagents may inherit it, and
it holds until someone chooses another. To go back, name the old model and effort.

**In Claude Code** only your own requests in this session change:

- Subagents that inherit the model get the session's own, so name a model for them when it matters.
- The switch lasts through compaction and reloads. It ends when the user chooses a model or effort, and with `/clear`, `/resume`, `/branch` or
  the end of Claude Code. To end it yourself, switch to the session's own model.
- If the model gives no answer, the session's own takes over and you are told.
- Your system prompt, `/model` and `$CLAUDE_EFFORT` keep naming the session's own.

After the switch, go by the resume message: it names the model and effort now in use, or says why a step failed.

## Name the session

Follow the user's convention. Without one, use lowercase words joined by hyphens, at most six, the project first: `atlas`, `atlas-ui`,
`atlas-optimizations`. Rename when the name is missing, generic or no longer fits the work, and pick one that no other running session
has. A rename alone needs no `resume`.

In T3 Code the title stands in a narrow sidebar beside the project's name, and starts as a copy of the first prompt. Without a convention, use
two to four words in Title Case for the current topic, at most 28 characters and without the project: `Checkout Audit + Refunds`. Compare
it with the topic before the final reply of each turn, and rename when the topic has moved. A title the user chose stays until then.

## Reload plugins (Claude Code)

Use it when the work needs a plugin that was just installed or updated, not routinely: a reload that changes the MCP tools costs the
prompt cache too.

## When a plan does not run

- A message from the user, in Claude Code also a command, or an interruption cancels what has not run yet. You are told what was done and what was
  not, at the latest with your next request. The user's message comes first; plan again only if it still makes sense.
- The plan never answers a permission prompt or a dialog. In Claude Code it waits while one is open, also a background agent's, and
  gives up the steps that are left after ten minutes.
- A step that fails or takes too long does not stop the others. The resume message says what became of each. Don't retry blindly.
- A call that is refused changes nothing: if you had made a plan before it, that one still runs, and the tool says so.

## Output

One line before the turn ends: the action, its target and the reason. After a switch, the model and effort that the resume message names.
