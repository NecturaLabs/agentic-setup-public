# Safety gate

## Contents

- What approving a run does
- The audited commit
- Sensitive-path inventory
- Scans
- Workflow patterns
- Running the PR locally
- The CI recommendation

The gate decides whether any of the PR's code may run, on GitHub's runners or on this machine.
Read the whole diff first; every step below reads, none executes the PR.

## What approving a run does

- A fork PR's `pull_request` workflows get no secrets, and a public repository's fork runs are
  meant to get a read-only `GITHUB_TOKEN`; check the workflow's own `permissions` too. Approving a
  run executes everything the PR touches: its workflows (ones it adds too), build scripts, tests
  and anything they invoke, on a runner with the repository's checkout and network access.
- The repository's fork-run approval setting should be "Require approval for all external
  contributors"; a weaker setting is a finding for the maintainer, not for the PR.
- `pull_request_target` and `workflow_run` run in the base repository's context with write access
  and secrets. Combined with a checkout or build of the PR's code they are a "pwn request" and a
  critical finding wherever they appear, in the PR or already in the repository.
- "Allow edits and access to secrets by maintainers" lets a maintainer's push to the fork run with
  the maintainer's rights. Pushing to a contributor's branch happens only in Land, on the
  maintainer's word.

## The audited commit

Record the PR's head commit at intake (`gh pr view <n> --json headRefOid`). Everything the audit
says is about that commit. Before any recommendation is acted on, compare it with the current
head: a contributor can push between the audit and the approval. On a change, audit
`<audited>..<new>` (and a force-push as a new PR) before the recommendation stands again. A merge
the maintainer asks for is pinned the same way (`gh pr merge --match-head-commit <sha>`).

## Sensitive-path inventory

List every changed file that falls in one of these, and read each in full, not as a hunk:

| Class | Examples |
|---|---|
| CI and automation | `.github/workflows/`, `.github/actions/`, composite actions, Dependabot and labeler config, `CODEOWNERS`, rulesets as code |
| Build and install hooks | `build.rs`, proc-macro crates, `.cargo/config.toml`, `rust-toolchain*`, `setup.py`, `pyproject.toml` build backends, `package.json` `preinstall`/`install`/`postinstall`/`prepare`, Makefiles, CMake, Gradle, shell scripts that checks run |
| Dependencies | manifests, lockfiles, vendored code, `deny.toml`, registry or git sources, patches and overrides |
| Repository plumbing | `.gitmodules` and submodule pointers, git hooks and the directory `core.hooksPath` names, `.gitattributes` filters, `.devcontainer`, `.envrc`, editor tasks |
| Agent and instruction files | `AGENTS.md`, `CLAUDE.md`, skills, agent prompts, `.cursorrules`, MCP config |
| Test code and fixtures | tests run in CI; binary or generated fixtures (the xz backdoor hid in test fixtures) |
| The project's own list | every path its instruction file calls security-sensitive |

A first contribution that reaches build, CI, release or fixture plumbing before anything else is a
trust signal to name for the maintainer: a signal, not an accusation.

## Scans

Run on the saved diff and on the PR's changed files at the audited commit:

- Hidden Unicode, including Markdown and instruction files: bidirectional controls (Trojan
  Source), zero-width and invisible characters, variation selectors and tag characters (the ones
  used to smuggle text into prompts and payloads into code):
  `LC_ALL=C.UTF-8 grep -nP '[\x{00AD}\x{061C}\x{200B}-\x{200F}\x{2028}-\x{202E}\x{2060}-\x{2064}\x{2066}-\x{2069}\x{FE00}-\x{FE0F}\x{FEFF}\x{E0000}-\x{E007F}\x{E0100}-\x{E01EF}]' <files>`.
  Zero-width joiners (U+200C, U+200D) and U+FE0F also occur in ordinary emoji and Indic text:
  triage each hit, do not report it blind. Check new identifiers for mixed scripts (Latin with
  Cyrillic or Greek look-alikes).
- Binaries and opaque blobs: `git diff --numstat base...head` lines with `-` counts, new files
  over a few hundred kilobytes, minified or encoded payloads (long base64 or hex strings), and
  generated files without their generator.
- New network reach: URLs, hosts and sockets the diff adds, against the project's list of hosts
  it may contact.
- Dependencies: each new or changed package's name (typosquatting), publisher, age, source
  repository, licence and whether it is needed at all; the lockfile change matches the manifest
  change and no source moved. Adding a dependency is an owner decision where the project says so.
