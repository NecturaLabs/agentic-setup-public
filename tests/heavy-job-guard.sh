#!/usr/bin/env bash
# Tests setup/bin/heavy-job-lib.sh and heavy-job.sh offline: real flock on lock files in a sandbox, a
# stand-in systemd-run (no scope is started), a stand-in nproc, and memory tables read from files.
# SC2016: the single-quoted programs are for the inner shell, which expands them.
# shellcheck disable=SC2016
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}
LIB=$REPO_ROOT/setup/bin/heavy-job-lib.sh
CMD=$REPO_ROOT/setup/bin/heavy-job.sh
base=${RUNNER_TEMP:-${TMPDIR:-/tmp}}
mkdir -p "$base"
work=$(mktemp -d "$base/heavy-job-test.XXXXXX")
trap 'chmod -R u+rwx "$work" 2> /dev/null; rm -rf "$work"' EXIT

pass=0
failn=0
check() { # check <what> <got> <want>
  if [ "$2" = "$3" ]; then
    pass=$((pass + 1))
  else
    failn=$((failn + 1))
    printf 'FAIL %s: got %q, want %q\n' "$1" "$2" "$3" >&2
  fi
}

locks=$work/locks
mkdir -p "$locks" "$work/bin" "$work/nproc"
# A machine with 64 GiB: 64 available, or 15 available (one job needs 12 + 16/4 = 16).
printf 'MemTotal: 67108864 kB\nMemAvailable: 67108864 kB\n' >"$work/ample"
printf 'MemTotal: 67108864 kB\nMemAvailable: %d kB\n' $((15 * 1048576)) >"$work/tight"
printf 'MemTotal: 67108864 kB\nMemAvailable: %d kB\n' $((16 * 1048576)) >"$work/exact"
# What the kernel reports on 8, 16, 32 and 64 GiB machines (a little under the sticks' size), each
# with about half free.
for size in 8 16 32 64; do
  printf 'MemTotal: %d kB\nMemAvailable: %d kB\n' $(((size - 1) * 1048576 + 600000)) $((size / 2 * 1048576)) >"$work/real$size"
done
# Stand-in systemd-run: logs its arguments and runs the command, as a scope would.
cat >"$work/bin/systemd-run" <<'STUB'
#!/usr/bin/env bash
echo "$*" >> "$STUB_DIR/systemd-run.log"
while [ $# -gt 0 ]; do
  case $1 in
    --user | --scope | -q) shift ;;
    -p) shift 2 ;;
    *) break ;;
  esac
done
exec "$@"
STUB
chmod +x "$work/bin/systemd-run"
printf '#!/bin/sh\necho "$STUB_NPROC"\n' >"$work/nproc/nproc"
chmod +x "$work/nproc/nproc"

export STUB_DIR=$work LIB JOB_LOCK_DIR=$locks JOB_MEMINFO=$work/ample
export PATH="$work/bin:$PATH"
unset JOB_SLOTS JOB_RESERVE_GB JOB_DESKTOP_RESERVE_GB JOB_WAIT_MAX_S JOB_LOCK_ALL JOB_LOCK_FDS JOB_ROOT RUNNER_TEMP TMPDIR XDG_RUNTIME_DIR

# A shell that has sourced the library runs the script given.
lib() { bash -c '. "$LIB"; '"$1"; }
# Lists the lock files made so far, one name a line.
lock_files() { find "$locks" -type f -printf '%f\n'; }
# Prints the status of the script under `timeout <seconds>`; 124 means it was still waiting.
status() {
  timeout "$1" bash -c '. "$LIB"; '"$2" >/dev/null 2>&1
  echo $?
}

