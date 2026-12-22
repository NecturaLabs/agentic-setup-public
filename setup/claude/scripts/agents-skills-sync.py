#!/usr/bin/env python3
"""SessionStart hook: keep ~/.agents/skills, the skill root Codex, OpenCode, Hermes and Antigravity read,
linked to the skills of the plugins Claude Code has enabled at user scope, at their installed version. A
plugin update moves its install path to a new versioned cache folder, so hand-made links fall
behind it; this hook relinks them the next session.

In a project whose .claude/settings.json or settings.local.json enables plugins that are off at
user scope, it does the same in <project>/.agents/skills, which those harnesses read per project (Antigravity
ignores these links, because it follows none that leads out of the project).
Such a plugin that also ships an OpenCode plugin file (.opencode/plugins/index or <plugin name>,
.js or .ts) gets <project>/.opencode/plugins/<plugin name>.js or .ts linked to it. Every project link
is listed in one managed block of git's info/exclude, so the project's tree stays clean.

It manages only symlinks that point into ~/.claude/plugins, directly or through another
config folder (CLAUDE_CONFIG_DIR) whose plugins folder links there. Real folders and links to anywhere
else (such as a distribution's own skills) are left alone, and a name they hold is reported, not taken.
A plugin's skills are its marketplace entry's `skills` list, else its plugin.json `skills`, else
every `skills/<name>/SKILL.md`. When settings.json or installed_plugins.json cannot be read, it
changes nothing, since an empty read would otherwise unlink every skill. It prints one line per
change or conflict and nothing otherwise, and gives up after a few seconds rather than hold a
session's start. With --all-projects it covers every project ~/.claude.json lists
instead of the session's own. --dry-run prints what it would do and changes nothing.
"""
import json
import os
import select
import signal
import subprocess
import sys
from pathlib import Path

MAX_LINES = 1000 if "--dry-run" in sys.argv[1:] else 12
TIME_LIMIT_S = 60 if "--all-projects" in sys.argv[1:] else 5
STDIN_WAIT_S = 1
HOME = Path.home()
CLAUDE = HOME / ".claude"
PLUGINS = CLAUDE / "plugins"
ROOT = HOME / ".agents" / "skills"
PLUGIN_ROOTS = {os.path.normpath(PLUGINS), os.path.realpath(PLUGINS)}
OPENCODE_SUFFIXES = (".js", ".ts")  # what OpenCode loads from a plugins folder
EXCLUDE_BEGIN = "# agents-skills-sync: begin (links to Claude Code plugins; managed, do not edit)"
EXCLUDE_END = "# agents-skills-sync: end"
TMP_PATTERNS = ["/.agents/skills/.*.tmp", "/.opencode/plugins/.*.tmp"]
MANIFEST = ".agents-skills-sync.json"
DRY_RUN = "--dry-run" in sys.argv[1:]


class Unreadable(Exception):
    pass


class TimeUp(Exception):
    pass


def load_json(path, required=False):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError) as exc:
        if required:
            raise Unreadable(f"{path}: {exc.__class__.__name__}") from exc
        return None


def as_list(value):
    if isinstance(value, str):
        return [value]
    return [v for v in value if isinstance(v, str)] if isinstance(value, list) else []


def marketplace_skills(market, plugin):
    known = load_json(PLUGINS / "known_marketplaces.json") or {}
    location = (known.get(market) or {}).get("installLocation")
    if not location:
        return []
    manifest = load_json(Path(location) / ".claude-plugin" / "marketplace.json") or {}
    for entry in manifest.get("plugins", []):
        if isinstance(entry, dict) and entry.get("name") == plugin:
            return as_list(entry.get("skills"))
    return []


def plugin_skills(key, install_path):
    plugin, _, market = key.partition("@")
    root = Path(os.path.normpath(install_path))
    listed = marketplace_skills(market, plugin)
    if not listed:
        manifest = load_json(root / ".claude-plugin" / "plugin.json") or {}
        listed = as_list(manifest.get("skills"))
    if not listed:
        return sorted(p.parent for p in root.glob("skills/*/SKILL.md"))
    dirs = []
    for rel in listed:
        path = Path(os.path.normpath(root / rel))
        dirs += [path] if (path / "SKILL.md").is_file() else sorted(p.parent for p in path.glob("*/SKILL.md"))
    return dirs


def enabled_in(settings):
    return {k for k, v in (settings.get("enabledPlugins") or {}).items() if v is True}


