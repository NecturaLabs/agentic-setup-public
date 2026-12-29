#!/usr/bin/env python3
"""Lists what this machine offers for making a game: engines, Blender, asset services and hardware.

  survey.py [--balances] [--json] [--search DIR]...

Read-only. Without --balances nothing leaves the machine. With it, each service that is set up is asked for its own
balance, and only by its own tool or at its own address. Keys come from the environment, are never printed, and are
never sent on to an address a service redirects to. Account names and addresses are left out of the output.

--search adds a folder to look for engines and Blender in, for copies that no launcher knows.
Exit status: 0 with a report, 2 on a usage error. What fails or hangs is reported as such and never stops the rest.
"""
import argparse
import glob
import http.client
import json
import os
import platform
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HOME = Path.home()
SYSTEM = platform.system()  # Linux, Darwin or Windows
TIMEOUT = 15
APPS = "/Applications"
SHARED = ("/opt", APPS, "/Users/Shared/Epic Games", "C:/Program Files", "C:/Program Files/Epic Games")
# Python 3.12 and later then leave the current folder out of a search on Windows.
os.environ.setdefault("NoDefaultCurrentDirectoryInExePath", "1")


def which(name):
    """Where a tool is, never one lying in the current folder: that folder may be a project somebody else wrote."""
    path = shutil.which(name)
    return path if path and os.path.isabs(path) else None


def run(*command):
    """The command's output, or None when it is missing, fails or hangs. A hanging one is ended with its children."""
    path = which(command[0])
    if not path:
        return None
    # A file, not a pipe: a child that outlives its parent would keep a pipe open and the reader waiting.
    with tempfile.TemporaryFile() as output:
        try:
            process = subprocess.Popen([path, *command[1:]], stdin=subprocess.DEVNULL, stdout=output,
                                       stderr=subprocess.DEVNULL, start_new_session=True)
        except OSError:
            return None
        try:
            code = process.wait(TIMEOUT)
        except subprocess.TimeoutExpired:
            end(process)
            return None
        output.seek(0)
        return output.read().decode("utf-8", "replace") if code == 0 else None


def end(process):
    if os.name == "nt":
        subprocess.run([os.path.join(os.environ.get("SYSTEMROOT", "C:/Windows"), "System32/taskkill.exe"), "/F", "/T", "/PID",
                        str(process.pid)], stdin=subprocess.DEVNULL, capture_output=True, check=False)
    else:
        os.killpg(process.pid, signal.SIGKILL)
    process.wait()


def json_of(text):
    try:
        return json.loads(text) if text else None
    except ValueError:
        return None


def as_json(text):
    value = json_of(text)
    return value if isinstance(value, dict) else {}


def strings(value):
    """Every string in a JSON value, however deep."""
    if isinstance(value, str):
        yield value
    elif isinstance(value, (list, dict)):
        for inner in value.values() if isinstance(value, dict) else value:
            yield from strings(inner)


def read(path):
    try:
        return Path(path).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """urllib would send the key header along to wherever a redirect points."""

    def redirect_request(self, *_args, **_kwargs):
        return None


def fetch(url, headers):
    request = urllib.request.Request(url, headers={"User-Agent": "game-development-survey", **headers})
    try:
        with urllib.request.build_opener(NoRedirect).open(request, timeout=TIMEOUT) as answer:
            return as_json(answer.read(1_000_000).decode("utf-8", "replace")), None
    except urllib.error.HTTPError as error:
        error.close()
        return {}, "the key was refused" if error.code in (401, 403) else f"the service answered {error.code}"
    except (OSError, ValueError, http.client.HTTPException):
        return {}, "the service gave no usable answer"


# Engines

def names_in(folder):
    try:
        return sorted(os.listdir(folder))
    except OSError:
        return []


def matching(folders, pattern):
    """These folders, their entries and the entries of those, where the name matches in any case."""
    for folder in folders:
        if re.match(pattern, os.path.basename(folder), re.IGNORECASE):
            yield folder
        for name in names_in(folder):
            path = os.path.join(folder, name)
            if re.match(pattern, name, re.IGNORECASE):
                yield path
            elif not name.startswith(".") and os.path.isdir(path):
                yield from (os.path.join(path, inner) for inner in names_in(path) if re.match(pattern, inner, re.IGNORECASE))


