# agentic-setup-public — Agent Guidelines

A set of Agent Skills for Claude Code, OpenAI Codex and other Agent Skills harnesses, a plugin marketplace, and an optional
setup around them (working agreement, hooks, worker agents, settings). The Markdown under `skills/` is the product, not prose
about the product.

## Commands

Run from bash on Linux, after `git submodule update --init`:

- Full offline suite: `npm test` (equivalently `bash tests/run-all.sh`)
- One suite: `bash tests/<name>-guard.sh`, or `python3 -B -I tests/<name>-guard.py`
- Structure validation only: `bash scripts/validate.sh --strict`
- Private-data check: `python3 -I scripts/check-private-data.py`
- Install into this machine's harnesses: `bash scripts/install.sh` (`--dry-run` to preview); health: `bash scripts/doctor.sh`;
  remove: `bash scripts/uninstall.sh`
- The sweatshop: `cargo test --locked` in `cli/sweatshop`; see its `AGENTS.md`
- Build the MCP servers in `setup/tools.tsv`: `bash scripts/tools.sh install`

The suite is entirely offline: nothing in it needs the network, the `claude` CLI or credentials, and nothing that does may be
added. A check that can only be skipped in CI reads as coverage while providing none.

Two official tools exist alongside it, and CI runs neither:

- `claude plugin validate .` — Anthropic's manifest and frontmatter validator; run it before a release. Its only accepted
  warning is the missing icon.
- `claude plugin eval .` — the routing evals under `evals/`. It spends tokens, so run it only when a maintainer asks, after
  `bash scripts/fetch-eval-plugins.sh`, and record the result in `docs/evals.md`.

## Architecture

Four layers, each with one job ([docs/architecture.md](docs/architecture.md)). Putting content in the wrong layer is the
defect this repository exists to avoid.

- `AGENTS.md` — persistent instruction and policy. The only such layer. Small.
- `skills/*/SKILL.md` + `references/` — conditional procedure, loaded on demand.
- `docs/`, code, config — authoritative project truth, read when relevant.
- `scripts/`, `tests/`, CI — deterministic enforcement, never a model call.

Around them:

- `plugins/` holds only files of our own: connector manifests whose servers users install from upstream, a language-server
  config and the `sysres` and `session-control` Claude Code mods. Third-party plugins are marketplace entries that follow their upstream
  repository in `.claude-plugin/marketplace.json`, without `sha` or `version`, since either one stops updates; never commit their code here.
- `cli/sweatshop/` is a Rust crate and a web page with its own `AGENTS.md`, behind the `agent-sweatshop` skill. A CI job tests it, not `npm test`.
- `setup/` holds the optional settings, worker agents and hook scripts (`setup/claude/scripts/`, never under a `hooks/`
  directory).
- `instructions/` holds a working agreement for users to adopt and example files. None is an instruction for work on this
  repository. They are named `*-agents.md` so no harness loads one by accident, and the validator enforces that.
- `lint/` is a submodule of NecturaLabs/lint-standards. Change a bundle there, then bump the submodule here.

`AGENTS.md` is the only policy source here: a repository `CLAUDE.md` or `GEMINI.md` fails validation.

## Skill authoring

[docs/skill-design.md](docs/skill-design.md) has the reasoning. The rules:

- Frontmatter carries only the six Agent Skills spec keys: `name`, `description`, `license`, `compatibility`, `metadata`,
  `allowed-tools`.
- `name` is 1–64 lowercase alphanumeric-and-hyphen characters, equals the directory name, and never reuses a harness-native
  capability's name (`scripts/native-names.tsv`).
- `description` is 1–1024 characters, valid YAML, third person, and routing logic: it must tell the skill apart from every
  neighbour and say what the skill is *not* for.
- `SKILL.md` is a router and workflow contract under 500 lines. Detail belongs in `references/`, one level deep, no chains;
  every reference is reachable from its `SKILL.md`, and one over 100 lines opens with a `## Contents` section.
- Write harness-neutral prose: name capabilities ("read the file"), not one harness's tool names. A skill tied to a platform
  says so in `compatibility`.
- "The owner" in a skill means the person the agent works for.
- Every skill carries five eval cases under `evals/`: `<skill>-explicit`, `-implicit`, `-contextual`, `-negative`,
  `-ambiguous`.

## Boundaries

- **Always**: run the suite before claiming done; keep `package.json`, `.claude-plugin/plugin.json`, `cli/sweatshop/Cargo.toml` and
  `cli/sweatshop/Cargo.lock` on the same version;
  keep the skill lists in `scripts/install.sh`, `uninstall.sh`, `doctor.sh` and `tests/install-guard.sh` equal to `skills/`.
- **Always**: keep content free of real people, private projects, hosts, accounts and machine paths. Invent example names.
- **Ask first**: adding or removing a skill; changing what `tests/run-all.sh` runs; loosening a default in `setup/`.
- **Never**: add a check needing the network, credentials or the `claude` CLI.
- **Never**: let a suite write inside the repository or depend on another suite having run. `run-all.sh` runs them side by
  side, so a suite that writes builds its own sandbox under `mktemp -d`.

## Versioning

Semver across the four version files above: **patch** for fixes and typos, **minor** for new skills or
features, **major** for removed skills or a restructured layout. Every change adds its line to `CHANGELOG.md`. Commits follow
Conventional Commits.
