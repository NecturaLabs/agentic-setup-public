# Setting a machine up

## Contents

- [Decide first](#decide-first)
- [1. The account](#1-the-account)
- [2. The tools](#2-the-tools)
- [3. This computer](#3-this-computer)
- [4. Sign in](#4-sign-in)
- [5. T3 Code](#5-t3-code)
- [6. The rule](#6-the-rule)
- [7. Prove it](#7-prove-it)
- [Upkeep](#upkeep)
- [Remove it](#remove-it)

Root steps on the other machine need the owner's go-ahead. A setup they asked for is that. Back up any file you change there.

## Decide first

Look before changing anything: what the machine already serves, its cores, memory, disks and free space, who may log in over SSH, and what
the firewall lets in. Then settle:

- **Limits.** Leave the services what they use at their busiest. Add up every cap already set, such as CI runners in their own slice, before picking the memory.
- **Disks.** Checkouts and builds go on an SSD with a Linux file system. NTFS or a slow hard disk takes only bulk files.
- **Network.** SSH and T3 Code should answer on a VPN such as Tailscale or WireGuard, never on the open internet.
- **Health.** On a machine with known faults (memory errors, freezes), nothing built there may be shipped, and the owner's note (step 3) says so.

## 1. The account

As an administrator there, from this computer:

```bash
ssh admin@worker 'sudo bash -s -- --key "<public key>" --from "<VPN range>" --cpus 12 --memory 16' < scripts/account-setup.sh
```

Where that administrator's `sudo` asks for a password, there is no terminal to type it in: copy the script to their home and have the owner run it there.

It creates `agent`, with no password, sudo or Docker. Docker access would amount to root. The caps go on the account's systemd slice, and
`user.slice` gets a low weight as well: it shares the machine evenly with `system.slice`, so a weight on the account alone would not protect the services.

`--bulk /mnt/big/agent-work` adds space on another disk. Stop the account's jobs before unmounting or repairing that disk.

Use a key of its own or one the owner already uses for that machine. Then check from a new connection, with the old one still open, that both
the administrator and `agent` can log in, and that `agent` cannot read what it should not:
`sudo -n true`, `docker ps`, the administrator's home and the service data must all fail.

## 2. The tools

T3 Code (`--t3`) listens on every interface as soon as this runs. Before adding it, make sure the firewall drops port 3773 everywhere but on the VPN.

```bash
ssh agent@worker 'bash -l -s' < scripts/tools-setup.sh                       # add: -- --t3 <version>  for T3 Code
```

It installs [mise](https://mise.jdx.dev), checked against a pinned hash, and through it Claude Code, git tools and common runtimes, all inside the account.
Before raising the pinned version, verify that release (`gh attestation verify <file> -R jdx/mise`).

## 3. This computer

`~/.config/remote-work/config`:

```bash
REMOTE_HOST=agent@worker
REMOTE_NAME=worker                               # names the fetched branches: worker/<branch>
REMOTE_KEY=$HOME/.ssh/id_worker                  # optional
REMOTE_PASSPHRASE_FILE=$HOME/.secrets/worker     # optional, for a key with a passphrase and no ssh-agent
REMOTE_NOTE=$HOME/.config/remote-work/note.md    # optional
```

Each `push` also sends the instructions that agents there read: a built-in note on working in a shared machine's account, then `REMOTE_NOTE`, then
`~/.agents/AGENTS.md` and `~/.agents/policy/` where they exist. Put in the note what differs there: paths, missing hardware, known faults.

## 4. Sign in

The owner signs in, with the account they choose. Start `claude auth login` inside `tmux` there, give the owner the link it prints, and have
them hand over the code through the harness's private input where it has one. Paste it in as it is (`tmux load-buffer -`, `paste-buffer`, then Enter), and compare
`claude auth status` with what they chose. Every machine signs in for itself: never copy a credentials file between them.

Leave GitHub signed out. The account commits, and this computer publishes.

## 5. T3 Code

Only where the owner uses it. `tools-setup.sh --t3 <version>` installs the same version as here, as a background service on port 3773 of every
interface. Test from another device on the LAN that the firewall from step 2 really drops it.

T3 Code links over plain http only to a Tailscale name (`<machine>.<tailnet>.ts.net`), not to its 100.x number. Anything else needs https. Put that name in
`REMOTE_HOST`, and `pair` prints it as well.

Then link it from this computer: ask for the link through T3 Code's own card, and have the owner run `remote-work.sh pair` in a
terminal for the one-time code. Never print that code in chat or a log. The access level is theirs to choose: **approval required** asks about
each action there, **full access** lets approved work run unattended.
Then turn off "new worktrees start from origin" for that machine: its account has no GitHub login to fetch with. Keep that machine on **Manual only** if load balancing is on, or new threads may land there unasked.

## 6. The rule

Add one line to the instructions every agent reads, such as `~/.agents/AGENTS.md`, or this skill is the only thing asking:

> Offloading work to another machine: propose it whenever it would help, and start only on my yes in chat for that piece of work.

## 7. Prove it

With a throwaway repository: `push` without `--approved` must refuse; then `push`, `run` a command that exits 7 and see 7 come back, `start` a job that commits,
`log`, `fetch`, `clean`. Confirm that the services there are still healthy.

## Upkeep

- Tools: `mise upgrade` in the account. T3 Code: `t3 update <version> --yes`, together with this computer; it stops agents running there.
- A Claude sign-in has a fixed end, which use does not extend: `claude auth status --text` shows it. Repeat step 4 before then, or unattended runs fail.

## Remove it

First look through `~/work`, `~/jobs` and the bulk directory for anything worth keeping, and ask the owner. Unlink the machine in T3 Code. Then, as root:

```bash
uid=$(id -u agent)
loginctl disable-linger agent
systemctl stop "user-$uid.slice"
rm -f /etc/ssh/sshd_config.d/10-remote-work.conf && sshd -t && systemctl reload ssh   # sshd on some systems
rm -r "/etc/systemd/system/user-$uid.slice.d" /etc/systemd/system/user.slice.d/50-remote-work.conf
systemctl daemon-reload
# with --bulk only: its directory, and the pass-through on the directory above it
rm -r <bulk directory>
setfacl -x u:agent <directory above it>
userdel --remove agent
```