def places(extra):
    return list(dict.fromkeys(str(folder) for folder in (*extra, HOME, *SHARED, *mounted())))


def mounted():
    """Where other drives are mounted, since engines are large and often live on one of them."""
    if SYSTEM == "Windows":
        return [f"{letter}:/" for letter in "CDEFGH" if Path(f"{letter}:/").exists()]
    if SYSTEM == "Darwin":
        return glob.glob("/Volumes/*")
    disks = {"ext4", "xfs", "btrfs", "f2fs", "ntfs", "ntfs3", "fuseblk", "exfat", "zfs"}
    rows = [line.split() for line in read("/proc/mounts").splitlines()]
    # A space in a mount point is written as \040.
    return [row[1].replace("\\040", " ") for row in rows if len(row) > 2 and row[2] in disks]


def found(engine, roots, version_of):
    rows, seen = [], set()
    for root in sorted({str(root).strip() for root in roots if isinstance(root, (str, Path)) and str(root).strip()}):
        version, real = version_of(root), os.path.realpath(root)
        if version and real not in seen:
            seen.add(real)
            rows.append({"engine": engine, "version": version, "path": root})
    return rows


def by_command(engine, *commands):
    """The first of these commands that is there. One that gives no version is still listed, as unknown."""
    here = [command for command in commands if which(command[0])]
    for command in here:
        version = re.search(r"\d+\.\d+[\w.+-]*", run(*command) or "")
        if version:
            return [{"engine": engine, "version": version.group(0), "path": " ".join(command[:-1])}]
    named = [command for command in here if command[0] != "flatpak"]
    return [{"engine": engine, "version": "unknown (it gave no version)", "path": named[0][0]}] if named else []


def by_name(engine, folders, pattern):
    """Unpacked copies, told by their name: a program found lying about is never started."""
    rows = []
    for path in matching(folders, pattern):
        version = re.search(r"\d+\.\d+(?:\.\d+)?(?:-(?!linux|macos|windows)[a-z]+\d*)?", os.path.basename(path))
        # A program or its folder, not an archive, a signature or a project beside it. Some drives mark every file as a program.
        inside = ("blender", "blender.exe", "Contents")
        program = any(os.path.exists(os.path.join(path, name)) for name in inside) if os.path.isdir(path) else (os.access(path, os.X_OK) and re.search(r"(\.exe|\.app|x86_64|x86_32|arm64|arm32|linux\.\w+)$", path))
        if version and program:
            rows.append({"engine": engine, "version": version.group(0), "path": path})
    return rows


def unreal_at(root):
    data = as_json(read(Path(root) / "Engine/Build/Build.version"))
    if "MajorVersion" not in data:
        return None
    return ".".join(str(data.get(key, 0)) for key in ("MajorVersion", "MinorVersion", "PatchVersion"))


def unreal(extra):
    roots = [os.environ.get(name) for name in ("UE_ROOT", "UNREAL_ENGINE_ROOT", "UE_ENGINE_DIR")]
    epic = {"Linux": HOME / ".config/Epic", "Darwin": HOME / "Library/Application Support/Epic",
            "Windows": Path(os.environ.get("PROGRAMDATA", "C:/ProgramData")) / "Epic"}.get(SYSTEM, HOME)
    listed = as_json(read(epic / "UnrealEngineLauncher/LauncherInstalled.dat")).get("InstallationList")
    roots += [entry.get("InstallLocation") for entry in listed or [] if isinstance(entry, dict)]
    roots += re.findall(r"^[^=\[;]+=(.+)$", read(epic / "UnrealEngine/Install.ini"), re.MULTILINE)
    if SYSTEM == "Windows":
        for query in (r"HKCU\Software\Epic Games\Unreal Engine\Builds", r"HKLM\SOFTWARE\EpicGames\Unreal Engine"):
            roots += re.findall(r"REG_SZ\s+(\S.*)", run("reg", "query", query, "/s") or "")
    return found("Unreal Engine", [*roots, *extra, *matching(places(extra), r"(linux_)?(ue[_-]?[45]|unreal)")], unreal_at)


def unity_at(root):
    editor = any((Path(root) / tail).exists() for tail in ("Editor/Unity", "Editor/Unity.exe", "Unity.app"))
    version = re.match(r"\d+\.\d+\.\d+\w*", Path(root).name)
    return version.group(0) if editor and version else None


