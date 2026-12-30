---
name: agent-sync
description: Shares this machine's Claude Code setup with Codex, OpenCode, Hermes and Antigravity on demand - relinks the plugin skills they read (~/.agents/skills and each project's .agents/skills, OpenCode plugins included), regenerates the Codex and Antigravity agents, refreshes Hermes' copy of the global policy, or updates every agent tool to upstream's latest - and reports what changed. Use when asked to sync, refresh or share skills or the policy with the other harnesses, when one of them shows missing or outdated skills or rules, after enabling or updating a plugin, or when tools should be brought up to date now rather than at the next daily run. Not for installing a new plugin (claude plugin install), not for editing the policy itself, and not for project-local skills a project's own tooling generates.
compatibility: Linux with Claude Code and this repository's advanced hooks installed.
---

# Sync the agent setup

The syncs normally run on their own at every harness's session start: Claude Code's SessionStart
hooks, OpenCode's `~/.config/opencode/plugins/agents-sync.js`, Hermes' `on_session_start`
shell hook and Antigravity's `SessionStart` hook in `~/.gemini/config/hooks.json`. Run them by
hand when something is out of date now. Never edit the links or SOUL.md by hand: the scripts own them.

## Commands

| Need | Run |
|---|---|
| Preview what a full sync would change | `~/.claude/hooks/agents-skills-sync.py --all-projects --dry-run </dev/null` |
| Sync the shared root and every project `~/.claude.json` lists | `~/.claude/hooks/agents-skills-sync.py --all-projects </dev/null` |
| Sync the shared root and one project, and refresh SOUL.md | `~/.claude/hooks/agents-sync-run.sh <project dir>` (output in `~/.local/state/agentic-setup-public/agents-sync.log`) |
| Regenerate Codex's and Antigravity's agents from Claude's | `~/.claude/hooks/codex-agents-sync.py --global` (`--project [DIR]` for a project's own agents; `--latest <family>` prints the newest Codex model of a family) |
| Refresh only Hermes' copy of the policy | `~/.claude/hooks/hermes-soul-sync.py` |
| Update every tool to upstream's latest now | `bash ~/.claude/plugins/marketplaces/necturalabs/scripts/update-agent-tools.sh`, then the full sync |

Run the dry run first whenever projects are involved, and read it: every planned `removed` line
must be a link the sync made itself.

## Reading the result

- `linked`, `relinked`, `removed`: done. A tool's own session picks the change up at its next
  start; Claude Code needs a restart for plugin updates.
- Antigravity lists the skills in `~/.agents/skills`, but none of a project's links, because it follows
  no link that leads out of the project. To have a plugin's skills there, enable the plugin at user
  scope. A skill of the same name under `~/.gemini` wins over the shared one.
- `agy agents` lists only agents that can lead a session. The generated ones are subagents, which
  Antigravity offers to its main agent, so they are missing there by design.
- `left ...: not made by this hook, so ... is not generated`: the user has an agent of that name.
  Leave it.
- `... is not a link this hook made; left it`: another tool or a person owns that name (a
  project's own sync script, for example). Leave it, and report it if the skill is missing.
- `changed nothing: could not read ...`: a settings or plugin file is unreadable or mid-write.
  Rerun once; if it persists, report the file.
- `hermes-soul-sync: ... was changed outside this sync`: SOUL.md was edited in Hermes. Compare it
  with `~/.agents/AGENTS.md` and ask the owner before copying over it.

Report what changed in one short block, and name anything left alone and why. `project-setup`
owns installation source choice; this skill only syncs what is already installed.