def install_path(records, project):
    """The project's own install of a plugin, else the user-scope one."""
    records = [r for r in records or [] if isinstance(r, dict) and r.get("installPath")]
    for record in records:
        if project and record.get("scope") in ("project", "local") and record.get("projectPath") == str(project):
            return record["installPath"]
    for record in records:
        if record.get("scope") == "user":
            return record["installPath"]
    return None


def load_inputs():
    settings = load_json(CLAUDE / "settings.json", required=True)
    installed = load_json(PLUGINS / "installed_plugins.json", required=True)
    if not isinstance(settings, dict) or not isinstance(installed, dict):
        raise Unreadable("settings.json or installed_plugins.json is not a JSON object")
    return settings, installed.get("plugins", installed)


def wanted(keys, installed, project=None):
    links, notes = {}, []
    for key in sorted(keys):
        path = install_path(installed.get(key), project)
        if not path:
            continue
        for skill in plugin_skills(key, path):
            name = skill_name(skill)
            if name in links:
                notes.append(f"skill {name} is shipped by two enabled plugins; kept {links[name][0]}, skipped {key}")
                continue
            links[name] = (key, skill)
    return links, notes


def skill_name(skill_dir):
    """The `name` in SKILL.md's frontmatter, else the folder's name: a plugin whose one skill sits
    at its root is installed in a folder named after its version."""
    try:
        text = (skill_dir / "SKILL.md").read_text(errors="replace")
    except OSError:
        return skill_dir.name
    if text.startswith("---"):
        for line in text.splitlines()[1:]:
            if line.strip() == "---":
                break
            key, _, value = line.partition(":")
            name = value.strip().strip("'\"")
            if key.strip() == "name" and name and "/" not in name and not name.startswith("."):
                return name
    return skill_dir.name


def link_target(entry):
    target = os.readlink(entry)
    return os.path.normpath(target if os.path.isabs(target) else os.path.join(entry.parent, target))


def plugin_link(entry):
    if entry.name.startswith(".") or not entry.is_symlink():
        return False
    target = link_target(entry)
    if any(target.startswith(root + os.sep) for root in PLUGIN_ROOTS):
        return True
    # Another config folder (CLAUDE_CONFIG_DIR) can link its plugins folder to this one, and the install paths
    # it records go through that link. Only that folder is resolved: a person's own link may lead into
    # a plugin by another way and is not the hook's.
    head, sep, _ = target.partition(f"{os.sep}plugins{os.sep}")
    return bool(sep) and os.path.realpath(f"{head}{os.sep}plugins") in PLUGIN_ROOTS


def plain_name(name):
    return isinstance(name, str) and name and "/" not in name and not name.startswith(".")


def read_owned(root, adopt):
    """The links this hook made in root, as name -> target from its manifest, keeping only those
    still pointing where the hook pointed them: a link another tool has since replaced is that
    tool's. Without a manifest, the shared root adopts its existing plugin links (made by hand
    before this hook); a project root owns nothing yet, so links another tool made there are never
    touched."""
    try:
        recorded = json.loads((root / MANIFEST).read_text())
    except (OSError, ValueError):
        recorded = None
    if isinstance(recorded, dict):
        return {n: t for n, t in recorded.items()
                if plain_name(n) and isinstance(t, str) and plugin_link(root / n) and link_target(root / n) == t}
    if recorded is None and adopt and root.is_dir():
        return {e.name: link_target(e) for e in root.iterdir() if plugin_link(e)}
    return {}


def write_owned(root, owned):
    if DRY_RUN:
        return
    path = root / MANIFEST
    if not owned:
        path.unlink(missing_ok=True)
        return
    tmp = root / f".{MANIFEST}.{os.getpid()}.tmp"
    tmp.write_text(json.dumps(dict(sorted(owned.items())), indent=0) + "\n")
    os.replace(tmp, path)


def place(entry, target):
    """Point entry at target in one rename, so a concurrent session or the time limit never sees
    the name missing."""
    if DRY_RUN:
        return
    tmp = entry.with_name(f".{entry.name}.{os.getpid()}.tmp")
    tmp.unlink(missing_ok=True)
    try:
        tmp.symlink_to(target)
        os.replace(tmp, entry)
    finally:
        tmp.unlink(missing_ok=True)


