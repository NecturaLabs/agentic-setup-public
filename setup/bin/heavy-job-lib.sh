# shellcheck shell=bash
# Heavy-job helpers for any project's shell tools: builds, test runs and renders from many
# worktrees must not collide. Source it:
#   . "$(dirname "$(readlink -f "$0")")/heavy-job-lib.sh"      (or from ~/.agents/bin)
# `heavy-job.sh` is the command form. Nothing here names a project; the settings are environment
# variables with the defaults below.
#
#   JOB_DESKTOP_RESERVE_GB  memory kept for the desktop and your other programs (default: a
#                           quarter of the machine's, at most 16)
#   JOB_RESERVE_GB          memory counted per job, and the default scope cap (default: three
#                           sixteenths of the machine's, from 4 to 12)
#   JOB_SLOTS               how many jobs a pool admits at once (default: from memory and cores)
#   JOB_WAIT_MAX_S          how long job_lock waits before it gives up, in seconds (default 3600;
#                           0 waits for ever)
#   JOB_CPU_WEIGHT          the scope's CPUWeight (default 20; systemd's own default is 100)
#   JOB_LOCK_DIR            where the lock files live (default: $XDG_RUNTIME_DIR, $RUNNER_TEMP,
#                           $TMPDIR, then /tmp)
#   JOB_LOCK_ALL=1          job_lock takes every slot of the pool, so the job runs alone
#   JOB_ROOT                the project root for scratch_base's last fallback (default: the git
#                           top level of the working directory, else the working directory)
#   JOB_MEMINFO             the memory table to read (default /proc/meminfo; tests point it at a file)
# Sourcing sets nothing but functions; the EXIT trap that removes scratch_dir's and
# private_data_dir's folders is set on their first use, unless the script already has one, which
# then calls job_cleanup itself.

_job_made=()

job_cleanup() {
  local dir
  for dir in "${_job_made[@]}"; do
    # A test may leave a folder in it locked.
    chmod -R u+rwx "$dir" 2>/dev/null
    rm -rf "$dir"
  done
  _job_made=()
}

_job_track() {
  _job_made+=("$1")
  [ -n "$(trap -p EXIT)" ] || trap job_cleanup EXIT
}

_job_root() {
  if [ -n "${JOB_ROOT:-}" ]; then
    echo "$JOB_ROOT"
  else
    git rev-parse --show-toplevel 2>/dev/null || pwd
  fi
}

# Prints the folder temporary files go under: the runner's own under GitHub Actions
# ($RUNNER_TEMP), else $TMPDIR, else tmp/ in the project (git-ignored), never the system's /tmp.
# The project's has no dot in its name: some tools read a dot anywhere in an output path as an
# extension.
scratch_base() {
  local base=${RUNNER_TEMP:-${TMPDIR:-}}
  [ -n "$base" ] || base=$(_job_root)/tmp
  mkdir -p "$base" || return 1
  echo "$base"
}

# `scratch_dir <var> <name>`: makes a new empty folder <name>-XXXXXX under scratch_base and puts
# its path in <var>; it is removed when the script exits.
scratch_dir() {
  # Named apart from any <var> a caller may pass, which printf -v would miss.
  local _job_base _job_dir
  if ! _job_base=$(scratch_base) || ! _job_dir=$(mktemp -d -p "$_job_base" "$2-XXXXXX"); then
    echo "cannot make a temporary folder under ${_job_base:-the scratch folder}" >&2
    exit 1
  fi
  _job_track "$_job_dir"
  printf -v "$1" %s "$_job_dir"
}

# `private_data_dir <var>`: a data folder of the script's own (point XDG_DATA_HOME at it), so it
# never races another process or touches the user's own folder; removed when the script exits. A
# Unix socket's path must fit 107 bytes, so it lives in the session's runtime folder
# ($XDG_RUNTIME_DIR, short and made for sockets), or in /tmp where there is none or it cannot be
# written (a CI runner's service).
private_data_dir() {
  local _job_dir _job_base=/tmp
  if [ -n "${XDG_RUNTIME_DIR:-}" ] && [ -d "$XDG_RUNTIME_DIR" ] && [ -w "$XDG_RUNTIME_DIR" ]; then
    _job_base=$XDG_RUNTIME_DIR
  fi
  _job_dir=$(mktemp -d -p "$_job_base" job-data-XXXXXX) || {
    echo "cannot make a data folder under $_job_base" >&2
    exit 1
  }
  _job_track "$_job_dir"
  printf -v "$1" %s "$_job_dir"
}