def unity(extra):
    hubs = {"Linux": [HOME / ".config/unityhub", HOME / ".config/UnityHub"],
            "Darwin": [HOME / "Library/Application Support/UnityHub"],
            "Windows": [Path(os.environ.get("APPDATA", HOME)) / "UnityHub"]}.get(SYSTEM, [])
    folders = [HOME / "Unity/Hub/Editor", f"{APPS}/Unity/Hub/Editor", "C:/Program Files/Unity/Hub/Editor", *extra]
    folders += filter(None, (read(hub / "secondaryInstallPath.json").strip().strip('"') for hub in hubs))
    roots = [*extra, *(os.path.join(folder, name) for folder in folders for name in names_in(folder))]
    for hub in hubs:  # editors the user added to the Hub from elsewhere: each names its program, below the version's folder
        for path in strings(json_of(read(hub / "editors-v2.json"))):
            root = re.sub(r"[/\\]+(Editor[/\\]+Unity(\.exe)?|Unity\.app([/\\].*)?)$", "", path)
            if root != path:
                roots.append(root)
    return found("Unity", roots, unity_at)


def godot(extra):
    installed = by_command("Godot", ("godot", "--version"), ("godot4", "--version"), ("godot-mono", "--version"),
                           (f"{APPS}/Godot.app/Contents/MacOS/Godot", "--version"),
                           ("flatpak", "run", "org.godotengine.Godot", "--version"))
    return installed + by_name("Godot", [*places(extra), str(HOME / "Downloads")], r"godot[_-]?v?\d")


def blender(extra):
    programs = sorted(glob.glob("C:/Program Files/Blender Foundation/Blender */blender.exe"), reverse=True)
    installed = by_command("Blender", ("blender", "--version"), (f"{APPS}/Blender.app/Contents/MacOS/Blender", "--version"),
                           *((path, "--version") for path in programs), ("flatpak", "run", "org.blender.Blender", "--version"))
    return installed or by_name("Blender", places(extra), r"blender[_-]\d")


def safely(job, fallback):
    """One odd file or answer must not cost the user the rest of the report."""
    try:
        return job()
    except Exception as error:  # noqa: BLE001 - whatever it is, it is reported and the others go on
        return fallback(type(error).__name__)


def engines(extra):
    rows = []
    for engine, look in (("Unreal Engine", unreal), ("Unity", unity), ("Godot", godot)):
        rows += safely(lambda look=look: look(extra),
                       lambda why, engine=engine: [{"engine": engine, "version": "unknown", "path": f"the search failed ({why})"}])
    return rows


# Services. Each returns: how it was found, whether it can be used, what is left, and a note.

def row(service, makes, via=None, status="not found", left=None, note=""):
    return {"service": service, "makes": makes, "via": via, "status": status, "left": left, "note": note}


def number(value):
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) else None


def credits(service, makes, via, left, note="", total=""):
    if left is None:
        return row(service, makes, via, "check", note=note)
    return row(service, makes, via, "ready" if left > 0 else "empty", f"{left:g}{total} credits", note)


def unanswered(login):
    return f"no balance came back: offline, too slow or signed out; to sign in, the user runs: {login}"


MODELS = "3D models, textures, rigs, animation"


def meshy(balances):
    key = os.environ.get("MESHY_API_KEY")
    if which("meshy"):
        if not balances:
            return row("Meshy", MODELS, "meshy CLI", "installed")
        left = number(as_json(run("meshy", "balance", "get")).get("balance"))
        if left is not None or not key:
            return credits("Meshy", MODELS, "meshy CLI", left, "" if left is not None else unanswered("meshy auth login"))
    if key:
        return by_key("Meshy", "MESHY_API_KEY", key, "https://api.meshy.ai/openapi/v2/balance", balances)
    if which("meshy-mcp-server"):
        return row("Meshy", MODELS, "MCP server", "check", note="the server is installed; its key is held by the harness, so ask its tool")
    return row("Meshy", MODELS)