def sync_root(root, links, lines, kept=None, adopt=False, manifest=True, owns=None):
    """Link each wanted name and remove the links this hook made that are no longer wanted. Only
    names this hook owns (its manifest, or `owns` where no manifest can live) are ever relinked or
    removed. A link someone else made that already reaches the wanted skill is left as it is.
    Every link this hook owns afterwards is added to `kept`."""
    if not links and not root.is_dir():
        return
    if not DRY_RUN:
        root.mkdir(parents=True, exist_ok=True)
    present = list(root.iterdir()) if root.is_dir() else []
    owned = read_owned(root, adopt) if manifest else {e.name: link_target(e) for e in present if owns and owns(e)}
    for name, (key, target) in links.items():
        entry = root / name
        try:
            if entry.is_symlink() or entry.exists():
                if name in owned:
                    if link_target(entry) != str(target):
                        place(entry, target)
                        lines.append(f"relinked {entry} -> {target}")
                elif os.path.realpath(entry) == os.path.realpath(target):
                    continue
                else:
                    lines.append(f"{entry} is not a link this hook made; left it, so {key}'s {name} is not linked")
                    continue
            else:
                place(entry, target)
                lines.append(f"linked {entry} -> {target} ({key})")
            owned[name] = str(target)
        except OSError as exc:
            lines.append(f"could not link {entry}: {exc.__class__.__name__}: {exc}")
    for name in sorted(set(owned) - set(links)):
        entry = root / name
        try:
            if plugin_link(entry) and link_target(entry) == owned[name]:
                if not DRY_RUN:
                    entry.unlink()
                lines.append(f"removed {entry}: no enabled plugin ships it")
            del owned[name]
        except OSError as exc:
            lines.append(f"could not remove {entry}: {exc.__class__.__name__}: {exc}")
    if manifest:
        write_owned(root, owned)
    if kept is not None:
        kept += [root / n for n in owned] + ([root / MANIFEST] if manifest and owned else [])


def git(project, *args):
    try:
        done = subprocess.run(["git", "-C", str(project), *args], capture_output=True, text=True, timeout=2, check=False)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return done.stdout.strip() if done.returncode == 0 else None


def project_root(cwd):
    top = git(cwd, "rev-parse", "--show-toplevel")
    root = Path(top) if top else Path(cwd)
    if root.resolve() == HOME.resolve() or not (root / ".claude").is_dir():
        return None
    return root


def excluded(project):
    """The paths the managed block of git's info/exclude lists: the links this hook made."""
    path = git(project, "rev-parse", "--git-path", "info/exclude")
    path = project / path if path else None  # an absolute path stays as it is
    if not path or not path.is_file():
        return set()
    listed, inside = set(), False
    for line in path.read_text().splitlines():
        if line in (EXCLUDE_BEGIN, EXCLUDE_END):
            inside = line == EXCLUDE_BEGIN
        elif inside:
            listed.add(line)
    return listed


def exclude(project, entries):
    """Rewrite one managed block of git's info/exclude to list exactly these links (plus the
    temporary names a relink uses), so a project never sees them as untracked files."""
    path = git(project, "rev-parse", "--git-path", "info/exclude")
    if not path:
        return
    path = Path(path) if os.path.isabs(path) else project / path
    current = path.read_text().splitlines() if path.is_file() else []
    # Drop every managed block, a damaged one without its end marker included, and put one back
    # where the first was.
    kept_lines, at, inside = [], None, False
    for line in current:
        if line == EXCLUDE_BEGIN:
            at = len(kept_lines) if at is None else at
            inside = True
        elif inside and line == EXCLUDE_END:
            inside = False
        elif not inside:
            kept_lines.append(line)
    at = len(kept_lines) if at is None else at
    block = [f"/{e.relative_to(project).as_posix()}" for e in sorted(entries)]
    block = [EXCLUDE_BEGIN, *block, *TMP_PATTERNS, EXCLUDE_END] if block else []
    lines = kept_lines[:at] + block + kept_lines[at:]
    if lines != current and not DRY_RUN:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("\n".join(lines) + "\n" if lines else "")


def real_dir_under(project, *parts):
    """The project's own path for parts, unless any of it is a symlink leading elsewhere."""
    path = project
    for part in parts:
        path = path / part
        if path.is_symlink():
            return None
    return path


def opencode_entry(plugin, install):
    """The OpenCode plugin file a Claude plugin ships, by the conventional names only: any other
    file there may be its repository's own tooling."""
    folder = Path(os.path.normpath(install)) / ".opencode" / "plugins"
    for stem in (plugin, "index"):
        for suffix in OPENCODE_SUFFIXES:
            if (folder / f"{stem}{suffix}").is_file():
                return folder / f"{stem}{suffix}"
    return None


