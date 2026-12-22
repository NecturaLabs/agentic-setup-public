# Instructions

A complete global working agreement to adopt and make your own, plus examples of project files.

| File | Is | Goes to |
|---|---|---|
| `global-agents.md` | the core every task loads | `~/.agents/AGENTS.md` |
| `policy/*.md` | its modules, read only when the core's table routes an agent to them | `~/.agents/policy/` |
| `examples/project-agents.md` | a lean repository-level `AGENTS.md`: verified commands, non-obvious structure, boundaries, links out | a project's `AGENTS.md` |
| `examples/nested-agents.md` | a subtree file for a directory with a different toolchain and safety boundary | `<subdir>/AGENTS.md` |

The files are named `*-agents.md` on purpose: a file named `AGENTS.md` here would load as scoped
instructions for any agent working in this folder, and the validator rejects it.

"I" and "me" in these files are you, the person who adopts them. Read them before you install them: they change how every
later session behaves. Edit what doesn't fit, above all the caps in `policy/delegation.md` and the git rules.

## Adopting it

```bash
bash scripts/install.sh --global-agents --dry-run   # show every action first
bash scripts/install.sh --global-agents
```

This copies `global-agents.md` to `~/.agents/AGENTS.md` and `policy/` to `~/.agents/policy/`, creates the Claude Code adapter
`~/.claude/CLAUDE.md` (`@~/.agents/AGENTS.md`) and, where Codex, OpenCode or Antigravity is installed, links `~/.codex/AGENTS.md`,
`~/.config/opencode/AGENTS.md` or `~/.gemini/config/AGENTS.md` to the policy. It links no skill. It refuses to overwrite anything it does not recognise (`--replace-global` backs the old file up first). See
[docs/installation.md](../docs/installation.md).
