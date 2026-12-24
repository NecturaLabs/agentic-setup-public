# Agents and apps

## Contents

- [What each one offers](#what-each-one-offers)
- [Signing in there](#signing-in-there)
- [Claude](#claude)
- [Codex](#codex)
- [Antigravity](#antigravity)
- [T3 Code](#t3-code)

Set up only what the owner uses. Checked against the vendors' documentation in December 2026: labels and flags move, so confirm them in the installed version.

## What each one offers

| | Terminal, for approved jobs | Desktop app, over the SSH alias | Phone or browser |
|---|---|---|---|
| Claude | `claude -p` | Claude Desktop, Code tab | `claude remote-control` |
| Codex | `codex exec` | ChatGPT desktop app, Codex | through the desktop app, on macOS or Windows |
| Antigravity | `agy -p` | Antigravity app 2.33 or newer | `agy remote-control start` |
| T3 Code | runs the agents above | links the machine, so agents delegate to it | its own apps |

The [network guide](network.md) has the alias. An app is for the owner's own sessions on that machine. An agent that offloads work uses T3 Code or
`remote-work.sh`, and asks first either way. Sessions opened in an app start in a folder of the account: `push` the project first, then choose `~/work/<project>`.

Each app gives the other machine some reach back into the owner's account or computer, so connect it only to a machine the owner trusts.

## Signing in there

The owner signs in, with the account they choose, on that machine. Never copy a credentials file between machines.

Start the command inside `tmux` there and give the owner the link it prints. If it asks for a code back, have them hand it over through the harness's private input where it has one, and paste
it as it is (`tmux load-buffer -`, `paste-buffer`, then Enter). Then check which account it is.

| | Sign in | Check |
|---|---|---|
| Claude | `claude auth login` | `claude auth status --text`, which also shows when it ends |
| Codex | `codex login --device-auth`: the owner types the code it shows into the page | `codex login status` |
| Antigravity | `agy login --no-browser` | `agy login --status` |

`agy` keeps its sign-in in the desktop's keyring, which a server without a desktop may lack. If it does not stay signed in, say so: the alternative is an API key, which is billed separately and is the owner's decision.

## Claude

- **Desktop app:** Code tab, environment selector, **Add SSH connection**, the alias as **SSH host**, **Test connection**, then the project folder. The app installs its own copy of
  Claude Code in `~/.claude/remote/` there (about 1 GB, over SFTP) and signs it in itself. A task goes on when the app closes, but stops when that sign-in ends, which can be within hours.
- **Phone or browser:** `claude remote-control --spawn worktree` in the project, inside `tmux`. It needs a subscription sign-in, opens no port, and ends after about ten minutes without a network.
- **Jobs:** `claude-lanes` has the flags for `claude -p`.

## Codex

- **Desktop app:** `codex` must be installed, signed in and on the login shell's `PATH` there (`ssh worker-agent 'bash -lc "command -v codex"'`). Then **Settings > Connections**, SSH, **Add**, the alias, and the project
  folder. The alias must be a plain name: pattern entries are ignored. The app starts the server it needs over SSH, so open no port for it.
- **Jobs:** `codex-lanes` has the flags for `codex exec`.

## Antigravity

- **Desktop app:** `Connect to SSH Host…` in the command palette, or `--ssh-host=worker-agent`. The machine must be 64-bit Linux with glibc (not Alpine), and its sshd must have
  `AllowTcpForwarding` at `yes` or `local`: check with `sudo sshd -T | grep -i allowtcpforwarding`. The owner signs in when the window opens. **Stop SSH Server…** ends every agent there.
- **Jobs:** `antigravity-lanes` has the flags for `agy -p`.

## T3 Code

`tools-setup.sh --t3 <version>` installs the same version as here, as a background service on port 3773 of every interface. The firewall must already drop that port outside the private
network. Test it from another device on the LAN.

1. **Address.** T3 Code links over plain http only to a Tailscale name (`<machine>.<tailnet>.ts.net`), not to its 100.x number. Anything else needs https.
2. **Link.** Ask for it through T3 Code's own card. The owner runs `remote-work.sh pair` in a terminal for the one-time code: never print it in chat or a log.
3. **Access** is the owner's choice. **Approval required** asks about each action there, **full access** lets approved work run unattended.
4. **Settings for that machine.** Turn off "new worktrees start from origin", since its account has no GitHub login to fetch with. Where load balancing is on, set it to **Manual only**, or new
   threads may land there unasked.

Without a VPN that T3 Code accepts, the desktop app can use the alias instead: Settings, Environments, Add environment, SSH.
