#!/usr/bin/env bash
# Prepares a Linux machine with systemd to take offloaded work: an unprivileged account, capped so the
# services already there keep priority. Run as root on that machine. Safe to run again: a rerun sets the
# key, the address range and the caps to what its options say.
#   account-setup.sh --key "<public key>" [--user agent] [--from <CIDR>] [--cpus 4] [--memory 8] [--bulk <directory>]
# --from    accept the account's SSH login from this address range only (Tailscale's, for example)
# --cpus    the most CPU threads it may use (default: three quarters of them)
# --memory  its hard memory cap in GB (default: a quarter of the machine's memory); it is slowed from three quarters of it
# --bulk    a new directory on another disk for large files, linked as ~/bulk
set -euo pipefail

user=agent key='' from='' cpus='' memory='' bulk=''
while [ $# -gt 0 ]; do
  case $1 in
    --user) user=${2:?} ;;
    --key) key=${2:?} ;;
    --from) from=${2:?} ;;
    --cpus) cpus=${2:?} ;;
    --memory) memory=${2:?} ;;
    --bulk) bulk=${2:?} ;;
    *)
      sed -n '2,/^set -/p' "${BASH_SOURCE[0]:-/dev/null}" | sed '$d; s/^# \{0,1\}//' >&2
      exit 2
      ;;
  esac
  shift 2
done
[ -n "$key" ] || {
  echo "--key is required" >&2
  exit 2
}
[ "$(id -u)" = 0 ] || {
  echo "run this as root" >&2
  exit 1
}
threads=$(nproc)
: "${cpus:=$(((threads * 3 + 3) / 4))}"
: "${memory:=$(($(awk '/^MemTotal/ {print $2}' /proc/meminfo) / 4 / 1048576))}"

[ "$memory" -ge 1 ] || memory=1

# Only an account this script made: it locks the password and replaces the keys.
if ! id "$user" >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash --comment 'Offloaded work' "$user"
elif [ "$(getent passwd "$user" | cut -d: -f5 | cut -d, -f1)" != 'Offloaded work' ]; then
  echo "$user exists and was not made by this script: pick another name with --user" >&2
  exit 1
fi
# Any of these would make the account root.
for group in $(id -nG "$user"); do
  case $group in
    root | sudo | wheel | admin | docker | lxd | incus | incus-admin | libvirt | disk)
      echo "$user is in the group $group, which amounts to root: remove it from there first" >&2
      exit 1
      ;;
  esac
done
passwd --lock "$user" >/dev/null
home=$(getent passwd "$user" | cut -d: -f6)
uid=$(id -u "$user")
chmod 0750 "$home"

# As the account, never as root: it owns these paths and could have made one a link to a root file.
# shellcheck disable=SC2016  # expanded by the inner shell
runuser -u "$user" -- sh -c 'umask 077; mkdir -p "$1/.ssh" && printf "%s\n" "$2" >"$1/.ssh/authorized_keys"' \
  sh "$home" "${from:+from=\"$from\" }$key" </dev/null

# Everything the account runs lives in its user slice. Weights only matter under contention.
install -d "/etc/systemd/system/user-$uid.slice.d" /etc/systemd/system/user.slice.d
cat >"/etc/systemd/system/user-$uid.slice.d/50-remote-work.conf" <<UNIT
[Slice]
CPUWeight=20
CPUQuota=$((cpus * 100))%
IOWeight=20
MemoryHigh=$((memory * 768))M
MemoryMax=$((memory * 1024))M
TasksMax=8192
UNIT
# user.slice shares the machine evenly with system.slice, where the services run: it needs the low weight too.
cat >/etc/systemd/system/user.slice.d/50-remote-work.conf <<'UNIT'
[Slice]
CPUWeight=20
IOWeight=20
UNIT
systemctl daemon-reload
loginctl enable-linger "$user"

# Where sshd already lists who may log in, the account needs a line; the lines add up. Where it does
# not, a first AllowUsers line would shut everyone else out, so none is written.
if [ -n "$(sshd -T | awk -v own="$user" 'tolower($1) == "allowusers" { split($2, a, "@"); if (a[1] != own) print }')" ]; then
  file=/etc/ssh/sshd_config.d/10-remote-work.conf
  printf 'AllowUsers %s%s\n' "$user" "${from:+@$from}" >"$file"
  if ! sshd -t; then
    rm "$file"
    echo "sshd refused $file; it was removed" >&2
    exit 1
  fi
  systemctl reload ssh 2>/dev/null || systemctl reload sshd
fi

if [ -n "$bulk" ]; then
  parent=$(dirname "$bulk")
  [ -d "$parent" ] || {
    echo "$parent does not exist: is its disk mounted?" >&2
    exit 1
  }
  if [ -e "$bulk" ] && [ "$(stat -c %U "$bulk")" != "$user" ]; then
    echo "$bulk exists and belongs to someone else: name a new directory" >&2
    exit 1
  fi
  if ! runuser -u "$user" -- test -x "$parent"; then
    # Lets the account pass through to its own folder without listing or reading what is beside it.
    setfacl -m "u:$user:--x" "$parent"
  fi
  install -d -m 0700 -o "$user" -g "$user" "$bulk"
  runuser -u "$user" -- ln -sfn "$bulk" "$home/bulk"
fi
echo "ready: $user (uid $uid), $cpus threads, $memory GB"
