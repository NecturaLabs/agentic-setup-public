#!/usr/bin/env python3
"""Lists what this machine offers for making a game: engines, Blender, asset services and hardware.

  survey.py [--balances] [--json] [--search DIR]...

Read-only. Without --balances nothing leaves the machine. With it, each service that is set up is asked for its own
balance, and only by its own tool or at its own address. Keys come from the environment, are never printed, and are
never sent on to an address a service redirects to. Account names and addresses are left out of the output.

--search adds a folder to look for engines in, for copies that no launcher knows.
Exit status: 0 with a report, 2 on a usage error. A tool that fails or hangs becomes a note, never a failure.
"""
import argparse
import glob
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

HOME = Path.home()
SYSTEM = platform.system()  # Linux, Darwin or Windows
TIMEOUT = 25


def run(*command):
    """The command's output, or None when it is missing, fails or hangs."""
    path = shutil.which(command[0])
    if not path:
        return None
    try:
        done = subprocess.run([path, *command[1:]], stdin=subprocess.DEVNULL, capture_output=True, text=True,
                              encoding="utf-8", errors="replace", timeout=TIMEOUT, check=False)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return done.stdout if done.returncode == 0 else None


def as_json(text):
    try:
        value = json.loads(text) if text else None
    except ValueError:
        return {}
    return value if isinstance(value, dict) else {}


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
        return {}, "the key was refused" if error.code in (401, 403) else f"the service answered {error.code}"
    except (OSError, ValueError):
        return {}, "the service could not be reached"


# Engines

def unreal_at(root):
    data = as_json(read(Path(root) / "Engine/Build/Build.version"))
    if "MajorVersion" not in data:
        return None
    return ".".join(str(data.get(key, 0)) for key in ("MajorVersion", "MinorVersion", "PatchVersion"))


def read(path):
    try:
        return Path(path).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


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


def unreal(extra):
    roots = [os.environ.get(name, "") for name in ("UE_ROOT", "UNREAL_ENGINE_ROOT", "UE_ENGINE_DIR")]
    epic = {"Linux": [HOME / ".config/Epic"], "Darwin": [HOME / "Library/Application Support/Epic"],
            "Windows": [Path(os.environ.get("PROGRAMDATA", "C:/ProgramData")) / "Epic"]}.get(SYSTEM, [])
    for base in epic:
        listed = as_json(read(base / "UnrealEngineLauncher/LauncherInstalled.dat")).get("InstallationList", [])
        roots += [entry.get("InstallLocation", "") for entry in listed if isinstance(entry, dict)]
        roots += re.findall(r"^[^=\[;]+=(.+)$", read(base / "UnrealEngine/Install.ini"), re.MULTILINE)
    if SYSTEM == "Windows":
        for query in (r"HKCU\Software\Epic Games\Unreal Engine\Builds", r"HKLM\SOFTWARE\EpicGames\Unreal Engine"):
            roots += re.findall(r"REG_SZ\s+(\S.*)", run("reg", "query", query, "/s") or "")
    folders = [*extra, HOME, "/opt", "/Users/Shared/Epic Games", "C:/Program Files/Epic Games", *mounted()]
    for folder in folders:
        for name in ("UE_*", "Unreal*", "UE5*", "*/UE_*", "*/Unreal*", "*/UE5*"):
            roots += glob.glob(os.path.join(glob.escape(str(folder)), name))
    return found("Unreal Engine", {str(Path(root.strip())) for root in roots if root and root.strip()}, unreal_at)


def unity_at(root):
    name = Path(root).name
    editor = any((Path(root) / tail).exists() for tail in ("Editor/Unity", "Editor/Unity.exe", "Unity.app"))
    return name if editor and re.match(r"\d+\.\d+\.\d+", name) else None


def unity(extra):
    hubs = {"Linux": [HOME / ".config/unityhub", HOME / ".config/UnityHub"],
            "Darwin": [HOME / "Library/Application Support/UnityHub"],
            "Windows": [Path(os.environ.get("APPDATA", HOME)) / "UnityHub"]}.get(SYSTEM, [])
    folders = [HOME / "Unity/Hub/Editor", "/Applications/Unity/Hub/Editor", "C:/Program Files/Unity/Hub/Editor", *extra]
    folders += filter(None, (read(hub / "secondaryInstallPath.json").strip().strip('"') for hub in hubs))
    roots = {path for folder in folders for path in glob.glob(os.path.join(glob.escape(str(folder)), "*"))}
    return found("Unity", roots, unity_at)


def found(engine, roots, version_of):
    rows, seen = [], set()
    for root in sorted(roots):
        version, real = version_of(root), os.path.realpath(root)
        if version and real not in seen:
            seen.add(real)
            rows.append({"engine": engine, "version": version, "path": root})
    return rows


