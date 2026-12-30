# Harnesses and install sources

Find out what the user has before recommending anything: which harnesses are installed, which of them will work on this project,
and what each already has enabled. Ask when it is not clear which harness leads. Set up only the ones the user picks.

| Harness | Instructions it reads | Skills and tools |
|---|---|---|
| Claude Code | `CLAUDE.md`, or a project's `AGENTS.md` where there is no `CLAUDE.md` (2.1.277 and later; import it from a `CLAUDE.md` before that) | plugins, enabled per user or per project; `.claude/settings.json` |
| Codex CLI and app | `AGENTS.md`, global in `~/.codex/AGENTS.md` | `~/.agents/skills`, a project's `.agents/skills`, its own plugins; MCP servers in `~/.codex/config.toml` |
| OpenCode | `AGENTS.md`, global in `~/.config/opencode/AGENTS.md` | `~/.agents/skills`, a project's `.agents/skills`; `opencode.json` |
| Hermes | `~/.hermes/SOUL.md`, which it may write itself, so give it a copy and never a link | folders listed in `skills.external_dirs` |
| Antigravity CLI (`agy`) | `AGENTS.md` and `GEMINI.md`, global in `~/.gemini/config/AGENTS.md` | `~/.agents/skills`, a project's `.agents/skills` (it ignores links there that lead out of the project), its own plugins; `~/.gemini/config/` |

Where the user runs this repository's advanced hooks, `codex-agents-sync` generates Codex and Antigravity agents from Claude
Code's, `agents-skills-sync` links plugin skills for Codex, OpenCode and Antigravity, and `hermes-soul-sync` refreshes the Hermes copy. Without them,
each harness is set up on its own.

## Install sources

- Prefer the harness's own marketplace, then the vendor's, then a marketplace the user already trusts. Follow the user's rule
  where they have one.
- Look at what an install runs. A package that arrives through `npx`, a piped shell script or an unpinned branch executes code
  nobody has read: say so, and pin a version or a commit.
- agentic-setup-public's `tools.sh` builds the servers listed in its tool manifest from upstream's newest commit; a commit in the manifest holds one back.
- Enabling is not installing: install, then confirm in the harness's own list.
- Never edit an installed tool in place, because an update overwrites it. Override it through settings.
