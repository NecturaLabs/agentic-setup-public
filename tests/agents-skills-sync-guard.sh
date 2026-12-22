#!/usr/bin/env bash
# Asserts what setup/claude/scripts/agents-skills-sync.py promises: ~/.agents/skills links follow
# the enabled user-scope plugins' installed versions, only plugin links are touched, a second run
# is silent, and a broken setup never fails the session.
#
# Runs in a mktemp sandbox used as HOME, with a space in its path.
set -uo pipefail

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=${SCRIPT_DIR%/*}
SYNC=$REPO_ROOT/setup/claude/scripts/agents-skills-sync.py

PASS=0
FAIL=0
SANDBOX=$(mktemp -d "${TMPDIR:-/tmp}/agentskills skills-sync.XXXXXX")
trap 'rm -rf -- "$SANDBOX"' EXIT

ok()  { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$1"; }
bad() { FAIL=$((FAIL + 1)); printf 'FAIL  %s -- %s\n' "$1" "$2"; }
check() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "want '$2', got '$3'"; fi; }

H="$SANDBOX/home"
P="$H/.claude/plugins"
C="$P/cache"
mkdir -p "$H/.agents/skills" "$P/marketplaces/mkt/.claude-plugin" "$H/elsewhere/own" \
  "$C/mkt/tool/1.0/skills/alpha" "$C/mkt/tool/2.0/skills/alpha" "$C/mkt/tool/2.0/skills/beta" \
  "$C/mkt/sub/1.0/picked" "$C/mkt/sub/1.0/unlisted" "$C/mkt/off/1.0/skills/gamma"
for d in "$C"/mkt/*/*/skills/* "$C/mkt/sub/1.0/picked" "$C/mkt/sub/1.0/unlisted" "$H/elsewhere/own"; do
  echo x > "$d/SKILL.md"
done
printf '{"mkt": {"installLocation": "%s"}}' "$P/marketplaces/mkt" > "$P/known_marketplaces.json"
printf '{"plugins": [{"name": "sub", "skills": ["./picked"]}]}' > "$P/marketplaces/mkt/.claude-plugin/marketplace.json"
installed() {
  printf '{"version": 2, "plugins": {"tool@mkt": [{"scope": "user", "installPath": "%s"}], "sub@mkt": [{"scope": "user", "installPath": "%s"}], "off@mkt": [{"scope": "user", "installPath": "%s"}]}}' \
    "$C/mkt/tool/$1" "$C/mkt/sub/1.0" "$C/mkt/off/1.0" > "$P/installed_plugins.json"
}
printf '{"enabledPlugins": {"tool@mkt": true, "sub@mkt": true, "off@mkt": false}}' > "$H/.claude/settings.json"
installed 1.0
ln -s "$H/elsewhere/own" "$H/.agents/skills/own"
ln -s "$C/mkt/off/1.0/skills/gamma" "$H/.agents/skills/gamma"
# A person's own link that leads into a plugin by way of their own folder.
ln -s "$C/mkt/off/1.0/skills/gamma" "$H/elsewhere/mine"
ln -s "$H/elsewhere/mine" "$H/.agents/skills/mine"

run() { HOME="$H" python3 "$SYNC" </dev/null 2>&1; }
target() { readlink -- "$H/.agents/skills/$1" 2>/dev/null || printf 'missing'; }

out=$(run)
check "links an enabled plugin's skill" "$C/mkt/tool/1.0/skills/alpha" "$(target alpha)"
check "follows the marketplace skills list" "$C/mkt/sub/1.0/picked" "$(target picked)"
check "skips a skill the list leaves out" "missing" "$(target unlisted)"
check "removes a disabled plugin's link" "missing" "$(target gamma)"
check "leaves a foreign link alone" "$H/elsewhere/own" "$(target own)"
check "leaves a foreign link that leads into a plugin alone" "$H/elsewhere/mine" "$(target mine)"
case $out in *"removed $H/.agents/skills/gamma"*) ok "reports the removal" ;; *) bad "reports the removal" "$out" ;; esac

check "second run is silent" "" "$(run)"

installed 2.0
out=$(HOME="$H" python3 "$SYNC" --dry-run </dev/null 2>&1)
check "dry run: keeps the old link" "$C/mkt/tool/1.0/skills/alpha" "$(target alpha)"
check "dry run: makes no new link" "missing" "$(target beta)"
case $out in *"dry run, nothing changed"*"relinked $H/.agents/skills/alpha"*) ok "dry run: says what it would do" ;; *) bad "dry run: says what it would do" "$out" ;; esac
printf '{"enabledPlugins": {"tool@mkt": true, "sub@mkt": false, "off@mkt": false}}' > "$SANDBOX/settings.off"
cp "$H/.claude/settings.json" "$SANDBOX/settings.on"
cp "$SANDBOX/settings.off" "$H/.claude/settings.json"
out=$(HOME="$H" python3 "$SYNC" --dry-run </dev/null 2>&1)
check "dry run: keeps a disabled plugin's link" "$C/mkt/sub/1.0/picked" "$(target picked)"
case $out in *"removed $H/.agents/skills/picked"*) ok "dry run: says what it would remove" ;; *) bad "dry run: says what it would remove" "$out" ;; esac
cp "$SANDBOX/settings.on" "$H/.claude/settings.json"
mv "$H/.agents" "$SANDBOX/agents.aside"
HOME="$H" python3 "$SYNC" --dry-run </dev/null >/dev/null 2>&1
check "dry run: makes no skills folder" "no" "$([ -e "$H/.agents" ] && echo yes || echo no)"
rm -rf -- "$H/.agents"
mv "$SANDBOX/agents.aside" "$H/.agents"
out=$(run)
check "relinks to the new version" "$C/mkt/tool/2.0/skills/alpha" "$(target alpha)"
check "links a skill the new version adds" "$C/mkt/tool/2.0/skills/beta" "$(target beta)"
case $out in *"relinked $H/.agents/skills/alpha"*) ok "reports the relink" ;; *) bad "reports the relink" "$out" ;; esac

# Another config folder (CLAUDE_CONFIG_DIR) links its plugins folder to this one, so an update run from that
# folder records install paths through it. The hook still owns the links it makes from them, also
# once the version they point at has been cleaned up.
mkdir "$H/.claude-2"
ln -s "$P" "$H/.claude-2/plugins"
C2="$H/.claude-2/plugins/cache"
mkdir -p "$C/mkt/tool/2.1/skills/alpha" "$C/mkt/tool/2.1/skills/beta"
echo x | tee "$C/mkt/tool/2.1/skills/alpha/SKILL.md" > "$C/mkt/tool/2.1/skills/beta/SKILL.md"
sed "s|$C/mkt/tool/2.0|$C2/mkt/tool/2.1|" "$P/installed_plugins.json" > "$SANDBOX/installed.second"
cp "$SANDBOX/installed.second" "$P/installed_plugins.json"
run >/dev/null
check "links through another config folder's plugins folder" "$C2/mkt/tool/2.1/skills/alpha" "$(target alpha)"
check "second run through it is silent" "" "$(run)"
rm -r "$C/mkt/tool/2.1"
installed 2.0
out=$(run)
check "relinks a link made through it" "$C/mkt/tool/2.0/skills/alpha" "$(target alpha)"
check "relinks every link made through it" "$C/mkt/tool/2.0/skills/beta" "$(target beta)"

rm "$H/.agents/skills/beta"
mkdir "$H/.agents/skills/beta"
out=$(run)
check "never replaces a real folder" "d" "$([ -d "$H/.agents/skills/beta" ] && [ ! -L "$H/.agents/skills/beta" ] && echo d)"
case $out in *"beta is not a link this hook made"*) ok "reports the blocked name" ;; *) bad "reports the blocked name" "$out" ;; esac

cp "$P/installed_plugins.json" "$SANDBOX/installed.good"
echo '{broken' > "$P/installed_plugins.json"
if HOME="$H" python3 "$SYNC" </dev/null >/dev/null 2>&1; then ok "broken setup exits 0"; else bad "broken setup exits 0" "exit $?"; fi
check "unreadable installed_plugins.json keeps every link" "$C/mkt/tool/2.0/skills/alpha" "$(target alpha)"
cp "$SANDBOX/installed.good" "$P/installed_plugins.json"
cp "$H/.claude/settings.json" "$SANDBOX/settings.good"
: > "$H/.claude/settings.json"
run >/dev/null
check "unreadable settings.json keeps every link" "$C/mkt/tool/2.0/skills/alpha" "$(target alpha)"
cp "$SANDBOX/settings.good" "$H/.claude/settings.json"

# Another session's in-flight temporary link is not pruned, and a target that leaves the plugin
# folder through ".." is not a plugin link.
ln -s "$C/mkt/tool/2.0/skills/alpha" "$H/.agents/skills/.beta.99999.tmp"
ln -s "$P/../../elsewhere/own" "$H/.agents/skills/dotdot"
run >/dev/null
check "keeps another session's temporary link" "$C/mkt/tool/2.0/skills/alpha" "$(target .beta.99999.tmp)"
check "a .. target is not a plugin link" "$P/../../elsewhere/own" "$(target dotdot)"
rm "$H/.agents/skills/.beta.99999.tmp" "$H/.agents/skills/dotdot"

# A foreign link on a wanted name is left and reported.
rm "$H/.agents/skills/alpha"
ln -s "$H/elsewhere/own" "$H/.agents/skills/alpha"
out=$(run)
check "never replaces a foreign link" "$H/elsewhere/own" "$(target alpha)"
case $out in *"alpha is not a link this hook made"*) ok "reports the foreign link" ;; *) bad "reports the foreign link" "$out" ;; esac
rm "$H/.agents/skills/alpha"
run >/dev/null

# Project-scope installs are skipped, plugin.json lists skills when the marketplace does not, and
# a name two plugins ship is linked once and reported.
mkdir -p "$C/mkt/proj/1.0/skills/delta" "$C/mkt/man/1.0/.claude-plugin" "$C/mkt/man/1.0/own/epsilon" \
  "$C/mkt/dup/1.0/skills/alpha"
for d in "$C/mkt/proj/1.0/skills/delta" "$C/mkt/man/1.0/own/epsilon" "$C/mkt/dup/1.0/skills/alpha"; do echo x > "$d/SKILL.md"; done
printf '{"skills": "./own/epsilon"}' > "$C/mkt/man/1.0/.claude-plugin/plugin.json"
printf '{"plugins": {"tool@mkt": [{"scope": "user", "installPath": "%s"}], "proj@mkt": [{"scope": "project", "installPath": "%s"}], "man@mkt": [{"scope": "user", "installPath": "%s"}], "dup@mkt": [{"scope": "user", "installPath": "%s"}]}}' \
  "$C/mkt/tool/2.0" "$C/mkt/proj/1.0" "$C/mkt/man/1.0" "$C/mkt/dup/1.0" > "$P/installed_plugins.json"
printf '{"enabledPlugins": {"dup@mkt": true, "tool@mkt": true, "proj@mkt": true, "man@mkt": true}}' > "$H/.claude/settings.json"
out=$(run)
check "skips a project-scope plugin" "missing" "$(target delta)"
check "follows plugin.json skills" "$C/mkt/man/1.0/own/epsilon" "$(target epsilon)"
check "links a shared name once" "$C/mkt/dup/1.0/skills/alpha" "$(target alpha)"
case $out in *"alpha is shipped by two enabled plugins"*) ok "reports the shared name" ;; *) bad "reports the shared name" "$out" ;; esac

# Reached through a symlinked HOME, the hook's own links still count as its own.
rmdir "$H/.agents/skills/beta"
ln -s "$H" "$SANDBOX/linkhome"
HOME="$SANDBOX/linkhome" python3 "$SYNC" </dev/null >/dev/null 2>&1
out=$(HOME="$SANDBOX/linkhome" python3 "$SYNC" </dev/null 2>&1 | grep -v "two enabled plugins")
check "symlinked HOME: second run reports nothing new" "agents-skills-sync (plugin skills for Codex, OpenCode, Hermes and Antigravity):" "$out"

# A project that enables plugins which are off at user scope gets their skills in its own
# .agents/skills, hidden from git through one managed info/exclude block. One that ships an OpenCode
# plugin file also gets it linked into .opencode/plugins, under the plugin's name.
PR="$SANDBOX/proj ect"
mkdir -p "$PR/.claude" "$PR/sub" "$C/mkt/off/9.0/skills/gamma" "$C/mkt/off/9.1/skills/gamma" \
  "$C/mkt/adapter/1.0/skills/adapter-help" "$C/mkt/adapter/1.0/.opencode/plugins" \
  "$C/mkt/named/1.0/.opencode/plugins" "$C/mkt/devonly/1.0/.opencode/plugins"
for d in "$C/mkt/off/9.0/skills/gamma" "$C/mkt/off/9.1/skills/gamma" "$C/mkt/adapter/1.0/skills/adapter-help"; do echo x > "$d/SKILL.md"; done
echo 'export default {}' > "$C/mkt/adapter/1.0/.opencode/plugins/index.js"
echo 'export default {}' > "$C/mkt/named/1.0/.opencode/plugins/named.ts"
# Some other file there is the plugin repository's own tooling, not an entry point.
echo 'export default {}' > "$C/mkt/devonly/1.0/.opencode/plugins/release.js"
git -C "$PR" init -q
printf '{"enabledPlugins": {"tool@mkt": true}}' > "$H/.claude/settings.json"
records() {
  printf '{"plugins": {"tool@mkt": [{"scope": "user", "installPath": "%s"}], "off@mkt": [{"scope": "user", "installPath": "%s"}, {"scope": "%s", "projectPath": "%s", "installPath": "%s"}], "adapter@mkt": [{"scope": "user", "installPath": "%s"}], "named@mkt": [{"scope": "user", "installPath": "%s"}], "devonly@mkt": [{"scope": "user", "installPath": "%s"}]}}' \
    "$C/mkt/tool/2.0" "$C/mkt/off/1.0" "$1" "$PR" "$C/mkt/off/$2" "$C/mkt/adapter/1.0" "$C/mkt/named/1.0" "$C/mkt/devonly/1.0" > "$P/installed_plugins.json"
}
records project 9.0
printf '{"enabledPlugins": {"off@mkt": true, "adapter@mkt": true, "named@mkt": true, "devonly@mkt": true}}' > "$PR/.claude/settings.json"
prun() { printf '{"cwd": "%s"}' "$1" | HOME="$H" python3 "$SYNC" 2>&1; }
ptarget() { readlink -- "$PR/$1" 2>/dev/null || printf 'missing'; }
pclean() { git -C "$PR" status --porcelain --untracked-files=all -- .agents .opencode; }
before=$(cat "$PR/.git/info/exclude")
printf '{"cwd": "%s"}' "$PR" | HOME="$H" python3 "$SYNC" --dry-run >/dev/null 2>&1
check "dry run: a project gets no folder" "no" "$([ -e "$PR/.agents" ] || [ -e "$PR/.opencode" ] && echo yes || echo no)"
check "dry run: a project's info/exclude stays" "$before" "$(cat "$PR/.git/info/exclude")"
prun "$PR/sub" >/dev/null
check "project: links a project-enabled plugin's own install" "$C/mkt/off/9.0/skills/gamma" "$(ptarget .agents/skills/gamma)"
check "project: not in the shared root" "missing" "$(target gamma)"
check "project: a plugin with an OpenCode file keeps its skills" "$C/mkt/adapter/1.0/skills/adapter-help" "$(ptarget .agents/skills/adapter-help)"
check "project: its OpenCode file is linked under its name" "$C/mkt/adapter/1.0/.opencode/plugins/index.js" "$(ptarget .opencode/plugins/adapter.js)"
check "project: a .ts file named after the plugin is linked too" "$C/mkt/named/1.0/.opencode/plugins/named.ts" "$(ptarget .opencode/plugins/named.ts)"
check "project: other files there are not entry points" "missing" "$(ptarget .opencode/plugins/devonly.js)"
check "project: user-enabled skills stay global only" "missing" "$(ptarget .agents/skills/alpha)"
check "project: git sees nothing new" "" "$(pclean)"
check "project: second run is silent" "" "$(prun "$PR")"
: > "$PR/.git/info/exclude"
printf '{"cwd": "%s"}' "$PR" | HOME="$H" python3 "$SYNC" --dry-run >/dev/null 2>&1
check "dry run: an emptied info/exclude stays empty" "" "$(cat "$PR/.git/info/exclude")"
prun "$PR" >/dev/null
check "project: an emptied info/exclude is repaired" "" "$(pclean)"
check "project: one managed block" "1" "$(grep -c 'agents-skills-sync: begin' "$PR/.git/info/exclude")"
ln -s x "$PR/.agents/skills/.gamma.1.tmp"
check "project: a leftover relink temp stays out of git" "" "$(pclean)"
rm "$PR/.agents/skills/.gamma.1.tmp"
printf 'keep-me\n# agents-skills-sync: begin (links to Claude Code plugins; managed, do not edit)\n/stale\n# agents-skills-sync: begin (links to Claude Code plugins; managed, do not edit)\n/orphan\n' > "$PR/.git/info/exclude"
prun "$PR" >/dev/null
check "project: damaged blocks become one" "1" "$(grep -c 'agents-skills-sync: begin' "$PR/.git/info/exclude")"
check "project: stale lines go" "0" "$(grep -c -e '^/stale$' -e '^/orphan$' "$PR/.git/info/exclude")"
check "project: the owner's own lines stay" "keep-me" "$(head -1 "$PR/.git/info/exclude")"
records local 9.1
prun "$PR" >/dev/null
check "project: follows a local-scope upgrade" "$C/mkt/off/9.1/skills/gamma" "$(ptarget .agents/skills/gamma)"
check "project: still clean after the relink" "" "$(pclean)"
# A person's own link into a plugin's OpenCode file, under a name of their choosing, is theirs.
ln -s "$C/mkt/adapter/1.0/.opencode/plugins/index.js" "$PR/.opencode/plugins/mine.js"
printf '{"enabledPlugins": {"off@mkt": true}}' > "$PR/.claude/settings.local.json"
printf '{"enabledPlugins": {"tool@mkt": true}}' > "$PR/.claude/settings.json"
prun "$PR" >/dev/null
check "project: the OpenCode link goes when the project turns the plugin off" "missing" "$(ptarget .opencode/plugins/adapter.js)"
check "project: and so does the .ts one" "missing" "$(ptarget .opencode/plugins/named.ts)"
check "project: a link under another name is left" "$C/mkt/adapter/1.0/.opencode/plugins/index.js" "$(ptarget .opencode/plugins/mine.js)"
rm "$PR/.opencode/plugins/mine.js"
# So is one under the plugin's own name that this hook never made: its exclude block does not list it.
ln -s "$C/mkt/adapter/1.0/.opencode/plugins/index.js" "$PR/.opencode/plugins/adapter.js"
prun "$PR" >/dev/null
check "project: a link the hook did not make is left" "$C/mkt/adapter/1.0/.opencode/plugins/index.js" "$(ptarget .opencode/plugins/adapter.js)"
rm "$PR/.opencode/plugins/adapter.js"
# Only the broken layer could have enabled it now, so skipping that layer would prune the link.
rm "$PR/.claude/settings.local.json"
printf '{broken' > "$PR/.claude/settings.json"
out=$(prun "$PR")
check "project: an unreadable layer keeps the links" "$C/mkt/off/9.1/skills/gamma" "$(ptarget .agents/skills/gamma)"
case $out in *"could not read $PR/.claude/settings.json"*) ok "project: reports the unreadable layer" ;; *) bad "project: reports the unreadable layer" "$out" ;; esac
printf '{"enabledPlugins": {"tool@mkt": true}}' > "$PR/.claude/settings.json"
printf '{"enabledPlugins": {"off@mkt": false}}' > "$PR/.claude/settings.local.json"
prun "$PR" >/dev/null
check "project: settings.local.json can switch it off" "missing" "$(ptarget .agents/skills/gamma)"
check "project: the exclude block goes with the last link" "0" "$(grep -c 'agents-skills-sync' "$PR/.git/info/exclude")"
rm "$PR/.claude/settings.local.json"

# A project without git still needs its .claude folder; a symlinked .agents is never written through.
NG="$SANDBOX/nogit"
mkdir -p "$NG/.claude" "$SANDBOX/elsewhere-agents"
printf '{"enabledPlugins": {"off@mkt": true}}' > "$NG/.claude/settings.json"
ln -s "$SANDBOX/elsewhere-agents" "$NG/.agents"
out=$(prun "$NG")
check "symlinked .agents: nothing written through it" "" "$(ls -A "$SANDBOX/elsewhere-agents")"
case $out in *"is a symlink; linked nothing"*) ok "symlinked .agents: reported" ;; *) bad "symlinked .agents: reported" "$out" ;; esac
rm "$NG/.agents"
prun "$NG" >/dev/null
check "no git: links in a project with .claude" "$C/mkt/off/1.0/skills/gamma" "$(readlink "$NG/.agents/skills/gamma" 2>/dev/null)"

# Another tool's links (a project's own sync script makes its own plugin links) are never removed or
# relinked, and one that already reaches the wanted skill counts as done.
OT="$SANDBOX/other-tool"
mkdir -p "$OT/.claude" "$OT/.agents/skills"
git -C "$OT" init -q
printf '{"enabledPlugins": {"off@mkt": true}}' > "$OT/.claude/settings.json"
ln -s "$C/mkt/tool/1.0/skills/alpha" "$OT/.agents/skills/alpha"
ln -s "$C/mkt/off/1.0/skills/gamma" "$OT/.agents/skills/gamma"
out=$(prun "$OT")
check "other tool: its link for a user plugin survives" "$C/mkt/tool/1.0/skills/alpha" "$(readlink "$OT/.agents/skills/alpha")"
check "other tool: its matching link is left as it is" "$C/mkt/off/1.0/skills/gamma" "$(readlink "$OT/.agents/skills/gamma")"
check "other tool: a matching link is not reported" "" "$out"
check "other tool: no manifest when nothing was linked" "no" "$([ -e "$OT/.agents/skills/.agents-skills-sync.json" ] && echo yes || echo no)"
printf '{"enabledPlugins": {}}' > "$OT/.claude/settings.json"
prun "$OT" >/dev/null
check "other tool: its links survive the plugin being switched off" "$C/mkt/off/1.0/skills/gamma" "$(readlink "$OT/.agents/skills/gamma")"

# Ownership is per link: a name in the manifest whose link another tool has since replaced, a
# name that is now a real folder, and names that are paths are all left alone.
MF="$SANDBOX/manifest-proj"
mkdir -p "$MF/.claude"
git -C "$MF" init -q
printf '{"enabledPlugins": {"off@mkt": true}}' > "$MF/.claude/settings.json"
printf '{"cwd": "%s"}' "$MF" | HOME="$H" python3 "$SYNC" >/dev/null 2>&1
check "manifest: the hook's own link is recorded" "yes" "$(jq -e '.gamma' "$MF/.agents/skills/.agents-skills-sync.json" >/dev/null && echo yes)"
rm "$MF/.agents/skills/gamma"
ln -s "$C/mkt/off/9.0/skills/gamma" "$MF/.agents/skills/gamma"
printf '{"enabledPlugins": {}}' > "$MF/.claude/settings.json"
printf '{"cwd": "%s"}' "$MF" | HOME="$H" python3 "$SYNC" >/dev/null 2>&1
check "manifest: a link another tool replaced is not removed" "$C/mkt/off/9.0/skills/gamma" "$(readlink "$MF/.agents/skills/gamma")"
mkdir -p "$MF/.agents/skills/realdir" "$SANDBOX/outside"
ln -s "$C/mkt/tool/1.0/skills/alpha" "$SANDBOX/outside/x"
printf '{"realdir": "%s", "../../outside/x": "%s"}' "$C/mkt/off/1.0/skills/gamma" "$C/mkt/tool/1.0/skills/alpha" > "$MF/.agents/skills/.agents-skills-sync.json"
printf '{"cwd": "%s"}' "$MF" | HOME="$H" python3 "$SYNC" >/dev/null 2>&1
check "manifest: a real folder it names is kept" "d" "$([ -d "$MF/.agents/skills/realdir" ] && echo d)"
check "manifest: a path-like name is ignored" "$C/mkt/tool/1.0/skills/alpha" "$(readlink "$SANDBOX/outside/x")"
echo x > "$MF/.agents/skills/realdir/f"
printf '{"cwd": "%s"}' "$MF" | HOME="$H" python3 "$SYNC" >/dev/null 2>&1
check "manifest: a real folder is not hidden from git" "?? .agents/skills/realdir/f" "$(git -C "$MF" status --porcelain --untracked-files=all -- .agents/skills/realdir)"

# A plugin whose one skill sits at its root is named by SKILL.md, not by its version folder.
mkdir -p "$C/mkt/rootskill/0.0.0-abc1234"
printf -- '---\nname: root-skill\ndescription: x\n---\n' > "$C/mkt/rootskill/0.0.0-abc1234/SKILL.md"
printf '{"plugins": [{"name": "sub", "skills": ["./picked"]}, {"name": "rootskill", "skills": ["./"]}]}' > "$P/marketplaces/mkt/.claude-plugin/marketplace.json"
jq --arg p "$C/mkt/rootskill/0.0.0-abc1234" '.plugins["rootskill@mkt"] = [{"scope": "user", "installPath": $p}]' "$P/installed_plugins.json" > "$SANDBOX/ip" && mv "$SANDBOX/ip" "$P/installed_plugins.json"
printf '{"enabledPlugins": {"tool@mkt": true, "rootskill@mkt": true}}' > "$H/.claude/settings.json"
run >/dev/null
check "root skill: named from SKILL.md" "$C/mkt/rootskill/0.0.0-abc1234" "$(target root-skill)"
check "root skill: no link named after the version" "missing" "$(target 0.0.0-abc1234)"
printf '{"enabledPlugins": {"tool@mkt": true}}' > "$H/.claude/settings.json"
run >/dev/null

# A non-string cwd changes nothing and still exits 0.
before=$(ls -la "$PR/.agents/skills")
if printf '{"cwd": 5}' | HOME="$H" python3 "$SYNC" >/dev/null 2>&1; then ok "non-string cwd exits 0"; else bad "non-string cwd exits 0" "exit $?"; fi
check "non-string cwd changes nothing" "$before" "$(ls -la "$PR/.agents/skills")"
case $(printf '{"cwd": 5}' | HOME="$H" python3 "$SYNC" 2>&1) in *skipped*) bad "non-string cwd is ignored, not an error" "skipped" ;; *) ok "non-string cwd is ignored, not an error" ;; esac

# --all-projects covers every project ~/.claude.json lists, with no session input.
printf '{"enabledPlugins": {"off@mkt": true}}' > "$PR/.claude/settings.json"
printf '{"projects": {"%s": {}, "/nonexistent/project": {}}}' "$PR" > "$H/.claude.json"
HOME="$H" python3 "$SYNC" --all-projects </dev/null >/dev/null 2>&1
check "--all-projects: relinks a listed project" "$C/mkt/off/9.1/skills/gamma" "$(ptarget .agents/skills/gamma)"
rm "$H/.claude.json"

# At user scope such a plugin's skills are shared like any other's, and no project gets a link for it.
printf '{"enabledPlugins": {"tool@mkt": true, "adapter@mkt": true}}' > "$H/.claude/settings.json"
printf '{"enabledPlugins": {}}' > "$PR/.claude/settings.json"
prun "$PR" >/dev/null
check "user-scope OpenCode plugin: its skills are shared" "$C/mkt/adapter/1.0/skills/adapter-help" "$(target adapter-help)"
check "user-scope OpenCode plugin: no project link" "missing" "$(ptarget .opencode/plugins/adapter.js)"
printf '{"enabledPlugins": {"off@mkt": true}}' > "$PR/.claude/settings.json"
printf '{"enabledPlugins": {"tool@mkt": true}}' > "$H/.claude/settings.json"
run >/dev/null

# Without a session cwd, the directory the hook runs in is not a project; HOME never is.
Q="$SANDBOX/other"
mkdir -p "$Q/.claude"
git -C "$Q" init -q
printf '{"enabledPlugins": {"off@mkt": true}}' > "$Q/.claude/settings.json"
(cd "$Q" && HOME="$H" python3 "$SYNC" </dev/null >/dev/null 2>&1)
check "no session cwd: the working directory is not touched" "no" "$([ -e "$Q/.agents" ] && echo yes || echo no)"
git -C "$H" init -q
prun "$H" >/dev/null
check "HOME as cwd: user links survive" "$C/mkt/tool/2.0/skills/alpha" "$(target alpha)"
check "HOME as cwd: not treated as a project" "missing" "$(target gamma)"
rm -rf "$H/.git"

# A held-open stdin costs at most a second and the shared root is still synced.
rm "$H/.agents/skills/alpha"
start=$(date +%s)
HOME="$H" python3 "$SYNC" < <(sleep 8) >/dev/null 2>&1
check "held-open stdin: shared root still synced" "$C/mkt/tool/2.0/skills/alpha" "$(target alpha)"
check "held-open stdin: returns within the limit" "yes" "$([ $(( $(date +%s) - start )) -le 4 ] && echo yes || echo no)"

printf 'Guard summary: %d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
