#!/usr/bin/env bash
# Tests skills/hyprland-windows/scripts/hyprwin.py against a stub hyprctl: no compositor, no windows.
set -u
root=$(cd "$(dirname "$0")/.." && pwd)
tool="$root/skills/hyprland-windows/scripts/hyprwin.py"
base=${RUNNER_TEMP:-${TMPDIR:-/tmp}}
mkdir -p "$base"
work=$(mktemp -d "$base/hyprwin-test.XXXXXX")
trap 'rm -rf "$work"' EXIT
pass=0 failn=0
ok() { pass=$((pass + 1)); }
bad() { failn=$((failn + 1)); echo "FAIL: $1"; }

mkdir -p "$work/bin"
# The stub logs every call, answers clients/workspaces from files, and runs an exec_cmd's command for real
# (without the [workspace ...] prefix) so launch can read the pid file.
cat >"$work/bin/hyprctl" <<'STUB'
#!/usr/bin/env bash
echo "$*" >>"$STUB_DIR/calls"
case "$1" in
	clients) [ -n "${STUB_FAIL:-}" ] && exit 1; cat "$STUB_DIR/clients.json" ;;
	workspaces) cat "$STUB_DIR/workspaces.json" ;;
	eval)
		if [[ "$2" == *"hl.exec_cmd([["* ]]; then
			cmd=${2#*\[\[}; cmd=${cmd%\]\]\)}; cmd=${cmd#\[workspace * silent\] }
			setsid bash -c "$cmd" >/dev/null 2>&1 &
			sleep 0.3
			pid=$(cat "$STUB_DIR"/hyprwin-* 2>/dev/null | head -1)
			[ -n "$pid" ] && printf '[{"address":"0xa","class":"probe","pid":%s,"workspace":{"id":%s},"title":"t"}]' "$pid" "${STUB_WS:-5}" >"$STUB_DIR/clients.json"
		fi
		echo ok ;;
esac
STUB
chmod +x "$work/bin/hyprctl"
export PATH="$work/bin:$PATH" STUB_DIR="$work" HYPRWIN_TMP="$work"
echo '[]' >"$work/clients.json"

echo '[{"id":1},{"id":3},{"id":4}]' >"$work/workspaces.json"
[ "$(python3 "$tool" free)" = 5 ] && ok || bad "free should pick the lowest unused agent workspace"

python3 "$tool" launch -w 1 -- sleep 1 2>/dev/null && bad "launch on an owner workspace must be refused" || ok
grep -q exec_cmd "$work/calls" 2>/dev/null && bad "a refused launch must not exec" || ok

: >"$work/calls"
out=$(STUB_WS=5 python3 "$tool" launch -w 5 --class '^probe$' --timeout 5 -- sleep 5)
rc=$?
[ $rc -eq 0 ] && ok || bad "launch on the right workspace should exit 0 (got $rc: $out)"
pid=$(python3 -c 'import json,sys; print(json.loads(sys.argv[1])["pid"])' "$out" 2>/dev/null)
[ -n "$pid" ] && [ -e "/proc/$pid" ] && ok || bad "launch should print the running program's pid"
grep -q "window_rule({name = 'agent-probe', match = {class = \[\[^probe\$\]\]}, workspace = '5 silent'" "$work/calls" && ok || bad "--class should register a persistent silent rule"
grep -q 'hl.exec_cmd(\[\[\[workspace 5 silent\]' "$work/calls" && ok || bad "launch should exec silently on its workspace"

# A window on the wrong workspace is moved back by address, numerically, without following it.
printf '[{"address":"0xb","class":"probe","pid":%s,"workspace":{"id":1},"title":"t"}]' "$pid" >"$work/clients.json"
: >"$work/calls"
python3 "$tool" keep -p "$pid" -w 5 --seconds 0.1
grep -q 'window.move({ workspace = 5, follow = false, window = "address:0xb" })' "$work/calls" && ok || bad "keep should move a stray window back"

out=$(python3 "$tool" close -p "$pid" --timeout 3)
[ ! -e "/proc/$pid" ] && ok || bad "close should end the process"

python3 "$tool" launch -w 5 -- echo ']]' 2>/dev/null && bad "a command holding ']]' must be refused" || ok
: >"$work/calls"
echo '[]' >"$work/clients.json"
python3 "$tool" launch -w 5 --class "'; os.execute('true'); --" -- sleep 1 >/dev/null 2>&1 && ok || bad "a quoted class should launch safely"
grep -q "class = \[\['; os.execute('true'); --\]\]" "$work/calls" && ok || bad "class text must stay inside a Lua string"
python3 "$tool" close -p 1 2>/dev/null && bad "close must refuse PID 1" || ok

# Fullscreen guard: the stub's own fake windows; the state is read from clients at the moment of acting.
sleep 30 &
spid=$!
fs() { printf '[{"address":"0xf","class":"fsapp","pid":1,"fullscreen":%s,"workspace":{"id":%s},"title":"f"},{"address":"0xc","class":"probe","pid":%s,"fullscreen":0,"workspace":{"id":%s},"title":"t"}]' "$1" "$2" "$spid" "$3" >"$work/clients.json"; }
dispatched() { grep -q '^eval' "$work/calls"; }
echo '[{"id":1},{"id":3},{"id":4}]' >"$work/workspaces.json"

fs 2 5 8
[ "$(python3 "$tool" free)" = 6 ] && ok || bad "free must skip a workspace holding a fullscreen window (even one hyprctl workspaces did not list)"
fs 0 5 8
[ "$(python3 "$tool" free)" = 5 ] && ok || bad "fullscreen 0 must not block a workspace"

fs 1 5 8
: >"$work/calls"
err=$(python3 "$tool" launch -w 5 --class '^probe$' -- sleep 1 2>&1 >/dev/null); rc=$?
[ $rc -ne 0 ] && ok || bad "launch onto a fullscreen workspace must fail"
case $err in *fullscreen*) ok ;; *) bad "launch refusal should say fullscreen (got: $err)" ;; esac
dispatched && bad "a refused launch must neither add a window rule nor exec" || ok
python3 "$tool" launch -w 5 --owner -- sleep 1 >/dev/null 2>&1 && bad "--owner must not lift the fullscreen guard" || ok