# --- the sizing ---------------------------------------------------------------------------------
slots() { PATH="$work/nproc:$PATH" STUB_NPROC=$1 env "${@:2}" bash -c '. "$LIB"; job_slots'; }
check slots_memory_bound "$(slots 64)" 4
check slots_core_bound "$(slots 8)" 2
printf 'MemTotal: %d kB\n' $((40 * 1048576)) >"$work/m40"
check slots_reserves_scale_at_40 "$(slots 64 JOB_MEMINFO="$work/m40")" 3
reserves() { JOB_MEMINFO=$work/$1 lib 'echo "$(job_desktop_reserve_gb) $(job_reserve_gb)"'; }
check reserves_8 "$(reserves real8)" '2 4'
check reserves_16 "$(reserves real16)" '4 4'
check reserves_32 "$(reserves real32)" '8 6'
check reserves_64_unchanged "$(reserves real64)" '16 12'
check reserves_bigger_stay "$(printf 'MemTotal: %d kB\n' $((256 * 1048576)) >"$work/m256" && reserves m256)" '16 12'
check slots_64_unchanged "$(slots 64 JOB_MEMINFO="$work/real64")" 3
# A 64 GB machine whose firmware and graphics keep a few GB, so the kernel reports 60 GiB.
printf 'MemTotal: 63361852 kB\n' >"$work/m64-less"
check reserves_64_less_reported "$(reserves m64-less)" '16 12'
check slots_64_less_reported "$(slots 64 JOB_MEMINFO="$work/m64-less")" 3
check memory_free_on_16 "$(JOB_MEMINFO=$work/real16 lib 'job_memory_free; echo $?')" 0
check memory_free_on_32 "$(JOB_MEMINFO=$work/real32 lib 'job_memory_free; echo $?')" 0
check slots_override "$(slots 64 JOB_SLOTS=5)" 5
check slots_reserve_settings "$(slots 64 JOB_DESKTOP_RESERVE_GB=0 JOB_RESERVE_GB=4)" 16
check slots_at_least_one "$(slots 64 JOB_DESKTOP_RESERVE_GB=100000)" 1
check memory_free_ample "$(lib 'job_memory_free; echo $?')" 0
check memory_short "$(JOB_MEMINFO=$work/tight lib 'job_memory_free; echo $?')" 1
check memory_exact "$(JOB_MEMINFO=$work/exact lib 'job_memory_free; echo $?')" 0
check memory_reserve_setting "$(JOB_RESERVE_GB=100000 lib 'job_memory_free; echo $?')" 1