def by_command(name, *commands, pattern=r"\d+\.\d+[\w.+-]*"):
    for command in commands:
        version = re.search(pattern, run(*command) or "")
        if version:
            return [{"engine": name, "version": version.group(0), "path": " ".join(command[:-1])}]
    return []


def blender():
    windows = sorted(glob.glob("C:/Program Files/Blender Foundation/Blender */blender.exe"), reverse=True)
    return by_command("Blender", ("blender", "--version"), ("/Applications/Blender.app/Contents/MacOS/Blender", "--version"),
                      *((path, "--version") for path in windows), ("flatpak", "run", "org.blender.Blender", "--version"))


def engines(extra):
    godot = by_command("Godot", ("godot", "--version"), ("godot4", "--version"), ("godot-mono", "--version"),
                       ("/Applications/Godot.app/Contents/MacOS/Godot", "--version"),
                       ("flatpak", "run", "org.godotengine.Godot", "--version"))
    web = by_command("Web (Three.js and others)", ("node", "--version"), ("bun", "--version"))
    return unreal(extra) + unity(extra) + godot + web


# Services. Each returns: how it was found, whether it can be used, what is left, and a note.

def row(name, makes, via=None, status="not found", left=None, note=""):
    return {"service": name, "makes": makes, "via": via, "status": status, "left": left, "note": note}


def number(value):
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) else None


def usable(left):
    return "check" if left is None else "ready" if left > 0 else "empty"


def meshy(balances):
    makes, key = "3D models, textures, rigs, animation", os.environ.get("MESHY_API_KEY")
    if shutil.which("meshy"):
        if not balances:
            return row("Meshy", makes, "meshy CLI", "installed")
        left = number(as_json(run("meshy", "balance", "get")).get("balance"))
        if left is not None:
            return row("Meshy", makes, "meshy CLI", usable(left), f"{left:g} credits")
        if not key:
            return row("Meshy", makes, "meshy CLI", "check", note="no balance came back; if signed out, the user runs: meshy auth login")
    if not key:
        if shutil.which("meshy-mcp-server"):
            return row("Meshy", makes, "MCP server", "check", note="the server is installed; its key is held by the harness, so ask its tool")
        return row("Meshy", makes)
    if not balances:
        return row("Meshy", makes, "MESHY_API_KEY", "key set")
    data, problem = fetch("https://api.meshy.ai/openapi/v2/balance", {"Authorization": f"Bearer {key}"})
    left = number(data.get("balance"))
    return row("Meshy", makes, "MESHY_API_KEY", usable(left),
               None if left is None else f"{left:g} credits", problem or "")


def tripo(balances):
    makes, key = "3D models, textures, rigs, animation", os.environ.get("TRIPO_API_KEY")
    if not shutil.which("tripo"):
        if not key or not balances:
            return row("Tripo", makes, key and "TRIPO_API_KEY", "key set" if key else "not found")
        host = "openapi.tripo3d.com" if os.environ.get("TRIPO_REGION") == "cn" else "openapi.tripo3d.ai"
        data, problem = fetch(f"https://{host}/v3/account/balance", {"Authorization": f"Bearer {key}"})
        left = number(data.get("balance"))
        return row("Tripo", makes, "TRIPO_API_KEY", usable(left), None if left is None else f"{left:g} credits", problem or "")
    if not balances:
        return row("Tripo", makes, "tripo CLI", "installed")
    left = number(as_json(run("tripo", "balance", "--json")).get("balance"))
    if left is None:
        return row("Tripo", makes, "tripo CLI", "signed out", note="the user runs: tripo login")
    return row("Tripo", makes, "tripo CLI", usable(left), f"{left:g} credits")


def higgsfield(balances):
    makes = "images, video, audio"
    if not shutil.which("higgsfield"):
        return row("Higgsfield", makes)
    if not balances:
        return row("Higgsfield", makes, "higgsfield CLI", "installed")
    data = as_json(run("higgsfield", "account", "status", "--json"))
    left, plan = number(data.get("credits")), data.get("subscription_plan_type")
    if left is None:
        return row("Higgsfield", makes, "higgsfield CLI", "signed out", note="the user runs: higgsfield auth login")
    return row("Higgsfield", makes, "higgsfield CLI", usable(left), f"{left:g} credits", f"{plan} plan" if isinstance(plan, str) else "")


def elevenlabs(balances):
    makes, key = "sound effects, music, voices", os.environ.get("ELEVENLABS_API_KEY")
    if not key:
        return row("ElevenLabs", makes, note="a connected plugin or MCP server shows only in the agent's own tools")
    if not balances:
        return row("ElevenLabs", makes, "ELEVENLABS_API_KEY", "key set")
    data, problem = fetch("https://api.elevenlabs.io/v1/user/subscription", {"xi-api-key": key})
    used, limit = number(data.get("character_count")), number(data.get("character_limit"))
    if used is None or limit is None:
        return row("ElevenLabs", makes, "ELEVENLABS_API_KEY", "check", note=problem or "")
    tier = data.get("tier")
    return row("ElevenLabs", makes, "ELEVENLABS_API_KEY", usable(limit - used), f"{limit - used:g} of {limit:g} credits",
               f"{tier} plan" if isinstance(tier, str) else "")


