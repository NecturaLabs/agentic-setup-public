#!/usr/bin/env python3
"""SessionStart hook: flag skills and plugins installed twice, so duplicates are caught the session
after they appear instead of piling up. Deterministic, read-only and silent when nothing is wrong.

It reports, for Claude Code:
- a plugin installed from more than one marketplace (installed_plugins.json);
- a loose skill in ~/.claude/skills whose name a plugin loaded in this session also ships;
- plugin cache or data folders for a marketplace that is no longer configured (leftovers such as
  a removed `local` marketplace);
and for Codex, from its own files, since `codex plugin list` can hang:
- a loose skill in ~/.agents/skills or ~/.codex/skills whose name an enabled Codex plugin ships;
- one skill name in both of those folders resolving to different files.
A plugin ships the skills its marketplace entry or manifest lists, else those in its `skills` folder. Any
other SKILL.md in its files, such as a mirror kept in its repository, is never loaded and is no duplicate.
Anything it prints is added to the session's context. The check gives up after a few seconds
rather than hold a session's start.
"""
import json
import os
import signal
import sys
from pathlib import Path

try:
    import tomllib
except ImportError:  # Python before 3.11: the Codex plugins are not checked
    tomllib = None

MAX_LINES = 12
TIME_LIMIT_S = 5
HOME = Path.home()
CLAUDE_PLUGINS = HOME / ".claude" / "plugins"
CODEX_PLUGIN_CACHE = HOME / ".codex" / "plugins" / "cache"


def load_json(path):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return None


def loose_skills(root):
    """Skill folders (or links to them) directly under root, by name."""
    if not root.is_dir():
        return {}
    return {
        p.name: p
        for p in root.iterdir()
        if not p.name.startswith(".") and p.name != "synced" and (p / "SKILL.md").exists()
    }


def as_list(value):
    return [value] if isinstance(value, str) else [v for v in value or [] if isinstance(v, str)]


def skill_name(folder):
    """The `name` in the frontmatter, else the folder's: a plugin whose one skill sits at its root is
    installed in a folder named after its version."""
    lines = (folder / "SKILL.md").read_text(errors="replace").splitlines()
    for line in lines[1:] if lines[:1] == ["---"] else []:
        key, _, value = line.partition(":")
        if key == "name" and value.strip():
            return value.strip().strip("'\"")
        if line == "---":
            break
    return folder.name


def skill_names(root, manifest, listed=()):
    """The skills a plugin loads: those listed for it, else in its manifest, else in `skills`."""
    listed = listed or as_list((load_json(root / manifest) or {}).get("skills")) or ["skills"]
    names = set()
    for rel in listed:
        path = Path(os.path.normpath(root / rel))
        found = [path] if (path / "SKILL.md").is_file() else [p.parent for p in path.glob("*/SKILL.md")]
        names |= {skill_name(p) for p in found}
    return names


def linked_from(path):
    """The Claude Code plugin a skill is linked from (cache/<marketplace>/<plugin>/...), else None."""
    try:
        return path.resolve().relative_to((CLAUDE_PLUGINS / "cache").resolve()).parts[1]
    except (IndexError, ValueError):
        return None


def marketplace_skills(known, key):
    name, _, market = key.partition("@")
    location = (known.get(market) or {}).get("installLocation")
    manifest = load_json(Path(location) / ".claude-plugin" / "marketplace.json") if location else None
    for entry in (manifest or {}).get("plugins", []):
        if isinstance(entry, dict) and entry.get("name") == name:
            return as_list(entry.get("skills"))
    return []


def loaded_path(entries, enabled):
    """Where this session loads a plugin from: the project's own install, else the user's unless it is off."""
    project = os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()
    entries = [e for e in (entries if isinstance(entries, list) else [entries])
               if isinstance(e, dict) and e.get("installPath")]
    for entry in entries:
        if entry.get("scope") in ("project", "local") and entry.get("projectPath") == project:
            return entry["installPath"]
    for entry in entries:
        if enabled and entry.get("scope", "user") == "user":
            return entry["installPath"]
    return None