# --- the lock -----------------------------------------------------------------------------------
check lock_free "$(JOB_SLOTS=1 status 2 job_lock)" 0
check lock_contended "$(
  flock "$locks/job-heavy.lock" env JOB_SLOTS=1 timeout 1 bash -c '. "$LIB"; job_lock' >/dev/null 2>&1
  echo $?
)" 124
check lock_reentrant "$(JOB_SLOTS=1 status 2 'job_lock; job_lock')" 0
check lock_inherited "$(JOB_SLOTS=1 status 2 'job_lock; bash -c ". \"\$LIB\"; job_lock"')" 0
check lock_stale_fd "$(
  flock "$locks/job-heavy.lock" env JOB_LOCK_FDS=0 JOB_SLOTS=1 timeout 1 bash -c '. "$LIB"; job_lock' >/dev/null 2>&1
  echo $?
)" 124
check lock_slot_free "$(
  flock "$locks/job-heavy.lock" env JOB_SLOTS=2 timeout 2 bash -c '. "$LIB"; job_lock' >/dev/null 2>&1
  echo $?
)" 0
check lock_slots_full "$(
  flock "$locks/job-heavy.lock" flock "$locks/job-heavy.lock.1" env JOB_SLOTS=2 timeout 3 bash -c '. "$LIB"; job_lock' >/dev/null 2>&1
  echo $?
)" 124
check lock_all_waits "$(
  flock "$locks/job-heavy.lock.1" env JOB_SLOTS=2 JOB_LOCK_ALL=1 timeout 2 bash -c '. "$LIB"; job_lock' >/dev/null 2>&1
  echo $?
)" 124
check lock_all_free "$(JOB_SLOTS=2 JOB_LOCK_ALL=1 status 2 'job_lock; job_lock')" 0
check lock_waits_for_memory "$(
  flock "$locks/job-heavy.lock.1" env JOB_SLOTS=2 JOB_MEMINFO="$work/tight" timeout 3 bash -c '. "$LIB"; job_lock' >/dev/null 2>&1
  echo $?
)" 124
check lock_alone_ignores_memory "$(JOB_MEMINFO=$work/tight status 3 job_lock)" 0
check lock_other_pool_counts_as_a_job "$(
  flock "$locks/job-gpu.lock" env JOB_SLOTS=1 JOB_MEMINFO="$work/tight" timeout 3 bash -c '. "$LIB"; job_lock' >/dev/null 2>&1
  echo $?
)" 124
check lock_own_other_pool_is_not_another_job "$(JOB_MEMINFO=$work/tight JOB_SLOTS=1 status 3 'job_lock gpu; job_lock')" 0
check lock_pools_are_apart "$(
  flock "$locks/job-heavy.lock" env JOB_SLOTS=1 timeout 2 bash -c '. "$LIB"; job_lock gpu' >/dev/null 2>&1
  echo $?
)" 0
check lock_same_pool_waits "$(
  flock "$locks/job-gpu.lock" env JOB_SLOTS=1 timeout 2 bash -c '. "$LIB"; job_lock gpu' >/dev/null 2>&1
  echo $?
)" 124
check lock_pool_name_checked "$(lib 'job_lock "Bad Name" 2> /dev/null; echo $?')" 1
check lock_fds_listed "$(JOB_SLOTS=2 lib 'job_lock gpu; job_lock; set -- $JOB_LOCK_FDS; echo $#')" 2
check lock_files_name_no_project "$(lock_files | grep -vc '^job-[a-z0-9_-]*\.lock\(\.[0-9]*\)\{0,1\}$')" 0
fds='for f in /proc/self/fd/*; do readlink "$f"; done | grep -c "/job-.*\.lock"'
check lock_inherited_by_plain_child "$(JOB_SLOTS=2 lib "job_lock; bash -c '$fds'")" 1
check lock_not_inherited "$(JOB_SLOTS=2 lib "job_lock; job_without_locks bash -c '$fds'")" 0
check lock_all_not_inherited "$(JOB_SLOTS=2 JOB_LOCK_ALL=1 lib "job_lock; job_without_locks bash -c '$fds'")" 0

# --- giving up ----------------------------------------------------------------------------------
# Runs job_lock against a held slot: "<status> <messages naming the limit>".
held() { # held <lock file> <env...>
  local out rc
  out=$(flock "$locks/$1" env "${@:2}" timeout 9 bash -c '. "$LIB"; job_lock' 2>&1)
  rc=$?
  echo "$rc $(grep -c 'gave up.*JOB_WAIT_MAX_S' <<<"$out")"
}
check wait_gives_up "$(held job-heavy.lock JOB_SLOTS=1 JOB_WAIT_MAX_S=1)" '75 1'
check wait_all_gives_up "$(held job-heavy.lock.1 JOB_SLOTS=2 JOB_LOCK_ALL=1 JOB_WAIT_MAX_S=1)" '75 1'
check wait_zero_waits_on "$(held job-heavy.lock JOB_SLOTS=1 JOB_WAIT_MAX_S=0 | cut -d' ' -f1)" 124
check wait_limit_checked "$(held job-heavy.lock JOB_SLOTS=1 JOB_WAIT_MAX_S=soon | cut -d' ' -f1)" 2
check wait_all_given_up_frees_the_slots "$(
  flock "$locks/job-heavy.lock.1" env JOB_SLOTS=2 JOB_LOCK_ALL=1 JOB_WAIT_MAX_S=1 timeout 9 \
    bash -c '. "$LIB"; job_lock 2>/dev/null; flock -n "$JOB_LOCK_DIR/job-heavy.lock" true; echo "$? [${JOB_LOCK_FDS:-}]"'
)" '0 []'
rm -f "$work/ran"
check wait_cmd_exit "$(
  flock "$locks/job-heavy.lock" env JOB_SLOTS=1 JOB_WAIT_MAX_S=1 timeout 9 "$CMD" --no-scope -- touch "$work/ran" 2>/dev/null
  echo $?
)" 75
check wait_cmd_never_ran "$(test -e "$work/ran" && echo ran || echo not)" not

