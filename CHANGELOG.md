# Changelog

All notable changes to this project, latest first. Versions follow [Semantic Versioning](https://semver.org/) and sections
follow [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## 6.12.1 — 2026-12-30

### Fixed

- `skill-dupes-check.py` called a skill a duplicate when a plugin only had a file of that name somewhere in its repository, was turned off, or was installed for
  another project. It now looks at the skills a plugin really loads, including those its manifest or marketplace entry lists, which it missed before.
- It no longer runs `codex plugin list`, which can hang: it then held each session start for three seconds and never checked the Codex plugins. It
  reads Codex's own files, and two plugins that use one name for different skills are not reported.

## 6.12.0 — 2026-12-30

### Added

- `codex-agents-sync.py`: `CODEX_AGENTS_MODEL` takes a family such as `sol` and stands for its newest model, so nothing has to be changed when one
  comes out. Codex has no such alias. `--latest sol` prints the name for a command that needs it.
- `i-have-adhd` in the marketplace, an optional plugin by Ayoub Ghriss: answers with the next action first, numbered steps and no tangents. It is off
  until you type `/i-have-adhd`. Create the empty file `~/.claude/.i-have-adhd-always` to have it in every session.
- `context-meter.py` and `sysres` read a `modelSettings` entry under an alias (`opus`), which Claude Code applies to the newest model.

### Changed

- **Third-party plugins and MCP servers are no longer pinned.** The marketplace entries and `setup/tools.tsv` follow what their own repositories hold, so an
  update can install code that nobody here has read. `docs/installation.md` says how to hold one back. The rubric of `skill-evaluation` and
  the plugin that the evals load follow upstream too.
- The Claude Code settings, hooks, agents and skills were checked against the current documentation, up to Claude Code 2.1.358 and Codex 0.180.0.
- `codex-lanes` and the visual auditor start Codex with `--effort`, since `-c model_reasoning_effort` is deprecated.
- `agent-orchestration`: the cost page names Opus 5.6 and Sonnet 5.6, and says that their effort multipliers are still those of 5.5.
- The agents and `agent-orchestration` no longer warn about file names that a subagent could not write. Claude Code 2.1.347 lifted that.
- The graders for a skill that must not load count in a run against the baseline too (`arm: both`).
- CI and the example in `project-setup` use ShellCheck 0.12.0. CI also moves to shfmt 3.15.0, editorconfig-checker 4.1.0 and Rust 1.101, the
  sweatshop page to Biome 2.6.12 and `@types/bun` 1.5.0, and Dependabot waits seven days before it proposes a new release.
- The marketplace entry of `remotion` links the page its documentation moved to.

### Fixed

- `agent-model-guard.py`: the name of a subagent says the effort it runs at. The `effort` argument, `CLAUDE_CODE_EFFORT_LEVEL` and
  `CLAUDE_CODE_SUBAGENT_EFFORT` were ignored, and the session's effort was named for a subagent on another model, which it does not reach. A
  subagent that spawns another counts with its own model, and passes on only an effort that was set for it.
- `context-meter.py` and `sysres` 0.3.1: with no compaction window set, a current model's is Claude Code's default of 400K, not 1M, so the warning
  came far too late. A window saved for one model counts now, and `CLAUDE_CODE_AUTO_COMPACT_WINDOW` takes `200k` and `1M` and has a minimum of 100K,
  as in Claude Code.
- `memory-check.py` finds the project's memory from a worktree or a subfolder, where it had said nothing.
- `Explore`: a sandbox hook that times out blocks the command instead of letting it run. The installation guide says what auto mode does with
  its approvals.

## 6.11.2 — 2026-12-30

### Changed

- `project-setup`: the scaffolding choices start with the project's own skills, by name, and a reviewer agent, and name the playbook, the practices
  audit and the evidence gate. The repository basics are shown as one whole line. Most answers had left some of them out in silence.
- `codex-lanes`, `claude-lanes`: an agent that cannot start the lane itself hands over the whole launch.
- `open-project-terminal`: a bare "open <project>" loads it.
- `skill-evaluation`: how to test that a skill is followed and not only loaded, how to write a grader that can be trusted, and which judge to use.
- The routing evals of the 17 skills that had not been measured are run and recorded in `docs/evals.md`, and three of their cases repaired.

## 6.11.1 — 2026-12-30

### Changed

- `game-development`: a request to call something done, or to write its status or changelog line, leads straight to the page on visual
  acceptance. The page says what to answer when nobody has judged pictures yet, the known bad pose for the judge included.
- `game-development`: an engine asked for before there is a brief is recommended as provisional, and a step that cannot run is named.
- `game-development`: the description covers a mechanic or animation reported done and a game to be restyled.
- `game-development`: a request that fits two modes has one row, effects and frame rate have theirs, and the audit shows the command that checks
  an acceptance record.
- `game-development`: its eval cases check that the skill is followed, not only loaded, and the sign-off case has a grader for each condition.
- The evals run with a stronger judge, measured against labelled answers: `docs/evals.md`.

## 6.11.0 — 2026-12-30

### Added

- `game-development`: a page on visual acceptance and `scripts/acceptance.py`, against calling an animation, grip or pose good because its
  checks are green. A record asks for every view of each hand, item and body at each stage of the action, for every frame of a motion and
  for a camera fixed to the world. A judge gets the pictures under neutral names with a known failure among them, and a judge who does not
  find it does not count. The judge counts the fingers without being told the number, and a count that differs from the design opens a
  fault. A visible fault opens at once, keeps its picture, and closes only on the same input, view and frame after a new reading. The script
  prints the technical and the visual result apart and refuses a pass while anything is missing, hidden or open.
- `game-development`: an eval case that asks for a sign-off on green numbers and one glance, with a rigid hand that has no fingers to fault.

### Changed

- `game-development`: the description names the sign-off of an animation, so that the skill is there when one is about to be called done.
- `game-development`: the animation page measures each finger, the turn of the wrist about the forearm, the whole item against ground and body,
  and the body against itself in every frame, where one smallest distance used to do. The Unreal page says where to read each of these. The slop
  page, the milestone check and the list of agents follow.

## 6.10.0 — 2026-12-30

### Added

- `skill-evaluation`: rates a skill from 0 to 100 with fresh judges on a public rubric, checks its facts and its routing, and tunes it until
  every judge gives 100. Its script freezes each round, checks the structure and adds up the scores.
- `game-development`: pages for enemy and companion AI (any engine, then Unreal, Unity, Godot and the web), for character and creature
  animation (any engine, then Unreal), and for AI slop, one for what is seen and heard and one for words. Each says how the thing is built
  soundly, with starting numbers, an audit, common faults and the best live pages.
- `game-development`: a second fundamentals page for online play, rigid bodies, large worlds, animation basics and the picture.
- `game-development`: reviewers for AI behavior and animation among the agents a game may need.

### Changed

- `game-development`: `SKILL.md` starts with the mode a request belongs to, and each step says when it is done. Two fresh judges give it 100
  of 100 on Tessl's public review rubric (6.9.0: 88.5).
- `game-development`: the 42 rows of the first fundamentals page were checked against current sources and corrected for Unreal 5.9, Unity
  6.7 and Godot 4.8. The pages on the look, assets, tools and milestones follow the new audits.
- `plain-writing` and `text-slop-reviewer`: the signs of machine writing are those counted in 2026, and no longer the word list of 2023.
- `remote-worker`: `SKILL.md` names the pages that a setup needs together, so none of them sends the reader on to the next.
- `app-ui-design`: its two directions are named as the neutral bases they are, with one choice of the product's own asked for, and the
  habits that generated interfaces share are refused.

## 6.9.0 — 2026-12-30

### Added

- `game-development`: a fundamentals page that says when movement, camera, hits, physics, drawing and memory are built soundly, with starting
  numbers, how to brief a mechanic, and what Unreal, Unity and Godot already do. It is read before such a mechanic is built and run as an audit
  when the core loop is first playable, at each later milestone and when a game is adopted. Its 42 topics follow the Game dev field guide
  (kevintngo.github.io/game-dev-guide), which it links to.

## 6.8.0 — 2026-12-29

### Added

- `game-development`: takes a game from an idea to an approved, set-up project and checks it again at each milestone. It finds the installed
  engines, Blender and asset services with their balances, interviews the user, has the brief and the look approved before anything is built,
  and chooses engine, techniques, asset sources, tools and agents with the user. `project-setup` hands game projects to it.
- `text-slop-reviewer`, a worker agent: reads the words people see in a product, a game's dialogue and item texts included, for generic,
  padded, repeated or false writing, and returns exact cuts and rewrites.

## 6.7.0 — 2026-12-29

### Added

- The example working agreement and the `self-control` skill say how an agent titles its T3 Code thread: short enough for the sidebar, about the
  current topic, and checked before the final reply of each turn. The title no longer stays a copy of the first prompt.

## 6.6.6 — 2026-12-28

### Changed

- `remote-worker`: in T3 Code its own link to the machine comes first (a delegate, a thread there or a handoff). A headless agent over SSH no
  longer takes its place, and a missing or expired link is asked for before falling back to the script.

## 6.6.5 — 2026-12-27

### Fixed

- `lint/` is at the newest lint-standards. Projects in step with it were told that their lint configs are behind, because
  `.lint/check.sh` compares them with this copy. `project-setup` fetches the same commit.

## 6.6.4 — 2026-12-25

### Fixed

- `session-control` for Claude Code (0.1.4): compaction in T3 Code. The thread showed nothing while a plugin compacted it, and a command such
  as `/reload-plugins` in between left the agent waiting for a message. The tool now names T3 Code's own tools for each step, and the
  `self-control` skill has them too: the thread shows each step, the resume message always comes, and the model picker shows a switch.

## 6.6.3 — 2026-12-25

### Fixed

- `session-control` for Claude Code (0.1.3): in T3 Code the agent can reload the plugins too, with a message to its own thread. The tool and
  the `self-control` skill say how; 6.6.1 said wrongly that it is not possible there.

## 6.6.2 — 2026-12-25

### Fixed

- `agent-sweatshop stop` no longer fails, now and then on Windows, when the page's server is gone before its answer has been read.

## 6.6.1 — 2026-12-25

### Fixed

- `session-control` for Claude Code (0.1.2) works in T3 Code: the agent can compact, rename and switch its own session there. It refused
  before, as it does in `claude -p`. A model or effort that you choose in T3 Code ends the agent's switch.
  The title of the thread is changed with T3 Code's own tool, as the answer to a rename says.
- A reload of the plugins that Claude Code does not allow is reported as failed, not as done. T3 Code sessions cannot reload them.

## 6.6.0 — 2026-12-24

### Added

- The sweatshop shows how far whole projects are and how long they take yet, not only the tasks of the agents on the page. An agent that
  worked it out hands it over with `agent-sweatshop estimate`, and the reminder at the start of a session asks for it.
- `estimate-time` hands an estimate of a whole project to the sweatshop while that runs.

### Changed

- The time left is one figure instead of a wide range. Where it covers only the tasks on the page, it says so.
- The page says "tasks" instead of "steps".

## 6.5.0 — 2026-12-24

### Added

- `agent-sweatshop`: a live page of every coding agent at work, on this and other machines. It shows what each one does, its steps, the time
  left and the usage limits, as rooms of small robots or as a board. It runs only when you ask for it, and only on `127.0.0.1`.
- The program behind it in `cli/sweatshop/`, written in Rust and TypeScript, which reads what Claude Code, Codex and Antigravity record anyway.

## 6.4.0 — 2026-12-24

### Added

- `remote-worker` connects Claude, Codex and Antigravity to the other machine, in the terminal or the desktop app, as well as T3 Code.
- It compares ways to connect the two machines and recommends Tailscale, with the name to use, key expiry and the firewall.

## 6.3.2 — 2026-12-24

### Fixed

- `remote-worker` has T3 Code start worktrees on the other machine from the code sent there, since it cannot fetch from GitHub.

## 6.3.1 — 2026-12-24

### Fixed

- `remote-worker` says which addresses T3 Code accepts for a link: a Tailscale name or https, not a Tailscale number.

## 6.3.0 — 2026-12-24

### Added

- `remote-worker`: moving builds, test suites or a whole agent task to another machine of yours, only with your yes each time, and checking the result here. It also sets such a machine up, with an unprivileged, capped account.

### Fixed

- The `testing-negative` eval asked for more than its judge accepts.
- The guide says how to reach Codex's shared server with the Arch package.
- The private-data suite no longer uses your own Git settings where `XDG_CONFIG_HOME` is set.

## 6.2.0 — 2026-12-22

### Added

- Session control for Codex and OpenCode: the agent can compact, rename or switch its own session there too, and then carries on. Codex gets an MCP server and OpenCode a plugin. Both are opt-in; the [installation guide](docs/installation.md#session-control) says how to add them.

### Changed

- `self-control` and the compaction policy cover all three harnesses.

### Fixed

- `session-control` for Claude Code (0.1.1): a refused call says when the plan made before it still runs, and `SELF_SWITCH_NEEDS_APPROVAL` accepts a whole model id, which it silently ignored.

## 6.1.1 — 2026-12-22

### Fixed

- The `Explore` sandbox left a named pipe readable when it was moved, with a link in its place, between the check and the start of the command.
- The sandbox's test suite passes on systems that refuse nested user namespaces, and says which cases it could not run there.

## 6.1.0 — 2026-12-22

### Added

- `claude-lanes`: running `claude -p` from another agent or a script, with the permissions it needs and a check that it really did the work.
- Antigravity (`agy`): the installer links the working agreement for it, the doctor reports it, and `agent-sync` generates its agents and syncs when a session starts. Antigravity does not load skills that only a project enables.

### Changed

- The README uses lists, because narrow table columns broke skill names in two.

## 6.0.0 — 2026-12-22

First release.

### Added

- Twenty Agent Skills with five routing eval cases each.
- The `necturalabs` marketplace, with every third-party plugin pinned to an upstream commit.
- Two Claude Code mods: `sysres`, a status band, and `session-control`, a tool with which the main agent compacts, renames or switches
  its own session. A switch changes the requests of that session and no settings, and asks nobody about its cost.
- Standard and advanced settings profiles for Claude Code, worker agents, hook scripts, and Codex and OpenCode settings.
- A working agreement to adopt, split into a small core and modules read on demand.
- `scripts/check-private-data.py` and a pre-push hook that keep secrets and personal data out of a push.
