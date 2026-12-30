#!/usr/bin/env bash
# Asserts what setup/claude/scripts/agent-model-guard.py promises: it names every subagent after the
# model and effort it will run on, resolved in the documented order (the `model` argument, the agent
# definition's, CLAUDE_CODE_SUBAGENT_MODEL, the caller's; `inherit`, forks and the built-in Explore and
# Plan take the caller's), and rewrites a `<model>-<effort>` type that contradicts the `model` argument
# when the matching type exists. It changes nothing else in the request, never decides a permission,
# and never blocks a spawn, malformed input included.
#
# Everything runs in a mktemp sandbox: HOME, the project, the transcript and the state file are its own.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}
HOOK=$REPO_ROOT/setup/claude/scripts/agent-model-guard.py

PASS=0
FAIL=0
ok()  { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$1"; }
bad() { FAIL=$((FAIL + 1)); printf 'FAIL  %s -- %s\n' "$1" "$2"; }
check() {
  if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected '$2', got '$3'"; fi
}

SANDBOX=$(mktemp -d "${TMPDIR:-/tmp}/agentskills agent-model.XXXXXX")
trap 'rm -rf -- "$SANDBOX"' EXIT
export HOME="$SANDBOX/home"
unset CLAUDE_CODE_SUBAGENT_MODEL CLAUDE_CODE_EFFORT_LEVEL CLAUDE_CODE_SUBAGENT_EFFORT
PAD="$SANDBOX/scratch pad"
PROJECT="$SANDBOX/project"
mkdir -p "$PAD" "$PROJECT/deep/er" "$HOME/.claude/agents" "$PROJECT/.claude/agents"

agent() { # file, then its frontmatter lines
  local file=$1
  shift
  mkdir -p "$(dirname "$file")"
  { echo ---; printf '%s\n' "$@"; printf -- '---\nBody.\nmodel: opus\n'; } > "$file"
}
for type in opus-high opus-low sonnet-high; do
  agent "$HOME/.claude/agents/$type.md" "name: $type" "model: ${type%-*}" "effort: ${type#*-}"
done
agent "$HOME/.claude/agents/inheriting.md" 'name: inheriting' 'model: inherit'
agent "$HOME/.claude/agents/plain.md" 'name: plain' 'description: names no model'
agent "$HOME/.claude/agents/quoted.md" 'name: "quoted"' "model: 'claude-haiku-4-5'" 'effort: "max"'
agent "$PROJECT/.claude/agents/team/local.md" 'name: local' 'model: haiku' 'effort: low'

transcript="$SANDBOX/session.jsonl"
printf '{"message":{"model":"claude-sonnet-5-5"}}\n{"message":{"model":"claude-opus-5-5"}}\n' > "$transcript"

# Runs the hook on a tool_input, as a session of its own unless $SESSION is set: its output in $out,
# its exit status in $rc.
n=0
spawn() {
  n=$((n + 1))
  out=$(printf '{"tool_name":"Agent","session_id":"%s","scratchpad_dir":"%s","cwd":"%s","transcript_path":"%s","effort":{"level":"medium"}%s,"tool_input":%s}' \
    "${SESSION:-s$n}" "$PAD" "${FROM:-$PROJECT}" "$transcript" "${CALLER:+,\"agent_id\":\"a1\",\"agent_type\":\"$CALLER\"}" "$1" | python3 -B "$HOOK" 2>&1); rc=$?
}
field() { # a field of the rewritten input, or nothing
  python3 -I -c 'import json, sys
print(json.loads(sys.argv[1])["hookSpecificOutput"]["updatedInput"].get(sys.argv[2], ""))' "$out" "$1" 2>/dev/null
}
named() { # case, expected name, tool_input
  spawn "$3"
  check "$1" "$2" "$(field name)"
}

# --- Which model and effort ---------------------------------------------------------------------------
named "typed-agent" "sonnet-high" '{"subagent_type":"sonnet-high"}'
# The session's effort does not reach another model, so that name says the model alone.
named "argument-beats-definition" "haiku" '{"subagent_type":"plain","model":"haiku"}'
named "argument-beats-definitions-model" "opus-low" '{"subagent_type":"local","model":"opus"}'
named "definition-model" "haiku-max" '{"subagent_type":"quoted"}'
named "definition-in-the-project" "haiku-low" '{"subagent_type":"local"}'
FROM="$PROJECT/deep/er" named "definition-found-from-below" "haiku-low" '{"subagent_type":"local"}'
named "inherit-takes-the-callers" "opus-medium" '{"subagent_type":"inheriting"}'
named "no-type-is-general-purpose" "opus-medium" '{}'
named "caller-is-the-last-model-used" "opus-medium" '{"subagent_type":"plain"}'
export CLAUDE_CODE_SUBAGENT_MODEL=sonnet
named "variable-beats-the-caller" "sonnet" '{"subagent_type":"plain"}'
named "variable-not-for-forks" "opus-medium" '{"subagent_type":"fork"}'
named "variable-not-for-explore" "opus-medium" '{"subagent_type":"Explore"}'
named "variable-not-for-plan" "opus-medium" '{"subagent_type":"Plan"}'
named "variable-not-for-inherit" "opus-medium" '{"subagent_type":"inheriting"}'
named "definition-beats-variable" "haiku-low" '{"subagent_type":"local"}'
unset CLAUDE_CODE_SUBAGENT_MODEL
named "fork-ignores-the-argument" "opus-medium" '{"subagent_type":"fork","model":"haiku"}'
agent "$HOME/.claude/agents/Explore.md" 'name: Explore' 'model: haiku' 'effort: low'
named "own-explore-overrides" "haiku-low" '{"subagent_type":"Explore"}'

# --- Where the effort comes from ------------------------------------------------------------------------
named "effort-argument-beats-definition" "opus-xhigh" '{"subagent_type":"opus-high","effort":"xhigh"}'
named "effort-argument-without-definition" "haiku-low" '{"subagent_type":"plain","model":"haiku","effort":"low"}'
named "effort-argument-not-for-forks" "opus-medium" '{"subagent_type":"fork","effort":"xhigh"}'
CALLER=opus-high named "a-subagents-own-effort-reaches-any-model" "haiku-medium" '{"subagent_type":"plain","model":"haiku"}'
# A subagent that no effort was set for runs at the session's, which reaches only the session's model.
CALLER=plain named "a-subagent-without-its-own-passes-none" "haiku" '{"subagent_type":"plain","model":"haiku"}'
CALLER=plain named "a-subagent-without-its-own-same-model" "opus-medium" '{"subagent_type":"plain"}'
mkdir -p "$SANDBOX/session/subagents"
printf '{"message":{"model":"claude-sonnet-5-5"}}\n' > "$SANDBOX/session/subagents/agent-a1.jsonl"
CALLER=sonnet-high named "a-subagents-model-is-its-own" "sonnet-medium" '{"subagent_type":"plain"}'
rm -r "$SANDBOX/session"
named "another-version-is-another-model" "opus" '{"subagent_type":"plain","model":"claude-opus-4-7"}'
named "the-same-version-with-a-suffix" "opus-medium" '{"subagent_type":"plain","model":"claude-opus-5-5[1m]"}'
export CLAUDE_CODE_SUBAGENT_EFFORT=high
named "effort-default-for-subagents" "haiku-high" '{"subagent_type":"plain","model":"haiku"}'
named "effort-default-beats-the-sessions" "opus-high" '{"subagent_type":"plain"}'
named "definition-beats-effort-default" "opus-low" '{"subagent_type":"opus-low"}'
named "effort-default-not-for-forks" "opus-medium" '{"subagent_type":"fork"}'
CALLER=opus-high named "a-subagents-own-effort-beats-the-default" "haiku-medium" '{"subagent_type":"plain","model":"haiku"}'
# The default would have reached the spawning subagent too, so another level there was set for it, and is passed on.
CALLER=plain named "a-level-other-than-the-default-was-set" "haiku-medium" '{"subagent_type":"plain","model":"haiku"}'
unset CLAUDE_CODE_SUBAGENT_EFFORT
export CLAUDE_CODE_EFFORT_LEVEL=max
named "effort-variable-beats-everything" "opus-max" '{"subagent_type":"opus-high","effort":"xhigh"}'
export CLAUDE_CODE_EFFORT_LEVEL=auto
named "effort-variable-auto-is-unset" "opus-high" '{"subagent_type":"opus-high"}'
unset CLAUDE_CODE_EFFORT_LEVEL

mkdir -p "$HOME/.claude/plugins"
agent "$SANDBOX/plugin/agents/checker.md" 'name: checker' 'model: sonnet' 'effort: xhigh'
printf '{"plugins":{"tools@market":[{"installPath":"%s"}]}}' "$SANDBOX/plugin" > "$HOME/.claude/plugins/installed_plugins.json"
named "plugin-agent" "sonnet-xhigh" '{"subagent_type":"tools:checker"}'
named "other-plugins-agent" "opus-medium" '{"subagent_type":"else:checker"}'

# --- A contradicting type -------------------------------------------------------------------------------
spawn '{"subagent_type":"sonnet-high","model":"opus","prompt":"p","description":"d","run_in_background":true}'
check "contradiction-rewritten" "opus-high:opus-high" "$(field subagent_type):$(field name)"
check "contradiction-drops-the-argument" "" "$(field model)"
check "rest-of-the-request-kept" "p:d:True" "$(field prompt):$(field description):$(field run_in_background)"
spawn '{"subagent_type":"sonnet-high","model":"claude-haiku-4-5"}'
check "no-matching-type-kept" "sonnet-high:claude-haiku-4-5:haiku-high" "$(field subagent_type):$(field model):$(field name)"
spawn '{"subagent_type":"sonnet-high","model":"sonnet"}'
check "agreeing-argument-kept" "sonnet-high:sonnet:sonnet-high" "$(field subagent_type):$(field model):$(field name)"
check "decides-no-permission" "hookEventName updatedInput" \
  "$(python3 -I -c 'import json, sys; print(*sorted(json.loads(sys.argv[1])["hookSpecificOutput"]))' "$out")"

# --- A name is given once in a session -------------------------------------------------------------------
SESSION=one named "first-of-a-name" "opus-low" '{"subagent_type":"opus-low"}'
SESSION=one named "second-is-numbered" "opus-low-2" '{"subagent_type":"opus-low"}'
SESSION=one named "third-is-numbered" "opus-low-3" '{"subagent_type":"opus-low"}'
SESSION=one named "another-name-starts-over" "opus-high" '{"subagent_type":"opus-high"}'
SESSION=two named "another-session-starts-over" "opus-low" '{"subagent_type":"opus-low"}'
# Another spawn that is still counting holds the file: this one waits for its count.
python3 -I -c 'import fcntl, sys, time
state = open(sys.argv[1], "w"); fcntl.flock(state, fcntl.LOCK_EX); print("held", flush=True)
time.sleep(0.7); state.write("{\"opus-low\": 4}")' "$PAD/agent-names-busy.json" > "$SANDBOX/held" &
until [ -s "$SANDBOX/held" ]; do sleep 0.02; done
SESSION=busy named "together-none-lost" "opus-low-5" '{"subagent_type":"opus-low"}'
wait
for state in 'not json' '[]' '{"opus-low":"x"}'; do
  printf '%s' "$state" > "$PAD/agent-names-broken.json"
  SESSION=broken named "broken-state-recovers: $state" "opus-low" '{"subagent_type":"opus-low"}'
done

# --- Nothing blocks a spawn ----------------------------------------------------------------------------
passes() { # case, whole input: exit 0 and no rewrite
  out=$(printf '%s' "$2" | python3 -B "$HOOK" 2>/dev/null); rc=$?
  check "$1" "0:" "$rc:$out"
}
passes "not-json" 'not json'
passes "empty" ''
passes "null" 'null'
passes "a-list" '[]'
passes "input-not-an-object" '{"tool_input":"x"}'
passes "input-a-list" '{"tool_input":["ab"]}'
passes "type-not-a-string" '{"tool_input":{"subagent_type":7}}'
passes "model-not-a-string" '{"tool_input":{"subagent_type":"plain","model":["opus"]}}'
passes "unknown-model" "{\"scratchpad_dir\":\"$PAD\",\"tool_input\":{\"subagent_type\":\"plain\",\"model\":\"gpt\"}}"
passes "no-transcript-no-model" "{\"scratchpad_dir\":\"$PAD\",\"tool_input\":{\"subagent_type\":\"plain\"}}"
passes "state-folder-missing" "{\"scratchpad_dir\":\"$SANDBOX/none\",\"tool_input\":{\"subagent_type\":\"opus-low\"}}"
printf 'not json' > "$HOME/.claude/plugins/installed_plugins.json"
named "broken-plugin-list" "opus-medium" '{"subagent_type":"tools:checker"}'
# One unreadable definition, wherever the folder lists it, does not take the others' names away.
for name in 0-first zz-last; do printf -- '---\nname: \xff\xfe\n---\n' > "$HOME/.claude/agents/$name.md"; done
printf -- '---\nname: \xff\xfe\n---\n' > "$PROJECT/.claude/agents/broken.md"
named "unreadable-definition-skipped" "sonnet-high" '{"subagent_type":"sonnet-high"}'

printf '\nAgent-model summary: %d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