# --- the scope ----------------------------------------------------------------------------------
: >"$work/systemd-run.log"
check scope_runs_command "$(lib 'job_scope 20G -- echo hi')" hi
check scope_properties "$(cat "$work/systemd-run.log")" '--user --scope -q -p CPUWeight=20 -p MemoryHigh=16384M -p MemoryMax=20G echo hi'
check scope_cpu_weight_setting "$(JOB_CPU_WEIGHT=50 lib 'job_scope 5G echo x' >/dev/null && tail -n 1 "$work/systemd-run.log")" '--user --scope -q -p CPUWeight=50 -p MemoryHigh=4096M -p MemoryMax=5G echo x'
check scope_bad_cap "$(lib 'job_scope 20 -- echo hi 2> /dev/null; echo $?')" 2
check scope_cap_needs_whole_g "$(lib 'job_scope 1.5G -- echo hi 2> /dev/null; echo $?')" 2
check scope_needs_command "$(lib 'job_scope 20G 2> /dev/null; echo $?')" 2
check scope_not_inherited "$(JOB_SLOTS=2 lib "job_lock; job_scope 4G -- bash -c '$fds'")" 0
check scope_keeps_status "$(lib 'job_scope 4G -- sh -c "exit 7"; echo $?')" 7

# --- the command --------------------------------------------------------------------------------
: >"$work/systemd-run.log"
"$CMD" -- true
check cmd_default_scope "$(cat "$work/systemd-run.log")" '--user --scope -q -p CPUWeight=20 -p MemoryHigh=9830M -p MemoryMax=12G true'
: >"$work/systemd-run.log"
JOB_MEMINFO=$work/real16 "$CMD" -- true
check cmd_default_cap_scales "$(grep -o 'MemoryMax=.*' "$work/systemd-run.log")" 'MemoryMax=4G true'
: >"$work/systemd-run.log"
"$CMD" --cap 8G -- true
check cmd_cap "$(grep -o 'MemoryMax=.*' "$work/systemd-run.log")" 'MemoryMax=8G true'
: >"$work/systemd-run.log"
JOB_RESERVE_GB=6 "$CMD" -- true
check cmd_cap_follows_reserve "$(grep -o 'MemoryMax=.*' "$work/systemd-run.log")" 'MemoryMax=6G true'
: >"$work/systemd-run.log"
"$CMD" --no-scope -- true
check cmd_no_scope "$(wc -c <"$work/systemd-run.log" | tr -d ' ')" 0
"$CMD" -- sh -c 'exit 7'
check cmd_keeps_status "$?" 7
check cmd_no_command "$(
  "$CMD" 2>/dev/null
  echo $?
)" 2
check cmd_bad_option "$(
  "$CMD" --nope -- true 2>/dev/null
  echo $?
)" 2
check cmd_help_names_options "$("$CMD" --help 2>&1 | grep -o -e '--name' -e '--all' -e '--cap' -e '--no-scope' | sort -u | wc -l)" 4
check cmd_slots "$(JOB_SLOTS=3 "$CMD" --slots)" 3
check cmd_takes_a_slot "$("$CMD" --no-scope -- bash -c "$fds")" 0
check cmd_pool_lock_file "$(
  JOB_SLOTS=1 "$CMD" --name render --no-scope -- true
  lock_files | grep -c '^job-render.lock$'
)" 1
check cmd_waits_while_held "$(
  flock "$locks/job-heavy.lock" env JOB_SLOTS=1 timeout 2 "$CMD" --no-scope -- true >/dev/null 2>&1
  echo $?
)" 124
check cmd_all_waits "$(
  flock "$locks/job-heavy.lock.1" env JOB_SLOTS=2 timeout 2 "$CMD" --all --no-scope -- true >/dev/null 2>&1
  echo $?
)" 124
check cmd_all_runs_free "$(
  JOB_SLOTS=2 timeout 5 "$CMD" --all --no-scope -- true >/dev/null 2>&1
  echo $?
)" 0
mkdir -p "$work/linked"
ln -s "$CMD" "$work/linked/heavy-job"
check cmd_found_through_symlink "$("$work/linked/heavy-job" --no-scope -- echo ok)" ok
# While a job runs its slot is held, and it is free once the job ends.
JOB_SLOTS=1 "$CMD" --no-scope -- sleep 3 &
holder=$!
sleep 1
check cmd_slot_held_while_running "$(
  JOB_SLOTS=1 timeout 1 "$CMD" --no-scope -- true >/dev/null 2>&1
  echo $?
)" 124
wait "$holder"
check cmd_slot_free_after "$(
  JOB_SLOTS=1 timeout 5 "$CMD" --no-scope -- true >/dev/null 2>&1
  echo $?
)" 0