def check_claude():
    issues = []
    installed = load_json(CLAUDE_PLUGINS / "installed_plugins.json") or {}
    installed = installed.get("plugins", installed)
    by_name = {}
    for key in installed:
        name, _, market = key.partition("@")
        by_name.setdefault(name, []).append(market)
    for name, markets in sorted(by_name.items()):
        if len(markets) > 1:
            issues.append(f"Claude plugin {name} is installed from {', '.join(sorted(markets))}")
    known = load_json(CLAUDE_PLUGINS / "known_marketplaces.json") or {}
    switches = (load_json(HOME / ".claude" / "settings.json") or {}).get("enabledPlugins") or {}
    shipped = {}
    for key, entries in installed.items():
        path = loaded_path(entries, switches.get(key) is not False)
        if path:
            for skill in skill_names(Path(path), ".claude-plugin/plugin.json", marketplace_skills(known, key)):
                shipped.setdefault(skill, key)
    for name, path in sorted(loose_skills(HOME / ".claude" / "skills").items()):
        if name in shipped:
            issues.append(f"{path} duplicates skill {name} from plugin {shipped[name]}")
    # Built-in marketplaces (e.g. the Anthropic directory) are absent from known_marketplaces.json
    # but named by the plugins installed from them.
    markets = set(known)
    markets |= {key.partition("@")[2] for key in installed if "@" in key}
    if markets:
        cache = CLAUDE_PLUGINS / "cache"
        for d in sorted(cache.iterdir()) if cache.is_dir() else []:
            if d.is_dir() and d.name not in markets:
                issues.append(f"{d} belongs to no configured marketplace (leftover)")
        data = CLAUDE_PLUGINS / "data"
        for d in sorted(data.iterdir()) if data.is_dir() else []:
            if not any(d.name.endswith("-" + m) for m in markets):
                issues.append(f"{d} belongs to no configured marketplace (leftover)")
    return issues


def codex_plugins():
    """The cache folder of each enabled Codex plugin, by plugin@marketplace. The settings name those of a
    configured marketplace; one installed from the account has only a marker file beside its versions."""
    try:
        switches = tomllib.loads((HOME / ".codex" / "config.toml").read_text()).get("plugins", {})
    except (AttributeError, OSError, ValueError):
        return {}
    found = {}
    for path in CODEX_PLUGIN_CACHE.glob("*/*"):
        key = f"{path.name}@{path.parent.name}"
        remote = (path / ".codex-remote-plugin-install.json").is_file()
        if (switches.get(key) or {}).get("enabled", remote):
            found[key] = path
    return found


def check_codex():
    shipped = {}
    for key, path in sorted(codex_plugins().items()):
        for version in path.iterdir():
            for skill in skill_names(version, ".codex-plugin/plugin.json"):
                shipped.setdefault(skill, key)
    issues = []
    roots = [loose_skills(HOME / ".agents" / "skills"), loose_skills(HOME / ".codex" / "skills")]
    for skills in roots:
        for name, path in sorted(skills.items()):
            # Two plugins may use one name for different skills; only the same plugin twice is a duplicate.
            if name in shipped and linked_from(path) in (None, shipped[name].partition("@")[0]):
                issues.append(f"{path} duplicates skill {name} from Codex plugin {shipped[name]}")
    for name in sorted(set(roots[0]) & set(roots[1])):
        if roots[0][name].resolve() != roots[1][name].resolve():
            issues.append(f"skill {name} is in ~/.agents/skills and ~/.codex/skills as different files")
    return issues


def main():
    if hasattr(signal, "SIGALRM"):
        signal.signal(signal.SIGALRM, lambda *_: sys.exit(0))
        signal.alarm(TIME_LIMIT_S)
    issues = check_claude() + check_codex()
    if not issues:
        return
    print(f"Skill duplicates: {len(issues)} issue(s). A skill or plugin installed twice loads twice."
          " The user decides whether the loose copy or leftover goes, backed up first.")
    for line in issues[:MAX_LINES]:
        print(f"- {line}")
    if len(issues) > MAX_LINES:
        print(f"- and {len(issues) - MAX_LINES} more")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # a broken check must never block a session from starting
        print(f"skill-dupes-check: {exc}", file=sys.stderr)
