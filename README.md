# agentic-setup-public

Skills that make coding agents work the way a careful engineer would: review by someone who did not write the change, tests
that fail before the fix, issues that can be built from, and claims backed by evidence. They work in Claude Code, OpenAI Codex
and any harness that reads [Agent Skills](https://agentskills.io/specification).

Around the skills are optional parts you can take or leave: a plugin marketplace, a working agreement to adopt, worker agents,
session hooks and settings.

## Install

```
/plugin marketplace add NecturaLabs/agentic-setup-public
/plugin install necturalabs@necturalabs
```

For Codex: `codex plugin marketplace add NecturaLabs/agentic-setup-public`, then `codex plugin add necturalabs@necturalabs`.

That gives you the skills and changes nothing else. Hooks, agents and the working agreement are separate, deliberate steps in
[docs/installation.md](docs/installation.md).

## Skills

Each loads only when a task matches it, and is listed as `necturalabs:<skill>`.

**Building and checking**

| Skill | Use it when |
|---|---|
| `independent-review` | a change is finished and needs a reviewer that did not write it |
| `testing` | adding, fixing, auditing or deleting tests |
| `debugging` | something is broken and the cause is unknown |
| `app-ui-design` | building or redesigning a web app's interface, checked in the running app |
| `project-docs` | recording a decision, documenting a system, or auditing docs that drifted |
| `plain-writing` | writing pull requests, reviews, issues, UI copy or docs |

**Running a project**

| Skill | Use it when |
|---|---|
| `project-setup` | starting a project or bringing one up to standard |
| `agent-instructions` | writing, auditing or shrinking an `AGENTS.md` |
| `backlog-maintenance` | filing, grooming and closing GitHub issues, or converting a TODO file into them |
| `open-source-repo` | taking a repository public, or auditing a public one |
| `contributor-pr` | auditing a pull request from an outside contributor before running its code |
| `memory-hygiene` | saved agent memories or handoff notes may be stale |
| `estimate-time` | someone asks how long is left, answered from the pace of the commits |

**Working with several agents**

| Skill | Use it when |
|---|---|
| `agent-orchestration` | work is about to be split across subagents |
| `codex-lanes` | running `codex exec` from another agent without it hanging |
| `antigravity-lanes` | running Google's `agy` (Gemini) from another agent without it ending silent or empty |
| `self-control` | letting the main agent compact, rename or switch its own session (Claude Code with the `session-control` plugin) |
| `agent-sync` | sharing one setup between Claude Code, Codex, OpenCode and Hermes (needs the advanced hooks) |

**Linux desktop** (Hyprland, kitty)

| Skill | Use it when |
|---|---|
| `hyprland-windows` | placing app windows on a workspace without stealing focus |
| `open-project-terminal` | opening a new Claude Code session for a project |

## What else is here

| Path | Holds |
|---|---|
| `.claude-plugin/marketplace.json` | the marketplace: these skills, six small plugins of our own (the `sysres` and `session-control` mods, and connectors for Blender, Godot, Meshy and TypeScript 7), and third-party skills pinned to a commit of their own repositories |
| [`instructions/`](instructions/README.md) | a working agreement for agents, and example project files |
| `setup/` | settings profiles, worker agents, hooks, a scheduler for heavy jobs, Codex and OpenCode settings |
| `lint/` | shared lint configs, a submodule of [lint-standards](https://github.com/NecturaLabs/lint-standards) |
| `scripts/`, `tests/`, `evals/` | install, doctor and validation; the offline suite; routing evals |
| [`docs/`](docs/architecture.md) | [architecture](docs/architecture.md), [skill design](docs/skill-design.md), [installation](docs/installation.md), [eval results](docs/evals.md) |

## Safety

Skills and the working agreement are instructions to a model, not a sandbox, so keep your harness's permission prompts on. The
skills and the standard profile leave them as they are. The advanced profile goes further: its `Explore` agent runs commands
without asking, inside a read-only sandbox, its hooks update tools unattended, and its `session-control` plugin lets the agent compact or switch the model of its own session without asking you, the cost question included; [the installation guide](docs/installation.md#advanced) says what each one does. Report problems as
[SECURITY.md](SECURITY.md) describes.

## Limits

- Tested on Linux with Claude Code and Codex CLI. macOS and Windows are untested.
- Skill routing has been measured for only six of the skills on this version; see [docs/evals.md](docs/evals.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). `npm test` runs the whole suite offline.

## License

Copyright 2026 NecturaLabs. Licensed under the [Apache License, Version 2.0](LICENSE). The code of
conduct is adapted from the Contributor Covenant (CC BY-SA 4.0). The
`lint/` submodule is MIT. Third-party plugins keep their own licences.
