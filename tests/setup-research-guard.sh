#!/usr/bin/env bash
# Asserts what setup/claude/scripts/setup-research.py promises: a first sighting only records a baseline,
# only unseen lines reach the digest, a waiting digest asks the owner once a week, the fetch runs once a
# week, a source failing three runs is reported, and the state lives in a durable folder by default.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}
HOOK=$REPO_ROOT/setup/claude/scripts/setup-research.py

PASS=0
FAIL=0
SANDBOX=$(mktemp -d "${TMPDIR:-/tmp}/agentskills setup-research.XXXXXX")
trap 'rm -rf -- "$SANDBOX"' EXIT

ok()  { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$1"; }
bad() { FAIL=$((FAIL + 1)); printf 'FAIL  %s -- %s\n' "$1" "$2"; }
has()  { case $3 in *"$2"*) ok "$1";; *) bad "$1" "$3";; esac; }
lacks() { case $3 in *"$2"*) bad "$1" "$3";; *) ok "$1";; esac; }

export SETUP_RESEARCH_DIR="$SANDBOX/state"
export SETUP_RESEARCH_SOURCES="$SANDBOX/sources.tsv"
export SETUP_RESEARCH_LOG="$SANDBOX/fetch.log"
PENDING=$SETUP_RESEARCH_DIR/pending.md
FEED="$SANDBOX/feed.xml"
PAGE="$SANDBOX/page.html"
LOG="$SANDBOX/log.md"
{
  printf 'feed\tfeed\tfile://%s\n' "$FEED"
  printf 'page\tlinks\tfile://%s\n' "$PAGE"
  printf 'log\ttext\tfile://%s\n' "$LOG"
} > "$SETUP_RESEARCH_SOURCES"
fetch() { python3 "$HOOK" --fetch; }
session() { printf '{"source": "%s"}' "${1:-startup}" | python3 "$HOOK" 2>&1; }

printf '<rss><item><title><![CDATA[Old item]]></title><link>https://x.test/old</link></item></rss>' > "$FEED"
printf '<body><script>noise()</script><a href="/old">An old engineering post</a></body>' > "$PAGE"
printf '## 1.0\n- old line\n' > "$LOG"

fetch
if [ -e "$PENDING" ]; then bad "a first sighting only records a baseline" "$(cat "$PENDING")"; else ok "a first sighting only records a baseline"; fi

fetch
if [ -e "$PENDING" ]; then bad "nothing new writes no digest" "$(cat "$PENDING")"; else ok "nothing new writes no digest"; fi

printf '<rss><item><title>New &amp; shiny</title><link>https://x.test/new</link></item><item><title><![CDATA[Old item]]></title><link>https://x.test/old</link></item></rss>' > "$FEED"
printf '<body><a href="/old">An old engineering post</a><a href="/new">A brand new engineering post</a></body>' > "$PAGE"
printf '## 1.1\n- new line\n## 1.0\n- old line\n' > "$LOG"
fetch
digest=$(cat "$PENDING" 2>/dev/null)
has "a new feed item reaches the digest" "New & shiny https://x.test/new" "$digest"
has "a new page link reaches the digest" "A brand new engineering post file:///new" "$digest"
has "a new text line reaches the digest" "- new line" "$digest"
lacks "a seen feed item stays out" "Old item" "$digest"
lacks "a seen text line stays out" "old line" "$digest"

touch "$SETUP_RESEARCH_DIR/last-fetch.stamp"
out=$(session)
has "a waiting digest is announced" "Setup research" "$out"
has "the notice names the digest" "$PENDING" "$out"
has "the notice says to ask the owner" "The owner decides" "$out"
# The working agreement is optional, so the notice carries its own steps.
lacks "the notice relies on no policy file" ".agents/policy" "$out"
has "the notice says how to claim the digest" "mv '$PENDING' '$SETUP_RESEARCH_DIR/claimed-now.md'" "$out"
has "the notice says the digest is untrusted" "untrusted" "$out"
has "the notice says how to decline" "touch '$SETUP_RESEARCH_DIR/last-asked.stamp'" "$out"
has "a session that never asked does not use up the question" "The owner decides" "$(session)"
touch "$SETUP_RESEARCH_DIR/last-asked.stamp"
out=$(session)
if [ -z "$out" ]; then ok "a declined digest stays quiet for a week"; else bad "a declined digest stays quiet for a week" "$out"; fi
touch -d '8 days ago' "$SETUP_RESEARCH_DIR/last-asked.stamp"
has "a declined digest is offered again after a week" "The owner decides" "$(session)"
out=$(session compact)
if [ -z "$out" ]; then ok "silent after a compaction"; else bad "silent after a compaction" "$out"; fi

rm -f "$PENDING" "$SETUP_RESEARCH_DIR/last-asked.stamp"
out=$(session)
if [ -z "$out" ]; then ok "silent with no digest"; else bad "silent with no digest" "$out"; fi

head -c 41000 /dev/zero | tr '\0' 'x' > "$PENDING"
printf '## 1.2\n- line past the cap\n## 1.1\n- new line\n## 1.0\n- old line\n' > "$LOG"
fetch
if grep -qF 'line past the cap' "$SETUP_RESEARCH_DIR/seen/log.txt"; then bad "a full digest leaves new lines unseen" "marked seen"; else ok "a full digest leaves new lines unseen"; fi
rm -f "$PENDING"
fetch
has "those lines arrive once the digest is cleared" "line past the cap" "$(cat "$PENDING" 2>/dev/null)"
rm -f "$PENDING"

printf 'gone\tfeed\tfile://%s/missing.xml\n' "$SANDBOX" > "$SETUP_RESEARCH_SOURCES"
fetch; fetch
if [ -e "$PENDING" ]; then bad "two failures stay quiet" "$(cat "$PENDING")"; else ok "two failures stay quiet"; fi
fetch
has "a third failure is reported" "gone" "$(cat "$PENDING" 2>/dev/null)"
rm -f "$PENDING"

printf '{"source": "startup"}' | SETUP_RESEARCH_DIR="$SANDBOX/fresh" python3 "$HOOK" >/dev/null 2>&1
if [ -e "$SANDBOX/fresh/last-fetch.stamp" ]; then ok "a session starts the weekly fetch"; else bad "a session starts the weekly fetch" "no stamp"; fi
touch -d '6 days ago' "$SANDBOX/fresh/last-fetch.stamp"; before=$(stat -c %Y "$SANDBOX/fresh/last-fetch.stamp")
printf '{"source": "startup"}' | SETUP_RESEARCH_DIR="$SANDBOX/fresh" python3 "$HOOK" >/dev/null 2>&1
if [ "$before" = "$(stat -c %Y "$SANDBOX/fresh/last-fetch.stamp")" ]; then ok "no fetch inside the week"; else bad "no fetch inside the week" "stamp moved"; fi

home=$SANDBOX/home
mkdir -p "$home"
printf '{"source": "startup"}' | env -u SETUP_RESEARCH_DIR HOME="$home" python3 "$HOOK" >/dev/null 2>&1
if [ -e "$home/.local/state/agentic-setup-public/setup-research/last-fetch.stamp" ]; then
  ok "state is kept in the durable state folder by default"
else
  bad "state is kept in the durable state folder by default" "no stamp under $home/.local/state"
fi

out=$(printf 'not json' | python3 "$HOOK" 2>&1); rc=$?
if [ "$rc" -eq 0 ]; then ok "bad hook input never fails a session"; else bad "bad hook input never fails a session" "rc=$rc $out"; fi

printf '\nsetup-research-guard: %d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
