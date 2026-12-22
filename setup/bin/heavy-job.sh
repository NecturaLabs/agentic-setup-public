#!/usr/bin/env bash
# Runs one heavy command (a build, a test run, a render) when the machine has room for it, in a
# memory-capped systemd scope, so jobs from many checkouts and agents do not collide.
#   heavy-job.sh [--name <pool>] [--all] [--cap <n>G | --no-scope] -- <command...>
#   heavy-job.sh --slots
# --name  the pool whose slots to take (default heavy). A pool is also a mutex for one resource:
#         `JOB_SLOTS=1 heavy-job.sh --name gpu -- <command>` runs one GPU job at a time.
# --all   take every slot of the pool, so the command runs alone (a package, a full rebuild).
# --cap   the scope's hard memory cap (default: the job's reserve, JOB_RESERVE_GB, which scales with
#         the machine up to 12G); with --all pass a bigger one.
# --no-scope  take the slot but run the command outside a scope.
# --slots print how many jobs the pool admits at once, and exit.
# The command inherits no slot descriptor, so servers it forks never hold the slot after it exits;
# it must not run heavy-job.sh for the same pool again (it would wait for its own slot).
# The settings (JOB_DESKTOP_RESERVE_GB, JOB_RESERVE_GB, JOB_SLOTS, JOB_WAIT_MAX_S and the rest) are
# in heavy-job-lib.sh. Exits with the command's status, or 75 when no slot came free in time.
set -euo pipefail

here=$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")
# shellcheck source=heavy-job-lib.sh
. "$here/heavy-job-lib.sh"

usage() {
  sed -n '2,/^set -/p' "${BASH_SOURCE[0]}" | sed '$d; s/^# \{0,1\}//' >&2
  exit 2
}

pool=heavy
all=0
scope=1
cap=$(job_reserve_gb)G
while [ $# -gt 0 ]; do
  case $1 in
    --name)
      pool=${2:-}
      shift 2 || usage
      ;;
    --all)
      all=1
      shift
      ;;
    --cap)
      cap=${2:-}
      shift 2 || usage
      ;;
    --no-scope)
      scope=0
      shift
      ;;
    --slots)
      job_slots
      exit 0
      ;;
    -h | --help) usage ;;
    --)
      shift
      break
      ;;
    *) usage ;;
  esac
done
[ $# -gt 0 ] || usage

JOB_LOCK_ALL=$all job_lock "$pool"
if [ "$scope" = 1 ]; then
  job_scope "$cap" -- "$@"
else
  job_without_locks "$@"
fi
