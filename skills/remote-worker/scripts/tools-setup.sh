#!/usr/bin/env bash
# Installs agent tools in the account that account-setup.sh made: mise, the tools and
# agents it manages, and optionally T3 Code as a background service. Run as that account. Safe to run again.
#   tools-setup.sh [--agents claude,codex,antigravity] [--t3 <version>]
# --agents  what to install, claude alone by default; a rerun adds to what is there, and without this changes no agent
# --t3      T3 Code, at the version of the owner's computer
set -euo pipefail

t3_version='' agents=''
while [ $# -gt 0 ]; do
  case $1 in
    --t3) t3_version=${2:?} ;;
    --agents) agents=${2:?} ;;
    *)
      echo "unknown option: $1" >&2
      exit 2
      ;;
  esac
  shift 2
done
[ -n "$agents" ] || [ -f ~/.config/mise/config.toml ] || agents=claude
tools=()
for agent in ${agents//,/ }; do
  case $agent in
    claude | codex) tools+=("$agent@latest") ;;
    antigravity) tools+=(antigravity-cli@latest) ;;
    *)
      echo "unknown agent: $agent (claude, codex, antigravity)" >&2
      exit 2
      ;;
  esac
done
mise_version=v2026.12.16
mise_sha256=18b1203efc742337a38bac69d0ad0e083ac1209c1f0f5ba63d69cce79d5cc3c5

mkdir -p ~/.local/bin ~/.config/mise ~/work ~/tmp ~/jobs
cd ~/tmp
curl -fsSLo mise.new "https://github.com/jdx/mise/releases/download/$mise_version/mise-$mise_version-linux-x64"
echo "$mise_sha256  mise.new" | sha256sum -c
install -m 755 mise.new ~/.local/bin/mise
rm mise.new

[ -f ~/.config/mise/config.toml ] || cat >~/.config/mise/config.toml <<'T'
# Every tool the remote agents use. Add what the projects need. Update with: mise upgrade
[tools]
bun = "latest"
fd = "latest"
gh = "latest"
node = "26"
ripgrep = "latest"
rust = "stable"
shellcheck = "latest"
uv = "latest"
T
cat >~/.config/remote-work.env.sh <<'T'
# PATH and scratch space for every shell, interactive or not.
export PATH="$HOME/.local/bin:$HOME/.local/share/mise/shims:$HOME/.cargo/bin:$PATH"
export TMPDIR="$HOME/tmp"
T
# shellcheck disable=SC2016  # $HOME is expanded by the shell that reads the file
line='. "$HOME/.config/remote-work.env.sh"'
grep -qF "$line" ~/.profile || printf '\n%s\n' "$line" >>~/.profile
grep -qF "$line" ~/.bashrc || sed -i "1i $line" ~/.bashrc
# shellcheck disable=SC1090
. ~/.config/remote-work.env.sh
mise install --yes </dev/null
[ ${#tools[@]} -eq 0 ] || mise use --global --yes "${tools[@]}" </dev/null

[ -n "$t3_version" ] || exit 0
# Listens on every interface: the firewall must let the port in from the private network only (references/network.md).
mkdir -p ~/.t3
printf 'T3CODE_LAN=true\nT3CODE_PORT=3773\n' >~/.t3/service.env
chmod 600 ~/.t3/service.env
XDG_RUNTIME_DIR=/run/user/$(id -u)
export XDG_RUNTIME_DIR
# T3 Code installs only through its own installer, which checks the release's SHA-256.
curl -fsSL https://t3.codes/install.sh -o t3-install.sh
T3CODE_VERSION=$t3_version sh t3-install.sh </dev/null
rm t3-install.sh
t3 service install </dev/null