def tripo(balances):
    key = os.environ.get("TRIPO_API_KEY")
    if which("tripo"):
        if not balances:
            return row("Tripo", MODELS, "tripo CLI", "installed")
        left = number(as_json(run("tripo", "balance", "--json")).get("balance"))
        if left is not None or not key:
            return credits("Tripo", MODELS, "tripo CLI", left, "" if left is not None else unanswered("tripo login"))
    if key:
        host = "openapi.tripo3d.com" if os.environ.get("TRIPO_REGION") == "cn" else "openapi.tripo3d.ai"
        return by_key("Tripo", "TRIPO_API_KEY", key, f"https://{host}/v3/account/balance", balances)
    return row("Tripo", MODELS)


def by_key(service, variable, key, url, balances):
    if not balances:
        return row(service, MODELS, variable, "key set")
    data, problem = fetch(url, {"Authorization": f"Bearer {key}"})
    return credits(service, MODELS, variable, number(data.get("balance")), problem or "")


def higgsfield(balances):
    makes = "images, video, audio"
    if not which("higgsfield"):
        return row("Higgsfield", makes)
    if not balances:
        return row("Higgsfield", makes, "higgsfield CLI", "installed")
    data = as_json(run("higgsfield", "account", "status", "--json"))
    left, plan = number(data.get("credits")), data.get("subscription_plan_type")
    note = unanswered("higgsfield auth login") if left is None else f"{plan} plan" if isinstance(plan, str) else ""
    return credits("Higgsfield", makes, "higgsfield CLI", left, note)


def elevenlabs(balances):
    makes, key = "sound effects, music, voices", os.environ.get("ELEVENLABS_API_KEY")
    if not key:
        tool = which("elevenlabs")
        return row("ElevenLabs", makes, tool and "elevenlabs CLI", "check" if tool else "not found",
                   note="a key in a .env file, a plugin or an MCP server does not show here")
    if not balances:
        return row("ElevenLabs", makes, "ELEVENLABS_API_KEY", "key set")
    data, problem = fetch("https://api.elevenlabs.io/v1/user/subscription", {"xi-api-key": key})
    used, limit, tier = number(data.get("character_count")), number(data.get("character_limit")), data.get("tier")
    left = None if used is None or limit is None else limit - used
    return credits("ElevenLabs", makes, "ELEVENLABS_API_KEY", left, problem or (f"{tier} plan" if isinstance(tier, str) else ""),
                   "" if left is None else f" of {limit:g}")


def codex(_balances):
    makes = "images"
    if not which("codex"):
        return row("Codex", makes)
    if run("codex", "login", "status") is None:
        return row("Codex", makes, "codex CLI", "check", note="not signed in, or it did not answer; to sign in, the user runs: codex login")
    sessions = Path(os.environ.get("CODEX_HOME", HOME / ".codex")) / "sessions"
    files = [path for path in glob.glob(os.path.join(glob.escape(str(sessions)), "*/*/*/*.jsonl")) if os.path.isfile(path)]
    for session in sorted(files, key=os.path.getmtime, reverse=True)[:5]:
        pattern = r'"used_percent":\s*([\d.]+),\s*"window_minutes":\s*(\d+)(?:,\s*"resets_at":\s*(\d+))?'
        last = {int(minutes): (float(used), int(resets or 0)) for used, minutes, resets in re.findall(pattern, read(session)[-400_000:])}
        if last:  # the last line of each window won; a window that has been reset since is full again
            left = {minutes: 100 if 0 < resets < time.time() else 100 - used for minutes, (used, resets) in last.items()}
            return row("Codex", makes, "codex CLI", "ready" if min(left.values()) > 0 else "empty",
                       ", ".join(f"{share:g}% of {window(minutes)}" for minutes, share in sorted(left.items())), "as of its last run")
    return row("Codex", makes, "codex CLI", "ready", note="no recorded allowance; it shows after its next run")


def window(minutes):
    return {300: "5 hours", 10080: "the week"}.get(minutes, f"{minutes / 60:g} hours")


