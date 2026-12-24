# Configuration

Everything here is optional. Without a file, the page shows every agent of this computer under the names that the harnesses record.

## Contents

- [The file](#the-file)
- [Names and jobs](#names-and-jobs)
- [Progress files](#progress-files)
- [Other machines](#other-machines)
- [The reminder hook](#the-reminder-hook)
- [When something is missing](#when-something-is-missing)
- [Command line](#command-line)

## The file

`~/.config/agent-sweatshop/config.json`, or `$XDG_CONFIG_HOME/agent-sweatshop/config.json`, or the file that `AGENT_SWEATSHOP_CONFIG`
names. An unknown key is an error, so a typing mistake never passes unnoticed: `start` and `restart` say what is wrong and leave a running page
alone. Run `agent-sweatshop restart` after a change.

```json
{
  "title": "Night shift",
  "home": ["Atlas"],
  "projects": { "atlas-web-app": "Atlas" },
  "machines": {
    "attic": { "label": "Attic PC", "ssh": ["ssh", "-o", "BatchMode=yes", "me@attic.example"] }
  },
  "agents": [
    { "project": "Atlas", "name": "Star map", "job": "Draws every planet" },
    { "project": "Atlas", "match": "review", "name": "Reviewer", "job": "Checks the others' work" }
  ]
}
```

| Key | Meaning |
|---|---|
| `title` | the heading, instead of the usual one |
| `discreet` | `true` to quote no sentence of a conversation: no request, no last words, no question |
| `home` | the projects that the bare address shows; all of them when it is missing. `?all` in the address always shows all |
| `projects` | what to call a project, by the name of its folder |
| `machines` | other computers, by a short name of your choice (not `here`) |
| `agents` | names, jobs and progress files; the first entry that fits counts |

## Names and jobs

Agents name themselves by the title of their session or the description they were started with. The better those are, the less has to be written
here. An entry picks agents by any of these and then tells more about them:

| Picks by | |
|---|---|
| `project` | the project's name, as the page shows it |
| `session` | the start of the session's ID |
| `match` | words in a subagent's name or description. Without it the entry is about the session itself |
| `machine` | the short name of the computer; this one when missing |

It may set `name` (two or three words), `job` (one short sentence) and `quest` (a progress file).

## Progress files

For an agent that has no to-do tool and no checklist, `quest` names a JSON file that it, or the one who leads it, keeps up to date:

```json
{ "done": 2, "of": 5, "now": "Draw the outer planets", "did": ["Read the notes", "Draw the sun"], "next": ["Name the comets", "Check sizes"] }
```

`done` and `of` are needed. `now`, `did` and `next` are the names of the steps, in order; without `next` the board can only count what is left. An agent that writes
such a file as `quest-<name>.json` itself is found without an entry.

## Other machines

`ssh` holds the words that run a command there, as a list, so that no shell reads them. `~/` at the start of a word means the home folder. The
connection has to work without a question: a key in an agent or a file, a known host. Set it up and test it with the owner first; connecting to
a machine is their decision. Only the configuration of this computer names machines.

- The page sends its own program over that connection, runs it at low priority and has it delete its file at once. That takes the same system
  and processor on both sides, and on Linux a C library there that is no older.
- For any other pair, install `agent-sweatshop` there and name it: `"program": "~/.cargo/bin/agent-sweatshop"`. That
  is one path without spaces or options.
- `env` sets variables for the command that connects, if a wrapper script needs some.
- One connection stays open for each machine. When it breaks, the page says so and tries again at once; when the program cannot start
  there, after ten minutes.

## The reminder hook

`agent-sweatshop remind` prints a short note for the agent while the page runs, and nothing when it does not. As a `SessionStart` hook in Claude Code's
`~/.claude/settings.json` it reaches every session at its start and after a compaction. Merge it with the hooks that are there:

```json
{
  "hooks": {
    "SessionStart": [
      { "hooks": [{ "type": "command", "command": "agent-sweatshop remind", "timeout": 5 }] }
    ]
  }
}
```

Give the full path if the harness does not find the command. For a harness without such a hook, a line in the owner's global instructions does: "At the start of a session
and after a compaction, run `agent-sweatshop status`. While it runs, keep your steps as tick boxes in `checklist.md`."

## When something is missing

| What you see | Why, and what to do |
|---|---|
| nothing answers | `agent-sweatshop status` exits with 1: it is not running. `agent-sweatshop serve` in the foreground says why it cannot |
| the port is taken | give every command `--port` with another number |
| an agent is missing | it ended, or has been quiet: one that finished leaves after 2 minutes, a Claude Code session that waits for its person after 30. The settings can also hide resting ones |
| an agent shows `0 of ?` | it told no steps: see "Show your own steps" in the skill |
| an agent of Codex or Antigravity is missing | the page looks in `CODEX_HOME` (or `~/.codex`) and `~/.gemini`; start it from a shell where the variable is set |
| no usage limits | the harness has written no figures on this computer yet. The page asks no service for them |
| words but no rooms | the browser has neither WebGPU nor WebGL 2, or hardware acceleration is off |
| high load | choose 15 under Frames a second, "Light" under Picture or "Calm" under Movement. From eight robots on, those who do the same share their movement anyway. A page that is out of sight draws nothing |

## Command line

| Command | Does |
|---|---|
| `start`, `stop`, `restart` | runs it in the background: under systemd as the user's unit `agent-sweatshop-<port>` where there is one, else as a process of its own |
| `status` | the address and one line for each agent |
| `url [--project NAME]… [--board]` | prints an address, whether it runs or not. `?all` shows every project, `page=2` the second page of them |
| `remind` | the note for the hook |
| `serve [--page FOLDER]` | runs in the foreground; with `--page` it takes the page's files from a folder, to work on them |

Every one of them takes `--port`; the default is 8799.