def codex(_balances):
    makes = "images"
    if not shutil.which("codex"):
        return row("Codex", makes)
    if run("codex", "login", "status") is None:
        return row("Codex", makes, "codex CLI", "signed out", note="the user runs: codex login")
    sessions = Path(os.environ.get("CODEX_HOME", HOME / ".codex")) / "sessions"
    newest = sorted(glob.glob(os.path.join(glob.escape(str(sessions)), "*/*/*/*.jsonl")), key=os.path.getmtime, reverse=True)
    for session in newest[:5]:
        windows = re.findall(r'"used_percent":\s*([\d.]+),\s*"window_minutes":\s*(\d+)', read(session)[-400_000:])
        if windows:
            last = {int(minutes): float(used) for used, minutes in windows}  # later lines win
            left = ", ".join(f"{100 - used:g}% of {window(minutes)}" for minutes, used in sorted(last.items()))
            return row("Codex", makes, "codex CLI", usable(100 - max(last.values())), left, "as of its last run")
    return row("Codex", makes, "codex CLI", "ready", note="no recorded allowance; it shows after its next run")


def window(minutes):
    return {300: "5 hours", 10080: "the week"}.get(minutes, f"{minutes / 60:g} hours")


def foundry(balances):
    makes, note = "images", "billed per image to the Azure subscription; there is no balance to read"
    if any(os.environ.get(key) for key in ("AZURE_AI_ENDPOINT", "AZURE_OPENAI_ENDPOINT", "AZURE_AI_API_KEY", "AZURE_OPENAI_API_KEY")):
        return row("Azure Foundry", makes, "environment", "key set", note=note)
    if not shutil.which("az"):
        return row("Azure Foundry", makes)
    if not balances:
        return row("Azure Foundry", makes, "az CLI", "installed", note=note)
    if as_json(run("az", "account", "show", "--output", "json")).get("state") != "Enabled":
        return row("Azure Foundry", makes, "az CLI", "signed out", note="the user runs: az login")
    return row("Azure Foundry", makes, "az CLI", "check", note=note + "; ask which image deployment to use")


def fab(balances):
    makes = "marketplace: models, materials, sound, effects"
    tool = next((tool for tool in ("necturalabs-fab", "fabcli") if shutil.which(tool)), None)
    if not tool or not balances:
        return row("Fab", makes, tool and f"{tool} CLI", "installed" if tool else "not found")
    if tool == "fabcli":
        return row("Fab", makes, "fabcli CLI", "check", note="run its own sign-in check")
    session = as_json(run(tool, "auth", "status", "--json")).get("data")
    ready = isinstance(session, dict) and isinstance(session.get("auth"), dict) and session["auth"].get("authenticated") is True
    return row("Fab", makes, f"{tool} CLI", "ready" if ready else "signed out",
               note="" if ready else f"the user runs: {tool} auth login --run")


SERVICES = (fab, meshy, tripo, higgsfield, elevenlabs, codex, foundry)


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
    tools = [tool for tool in ("ffmpeg", "git-lfs", "gltfpack", "gltf-transform", "toktx") if shutil.which(tool)]
    return {"machine": machine(), "engines": engines(list(extra)), "blender": blender(),
            "services": [service(balances) for service in SERVICES], "tools": tools, "balances_read": balances}


def show(report):
    here = report["machine"]
    print(f"Machine: {here['system']}, {here['cores']} cores, {here['memory_gb'] or '?'} GB, {'; '.join(here['graphics']) or 'graphics unknown'}")
    for entry in report["engines"] + report["blender"]:
        print(f"{entry['engine']} {entry['version']}: {entry['path']}")
    if not report["blender"]:
        print("Blender: not found")
    print(f"Tools: {', '.join(report['tools']) or 'none'}\n")
    for entry in report["services"]:
        parts = [entry["status"], entry["left"], entry["via"] and f"through {entry['via']}", entry["note"]]
        print(f"{entry['service']} ({entry['makes']}): {', '.join(part for part in parts if part)}")
    if not report["balances_read"]:
        print("\nBalances were not read. Add --balances to ask each service.")


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--balances", action="store_true", help="ask each service that is set up what is left")
    parser.add_argument("--json", action="store_true", help="print one JSON document")
    parser.add_argument("--search", action="append", default=[], metavar="DIR", help="another folder to look for engines in")
    options = parser.parse_args()
    report = survey(options.balances, options.search)
    if options.json:
        print(json.dumps(report, indent=2))
    else:
        show(report)


if __name__ == "__main__":
    sys.exit(main())
