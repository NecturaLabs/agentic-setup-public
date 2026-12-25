# Installation

Pick the smallest profile that gives you what you want. Each adds to the one before it.

| Profile | You get | Changes how sessions behave? |
|---|---|---|
| **Skills** | the skills, loaded when a task matches | no |
| **Standard** | skills, plus hooks that only read and report: context and usage meters, stale-memory, duplicate-skill and new-project notices, a checklist reminder after a compaction | it adds notices to the model's context |
| **Advanced** | standard, plus worker agents, cross-harness sync, daily tool updates, weekly research digests, and a tool that lets the agent compact or switch its own session | yes: read this page first |

The working agreement in `instructions/` is separate from all three, and changes behavior the most.

## Requirements

| Part | Needs |
|---|---|
| Skills | any harness that reads Agent Skills; tested with Claude Code and Codex CLI |
| Scripts and hooks | Linux, bash 4.4+, git, Python 3.11+, `jq` |
| `Explore` agent | `bubblewrap`, Landlock (Linux 5.13+) and unprivileged user namespaces, which Ubuntu 24.04 and later restrict through AppArmor; without them it refuses every command and says why. Where only nested namespaces are refused, a command is refused if a listed socket or pipe vanishes before it starts. On Ubuntu 26.04, `timeout` does not work inside it |
| web review agents, `app-ui-design` | better with [`agent-browser`](https://github.com/vercel-labs/agent-browser), [`impeccable`](https://github.com/pbakaus/impeccable) and the marketplace's `web-design-guidelines` and `modern-web-guidance`; each says what it does without them |
| `sysres` | Linux, Claude Code 2.1.287+; GPU figures need amdgpu, CI state needs `gh` |
| `hyprland-windows`, `open-project-terminal` | Hyprland; the second also kitty |
| `agent-sweatshop` | [the sweatshop](#agents-sweatshop): Rust 1.88+ to build it, a browser with WebGPU or WebGL 2 |
| `self-control` | [session control](#session-control) for Claude Code 2.1.354+, Codex 0.179.0 or OpenCode 2.6.6, in any terminal; without it, it tells you what to type |
| `setup/bin/heavy-job.sh` | Linux with a systemd user session; it caps a job's memory in proportion to the machine (4 GB on a 16 GB one, 12 GB on 64), which `--cap 10G` raises for a big build, and a waiting job gives up after an hour (`JOB_WAIT_MAX_S`) |

macOS and Windows are untested. The skills are plain Markdown and should load there; the scripts are written for Linux.

## Skills

```
/plugin marketplace add NecturaLabs/agentic-setup-public
/plugin install necturalabs@necturalabs
```

Codex: `codex plugin marketplace add NecturaLabs/agentic-setup-public`, then `codex plugin add necturalabs@necturalabs`.

Update with `claude plugin marketplace update necturalabs`, then `claude plugin update necturalabs@necturalabs`, and restart
the session. Third-party entries in the marketplace are pinned to a commit and move only when this repository moves the pin.
Remove with `claude plugin uninstall necturalabs@necturalabs`.

## Standard

From a clone, copy the hooks and merge the settings. Read what you merge: nothing here edits your settings for you.

```bash
git clone --recurse-submodules https://github.com/NecturaLabs/agentic-setup-public.git
cd agentic-setup-public
mkdir -p ~/.claude/hooks
cp setup/claude/scripts/{memory-check,skill-dupes-check,project-setup-check,compact-resume,context-meter,usage-meter}.py ~/.claude/hooks/
```

Then merge [`setup/claude/settings.json`](../setup/claude/settings.json) into `~/.claude/settings.json`, keeping your own
keys and any hooks already there. It sets no permission mode, so yours stays in force. To undo it, remove those `hooks`
entries, the `necturalabs` plugin and marketplace entries, and the six files.

## Advanced

```bash
mkdir -p ~/.claude/hooks ~/.claude/agents ~/.agents/bin
cp -n setup/claude/scripts/*.* ~/.claude/hooks/
cp -n setup/claude/agents/*.md ~/.claude/agents/
cp -n setup/bin/* ~/.agents/bin/
```

`-n` keeps a file of yours that has the same name, so compare any it skipped. To update these files later, copy them without `-n`.

Merge [`setup/claude/settings.advanced.json`](../setup/claude/settings.advanced.json) instead of the standard file. Know what
these hooks do before you turn them on, and delete the entries you don't want:

| Hook | Does | Writes or contacts |
|---|---|---|
| `agent-model-guard.py` | names each subagent after its model and effort, and corrects a contradicting `model` | the spawn request |
| `agents-skills-sync.py` | links enabled plugins' skills into `~/.agents/skills` and a project's `.agents/skills` | links it made itself, in a project's `.opencode/plugins` too when a plugin the project enables ships an OpenCode file, which OpenCode then runs as code, and one marked block in its `.git/info/exclude` |
| `codex-agents-sync.py` | where Codex is installed, generates Codex agents from yours, on Codex's own default model unless `CODEX_AGENTS_MODEL` names one (export it in your shell profile, so that syncs started by other harnesses see it too); where Antigravity is, the same for it with `AGY_AGENTS_MODEL`, without the workers that differ only in model and effort, since its agents have no effort setting | the files it generated in `~/.codex/agents/` and `~/.gemini/config/agents/`; it reports one of yours with the same name and leaves it |
| `hermes-soul-sync.py` | keeps Hermes' copy of the working agreement | `~/.hermes/SOUL.md` |
| `agent-tools-update-check.py` | once a day, updates every marketplace, every user plugin and the `tools.sh` servers you installed | the network; **it installs new third-party code unattended** |
| `setup-research.py` | once a week, downloads public changelogs into a digest and, once you agree to a pass, has the agent propose changes to your setup from it | the network; the digest is text from other people |
| `practices-audit-check.py` | in a project that keeps `docs/playbook/practices-audit.md`, names areas not audited for 7 days | nothing |
| `modern-web-cli-redirect.py` | where the `modern-web-guidance` CLI is installed, runs it in place of a fresh download | the command |

The file also turns on the `sysres` plugin, a status band above the prompt. It reads CPU, memory and GPU use every two seconds and,
in a repository with a GitHub remote, runs `gh run list` every minute and downloads the latest CI run's logs to count tests. Delete
`sysres@necturalabs` from `enabledPlugins` if you don't want that.

It turns on the `session-control` plugin too, and allows its one tool under `permissions.allow`, so that the agent can compact or switch
its session without asking you. [Session control](#session-control) says what that means. Delete `session-control@necturalabs` from
`enabledPlugins`, and the `mcp__session-control__after_turn` rule, if you don't want it.

`CLAUDE_CODE_SUBAGENT_MODEL` in that file runs any subagent whose type names no model on Sonnet.

`agents-skills-sync.py` already shares the skills with Codex. Don't also install the Codex plugin, or Codex loads each one twice.

`Explore.md` replaces Claude Code's built-in search agent of that name. Its guard approves each of its commands without asking
and runs them in a sandbox with no network and a read-only disk. The sandbox can still read your home folder, so what it finds
there can enter the conversation. Leave the file out to keep the built-in.

Codex and OpenCode settings are in `setup/codex/config.toml` and `setup/opencode/`; merge what you want. The Codex file keeps
approvals and the workspace sandbox on. The OpenCode file hides claude.ai skills that don't work there.

For OpenCode, copy `setup/opencode/plugins/agents-sync.js` to `~/.config/opencode/plugins/`: it runs the same skill sync when
OpenCode opens a folder.

[Session control](#session-control) for Codex and OpenCode is a file each, in the same two folders. It lets the agent compact or switch its
session without asking you, so copy it only if you want that.

For Antigravity, merge [`setup/antigravity/hooks.json`](../setup/antigravity/hooks.json) into `~/.gemini/config/hooks.json`. This
keeps the hooks you have there, and it can be repeated:

```bash
mkdir -p ~/.gemini/config
touch ~/.gemini/config/hooks.json
jq -s add ~/.gemini/config/hooks.json setup/antigravity/hooks.json > ~/.gemini/config/hooks.json.new &&
  mv ~/.gemini/config/hooks.json.new ~/.gemini/config/hooks.json
```

It starts the same sync in the background when a session begins, so what it links shows from the session's second message.
Antigravity ignores the links in a project's `.agents/skills`, because they lead out of the project: the skills of a plugin
that only a project enables reach the other harnesses, not this one.

To undo Advanced:

1. In `~/.claude/settings.json`, remove the `hooks` entries and environment variables you merged, the
   `mcp__session-control__after_turn` permission, and `session-control@necturalabs`, `sysres@necturalabs` and `necturalabs@necturalabs` with their marketplace entry if you are dropping those too. Do this first, or the next session syncs
   again.
2. Delete the files you copied into `~/.claude/hooks`, `~/.claude/agents` and `~/.agents/bin`, OpenCode's
   `plugins/agents-sync.js` and `plugins/session-control.js`, `~/.codex/session-control.py` with its `[mcp_servers.session-control]` table, and the `agents-sync` entry in `~/.gemini/config/hooks.json`.
3. Delete what the hooks made:
   - the links in `~/.agents/skills` that point into `~/.claude/plugins`, and `~/.agents/skills/.agents-skills-sync.json`;
   - in each project you opened, the same kind of links in `.agents/skills` and `.opencode/plugins`, and the marked block in
     `.git/info/exclude`;
   - the generated agents in `~/.codex/agents` and `~/.gemini/config/agents` (each carries the hook's marker);
   - `~/.hermes/SOUL.md`, if you use Hermes and want your own back, with the sync's files beside it;
   - `~/.local/state/agentic-setup-public` and `~/.cache/explore-readonly-guard`.

Servers that `tools.sh` built stay until you delete them.

### Session control

It exists for Claude Code, [Codex](#codex) and [OpenCode](#opencode). We found no way to compact or switch an Antigravity session from
outside, so there is none for that.

#### Claude Code

The `session-control` plugin is a [mod](https://code.claude.com/docs/en/plugins/mods/overview): code that runs inside Claude Code with
your permissions. It works without the rest of the advanced profile: `/plugin install session-control@necturalabs`, then
`/reload-plugins`.

It gives the main conversation one tool, `mcp__session-control__after_turn`. With it the agent can compact, rename the session, switch
its model or effort, reload plugins, and send itself a message to carry on. The steps run when its turn has ended, and the
message that follows lists what was done. Subagents cannot use it, and it refuses in `claude -p` and in programs that run Claude Code
without its own interface, except T3 Code.

In T3 Code a plugin may not reload the plugins, but a message to the thread does: type `/reload-plugins`, or let the agent send it to its own
thread with T3 Code's `t3_thread_send`, as the tool tells it. The other steps work as everywhere.
A rename there changes Claude Code's name of the session; the agent changes the thread's title with T3 Code's own `t3_thread_update`.
T3 Code's model picker keeps showing the thread's own model while a switch holds, and no line says that one does. Choose another model or
effort in it and the switch ends, at the latest with your next message.

- **It works by itself.** Installing the plugin means that the agent may compact and switch its session without you. The advanced settings
  allow the tool. If you install the plugin alone, Claude Code asks you the first time, as for any tool; choose "don't ask again", or
  add `"mcp__session-control__after_turn"` to `permissions.allow`.
- **A switch changes this session's requests, nothing else.** The plugin puts the model and effort into each request of the main
  conversation. It writes no file and changes no setting, so new sessions start with your defaults. Before a switch of the model it sends
  that model one small request, to see that it exists, is allowed and answers.
- **Nobody is asked about the cost.** When you type `/model` or `/effort` in a conversation that has begun, Claude Code can ask first,
  because the next request then reads the whole conversation again without the prompt cache. That is slower and uses more of your
  allowance. A switch by the agent raises no such question. The tool tells the agent about the cost, and the agent can compact
  first. It also reloads plugins with `--force`, which skips the same warning there.
- **You can see it.** While a switch holds, a line under the prompt says so, for example `session-control: model claude-haiku-5-5, effort
  high for this session, asked for by the agent`. Your effort limits still apply, so the effort in use can be lower. `/model`,
  `/effort`, the status line and `$CLAUDE_EFFORT` keep showing the session's own model and effort. The `sysres` band shows the session's
  own model, with the switched effort.
- **Your input wins.** A message or command from you, or Esc, cancels the steps that have not run. While a permission prompt or a dialog
  is open, no step runs, and the plugin never answers one. After ten minutes it gives up the steps that are left and tells the agent.
- **Your own choice ends the switch.** Choose a model with `/model` or in `/config` and the agent's model is gone; choose an effort with
  `/effort` or in the list of `/model` and its effort is. An effort that you set inside `/config` is the exception: Claude Code does not
  report it, so use `/effort`. A fallback model that Claude Code picks, and a model that a skill names, are left alone too.
- **The session always answers.** If the switched model gives no answer, because it is unavailable or the conversation has become too long
  for it, the session's own model answers the same request, the switch ends and the agent is told. Claude Code does not tell a plugin
  how much another model can read, so the plugin finds out this way and cannot refuse beforehand.
- **It ends with the conversation.** A switch survives compaction and a reload of the plugins. `/clear`, `/resume`, `/branch` and the end
  of Claude Code end it. When you resume a session, Claude Code itself continues on the model that answered last, so that can be
  the switched one; `/model` then shows it. The effort is your own again.
- **What stays on the session's own model:** subagents that inherit the model, compaction, and the point at which Claude Code compacts by
  itself, which it works out for the session's own model.
- **A model can wait for your yes.** List its family in `SELF_SWITCH_NEEDS_APPROVAL`, for example `fable`, in the `env` block of
  `settings.json`; separate several with commas. The agent then has to ask you, and to state that you agreed. The plugin cannot check that
  you did, so for a firm limit use Claude Code's own settings: `availableModels`, `maxEffortLevel` and `CLAUDE_CODE_EFFORT_LEVEL`
  hold for the plugin too.

To remove it: `claude plugin uninstall session-control@necturalabs`. It keeps no files of its own.

#### Codex

[`setup/codex/session-control.py`](../setup/codex/session-control.py) is a small MCP server with one tool, `after_turn`. It needs only Python
and asks the shared Codex server that runs your session to rename, compact or switch it, over that server's local socket. Codex marks this
interface as experimental; it was tested with 0.179.0.

```bash
cp setup/codex/session-control.py ~/.codex/
```

Then merge the `[mcp_servers.session-control]` table of [`setup/codex/config.toml`](../setup/codex/config.toml) and start a new session.
`default_tools_approval_mode = "approve"` lets the agent use the tool without asking you; leave that line out to be asked.

- **It needs the shared server.** Codex starts it by itself, but not for `codex exec`, the desktop app, or a `codex` with `-c`, `--profile` or
  `--no-daemon`. There the tool changes nothing and tells the agent to carry on. Arch Linux's `openai-codex` package always adds a `-c`, so
  put `check_for_update_on_startup = false` in `config.toml` and a link before it in your `PATH`:
  `sudo ln -s /usr/lib/openai-codex/bin/codex /usr/local/bin/codex`. `codex app-server daemon version` shows both versions; `codex app-server
  daemon update` brings an older server up to date.
- **Your input wins.** A message from you, or Esc, cancels what has not run. If you chose a model or effort in the meantime, it stays.
- **A switch is a real one.** The session shows the new model and effort and keeps them until someone chooses others. `config.toml` stays as it
  is, so new sessions start with your defaults. A model has to be in Codex's own list, and an effort has to be one of that model's.
- **Codex takes no instructions for its summary.** What the agent wanted to keep comes back to it in the message that follows.

#### OpenCode

```bash
mkdir -p ~/.config/opencode/plugins
cp setup/opencode/plugins/session-control.js ~/.config/opencode/plugins/
```

This plugin adds the tool `session_control_after_turn` in every session, tested with OpenCode 2.6.6. The steps run inside OpenCode as the turn
ends, and the points above hold here too, apart from the first and the last: the summary does get the agent's instructions. An effort is one of the
model's variants.

For both, `SELF_SWITCH_NEEDS_APPROVAL` works as in Claude Code: one or more words of a model's name, such as `astra`. For Codex, set it in the
`env` line of the table above. OpenCode's background service keeps the environment that it was started with, so after setting the variable there run
`opencode service restart`.

### Agents' sweatshop

A live page of your agents at work, for the `agent-sweatshop` skill. Nothing else here needs it. It takes Rust 1.88 or later:

```bash
cargo install --git https://github.com/NecturaLabs/agentic-setup-public agent-sweatshop --locked
agent-sweatshop start    # prints the address
agent-sweatshop stop
```

It is off until you, or an agent you asked, start it, and it listens on `127.0.0.1` only. The
[configuration](../skills/agent-sweatshop/references/configuration.md) can name agents, follow other computers and add a hook that asks
agents to show their tasks while it runs. To remove it: `agent-sweatshop stop`, `cargo uninstall agent-sweatshop`, and delete
`~/.config/agent-sweatshop/` if you made one.

### MCP servers

`scripts/tools.sh install <name>` builds a server listed in [`setup/tools.tsv`](../setup/tools.tsv) from its pinned upstream
commit and links it into `~/.local/bin`. `AGENTSKILLS_TOOLS_DIR` moves the clones and builds. Only the server's own source is
pinned: its dependencies come from npm or PyPI, `meshy-mcp-server` after `npm audit fix` moves the ones with advisories, and the
Python dependencies at whatever version its requirements allow that day.

## Optional development layout: link a checkout

```bash
git clone --recurse-submodules https://github.com/NecturaLabs/agentic-setup-public.git
cd agentic-setup-public
bash scripts/install.sh --dry-run
bash scripts/install.sh
bash scripts/doctor.sh
```

`install.sh` creates one symlink per skill into each harness's personal skill directory, for
whichever harnesses it finds. Editing the checkout changes what both harnesses load; there is no
copy step and nothing to keep in sync. `git pull --recurse-submodules` is the whole update procedure.

| Harness | Skill directory | Evidence |
|---|---|---|
| Claude Code | `~/.claude/skills/<name>/` | Documented; symlinked entries are followed and the skill is loaded once even when several locations point at the same target. Confirmed in a live session. |
| Codex | `~/.agents/skills/<name>/` | Verified on Codex CLI 0.155.1: `codex debug prompt-input`'s model-visible "### Skill roots" table lists `$HOME/.agents/skills` as a root, derived from `$HOME` and not relocated by a `CODEX_HOME` override; skills placed there, including as symlinks, are followed and appear under "Available skills". |

**`~/.agents/skills` is an active Codex user scan root, not merely an import/migration path.**
Verified on Codex CLI 0.155.1 with `codex debug prompt-input`: with `HOME=$SB` and no `CODEX_HOME`
override, skills in both `$SB/.codex/skills` and `$SB/.agents/skills` were both listed under
"Available skills"; with `HOME=$SB2` and `CODEX_HOME` pointed at an unrelated directory, the printed
root became `$SB2/.agents/skills` — so the root tracks `$HOME`, independent of `CODEX_HOME`. A
skill placed as a symlink inside `.agents/skills` was discovered and listed, and a repository-scoped
`<repo>/.agents/skills` is also an active root. (An empty root is simply omitted from the table.)
`$CODEX_HOME/skills` (default `~/.codex/skills`) remains a currently supported, older user root:
Codex's own bundled skills still live under `~/.codex/skills/.system/`, and its `skill-installer`
skill still documents only that path — the older convention lagging the newer public one, not
evidence the newer root is inactive. `install.sh` and `uninstall.sh` never write to
`$CODEX_HOME/skills`; `doctor.sh` inspects it so a shadowing skill name between the two roots is
visible.
Nothing is ever deleted from either root that this project did not create. Claude Code's user skill
root is unaffected by any of this — it stays `~/.claude/skills`. Verified on Claude Code 2.1.278:
`~/.agents/skills` and `.agents/skills` appear in the binary only inside its cross-agent import
scanner, alongside `~/.cursor/skills` and `.cursorrules`, so Claude Code treats that root as an
import source and never scans it for skills. The two harnesses therefore read disjoint roots and
one skill is never loaded twice.

### Safety

`install.sh` refuses to overwrite what it does not recognise. A real directory at a target path is
never replaced. A symlink pointing outside an agentic-setup-public checkout is never replaced. Both hold with
`--force`, which only ever repoints a link that already belongs to *some* agentic-setup-public checkout —
recognised by resolving the target and requiring both a `skills/` directory and a
`.claude-plugin/plugin.json` with this plugin's name and `repository`, so neither a lookalike path nor
a renamed fork that keeps the plugin's name counts.

`uninstall.sh` removes only symlinks whose name is one of this project's skills and whose target
resolves inside an agentic-setup-public checkout. It never removes a real directory, never removes a link
pointing elsewhere, and never removes the skill directories themselves. Anything it declines to
remove is printed with the reason.

Both take `--dry-run` and `--prefix <dir>`; `--prefix` overrides the home base, which is how the
scripts are tested without touching a real home directory.

## Optional: bootstrap the global working agreement

`install.sh` links skills and nothing else. Adopting a global operating policy changes how every
future session behaves, so it is a separate, explicit operation and is never implied. With `--global-agents` it installs the
agreement and links no skill:

```bash
bash scripts/install.sh --global-agents --dry-run
bash scripts/install.sh --global-agents [<file>]      # default: instructions/global-agents.md
bash scripts/install.sh --global-agents <file> --replace-global
```

The Codex, OpenCode and Antigravity rows apply only where that harness is installed; the run says which it left out.

| Path | What it becomes | Why |
|---|---|---|
| `<prefix>/.agents/AGENTS.md` | Regular file, copied from the source | The canonical policy, in neither harness's directory. A copy rather than a symlink into the checkout, so `git pull` cannot silently rewrite it. |
| `<prefix>/.claude/CLAUDE.md` | Regular file containing exactly `@~/.agents/AGENTS.md` | Claude Code's `AGENTS.md` discovery walks the working directory's ancestors, so it never reaches a user-scope file; the import is what loads it. Verified on 2.1.278: a `CLAUDE.md` import resolves both `@~/…` and absolute paths. Delete this once native user-scope loading lands. |
| `<codex home>/AGENTS.md` | Symlink to the canonical file | Codex reads `$CODEX_HOME/AGENTS.md` through its own code path. Linking rather than copying is what keeps one maintained source instead of two that drift. |
| `<opencode config>/AGENTS.md` | Symlink to the canonical file | OpenCode (2.1.4) reads `~/.config/opencode/AGENTS.md` (`$XDG_CONFIG_HOME/opencode`) and otherwise falls back to `~/.claude/CLAUDE.md`, whose import line it does not follow. |
| `<prefix>/.gemini/config/AGENTS.md` | Symlink to the canonical file | Antigravity (1.6.1) reads `AGENTS.md` and `GEMINI.md` in `~/.gemini/config` and in `~/.gemini`, all of them. A link at any of the four counts as done; another file of yours there loads too, so the run names it and leaves it. |

Antigravity cuts a rules file after 24,000 bytes and tells the model how much is missing. The agreement here is about 6,000;
if yours grows past the limit, `doctor.sh` warns, and moving detail into `policy/` modules fixes it.

**The policy lives in no harness's directory.** Claude Code, Codex, OpenCode and Antigravity are peer consumers
of one neutral file, each reached through its own adapter, so adding a harness means adding an
adapter rather than relocating the policy. Hermes is the exception: its only global slot is
`~/.hermes/SOUL.md`, a file Hermes may write, so it gets a separate copy, not a link. There is no `~/.claude/AGENTS.md` in
this layout.

**Only the Codex, OpenCode and Antigravity adapters are symlinks.** The canonical file and the Claude
adapter must both be regular files. A symlink at either is a conflict even when the bytes behind
it are exactly what would have been written, because the point of copying the canonical policy is
that nothing outside the user's own file decides what loads on every task — a link into a
checkout hands that back to the next `git pull`. `--replace-global` moves the symlink itself
aside as the backup and writes a regular file in its place.

Refusal rules, all of which hold with `--dry-run` and without it:

- **A run is all-or-nothing with respect to conflicts.** The destinations are one
  mechanism, so every one is classified before anything is written. A canonical file that exists
  and differs is a conflict; so is a `CLAUDE.md` carrying anything beyond the import, a Codex
  `AGENTS.md` that is not already the link, and a symlink at the canonical path or the Claude
  adapter. "Just the import" is exact: a regular file whose one non-blank line is
  `@~/.agents/AGENTS.md` (a `--prefix` sandbox gets the absolute form, so the adapter points inside
  the sandbox rather than at the real home). Blank lines are fine; no other content is. `CLAUDE.md`
  is Markdown and has no comment syntax, so a `# note` line is a heading the model reads, and a second
  import such as `@OTHER.md` pulls in policy the canonical file does not control — either one
  makes the file a conflict.
  If any destination conflicts and `--replace-global` is absent, all conflicts are reported,
  **nothing is written anywhere**, and the run exits non-zero. Writing the adapters while
  refusing the canonical file would point both harnesses at a policy the run had just declined
  to install.
- `--replace-global` is the only way to replace any of them, and it moves the existing entry to
  `<path>.backup-<UTC timestamp>` first. One timestamp is fixed at the start of the run, so every
  backup path the run will need is known before the first write and all of them are checked for
  collisions up front. If any is already taken, every collision is reported and **nothing is
  written anywhere** — discovering one halfway through would leave the policy half installed, with
  the canonical file replaced and the adapter not, putting the two harnesses on different rules.
  An existing backup is never overwritten.
- `--replace-global` moves aside only a regular file or a symlink. A directory or any other
  special object at a destination is a hard conflict it cannot resolve: renaming one is not the
  same operation as replacing a file, and nothing here knows what it holds. Such a destination is
  reported and the run writes nothing, with or without the flag.
- `--replace-global` without `--global-agents` is rejected before anything is read or written.
- An `AGENTS.override.md` in the Codex home is reported, never removed — Codex prefers it over
  `AGENTS.md`, so it silently shadows the canonical policy.

`doctor.sh` reports the same surface read-only: whether a canonical policy exists at
`~/.agents/AGENTS.md` and is a regular file rather than a symlink, whether `CLAUDE.md` is a
regular file holding exactly the neutral import, whether the Codex file resolves to the canonical
one or has become a separate copy, and whether an override is shadowing it. For Antigravity it
says which file leads to the policy, which others load beside it, and whether the policy is over the size
limit. It never repairs any of them.

### Remove the agreement

`uninstall.sh` leaves it alone, since you may have edited it. These commands take it out. They keep a `CLAUDE.md` with anything of
your own in it, remove the Codex, OpenCode and Antigravity files only where they lead to it, and move the agreement instead of deleting it:

```bash
if [ "$(cat ~/.claude/CLAUDE.md)" = '@~/.agents/AGENTS.md' ]; then rm ~/.claude/CLAUDE.md
else echo 'CLAUDE.md has more in it: delete the line @~/.agents/AGENTS.md by hand'; fi
for link in ~/.codex/AGENTS.md ~/.config/opencode/AGENTS.md ~/.gemini/{,config/}{AGENTS,GEMINI}.md; do if [ "$link" -ef ~/.agents/AGENTS.md ]; then rm "$link"; fi; done
mkdir -p ~/agreement-removed && mv ~/.agents/AGENTS.md ~/.agents/policy ~/agreement-removed/
```

If the install moved older files aside, they sit beside these as `<name>.backup-<UTC timestamp>`: rename each one back.

## Optional: Claude Code plugin, Codex linked to its marketplace clone

```
/plugin marketplace add NecturaLabs/agentic-setup-public
/plugin install necturalabs@necturalabs
```

```bash
cd ~/.claude/plugins/marketplaces/necturalabs
bash scripts/install.sh
bash scripts/doctor.sh
```

The plugin is copied into Claude Code's plugin cache, so a separate working checkout is not the
live source and its edits do not take effect. Plugin skills load namespaced, as
`necturalabs:<skill>`, so they can never displace a bundled skill.

**Skill names.** Codex lists a skill linked from a plugin checkout — any directory whose
`.claude-plugin/plugin.json` names a plugin — under that plugin's prefix. Verified on Codex CLI
0.156.1 with `codex debug prompt-input`: skills linked into `~/.agents/skills` from the marketplace
clone and, in a sandboxed `HOME`, from a plain working checkout were both listed as
`necturalabs:<skill>`. Claude Code lists personal skills in `~/.claude/skills` bare. So:

| Layout | Claude Code lists | Codex lists |
|---|---|---|
| Plugin in both harnesses | `necturalabs:<skill>` | `necturalabs:<skill>` |
| Plugin, Codex linked to its clone | `necturalabs:<skill>` | `necturalabs:<skill>` |
| Checkout linked into both | `<skill>` | `necturalabs:<skill>` |

A global policy that routes to these skills by name, as `instructions/global-agents.md` does, names
each skill exactly once only under the plugin layout.

Codex installs the plugin from the same marketplace (`codex plugin marketplace add
NecturaLabs/agentic-setup-public`, then `codex plugin add necturalabs@necturalabs`); that remains a supported
optional layout. `install.sh` and `doctor.sh` recognise it from a `[plugins."necturalabs@…"]`
table with `enabled = true` in Codex's `config.toml`: install then puts no links into
`~/.agents/skills`, since Codex would load each skill twice, and doctor accepts the plugin and warns
about any link that duplicates it.

`install.sh` and `doctor.sh` recognise the Claude Code plugin from `installed_plugins.json`,
counting it only while `enabledPlugins` marks it true. With it enabled, `install.sh` puts no links
into `~/.claude/skills` — a personal link beside the plugin would load every skill twice — and
still links Codex; `doctor.sh` accepts the plugin as the Claude install and warns about any
personal link that duplicates it. Run from the marketplace clone, `install.sh` links Codex to the
same copy Claude Code installed from, and the links follow `claude plugin marketplace update`;
`claude plugin update necturalabs@necturalabs` then refreshes Claude Code's cached copy. `doctor.sh`
accepts Codex links into that clone from whichever checkout it runs, and still reports a link into
any other checkout as an error.

## Update, roll back, remove

| To | Run |
|---|---|
| update | `claude plugin marketplace update necturalabs`, then `claude plugin update necturalabs@necturalabs` |
| go back to a release, or stay on one | the three commands below, with the release's tag |
| follow the latest again | the same three commands, without `@<tag>` |
| remove the skills | `bash scripts/uninstall.sh` from the clone if you linked any, then `claude plugin uninstall necturalabs@necturalabs` and `claude plugin marketplace remove necturalabs` |

```bash
claude plugin marketplace remove necturalabs      # also uninstalls the plugins that came from it
claude plugin marketplace add NecturaLabs/agentic-setup-public@<tag>
claude plugin install necturalabs@necturalabs     # and any other plugin you had from it
```

Adding the marketplace at another tag without removing it first is refused, because your settings still name the old source.

Restart open sessions afterwards. Copied hooks, agents and settings do not follow the plugin: before copying newer ones, back up
`~/.claude/settings.json` and `~/.claude/hooks`, and put the backup back to undo the change.

## Any other harness

The skills follow the open Agent Skills specification and their frontmatter is restricted to the six
spec keys, so any conforming harness can load them. Point it at `skills/<name>/`. Claude Code and
Codex are the two that are tested here.

## Native skill names

A skill that shares a name with a harness's own capability displaces or shadows it. In Claude Code a personal
or project skill replaces a bundled skill of the same name — but not its aliases, so `/review`
would still reach the bundled `/code-review` — while plugin skills are namespaced `plugin:name` and
never collide. Codex lists two same-named skills side by side with no precedence. No skill here
reuses a native name: the validator checks every name against `scripts/native-names.tsv`, and
`doctor.sh` reports a collision on the installed checkout, reading Codex's system skills live from
`$CODEX_HOME/skills/.system` and checking Claude Code against the list. Claude Code keeps its bundled
skills inside the binary, materialized lazily, so no directory lists them and the list is maintained
by hand; `doctor.sh` notes when the installed version is newer than the one it was verified on.

Either harness can switch off a native skill you do not want. Claude Code: `skillOverrides` in
`settings.json` (`{"skillOverrides": {"<name>": "off"}}`), or `disableBundledSkills: true` for all of
them. Codex: a `[[skills.config]]` entry in `config.toml` with the skill's `path` and
`enabled = false` — verified on 0.155.1 to hide system skills as well — confirmed with
`codex debug prompt-input`, which prints the skill list the model sees.

## Instruction files

The skills are independent of how your `AGENTS.md` is loaded, but the two interact often enough to
be worth stating.

**Claude Code 2.1.278** discovers `AGENTS.md` and `.claude/AGENTS.md` by walking the ancestors of the
working directory. By default it reads them only when no `CLAUDE.md`, `.claude/CLAUDE.md` or
`CLAUDE.local.md` exists at or above that directory; your own `~/.claude/CLAUDE.md` does not count, so the
adapter above leaves this alone. Removing a project's `CLAUDE.md` is what
switches that repository to native `AGENTS.md` loading. The behavior is governed by the
`instructionFiles` setting: `claude-md`, `claude-md-or-agents-md` (default), `claude-md-and-agents-md`,
`managed-only`. Versions before 2.1.277 don't read it at all, some sessions before 2.1.281 didn't, disabling the
built-in plugin `cc-plugin-agents-md@builtin` turns it off, and the first session after an upgrade from an
older version can miss it. There, import it from a `CLAUDE.md`.

One consequence is easy to miss: **a user-scope `AGENTS.md` is not reached by an ancestors walk**
from a project stored elsewhere on disk, so it is not loaded natively wherever you keep it.
Verified by moving `~/.claude/CLAUDE.md` aside and starting a fresh session: the global
instructions did not load. A `~/.claude/CLAUDE.md` holding a single import is what loads user-scope
policy, and the import may name any path — verified on 2.1.278 that both `@~/…` and an absolute
path resolve, against a file reachable only through the import. That is why the bootstrap above
can keep the policy at `~/.agents/AGENTS.md` and still have Claude Code load it.

**Codex 0.155.1** reads `$CODEX_HOME/AGENTS.md` (default `~/.codex/AGENTS.md`) through its own code
path, and separately discovers project-level `AGENTS.override.md`, then `AGENTS.md`, then any
configured fallback filenames by walking up from the working directory. `project_doc_max_bytes`
(default 32768) is consumed cumulatively across the documents found in that walk only, and one that
would push the running total past the budget is truncated with no message the user sees. The global
file is loaded through a separate path and does not consume that budget, so its size does not reduce
what projects may load.

`doctor.sh` reports all of this: which instruction files exist, the `instructionFiles` setting, where
`~/.codex/AGENTS.md` points if it is a symlink, and the resolved global file's size against the
budget actually configured on this machine.

## Filesystem notes

Symlinks into a checkout on another mount work normally; it is an ordinary VFS operation and neither
harness inspects the filesystem type. Two caveats on an NTFS mount: every file reports
mode `0755` regardless of its real permissions, so a skill relying on a meaningful executable bit
will not get one; and lookups were case-sensitive, matching Linux behavior. Neither affects
Markdown-only skills.