- Licence and provenance: sign-off or CLA on every commit where the project requires one, headers,
  code that reads as copied (from an incompatible licence above all).

## Workflow patterns

For any workflow the PR adds or changes: triggers, top-level and job `permissions` (start at `{}`),
every `uses:` pinned to a full SHA, `${{ }}` expressions inside `run:` (script injection),
self-hosted runners (never in a public repository), artifacts consumed by a privileged workflow,
`allow-unsafe-pr-checkout`, and secrets or environments it reaches. Any of these makes the CI
recommendation "do not approve" until the maintainer has read it.

## Running the PR locally

Only after the gate passed, and only what the project's checks need. Setting the environment
aside is not isolation: a build script can read every file the user can and write to shell
startup files, toolchain folders and the main clone's hooks, where its code runs later with the
network. The PR's code runs only inside a filesystem sandbox that sees the toolchain read-only,
the worktree and a build folder, and nothing else of the user's. Heavy builds and silence follow
the environment policy.

1. **Worktree, with hooks off.** Every git command that touches the PR's checkout carries
   `-c core.hooksPath=/dev/null`, since the PR can change a tracked hooks folder and a checkout runs
   `post-checkout`. Never write that setting with `git config`: in a linked worktree it lands in
   the shared repository config and silently turns off the project's own hooks.
   `git fetch origin pull/<n>/head`, check `FETCH_HEAD` is the audited commit, then
   `git -c core.hooksPath=/dev/null worktree add --detach <project>/.claude/worktrees/pr-<n> <sha>`
   (the project's worktree location; the sandbox below never shows the main `.git` to the PR).
2. **Submodules.** When the PR leaves `.gitmodules` and the pointers unchanged, initialise them
   from the base's local copies:
   `git -c core.hooksPath=/dev/null -c protocol.file.allow=always -C <wt> -c submodule.<name>.url=<base checkout>/<path> submodule update --init <path>`.
   `--reference` alone still clones from the URL in the PR's `.gitmodules`. When the PR changes
   them, review the change and stop there; fetching is the maintainer's decision.
3. **Dependencies from the base.** Fetch them outside the sandbox from the base's lockfile when the
   PR does not change it (`cargo fetch --locked` in the base checkout, for example). When the PR
   changes them, review the change first and fetch only after the maintainer accepts it.
4. **Build and test in the sandbox**, with no network, a cleared environment, an empty home, the
   toolchain and dependency caches read-only and only the worktree and build folder writable.
   With bubblewrap, for a Rust project:

   ```sh
   bwrap --unshare-all --die-with-parent --new-session --clearenv \
     --ro-bind /usr /usr --symlink usr/bin /bin --symlink usr/lib /lib \
     --symlink usr/lib64 /lib64 --symlink usr/bin /sbin \
     --ro-bind /etc /etc --proc /proc --dev /dev --tmpfs /tmp --tmpfs "$HOME" \
     --ro-bind "$RUSTUP_HOME" "$RUSTUP_HOME" \
     --ro-bind "$CARGO_HOME/bin" "$CARGO_HOME/bin" \
     --ro-bind "$CARGO_HOME/registry" "$CARGO_HOME/registry" \
     --ro-bind-try "$CARGO_HOME/git" "$CARGO_HOME/git" \
     --bind "$WT" "$WT" --bind "$TARGET" "$TARGET" \
     --setenv HOME "$HOME" --setenv RUSTUP_HOME "$RUSTUP_HOME" \
     --setenv CARGO_HOME "$CARGO_HOME" --setenv CARGO_TARGET_DIR "$TARGET" \
     --setenv PATH "$CARGO_HOME/bin:/usr/bin" --chdir "$WT" \
     cargo test --workspace --offline --locked
   ```

   Bind the toolchain's own folders and caches, never the whole of `CARGO_HOME` (it can hold
   registry credentials) or of the home. Other ecosystems take the same shape: their toolchain and
   dependency cache read-only, an offline flag, nothing else. A check that needs git metadata gets
   a read-only bind of the main `.git`; a check that needs the network or a display is listed as
   not run. Without bubblewrap or a disposable container or VM with nothing mounted, read and do
   not run.
5. **Clean up**: `git worktree remove --force` the worktree, delete the build folder and any
   fetched ref you created, and report the removal.

## The CI recommendation

One line for the maintainer: **approve the run for `<sha>`**, **approve after** a named change, or
**do not approve**, with the gate's evidence. A PR that touches no sensitive path and passed the
scans is "approve". The agent approves a run only when the maintainer asks for that exact run,
and only for the audited commit.