# The machine's memory in whole GiB, a little under the installed size.
_job_total_gb() {
  awk '/^MemTotal:/ { print int($2 / 1048576) }' "${JOB_MEMINFO:-/proc/meminfo}"
}

# The installed size, near enough: firmware and graphics keep some of it from the kernel, so round
# up to a multiple of 8.
_job_installed_gb() {
  echo $((($(_job_total_gb) + 7) / 8 * 8))
}

# The reserves scale with the machine, so a small one can still admit a job. A 64 GB machine (and
# any bigger) keeps 16 for the desktop and 12 a job.
job_desktop_reserve_gb() {
  local gb
  gb=$(($(_job_installed_gb) / 4))
  echo "${JOB_DESKTOP_RESERVE_GB:-$((gb < 16 ? gb : 16))}"
}

job_reserve_gb() {
  local gb
  gb=$((($(_job_installed_gb) * 3 + 8) / 16))
  gb=$((gb < 4 ? 4 : gb))
  echo "${JOB_RESERVE_GB:-$((gb < 12 ? gb : 12))}"
}

# How many jobs may run at once in a pool across every checkout: as many as fit in the machine's
# memory after the desktop's share, each counted at job_reserve_gb, and no more than one per four
# cores, since a build fills every core on its own. JOB_SLOTS overrides it.
job_slots() {
  local total_gb by_memory by_cores slots
  total_gb=$(_job_total_gb)
  by_memory=$(((total_gb - $(job_desktop_reserve_gb)) / $(job_reserve_gb)))
  by_cores=$(($(nproc) / 4))
  slots=$((by_memory < by_cores ? by_memory : by_cores))
  echo "${JOB_SLOTS:-$((slots > 1 ? slots : 1))}"
}

# True while the machine has room for one more job's reserve on top of what is running now, so a
# job does not start into a machine other work has already filled.
job_memory_free() {
  awk -v need="$((($(job_reserve_gb) + $(job_desktop_reserve_gb) / 4) * 1048576))" \
    '/^MemAvailable:/ { exit !($2 >= need) }' "${JOB_MEMINFO:-/proc/meminfo}"
}

# `_job_alone <lock dir> <slot taken>`: true when no other job holds a slot of any pool. Waiting
# for memory with nothing running would wait on programs that may never free it. Call it with the
# slot already locked, so two callers cannot both find themselves alone.
_job_alone() {
  local file other fd
  local -a mine=("$2")
  for fd in ${JOB_LOCK_FDS:-}; do
    [[ $fd =~ ^[0-9]+$ ]] && mine+=("$(readlink -f "/proc/self/fd/$fd")")
  done
  for file in "$1"/job-*.lock "$1"/job-*.lock.*; do
    [ -e "$file" ] || continue
    file=$(readlink -f "$file")
    for other in "${mine[@]}"; do
      [ "$file" != "$other" ] || continue 2
    done
    flock -n "$file" true || return 1
  done
}

_job_gave_up() {
  echo "gave up after ${2}s waiting for a $1 job slot: other jobs hold it, or memory is short." \
    "Set JOB_WAIT_MAX_S to wait longer (0 waits for ever)." >&2
}

# Runs a command without the job's lock descriptors. A job may fork servers that outlive it and,
# with a descriptor inherited, they would hold its slot until they exit; the script keeps the lock
# for the job's length.
job_without_locks() {
  (
    local fd
    for fd in ${JOB_LOCK_FDS:-}; do
      [[ $fd =~ ^[0-9]+$ ]] && eval "exec $fd>&-"
    done
    unset JOB_LOCK_FDS
    exec "$@"
  )
}

