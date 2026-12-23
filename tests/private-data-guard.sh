#!/usr/bin/env bash
# Proves scripts/check-private-data.py finds each kind of private data, stays quiet on documentation
# examples, and keeps a private pattern's text out of its output. Samples are assembled from pieces
# so this file does not trip the check itself.
set -uo pipefail

REPO_ROOT=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
CHECK=$REPO_ROOT/scripts/check-private-data.py
SANDBOX=$(mktemp -d)
trap 'rm -rf "$SANDBOX"' EXIT
# HOME alone does not move Git's settings: where XDG_CONFIG_HOME is set, Git reads and writes those.
export HOME=$SANDBOX/home GIT_CONFIG_GLOBAL=$SANDBOX/gitconfig GIT_CONFIG_NOSYSTEM=1
mkdir -p "$HOME"
PASS=0
FAIL=0
ok() { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$1"; }
bad() { FAIL=$((FAIL + 1)); printf 'FAIL  %s -- %s\n' "$1" "$2"; }

R=$SANDBOX/repo
git init -q -b main "$R"
git -C "$R" config user.name Demo
git -C "$R" config user.email demo@example.com
run() { python3 -B -I "$CHECK" "$R" "$@" 2>&1; }

# name, expected label (or clean), content
expect() {
  local name=$1 want=$2 out rc
  printf '%s\n' "$3" >"$R/file.md"
  out=$(run)
  rc=$?
  if [ "$want" = clean ]; then
    if [ "$rc" -eq 0 ]; then ok "$name"; else bad "$name" "$out"; fi
  elif [ "$rc" -eq 1 ] && [[ $out == *"file.md:1: $want"* ]]; then
    ok "$name"
  else
    bad "$name" "rc=$rc $out"
  fi
}

at=@
expect "finds a private key" "private key" "-----BEGIN OPENSSH ""PRIVATE KEY-----"
expect "finds a GitHub token" "token" "ghp""_$(printf 'a%.0s' {1..36})"
expect "finds an Anthropic key" "token" "sk-""ant-$(printf 'b%.0s' {1..40})"
expect "finds a Linux home" "home directory" "/ho""me/alice/x"
expect "finds a macOS home" "home directory" "/Us""ers/alice/x"
expect "finds a Windows home" "home directory" "C:\\Us""ers\\alice"
expect "finds an e-mail address" "e-mail address" "alice${at}mail.test.io"
expect "finds an IP address" "IP address" "ssh to 8.8.""4.4 now"
expect "finds a private-range address" "IP address" "10.1.""2.3"
expect "finds a session link" "session link" "claude.ai/code/""session_abc123"
expect "finds an address that ends a sentence" "IP address" "It is 10.1.""2.3."
expect "finds an IPv6 address" "IP address" "at fd7a:115c:""a1e0::12:34"
expect "finds a project key" "token" "sk-""proj-$(printf 'a_b-%.0s' {1..10})"
expect "finds a PGP key" "private key" "-----BEGIN PGP ""PRIVATE KEY BLOCK-----"
expect "finds a home that starts with a digit" "home directory" "/ho""me/4lice/x"
expect "finds a machine written with its network" "IP address" "10.1.""2.3/24"
expect "finds a short IPv6 address" "IP address" "host fd0""0::2 is up"
expect "finds a lower-case Windows home" "home directory" "c:\\us""ers\\alice"
expect "finds an address after an escaped newline" "e-mail address" "a\\nalice${at}mail.test.io"
expect "allows remotes, image names and shared accounts" clean "git${at}gitlab.com:org/repo.git icon${at}2x.png https://x.com/home/index /home/runner/work C:\\Users\\Public"
expect "allows networks, masks and labelled versions" clean "10.0.0.0/8 255.255.255.0 version 1.2.3.4 x[1::2] fe80::/10"
expect "allows code and clock times" clean "std::fs::read 12:30:45 2001:db8::1:2:3"
expect "allows placeholders" clean "/home/<user>/x, /home/user/x, demo@example.com, 192.0.2.7, 127.0.0.1"
expect "allows a long version number" clean "version 26.930.41.400"

printf 'nothing here\n' >"$R/file.md"
git -C "$R" add file.md && git -C "$R" commit -qm 'docs: add a file'
if out=$(run --commits HEAD); then ok "a clean commit passes"; else bad "a clean commit passes" "$out"; fi
git -C "$R" -c user.email="alice${at}mail.test.io" commit -q --allow-empty -m 'docs: again'
out=$(run --commits HEAD)
if [[ $out == *"commit "*": e-mail address"* ]]; then ok "finds an author's address"; else bad "finds an author's address" "$out"; fi

if out=$(run --commits HEAD --allow-identities); then ok "identities can be allowed"; else bad "identities can be allowed" "$out"; fi
git -C "$R" commit -q --allow-empty -m 'docs: x' -m "Reviewed-by: someone at 10.1.""2.3 <alice${at}mail.test.io>"
if [[ $(run --commits HEAD --allow-identities) == *": IP address"* ]]; then ok "still reads the rest of a trailer"; else bad "still reads the rest of a trailer" "missed"; fi
ln -s "/ho""me/alice/x" "$R/link"
if [[ $(run) == *"link:1: home directory"* ]]; then ok "reads a symlink's target"; else bad "reads a symlink's target" "$(run)"; fi
rm "$R/link"

mkdir -p "$HOME/.config/agentic-setup-public"
printf '# mine\nzebra-?server\n' >"$HOME/.config/agentic-setup-public/private-patterns.txt"
printf 'the Zebra-Server host\n' >"$R/file.md"
out=$(run)
rc=$?
if [ "$rc" -eq 1 ] && [[ $out == *"file.md:1: private pattern 2"* ]]; then ok "finds a private pattern"; else bad "finds a private pattern" "$out"; fi
if [[ ${out,,} != *zebra* ]]; then ok "does not print the pattern"; else bad "does not print the pattern" "$out"; fi
printf 'clean\n' >"$R/file.md"
printf 'x\n' >"$R/zebraserver.txt"
if [[ $(run) == *"zebraserver.txt:name: private pattern 2"* ]]; then ok "checks file names"; else bad "checks file names" "$(run)"; fi
rm "$R/zebraserver.txt"
run --patterns "$SANDBOX/none" >/dev/null
rc=$?
if [ "$rc" -eq 2 ]; then ok "a missing patterns file named outright is an error"; else bad "a missing patterns file named outright is an error" "rc=$rc"; fi

# The hook, end to end against a local bare remote.
git init -q --bare "$SANDBOX/remote.git"
cp -R "$REPO_ROOT/.githooks" "$R/.githooks"
mkdir -p "$R/scripts" && cp "$CHECK" "$R/scripts/"
git -C "$R" config core.hooksPath .githooks
git -C "$R" checkout -q --orphan clean
git -C "$R" add file.md scripts .githooks && git -C "$R" commit -qm 'docs: start clean'
if git -C "$R" push -q "$SANDBOX/remote.git" clean 2>/dev/null; then ok "the hook lets a clean push through"; else bad "the hook lets a clean push through" "refused"; fi
refuse() { # name, ref, the finding that must be the reason
  if out=$(git -C "$R" push -q "$SANDBOX/remote.git" "$2" 2>&1); then bad "$1" "pushed"
  elif [[ $out == *$3* ]]; then ok "$1"; else bad "$1" "refused for another reason: $out"; fi
}
refuse "the hook stops a leaking author" main "e-mail address"
printf 'token ghp''_%s\n' "$(printf 'a%.0s' {1..36})" >"$R/file.md"
git -C "$R" commit -qam 'docs: add a token'
printf 'clean\n' >"$R/file.md"
git -C "$R" commit -qam 'docs: remove it'
refuse "the hook stops a secret a later commit removed" clean ": token"
git -C "$R" checkout -q --detach HEAD~2
refuse "the hook stops a leaking branch that is not checked out" clean ": token"
git -C "$R" tag -a -m "from 10.1.""2.3" v1
refuse "the hook stops a leaking tag message" v1 "IP address"
git -C "$R" tag -d v1 >/dev/null
git -C "$R" tag -a -m "from 10.1.""2.3" inner && git -C "$R" tag -a -m outer v2 inner && git -C "$R" tag -d inner >/dev/null
refuse "the hook stops a leaking inner tag" v2 "IP address"
git -C "$R" checkout -q -b names clean~2
printf 'ghp''_%s\n' "$(printf 'a%.0s' {1..36})" | iconv -t UTF-16 >"$R/wide.txt"
git -C "$R" add wide.txt && git -C "$R" commit -qm 'docs: wide'
refuse "the hook stops a token in UTF-16" names ": token"
git -C "$R" reset -q --hard HEAD~1
cp "$R/file.md" "$R/zebra-server.md"
git -C "$R" add zebra-server.md && git -C "$R" commit -qm 'docs: copy'
refuse "the hook stops a leaking name on known content" names "zebra-server.md:name: private pattern"
# Once a contributor's address is on the remote's main, new branches still push.
git -C "$R" remote add origin "$SANDBOX/remote.git"
git -C "$R" checkout -q -b shared clean~2
git -C "$R" -c user.email="alice${at}mail.test.io" commit -q --allow-empty -m 'docs: contributed'
git -C "$R" -c core.hooksPath=/dev/null push -q origin shared
git -C "$R" checkout -q -b topic
git -C "$R" commit -q --allow-empty -m 'docs: mine' -m "Co-authored-by: Codex <noreply${at}openai.com>"
if git -C "$R" push -q origin topic 2>/dev/null; then ok "a new branch skips what the remote has"; else bad "a new branch skips what the remote has" "refused"; fi

printf '\nprivate-data-guard: %d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