def opencode_links(keys, installed, project):
    """The .opencode/plugins links for these plugins: file name -> (key, entry point)."""
    links = {}
    for key in sorted(keys):
        plugin = key.partition("@")[0]
        path = install_path(installed.get(key), project)
        entry = opencode_entry(plugin, path) if path and plain_name(plugin) else None
        if entry:
            links.setdefault(plugin + entry.suffix, (key, entry))
    return links


def our_opencode_link(entry):
    """OpenCode loads every file in .opencode/plugins, so no manifest goes there. A link the hook could
    have made is named after a plugin and leads to that plugin's OpenCode entry point."""
    if not plugin_link(entry):
        return False
    target = Path(link_target(entry))
    return (target.parent.parts[-2:] == (".opencode", "plugins") and target.suffix == entry.suffix
            and target.stem in (entry.stem, "index") and entry.stem in target.parts[:-3])


def sync_project(lines, cwd, user, installed):
    project = project_root(cwd)
    if not project:
        return
    keys = set(user)
    for name in ("settings.json", "settings.local.json"):
        layer = project / ".claude" / name
        if not layer.is_file():
            continue
        data = load_json(layer)
        if not isinstance(data, dict):
            lines.append(f"left {project}'s plugin links as they were: could not read {layer}")
            return
        for key, value in (data.get("enabledPlugins") or {}).items():
            if value is True:
                keys.add(key)
            else:
                keys.discard(key)
    resolved = project.resolve()
    kept = []

    skills = real_dir_under(project, ".agents", "skills")
    links, notes = wanted(keys - user, installed, resolved)
    lines += notes
    if skills is None:
        if links:
            lines.append(f"{project}/.agents or its skills folder is a symlink; linked nothing there")
    elif links or skills.is_dir():
        sync_root(skills, links, lines, kept)

    plugins = real_dir_under(project, ".opencode", "plugins")
    entries = opencode_links(keys - user, installed, resolved)
    if plugins is not None and (entries or plugins.is_dir()):
        # A person can make the same link by hand, so one no longer wanted goes only if the hook listed it.
        listed = excluded(project)
        sync_root(plugins, entries, lines, kept, manifest=False, owns=lambda e: our_opencode_link(e)
                  and (e.name in entries or f"/{e.relative_to(project).as_posix()}" in listed))

    exclude(project, kept)


def session_cwd():
    """The session's cwd from the hook's JSON input, waiting at most STDIN_WAIT_S for it."""
    try:
        if sys.stdin.isatty() or not select.select([sys.stdin], [], [], STDIN_WAIT_S)[0]:
            return None
        data = json.loads(sys.stdin.read() or "{}")
    except (OSError, ValueError):
        return None
    cwd = data.get("cwd") if isinstance(data, dict) else None
    return cwd if isinstance(cwd, str) and cwd else None


def known_projects():
    """The project folders Claude Code has opened (~/.claude.json), for runs outside a session."""
    data = load_json(HOME / ".claude.json") or {}
    projects = data.get("projects") if isinstance(data, dict) else None
    return sorted(p for p in (projects or {}) if isinstance(p, str) and os.path.isdir(p))


def sync(lines):
    settings, installed = load_inputs()
    user = enabled_in(settings)
    links, notes = wanted(user, installed)
    lines += notes
    sync_root(ROOT, links, lines, adopt=True)
    if "--all-projects" in sys.argv[1:]:
        for path in known_projects():
            sync_project(lines, path, user, installed)
        return
    cwd = session_cwd()
    if cwd:
        sync_project(lines, cwd, user, installed)


def main():
    lines = []

    def time_up(*_):
        raise TimeUp

    signal.signal(signal.SIGALRM, time_up)
    signal.alarm(TIME_LIMIT_S)
    try:
        sync(lines)
    except Unreadable as exc:
        lines.append(f"changed nothing: could not read {exc}")
    except TimeUp:
        lines.append(f"stopped after {TIME_LIMIT_S} s; the next session finishes the sync")
    except Exception as exc:  # a broken setup must never block a session
        lines.append(f"skipped ({exc.__class__.__name__}: {exc})")
    finally:
        signal.alarm(0)
    if lines:
        print("agents-skills-sync (plugin skills for Codex, OpenCode, Hermes and Antigravity)" + (", dry run, nothing changed:" if DRY_RUN else ":"))
        for line in lines[:MAX_LINES]:
            print(f"- {line}")
        if len(lines) > MAX_LINES:
            print(f"- ... and {len(lines) - MAX_LINES} more")


if __name__ == "__main__":
    main()
    sys.exit(0)
