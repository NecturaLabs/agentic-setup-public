# Environment and scope

For any agent that runs commands or writes files. Add your own machine's facts here: its shell, package manager, scratch
location and backup location.

- Temporary files, checklists, generated outputs and logs go in the session's scratchpad or `$TMPDIR`, never the project.
- Use per-project environments for language packages, never `sudo pip` or `npm -g`.
- Agent tooling installs first from the harness's official marketplace, then the vendor's, then `necturalabs`; never
  hand-placed. Never edit an installed tool in place; override it in user settings. Enabling is not installing: install,
  then confirm it in the harness's own list.
- Heavy jobs (a build, a test run or a render that fills memory, cores or the GPU) can run under
  `~/.agents/bin/heavy-job.sh -- <command>` where it is installed: it caps a job's memory and makes a second one wait until there is room.
- Back up a personal configuration file before editing it, outside the folder it lives in: a stray file in a `hooks/*.d`
  directory runs as a hook.
- **Everything an agent runs is silent.** Start programs that could play sound with their audio cut for that process only,
  never by muting the system.
- The working directory persists between commands. Prefer absolute paths and `git -C <path>`, and confirm where you are
  before anything that writes.
- Verification commands come from the repo's scripts, docs and CI; if none exist, infer the minimal one and say so. Check a
  detail that may have changed since your training (a model, API, tool version or limit) at its current source.

## Scope

- Commands that fan out are writes too: formatters, codegen, `--fix` linters, test runs that write snapshots or fixtures.
  Check what one touches before running it in a tree you do not own.
- Never hand-edit generated output: change its source and regenerate with the repository's own command. Change vendored code
  only through the repository's vendor or patch workflow. Inspect any unexpected large or binary change before keeping it.
