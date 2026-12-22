# Contributing

Contributions are welcome, from people and from people working with agents. Report security problems privately, as
[SECURITY.md](SECURITY.md) says. Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Before you start

- A fix, a clearer sentence or a missing test: open a pull request.
- A new skill, a removed one or a changed default: open an issue first. Every skill's description is loaded in every session of
  every user, so a new one has to earn that cost, and often fits better as a mode of an existing skill.

These won't be merged: third-party skills or code copied in (add a pinned marketplace entry instead), checks that need the
network or credentials, and anything naming a real person, private project or machine.

## Making a change

1. Fork, clone with `--recurse-submodules`, and branch from `main`.
2. Read [AGENTS.md](AGENTS.md) for the rules, and [docs/skill-design.md](docs/skill-design.md) before touching a skill.
3. Run the suite on Linux. It needs bash 4.4+, git, Python 3.11+, Node.js, `jq` and `bubblewrap`.
   ShellCheck 0.11+, clang-format and clang-tidy 23+, Biome and Ruff are used where installed; older versions fail:

   ```bash
   npm test
   ```

   A change to `plugins/sysres` or `plugins/session-control` also needs `claude plugin test` in that folder: it needs the `claude` CLI, so neither the suite
   nor CI runs it.

4. Turn on the hook that stops a push carrying private data: `git config core.hooksPath .githooks`
5. Commit with [Conventional Commits](https://www.conventionalcommits.org/), add a line to `CHANGELOG.md`, and open the pull
   request. Say what you ran and what you did not.

If an agent wrote part of the change, say so with an `Assisted-by: <tool> (<model>)` trailer. You are responsible for what you
submit: read it before you send it.

A pull request from a fork runs CI with a read-only token and no secrets, once a maintainer has approved the run. A first
reply can take a week.

## Licence of contributions

Unless you explicitly state otherwise, any contribution you intentionally submit for inclusion is licensed under
[Apache-2.0](LICENSE), as section 5 of that licence describes, without any additional terms.
