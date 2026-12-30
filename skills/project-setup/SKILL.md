---
name: project-setup
description: Sets up a new project, or brings an existing one up to standard, for agent work — picks the project's type and stack, enables only the tools it needs at project scope, and scaffolds git, instructions, docs, CI and the backlog, with every choice put to the user through the harness's selection UI. Runs when a new project is created, or an empty or barely started one is opened without an instruction file or project settings, and whenever the user invokes it by name (/project-setup). Also use when the user says "init", "set up", "bootstrap" or "scaffold" a project. Not for writing or auditing an AGENTS.md alone (agent-instructions), not for the harness's own /init that only drafts an instruction file, not for a game-engine project's own wizard such as Unity's new-project skill, and not for installing a tool outside any project.
---

# Project init

Owns the first hour of a project: decide what it is, switch on exactly the tools it needs, lay down
the minimum scaffolding, and leave a short record. Choices belong to the user; the work around them
does not wait on questions that have a sensible default.

## When it runs

- **A new project is created.** Start it as soon as a project directory is made in the
  session (`mkdir`, `git init`, `cargo new`, `npm create` and the like), before other
  work in it, unless the user's request is something else; then offer it once.
- **A session opens in an empty or barely started project.** The `project-setup-check.py` hook says so
  at session start; follow it the same way. An existing project, or someone else's clone, is set up only when the user asks.
- **Invoked by name.** The user types `/project-setup` (`/necturalabs:project-setup`): run it at
  once, on a new or an existing project.

## Process

1. **Survey, then ask nothing you can read.** Check the directory: git state and default branch,
   manifests and lockfiles (`package.json`, `Cargo.toml`, `*.csproj`, `pyproject.toml`, `go.mod`,
   `*.uproject`, `ProjectSettings/`), existing instruction files, CI, `.claude/` or `.codex/`
   settings, and what the user's global setup already enables. A non-empty project is adopted, not
   overwritten: list what exists and only add what is missing.
2. **Classify.** One type from the catalog in `references/catalog.md` (web app or site, backend or
   API, CLI or library, game or interactive 3D, data or ML, desktop or mobile, infrastructure,
   docs or content), plus its languages. State the reading; ask only when two readings would change
   the tool set. **For a game or interactive 3D world, load `game-development` now**, before asking
   anything else: it surveys engines and asset services, interviews the user, has the brief and the look
   approved, and chooses engine, techniques, tools and agents. Come back to step 3 with its answers and
   ask only what they leave open.