: >"$work/calls"
python3 "$tool" move -p "$spid" -w 5 2>/dev/null && bad "move onto a fullscreen workspace must fail" || ok
python3 "$tool" keep -p "$spid" -w 5 --seconds 0.1 2>/dev/null && bad "keep onto a fullscreen workspace must fail" || ok
dispatched && bad "a refused move or keep must not dispatch" || ok

# A window sharing a workspace with a fullscreen one is not moved away (that would relayout it), nor is the fullscreen window itself.
fs 1 5 5
python3 "$tool" move -p "$spid" -w 7 2>/dev/null && bad "a window beside a fullscreen window must not be moved" || ok
printf '[{"address":"0xf","class":"fsapp","pid":%s,"fullscreen":2,"workspace":{"id":5},"title":"f"}]' "$spid" >"$work/clients.json"
python3 "$tool" move -p "$spid" -w 7 2>/dev/null && bad "a fullscreen window must not be moved" || ok
python3 "$tool" keep -p "$spid" -w 7 --seconds 0.1 2>/dev/null && bad "keep must not move a fullscreen window" || ok
dispatched && bad "nothing may be dispatched against a fullscreen window or its neighbours" || ok

# Unreadable window state fails closed.
fs 0 5 8
STUB_FAIL=1 python3 "$tool" move -p "$spid" -w 7 2>/dev/null && bad "move must fail when clients cannot be read" || ok
dispatched && bad "an unreadable fullscreen state must not dispatch" || ok

# Without a fullscreen window elsewhere on the target, the same move goes through.
fs 0 5 8
python3 "$tool" move -p "$spid" -w 7 2>/dev/null && ok || bad "move must work when no fullscreen window is involved"
grep -q 'window.move({ workspace = 7, follow = false, window = "address:0xc" })' "$work/calls" && ok || bad "an allowed move should dispatch"
kill "$spid" 2>/dev/null

echo "hyprwin: $pass passed, $failn failed"
[ "$failn" -eq 0 ]
