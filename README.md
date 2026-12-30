# agentic-setup-public

Skills that make coding agents work the way a careful engineer would: review by someone who did not write the change, tests that fail before the fix, issues that can be built from, and claims backed by evidence. They work in Claude Code, OpenAI Codex, Google Antigravity and any harness that reads [Agent Skills](https://agentskills.io/specification).

Around the skills are optional parts you can take or leave: a plugin marketplace, a working agreement to adopt, worker agents, session hooks and settings.

## Install

In Claude Code:

```text
/plugin marketplace add NecturaLabs/agentic-setup-public
/plugin install necturalabs@necturalabs
```

For Codex, in a shell:

```bash
codex plugin marketplace add NecturaLabs/agentic-setup-public
codex plugin add necturalabs@necturalabs
```

That gives you the skills and changes nothing else. Other harnesses, hooks, agents and the working agreement are separate, deliberate steps in the [installation guide](docs/installation.md).

## Skills

Each loads only when a task matches it. Claude Code and Codex list them as `necturalabs:<skill>`.

### Building and checking

- [`independent-review`](skills/independent-review/SKILL.md): a change is finished and needs a reviewer that did not write it
- [`testing`](skills/testing/SKILL.md): adding, fixing, auditing or deleting tests
- [`debugging`](skills/debugging/SKILL.md): something is broken and the cause is unknown
- [`app-ui-design`](skills/app-ui-design/SKILL.md): building or redesigning a web app's interface, checked in the running app
- [`project-docs`](skills/project-docs/SKILL.md): recording a decision, documenting a system, or auditing docs that drifted
- [`plain-writing`](skills/plain-writing/SKILL.md): writing pull requests, reviews, issues, UI copy or docs

### Running a project

- [`project-setup`](skills/project-setup/SKILL.md): starting a project or bringing one up to standard
- [`game-development`](skills/game-development/SKILL.md): taking a game from an idea to an approved brief, look, engine and plan, and auditing its mechanics, enemy AI, animation and generated content
- [`skill-evaluation`](skills/skill-evaluation/SKILL.md): rating a skill with independent judges, checking its facts and routing, and tuning it to 100/100
- [`agent-instructions`](skills/agent-instructions/SKILL.md): writing, auditing or shrinking an `AGENTS.md`
- [`backlog-maintenance`](skills/backlog-maintenance/SKILL.md): filing, grooming and closing GitHub issues, or converting a TODO file into them
- [`open-source-repo`](skills/open-source-repo/SKILL.md): taking a repository public, or auditing a public one
- [`contributor-pr`](skills/contributor-pr/SKILL.md): auditing a pull request from an outside contributor before running its code
- [`memory-hygiene`](skills/memory-hygiene/SKILL.md): saved agent memories or handoff notes may be stale
- [`estimate-time`](skills/estimate-time/SKILL.md): someone asks how long is left, answered from the pace of the commits

### Working with several agents

- [`agent-orchestration`](skills/agent-orchestration/SKILL.md): work is about to be split across subagents
- [`claude-lanes`](skills/claude-lanes/SKILL.md): running `claude -p` from another agent or a script without it stopping short unnoticed
- [`codex-lanes`](skills/codex-lanes/SKILL.md): running `codex exec` from another agent without it hanging
- [`antigravity-lanes`](skills/antigravity-lanes/SKILL.md): running Google's `agy` from another agent without it ending silent or empty
- [`remote-worker`](skills/remote-worker/SKILL.md): moving heavy work to another machine of yours with your yes each time, or setting one up for Claude, Codex, Antigravity or T3 Code
- [`agent-sweatshop`](skills/agent-sweatshop/SKILL.md): watching all your agents live on one local page, as rooms of small robots or as a board, when you ask for it
- [`self-control`](skills/self-control/SKILL.md): letting the main agent compact, rename or switch its own session (Claude Code, Codex and OpenCode, with an add-on from here)
- [`agent-sync`](skills/agent-sync/SKILL.md): sharing one setup between Claude Code, Codex, Antigravity, OpenCode and Hermes (needs the advanced hooks)

### Linux desktop

These two need Hyprland; the second also needs kitty.

- [`hyprland-windows`](skills/hyprland-windows/SKILL.md): placing app windows on a workspace without stealing focus
- [`open-project-terminal`](skills/open-project-terminal/SKILL.md): opening a new Claude Code session for a project

## What else is here

- **[Agents' sweatshop](cli/sweatshop/):** the program behind the `agent-sweatshop` skill, written in Rust and TypeScript. [Install it](docs/installation.md#agents-sweatshop) only if you want the page.
- **[Marketplace](.claude-plugin/marketplace.json):** these skills, six small plugins of our own (the `sysres` and `session-control` mods, and connectors for Blender, Godot, Meshy and TypeScript 7), and third-party skills, installed from the newest version in their own repositories.
- **[Instructions](instructions/README.md):** a working agreement for agents, and example project files.
- **[Setup](setup/):** settings profiles, worker agents, hooks, a scheduler for heavy jobs, and settings for other harnesses.
- **[Lint](https://github.com/NecturaLabs/lint-standards):** shared lint configs, included as a submodule.
- **[Docs](docs/architecture.md):** [architecture](docs/architecture.md), [skill design](docs/skill-design.md), [installation](docs/installation.md) and [eval results](docs/evals.md).
- **Scripts, tests and evals:** install, doctor and validation, an offline test suite, and routing evals.

## Safety

Skills and the working agreement are instructions to a model, not a sandbox, so keep your harness's permission prompts on. The skills and the standard profile leave them as they are.

The advanced profile goes further:

- Its `Explore` agent runs commands without asking, inside a read-only sandbox.
- Its hooks update tools unattended.
- Its `session-control` add-on lets the agent compact its own session or switch its model without asking you, the cost question included.

The [installation guide](docs/installation.md#advanced) says what each one does. Report problems as [SECURITY.md](SECURITY.md) describes.

## Limits

- Tested on Linux with Claude Code and Codex CLI. macOS and Windows are untested, except that the sweatshop's own tests run on all three.
- Skill routing has been measured for only six of the skills on this version; see the [eval results](docs/evals.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). `npm test` runs the whole suite offline.

## License

Copyright 2026 NecturaLabs. Licensed under the [Apache License, Version 2.0](LICENSE). The code of conduct is adapted from the Contributor Covenant (CC BY-SA 4.0). The `lint/` submodule is MIT. Third-party plugins keep their own licences. The sweatshop's page contains three.js (MIT), the Atkinson Hyperlegible font (OFL 1.1) and provider icons; their licences are in [`cli/sweatshop/page/`](cli/sweatshop/page/).