3. **Put the choices to the user in groups**, using the harness's selection UI: the multi-select
   question tool where there is one (one question per group, at most four options each, at most
   four questions per round, the recommended options marked and pre-selected in the wording),
   else a numbered list with `[x]` and `[ ]` that the user edits. Groups, in order:
   - **Tools for this project** — plugins, skills, MCP servers and language servers the catalog maps
     to the type and stack, each with what it is for; recommended ones first.
   - **Scaffolding** — first the project's own skills and agents, written here and not installed: a
     skill for each procedure this project will repeat, proposed by name (a store's `add-product-type`,
     a CLI's `cut-release`), and a reviewer agent for its main kind of change. Then instruction file,
     docs layout with `docs/playbook/` and its practices audit, test setup, CI, the pull request evidence
     gate where pull requests are used, issue backlog, release model, and the strictest lint, type-check
     and format setup the stack supports: the lint bundle where
     one exists (Rust, Unreal or Unity; see "Lint bundles"), offered file by file, otherwise the
     strictest presets the tools' current docs offer (for example TypeScript `strict` with
     typescript-eslint's strict type-checked rules, Ruff's `ALL`, Clippy's `pedantic`), as errors.
   - **Repository basics** — kept unless the user drops one (see "Repository basics"). Show them as this one line, whole
     and not spread over other groups; only the licence and the repository's visibility are asked:

     `[x] Repository basics: README, .gitignore, .gitattributes, SECURITY.md, .editorconfig where the formatter leaves gaps; on GitHub: description, topics, homepage, labels, Dependabot`
   - **Policy** — branch model, commit and push rules, review level, anything the project must
     never do.
   A choice with an obvious default is stated and taken, not asked.
4. **Enable at project scope, only what was kept.** Prefer the harness's project-level switch
   (Claude Code: `claude plugin install <id> --scope project`, or `enabledPlugins` in the project's
   `.claude/settings.json`) over user scope, so the tools load for this project alone. Install from
   a marketplace, official first, as the user's instructions say. Show each exact command before
   running it. A command that needs elevated privileges or a system package manager is shown for the
   user to run, never run.
5. **Scaffold the kept items**, each with the skill that owns it; lint bundles go in with
   the installer under "Lint bundles": the instruction file with
   `agent-instructions`, decisions and architecture with `project-docs`, tests with `testing`, the
   backlog with `backlog-maintenance`. Initialise git on `main` when there is none, add a `.gitignore`
   suited to the stack that also ignores `.claude/worktrees/`, and make the first commit only if
   the user chose to. Offer `docs/playbook/practices-audit.md`, a dated audit of the project
   against its own sources. Make it for this project: one row in a
   `| Area | Held to | Last audit |` table for each area of its stack and work, citing the official
   or top reputable sources that area is held to (the vendor's docs for the pinned version first),
   each dated `never`. A short paragraph above the table says how an area is audited here. The
   SessionStart hook `practices-audit-check.py` reports the `never` rows, so the first audit runs
   next. Also lay down `docs/playbook/` for build, test, launch, review and hand-off traps, and
   CI checks on pull requests. Where the repository uses pull requests, offer the PR evidence gate
   ([references/pr-evidence.yml](references/pr-evidence.yml),
   [references/pr-evidence.sh](references/pr-evidence.sh) and its test
   [references/pr-evidence-test.sh](references/pr-evidence-test.sh)): it enforces the convention below
   (title form, the five sections, evidence written into the body). Where CI installs tools, follow
   [references/ci-tool-install.sh](references/ci-tool-install.sh): a pin per tool, sha256-verified
   cached downloads and `pip --require-hashes`. Where the project is hosted on GitHub, copy
   [references/pull_request_template.md](references/pull_request_template.md) to
   `.github/pull_request_template.md` and fit its Verification lines to the project's own build,
   test and lint commands.
   Add project-specific skills for the procedures the project repeats
   and specialist agents for its recurring roles (at least a reviewer for its main kind of change),
   each written to the current guidance for its area; none for a one-off.
   [references/harnesses.md](references/harnesses.md) holds the install-source order and harness
   topology.
   Lay down the repository basics the user kept, as that section says.
6. **Verify.** Run the project's own build or test command once if one exists, and list the plugins
   the harness reports enabled for the project. Do not claim a tool is on from the settings file
   alone.
7. **Hand off.** Report what was enabled and why, what was scaffolded, what was skipped, and the
   commands the user must run. Record the choices in the project's docs so the next session starts
   from them.

## Rules

- Install and enable only what the user kept; nothing "just in case". A tool the project does not
  use costs context in every session.
- Never overwrite an existing file; add beside it or propose a diff.
- Credentials, API keys and tokens are never written into the repository or the settings files.
- Every question names what each option does and which is recommended; a bare "which do you want?"
  is a defect.
- The project standard (specialized skills, specialized agents, the
  strictest linting and the instruction file, all to current best practice) is recommended and
  pre-selected for every project, never left out silently.
- Re-running the skill on a set-up project reports the gaps against that standard, the repository
  basics included (a README that no longer says how to run the project, a GitHub description that
  doesn't match it, an ecosystem Dependabot doesn't watch, missing labels), and changes nothing
  unasked.
- When the user declines, offer "don't ask again" in the same selection and, if they take it,
  create an empty `.claude/project-setup.skip` so the session-start hook stays silent.

## Repository basics

Every repository gets these, kept true as the project changes:

- **README.md**: what the project is in a sentence or two, how to install, run and test it (the
  exact commands), where its docs live, and its licence. Short; the instruction file and docs hold
  the rest.
- **.gitignore** for the stack (the toolchain's official template first) plus `.claude/worktrees/`,
  scratch and local-environment files; never ignore a lockfile.
- **.gitattributes**: `* text=auto eol=lf` (with `eol=crlf` only for files Windows tools need, such
  as `*.bat`, `*.cmd`, `*.ps1` when the project ships them), binaries marked `binary`, generated
  files `linguist-generated`, and Git LFS for large binary assets (art, audio, video, engine assets)
  in games and other asset-heavy projects, with `git lfs install` run.
- **GitHub description, topics and homepage**: one line matching the README's first sentence, the
  stack and kind of project as topics, the live address as homepage, set with
  `gh repo edit --description … --add-topic … --homepage …`.
- **Labels**: the catalogue `backlog-maintenance` files with (its issue standards:
  type, `area:*` for the project's parts, `priority:*`, `size:*`, and `needs-triage`,
  `needs-verification`, `security`), created with `gh label create --force` and kept identical to
  `.github/labels.json`; a GitHub default the catalogue doesn't use is removed only when no issue
  carries it.
- **Dependabot**: `.github/dependabot.yml` with an entry for every package ecosystem in the
  repository and for `github-actions`, weekly, minor and patch updates grouped per ecosystem, and
  security updates switched on (`gh api -X PUT repos/<owner>/<repo>/automated-security-fixes`).
- **SECURITY.md**: how to report a vulnerability privately (GitHub's private vulnerability
  reporting, switched on), and what's supported.
- **Licence**: asked. A public repository gets the licence the user picks as `LICENSE`; for a
  private one, ask whether it needs a licence or a notice in the README at all.
- **.editorconfig** only where the formatter doesn't already set indentation, line endings and the
  final newline for every file type in the repository.

## Lint bundles

The shared lint configs, packaged project-neutral in the `lint/` folder at the root of the
`necturalabs` plugin (two folders above this skill): `common` (always), `rust`, `typescript`, `eslint`, `python`, `unreal`, `unity`.
Some installs leave that folder empty, because it is a Git submodule: Codex's plugin install does. Then fetch the same
commit into a scratch folder and run `lint.py` from there:

    git clone https://github.com/NecturaLabs/lint-standards <scratch>/lint
    git -C <scratch>/lint checkout 47974e95459bac35b69cbe8c9fff941583328842

Install the ones the project's stack needs with

    lint/lint.py install <bundle>... --target <project dir> --name "<Project Name>" [--package <dir>]... [--dry-run]

`common` is added automatically. Managed files (the shared configs and the `.lint/check.sh` runner)
are lint-standards' and the project never edits them; `lint.py sync` keeps them current and `lint.py
check` fails when they differ. Seeds (clippy and deny settings, per-package Biome, tsconfig and ESLint
files, check scripts) are the project's own. `--package` names where a JavaScript or TypeScript
package lives (a monorepo's `web`, `apps/api`). `lint/install.sh <bundle>` is the same command, kept
for old habits; `lint.py list <bundle>` shows each file and its kind.
Offer the bundles for the project's stack as a multi-select, run the installer for the kept ones, read `lint/README.md`
and the bundle's README for what to adapt (crate or assembly names, paths, scopes, allows), make the
project's own check script call `.lint/check.sh` first, add `.lint-backup/` to `.gitignore`, and run
`.lint/check.sh` once. Offer the two opt-in CI checks of `common` too (`lint/common/README.md`, "CI
hygiene"): `.lint/test-registry` fails an unlisted script test, and `.lint/ci-self-hosted` fails a workflow
job that can reach a hosted runner. Offer the second only to a private repository that must stay on its own runners; a public
one belongs on hosted runners. Commit the result in the project's own session.