# `job_scope <cap>G [--] <command...>`: runs the command in a systemd user scope
# (systemd.resource-control) with its hard memory cap (MemoryMax, a whole number of G), MemoryHigh
# at four fifths of it so the kernel reclaims and slows a job that swells before the cap's OOM
# kill (systemd's advice: MemoryHigh as the main control, MemoryMax as the last line), and a low
# CPUWeight so the desktop keeps the processor when it is contended. The command runs without the
# job's lock descriptors (job_without_locks).
job_scope() {
  local cap=${1:-}
  shift || true
  [ "${1:-}" != -- ] || shift
  if [[ ! $cap =~ ^[1-9][0-9]*G$ ]] || [ $# -eq 0 ]; then
    echo "usage: job_scope <cap>G [--] <command...> (cap a whole number of G, such as 12G)" >&2
    return 2
  fi
  job_without_locks systemd-run --user --scope -q -p CPUWeight="${JOB_CPU_WEIGHT:-20}" \
    -p MemoryHigh="$((${cap%G} * 1024 * 4 / 5))M" -p MemoryMax="$cap" "$@"
}

# `job_lock [<pool>]`: admits the caller into one of the pool's job_slots slots (each a lock file
# shared by every checkout of every project; the pool defaults to `heavy`), waiting while every
# slot is held, or memory is short and another job is running. After JOB_WAIT_MAX_S it returns 75
# holding nothing, so check its status. A pool is also a mutex for one resource:
# `JOB_SLOTS=1 job_lock gpu`. JOB_LOCK_ALL=1 takes every slot, in order, so the job runs alone and
# two such callers cannot deadlock; a job that takes several pools takes them in one fixed order.
# The descriptors stay open until the script exits and are listed in JOB_LOCK_FDS. A second call,
# or a tool run by a script that holds a slot (it inherits the descriptor), keeps the slot rather
# than waiting on itself.
job_lock() {
  local pool=${1:-heavy}
  if [[ ! $pool =~ ^[a-z0-9_-]+$ ]]; then
    echo "job_lock: a pool name is lower-case letters, digits, - and _" >&2
    return 1
  fi
  local lock_dir=${JOB_LOCK_DIR:-${XDG_RUNTIME_DIR:-${RUNNER_TEMP:-${TMPDIR:-/tmp}}}}
  local base slots slot fd path held waited=0
  local limit=${JOB_WAIT_MAX_S:-3600} start=$SECONDS left
  local -a held_fds taken=()
  if [[ ! $limit =~ ^[0-9]+$ ]]; then
    echo "job_lock: JOB_WAIT_MAX_S is a whole number of seconds, not '$limit'" >&2
    return 2
  fi
  mkdir -p "$lock_dir" || return 1
  base=$(readlink -m "$lock_dir/job-$pool.lock")
  read -ra held_fds <<<"${JOB_LOCK_FDS:-}"
  for fd in "${held_fds[@]}"; do
    held=$(readlink -f "/proc/self/fd/$fd" 2>/dev/null) || continue
    case $held in
      "$base" | "$base".*) return 0 ;;
      *) ;;
    esac
  done
  slots=$(job_slots)
  if [ "${JOB_LOCK_ALL:-0}" = 1 ]; then
    for ((slot = 0; slot < slots; slot++)); do
      path=$base
      [ "$slot" = 0 ] || path=$base.$slot
      exec {fd}>"$path"
      if ! flock -n "$fd"; then
        [ "$waited" = 1 ] || echo "waiting for the other $pool jobs to finish" >&2
        waited=1
        left=$((limit - (SECONDS - start)))
        if [ "$limit" = 0 ]; then
          flock "$fd"
        elif ! flock -w "$((left > 0 ? left : 0))" "$fd"; then
          _job_gave_up "$pool" "$limit"
          for fd in "${taken[@]}" "$fd"; do
            exec {fd}>&-
          done
          return 75
        fi
      fi
      taken+=("$fd")
    done
    for fd in "${taken[@]}"; do
      JOB_LOCK_FDS="${JOB_LOCK_FDS:+$JOB_LOCK_FDS }$fd"
    done
    export JOB_LOCK_FDS
    return 0
  fi
  while :; do
    for ((slot = 0; slot < slots; slot++)); do
      path=$base
      [ "$slot" = 0 ] || path=$base.$slot
      exec {fd}>"$path"
      if flock -n "$fd" && { job_memory_free || _job_alone "$lock_dir" "$(readlink -f "$path")" || {
        flock -u "$fd"
        false
      }; }; then
        JOB_LOCK_FDS="${JOB_LOCK_FDS:+$JOB_LOCK_FDS }$fd"
        export JOB_LOCK_FDS
        return 0
      fi
      exec {fd}>&-
    done
    if [ "$limit" != 0 ] && ((SECONDS - start >= limit)); then
      _job_gave_up "$pool" "$limit"
      return 75
    fi
    [ "$waited" = 1 ] || echo "waiting for another $pool job (or for memory)" >&2
    waited=1
    sleep 2
  done
}