def foundry(balances):
    makes, note = "images", "billed per image; no single balance to read, spend is in the subscription's cost analysis"
    endpoint, key = (any(os.environ.get(f"{prefix}_{tail}") for prefix in ("AZURE", "AZURE_AI", "AZURE_OPENAI")) for tail in ("ENDPOINT", "API_KEY"))
    if endpoint and key:
        return row("Azure Foundry", makes, "environment", "key set", note=note)
    half = f"only the {'endpoint' if endpoint else 'key'} is set in the environment; " if endpoint or key else ""
    if which("az"):
        if not balances:
            return row("Azure Foundry", makes, "az CLI", "installed", note=half + note)
        if as_json(run("az", "account", "show", "--output", "json")).get("state") == "Enabled":
            return row("Azure Foundry", makes, "az CLI", "check", note=half + note + "; ask which image deployment to use")
        return row("Azure Foundry", makes, "az CLI", "check", note=half + "not signed in, or it did not answer; to sign in, the user runs: az login")
    return row("Azure Foundry", makes, half and "environment" or None, "check" if half else "not found", note=half and half + note)


SERVICES = {"Meshy": meshy, "Tripo": tripo, "Higgsfield": higgsfield, "ElevenLabs": elevenlabs, "Codex": codex, "Azure Foundry": foundry}


def services(balances):
    def ask(service):
        return safely(lambda: SERVICES[service](balances), lambda why: row(service, "", None, "check", note=f"the check failed ({why})"))
    with ThreadPoolExecutor(len(SERVICES)) as pool:
        return list(pool.map(ask, SERVICES))


# Hardware, since it decides which engine and which techniques can be tried here

def machine():
    memory, graphics = None, []
    if SYSTEM == "Linux":
        kilobytes = re.search(r"MemTotal:\s+(\d+)", read("/proc/meminfo"))
        memory = int(kilobytes.group(1)) * 1024 if kilobytes else None
        graphics = re.findall(r"(?:VGA compatible|3D|Display) controller: (.+)", run("lspci") or "")
    elif SYSTEM == "Darwin":
        memory = int((run("sysctl", "-n", "hw.memsize") or "0").strip() or 0)
        graphics = re.findall(r"Chipset Model: (.+)", run("system_profiler", "SPDisplaysDataType") or "")
    elif SYSTEM == "Windows":
        ask = "(Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory; (Get-CimInstance Win32_VideoController).Name"
        lines = [line.strip() for line in (run("powershell", "-NoProfile", "-Command", ask) or "").splitlines() if line.strip()]
        memory, graphics = (int(lines[0]) if lines and lines[0].isdigit() else None), lines[1:]
    return {"system": f"{SYSTEM} {platform.machine()}", "cores": os.cpu_count(),
            "memory_gb": round(memory / 2**30) if memory else None, "graphics": graphics}


def survey(balances=False, extra=()):
    helpers = ("node", "bun", "ffmpeg", "git", "git-lfs", "gltfpack", "gltf-transform", "toktx")
    extra = [os.path.abspath(folder) for folder in extra]
    return {"machine": safely(machine, lambda _why: {"system": SYSTEM, "cores": None, "memory_gb": None, "graphics": []}),
            "engines": engines(extra), "blender": safely(lambda: blender(extra), lambda _why: []),
            "services": services(balances), "helpers": [tool for tool in helpers if which(tool)], "balances_read": balances}


def show(report):
    here = report["machine"]
    print(f"Machine: {here['system']}, {here['cores']} cores, {here['memory_gb'] or '?'} GB, {'; '.join(here['graphics']) or 'graphics unknown'}")
    for entry in report["engines"] + report["blender"]:
        print(f"{entry['engine']} {entry['version']}: {entry['path']}")
    if not report["engines"] or not report["blender"]:
        print(f"Not found: {' and '.join(kind for kind in ('engines', 'blender') if not report[kind])}. Ask the user, then use --search.")
    print(f"Helpers: {', '.join(report['helpers']) or 'none'}\n")
    for entry in report["services"]:
        parts = [entry["status"], entry["left"], entry["via"] and f"through {entry['via']}", entry["note"]]
        print(f"{entry['service']} ({entry['makes']}): {', '.join(part for part in parts if part)}")
    if not report["balances_read"]:
        print("\nBalances were not read. Add --balances to ask each service.")


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--balances", action="store_true", help="ask each service that is set up what is left")
    parser.add_argument("--json", action="store_true", help="print one JSON document")
    parser.add_argument("--search", action="append", default=[], metavar="DIR", help="another folder to look for engines and Blender in")
    options = parser.parse_args()
    report = survey(options.balances, options.search)
    if options.json:
        print(json.dumps(report, indent=2))
    else:
        show(report)


if __name__ == "__main__":
    sys.exit(main())