# --- the scratch folders ------------------------------------------------------------------------
mkdir -p "$work/runner" "$work/tmp" "$work/plain"
check scratch_runner_temp_first "$(RUNNER_TEMP=$work/runner TMPDIR=$work/tmp lib scratch_base)" "$work/runner"
check scratch_tmpdir_second "$(TMPDIR=$work/tmp lib scratch_base)" "$work/tmp"
check scratch_job_root_last "$(JOB_ROOT=$work/proj lib scratch_base)" "$work/proj/tmp"
check scratch_made "$([ -d "$work/proj/tmp" ] && echo yes)" yes
check scratch_working_dir_outside_git "$(cd "$work/plain" && GIT_CEILING_DIRECTORIES=$work lib scratch_base)" "$work/plain/tmp"
git init -q "$work/repo"
mkdir -p "$work/repo/sub"
check scratch_git_top_level "$(cd "$work/repo/sub" && lib scratch_base)" "$work/repo/tmp"
made=$(TMPDIR=$work/tmp lib 'scratch_dir d t; touch "$d/f"; chmod 500 "$d"; echo "$d"')
check scratch_dir_removed_at_exit "$(test -e "$made" && echo left || echo gone)" gone
check scratch_dir_in_base "$(TMPDIR=$work/tmp lib 'scratch_dir d t; echo "$d"' | sed 's/-[A-Za-z0-9]*$//')" "$work/tmp/t"
check scratch_dir_keeps_own_exit_trap "$(TMPDIR=$work/tmp lib "trap 'echo mine' EXIT; scratch_dir d t")" mine
check scratch_dir_unwritable_base "$(
  TMPDIR=/proc/nope lib 'scratch_dir d t' 2>/dev/null
  echo $?
)" 1
mkdir -p "$work/run"
check data_dir_in_runtime "$(XDG_RUNTIME_DIR=$work/run lib 'private_data_dir d; echo "$d"' | sed 's/-[A-Za-z0-9]*$//')" "$work/run/job-data"
made=$(XDG_RUNTIME_DIR=$work/run lib 'private_data_dir d; echo "$d"')
check data_dir_removed_at_exit "$(test -e "$made" && echo left || echo gone)" gone
# The folder adds a fixed length to the runtime directory. Under the real one (/run/user/<uid>, at most
# 21 bytes) a 30-byte socket name must still fit in sun_path's 107. Measuring the fixture's own path would
# make the result depend on where the repository is checked out (a CI runner's temporary directory).
check data_dir_fits_socket_path "$(XDG_RUNTIME_DIR=$work/run lib 'private_data_dir d; real=/run/user/4294967294; ((${#real} + ${#d} - ${#XDG_RUNTIME_DIR} + 30 < 107)) && echo short || echo long')" short
check data_dir_falls_back_to_tmp "$(XDG_RUNTIME_DIR=$work/none lib 'private_data_dir d; echo "$d"' | cut -d/ -f1-2)" /tmp

printf '\nheavy-job-guard: %d passed, %d failed\n' "$pass" "$failn"
[ "$failn" -eq 0 ]
