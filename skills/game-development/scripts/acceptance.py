#!/usr/bin/env python3
"""Keeps the visual acceptance of one move, pose or model apart from its technical checks, and refuses a pass that nobody has seen.

  acceptance.py new <record.json> --part "<name>=<kind>" ... --stage "<name>=<first>-<last>" ...
  acceptance.py fault <record.json> --part P --stage S --view V --frame N --code C --what "..." [--picture file]
  acceptance.py blind <record.json> <new folder>
  acceptance.py take <record.json> <answers.json> --judge <name>
  acceptance.py check <record.json> ...

`new` writes a record that asks for every view each part needs at each stage. `fault` opens a fault and keeps its picture. `blind` copies the
pictures, known failures hidden among them, under neutral names with a brief for a judge who made none of it. `take` opens every fault the
judge found. `check` prints the technical and the visual result apart and exits 0 only when both stand; 1 when one does not, 2 when a file is
missing or malformed. Paths in a record are relative to its folder."""
import argparse
import hashlib
import json
import random
import shutil
import sys
from pathlib import Path

SHEET = 30  # frames on one motion sheet; more makes each picture too small to judge
VIEWS = {
    "articulated hand": ("palm", "underside", "back", "contact"),
    "rigid hand": ("palm", "underside", "back", "contact"),
    "held item": ("near side", "far side", "motion"),
    "body": ("front", "side", "gameplay", "motion"),
    "feet": ("motion",),
    "other": ("gameplay", "motion"),
}
COUNTED = ("palm", "underside", "back")  # views in which the judge counts a hand's fingers, thumb or tips
CODES = {
    "count": "wrong number of fingers, limbs or parts, or one that is fused, split or missing",
    "shape": "swollen, melted, pinched, broken or collapsed form; a joint that bends in the wrong place",
    "curl": "fingers bent out of order, backward, or not round what they hold",
    "contact": "what should hold or stand does not: it floats, touches with one tip only, or holds the wrong place; a thumb that opposes nothing",
    "wrist": "a wrist turned further than an arm can, pinched, or with a gap to the cuff",
    "through": "a part inside the body, the item, clothing or the ground",
    "pose": "a stance or reach that this body could not or would not use for the action",
    "jump": "a sudden change, a spike or a turn back between neighboring frames",
    "slide": "a standing foot that moves over the ground",
    "item": "the wrong item, or not where this moment of the action needs it",
    "other": "anything else that looks wrong",
}
SETTING = ("actor", "item", "input", "build", "parts", "stages")
RECHECK = ("same", "around", "gameplay")

BRIEF = """# Brief for one judge

Look at the pictures in this folder and say what is wrong with them. Open nothing outside this folder, and change nothing but your answer.
You are not told who made them or what other checks said; if you know, say so and stop.

What is shown: {actor}, holding: {item}. Each picture is about the part named in its row, and "Should be doing" may mention more than that part.
The same moment can be there in more than one take.

Views of a hand: *palm* is the side that holds, *underside* is seen from below, *back* is the side with the knuckles, *contact* is close up with
the item. "(item hidden)" means that the item was taken away on purpose to show the hand: judge the hand there, not the missing item.

1. Open each picture by itself at full size, never as a thumbnail or a sheet of several files.
2. First write what you see, then compare it with what the table says it should be.
3. **Hands:** count what ends in a tip, thumb included, in the palm, underside and back view each for itself, and write it under `digits`.
   Nobody tells you how many there should be. Follow each one from its root to its tip. Name what each pad, the thumb and the palm rest
   on, and whether they press from opposite sides; one touching tip is not a grip. A hand built as one rigid piece is judged by its count, its
   form and how it seats, not by fingers it cannot bend.
4. **Arms:** compare the turn of the hand with the turn of the forearm, not only their line. Look for a pinch or a gap at the cuff.
5. **Item:** is it the one named above, held where this moment needs it, clear of the body and the ground along its whole length?
6. **Motion:** go frame by frame. A fault in a single frame is a fault.
7. A view that you cannot see clearly goes under `unclear`, also when it shows a fault as well. Never guess that it is right.

Give no grade and no praise. Codes for faults:

{codes}

| Picture | Shows | Built as | Should be doing | Views | Frames |
|---|---|---|---|---|---|
{rows}

Write `answers.json` in this folder, with an entry for every picture. `faults` and `unclear` are empty lists where there is nothing:

```json
{{"01": {{"saw": "what the picture shows", "faults": [{{"code": "contact", "view": "palm", "frame": 12, "what": "which part, where, how far"}}],
        "unclear": ["back"], "digits": {{"palm": 5, "underside": 5}}}}}}
```

`digits` belongs to hands only: one number for each of the three views that the picture has and that is not `unclear`.
"""


class Problem(Exception):
    """Something the caller has to put right first."""


def load(path):
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except ValueError as error:
        raise Problem(f"{path} is not valid JSON: {error}") from error
    if not isinstance(data, dict):
        raise Problem(f"{path} holds no object")
    return data


def save(path, record):
    draft = path.with_name(path.name + ".part")
    draft.write_text(json.dumps(record, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    draft.replace(path)


def digest(folder, name):
    """The hash of a file named in the record, or None when it is not there or empty."""
    path = folder / name if isinstance(name, str) and name else None
    if path is None or not path.is_file() or not path.stat().st_size:
        return None
    return hashlib.sha256(path.read_bytes()).hexdigest()


def setting(record):
    return hashlib.sha256(json.dumps([record[key] for key in SETTING], sort_keys=True).encode()).hexdigest()


def sheet_of(record, folder, name):
    """The hash of the design file that was named for a part."""
    return next((digest(folder, part.get("sheet")) for part in record["parts"] if part["name"] == name), None)


def label(entry):
    frames = "-".join(str(number) for number in entry["frames"]) if span(entry["frames"]) else "?"
    return f"{entry['part']}, {entry['stage']}, {' + '.join(entry['views'])}, frames {frames}"


def identity(entry, sha):
    return json.dumps([entry["part"], entry["stage"], sorted(entry["views"]), entry["frames"], sha])


def span(value):
    return isinstance(value, list) and len(value) == 2 and all(type(number) is int for number in value) and value[0] <= value[1]


def blank(record):
    """What the judge has to know about the action and the record does not say."""
    gaps = [f"'{key}' is empty" for key in ("subject", "actor", "item", "input", "build") if not record[key]]
    gaps += [f"part '{part['name']}' has no design: how is it built, and how should it hold?" for part in record["parts"] if not part["design"]]
    gaps += [f"part '{part['name']}' needs 'digits', the number of fingers, thumb or tips in the design" for part in record["parts"]
             if part["kind"].endswith("hand") and type(part.get("digits")) is not int]
    gaps += [f"stage '{stage['name']}' does not say what is expected" for stage in record["stages"] if not stage["expect"]]
    if not record["parts"] or not record["stages"]:
        gaps.append("no part or no stage")
    end = None
    for stage in sorted(record["stages"], key=lambda stage: stage["frames"]):
        if end is not None and stage["frames"][0] > end + 1:
            gaps.append(f"frames {end + 1} to {stage['frames'][0] - 1} belong to no stage")
        end = max(stage["frames"][1], end or 0)
    return gaps


def look_gaps(look, stage, sha):
    """Why one look proves nothing yet."""
    if sha is None:
        return ["no picture"]
    found = [f"'{view}' cannot be seen" for view in look.get("hidden", [])]
    if not span(look["frames"]):
        return [*found, "'frames' must be [first, last]"]
    first, last = look["frames"]
    if first < stage["frames"][0] or last > stage["frames"][1]:
        found.append("frames outside the stage")
    if look["camera"] not in ("fixed", "attached", "gameplay"):
        found.append("'camera' must say fixed (to the world), attached (to the character) or gameplay")
    elif "gameplay" in look["views"] and look["camera"] != "gameplay":
        found.append("not taken with the gameplay camera")
    if "contact" in look.get("without_item", []):
        found.append("contact is judged with the item")
    if "motion" in look["views"]:
        if look["camera"] != "fixed":
            found.append("motion needs a camera fixed to the world: one that follows hides sliding")
        if look.get("every") != 1:
            found.append("motion needs every frame")
        if last - first >= SHEET:
            found.append(f"more than {SHEET} frames on one sheet")
    return found


def coverage(record, folder):
    """Every view that is missing, hidden or proves nothing."""
    parts, stages = {part["name"]: part for part in record["parts"]}, {stage["name"]: stage for stage in record["stages"]}
    gaps, seen, frames, pictures = [], set(), {}, {}
    for look in record["looks"]:
        if look["part"] not in parts or look["stage"] not in stages:
            raise Problem(f"a look names an unknown part or stage: {label(look)}")
        sha = digest(folder, look["picture"])
        wrong = look_gaps(look, stages[look["stage"]], sha)
        # One motion or gameplay sheet may serve several parts; anything else shown twice hides that a picture was never taken.
        shared = look["views"] in (["motion"], ["gameplay"])
        for other in pictures.get(sha, []) if sha else []:
            if not shared or other["part"] == look["part"] or any(other[key] != look[key] for key in ("stage", "views", "frames")):
                wrong.append(f"the same picture as {label(other)}")
        pictures.setdefault(sha, []).append(look)
        gaps += [f"{label(look)}: {reason}" for reason in wrong]
        seen |= {(look["part"], look["stage"], view) for view in look["views"]}
        if "motion" in look["views"] and span(look["frames"]):
            frames.setdefault((look["part"], look["stage"]), set()).update(range(look["frames"][0], look["frames"][1] + 1))
    for part in parts.values():
        if part["kind"] not in VIEWS:
            raise Problem(f"part '{part['name']}' has the unknown kind '{part['kind']}'; known: {', '.join(VIEWS)}")
        for stage in stages.values():
            here = (part["name"], stage["name"])
            gaps += [f"{here[0]}, {here[1]}: no look for '{view}'" for view in VIEWS[part["kind"]] if (*here, view) not in seen]
            if here in frames:
                absent = set(range(stage["frames"][0], stage["frames"][1] + 1)) - frames[here]
                if absent:
                    gaps.append(f"{here[0]}, {here[1]}: {len(absent)} frames on no motion sheet, first {min(absent)}")
    for name, stage in stages.items():
        if stage["frames"][0] < stage["frames"][1] and not any(place[1] == name for place in frames):
            gaps.append(f"{name}: no part shows every frame; add the body, the held item or a part of the kind 'other'")
    return gaps


def reading(record, folder):
    """Why the newest blind reading does not stand for the pictures as they are now."""
    if not record["rounds"]:
        return ["no blind reading"]
    newest = record["rounds"][-1]
    if not newest["judges"]:
        return [f"round {newest['number']}: no answers taken"]
    reasons = []
    for judge in newest["judges"]:
        if judge["missed"]:
            reasons.append(f"judge {judge['name']} did not see the known failure in {', '.join(judge['missed'])}: that reading does not count")
    if any(not judge["missed"] for judge in newest["judges"]):
        reasons = []
    shown = {digest(folder, look["picture"]) for look in record["looks"]}
    reasons += [f"judge {judge['name']} could not see {entry['what']}: take a clearer picture"
                for earlier in record["rounds"] for judge in earlier["judges"] for entry in judge["unclear"] if entry["sha"] in shown]
    if newest["setting"] != setting(record):
        reasons.append("the actor, item, input, build, parts or stages changed after the newest reading")
    current = {identity(look, digest(folder, look["picture"])) for look in record["looks"]}
    if current != {identity(entry, entry["sha"]) for entry in newest["key"].values() if not entry["codes"]}:
        reasons.append("the pictures changed after the newest reading")
    return reasons


def showing(record, folder, fault):
    """The hashes of the pictures that show a fault's part, stage, view and frame."""
    place = (fault["part"], fault["stage"])
    looks = [look for look in record["looks"] if (look["part"], look["stage"]) == place and fault["view"] in look["views"] and span(look["frames"])]
    return [sha for look in looks if type(fault["frame"]) is int and look["frames"][0] <= fault["frame"] <= look["frames"][1]
            if (sha := digest(folder, look["picture"]))]


def open_faults(record, folder):
    """Each fault that is still open, with what its closing lacks."""
    newest = record["rounds"][-1]["number"] if record["rounds"] else 0
    kept = {fault["id"] for fault in record["faults"]}
    waiting = [f"F{number} is gone from the record" for number in range(1, record["opened"] + 1) if f"F{number}" not in kept]
    shown = {digest(folder, look["picture"]) for look in record["looks"]}
    for fault in record["faults"]:
        status, lacks = fault["status"], []
        if status == "fixed":
            lacks = [f"no '{key}'" for key in ("cause", "fix") if not fault.get(key)]
            again = fault.get("recheck") or {}
            for key in ("input", "view"):
                if again.get(key) != fault[key]:
                    lacks.append(f"recheck with another {key}")
            if again.get("frame") != fault["frame"] and not again.get("moved"):
                lacks.append("recheck at another frame, and 'moved' does not say why")
            shas = [digest(folder, again.get(key)) for key in RECHECK]
            lacks += [f"no picture '{key}'" for key, sha in zip(RECHECK, shas, strict=True) if sha is None]
            known = [sha for sha in (digest(folder, fault["found"]), *shas) if sha]
            if len(set(known)) < len(known):
                lacks.append("the same picture used twice")
            if shas[0] and shas[0] not in showing(record, folder, {**fault, "frame": again.get("frame")}):
                lacks.append("'same' is not the picture of this view and frame now under judgment")
            if {digest(folder, fault["found"]), *fault["shown"]} & shown:
                lacks.append("the picture of the fault is still under judgment")
            if record["build"] == fault["build"]:
                lacks.append("'build' is still the one with the fault")
            if newest <= fault["round"]:
                lacks.append("no blind reading since it was opened")
        elif status == "explained":
            named = fault["sheet"] and fault["sheet"] == sheet_of(record, folder, fault["part"])
            lacks = [] if fault.get("reason") and named else ["needs 'reason', and a 'sheet' that the part had, unchanged, before the fault was found"]
        elif status == "accepted":
            lacks = [] if fault.get("reason") and fault.get("by") else ["needs 'by', the person who decided, and 'reason'"]
        elif status != "open":
            lacks = [f"unknown status '{status}'"]
        if status == "open" or lacks:
            place = f"{fault['id']} {fault['code']}: {fault['part']}, {fault['stage']}, {fault['view']}, frame {fault['frame']}: {fault['what']}"
            waiting.append(place + (f" ({status}, but {'; '.join(lacks)})" if lacks else ""))
    return waiting


def check(path):
    record, folder = load(path), path.parent
    technical = record["technical"]
    if technical["result"] not in ("passed", "failed", "not run"):
        raise Problem(f"{path}: the technical result is passed, failed or not run, not '{technical['result']}'")
    passed = technical["result"] == "passed" and digest(folder, technical["report"]) is not None
    note = "" if passed or technical["result"] != "passed" else ", but its report is missing"
    blocks = [("missing", [*blank(record), *coverage(record, folder)]), ("open", open_faults(record, folder)), ("reading", reading(record, folder))]
    accepted = not any(lines for _, lines in blocks)
    ends = [number for stage in record["stages"] for number in stage["frames"]] or [0]
    print(f"{path}: {record['subject']}")
    print(f"  technical: {technical['result']}{note}. It says nothing about how it looks.")
    print(f"  visual: {'ACCEPTED' if accepted else 'NOT ACCEPTED'}, for {', '.join(part['name'] for part in record['parts'])}"
          f" in frames {min(ends)} to {max(ends)} only")
    for name, lines in blocks:
        for line in lines:
            print(f"    {name:8} {line}")
    for fault in record["faults"]:
        if fault["status"] in ("explained", "accepted"):
            print(f"    left     {fault['id']} {fault['what']}: {fault['status']}{' by ' + fault['by'] if fault.get('by') else ''}, {fault.get('reason')}")
    return passed and accepted


def pair(text, what):
    name, _, value = text.rpartition("=")
    if not name.strip() or not value.strip():
        raise Problem(f"--{what} needs <name>=<value>, not '{text}'")
    return name.strip(), value.strip()


def new(path, parts, stages):
    if path.exists():
        raise Problem(f"{path} exists; a record is continued, not started again")
    record = {"subject": "", "actor": "", "item": "", "input": "", "build": "", "technical": {"result": "not run", "report": ""},
              "parts": [], "stages": [], "looks": [], "controls": [], "rounds": [], "faults": [], "opened": 0}
    for text in stages:
        name, frames = pair(text, "stage")
        first, _, last = frames.partition("-")
        if not (first.isdigit() and last.isdigit() and int(first) <= int(last)):
            raise Problem(f"stage '{name}' needs its frames as <first>-<last>")
        record["stages"].append({"name": name, "frames": [int(first), int(last)], "expect": ""})
    for text in parts:
        name, kind = pair(text, "part")
        if kind not in VIEWS:
            raise Problem(f"unknown kind '{kind}'; known: {', '.join(VIEWS)}")
        record["parts"].append({"name": name, "kind": kind, "design": "", "sheet": "", **({"digits": None} if kind.endswith("hand") else {})})
        for stage in record["stages"]:
            here, (first, last) = {"part": name, "stage": stage["name"]}, stage["frames"]
            still = [view for view in VIEWS[kind] if view not in ("gameplay", "motion")]
            if still:
                record["looks"].append({**here, "views": still, "hidden": [], **({"without_item": []} if kind.endswith("hand") else {}),
                                        "frames": None, "camera": "", "picture": ""})
            if "gameplay" in VIEWS[kind]:
                record["looks"].append({**here, "views": ["gameplay"], "hidden": [], "frames": [first, last], "camera": "", "picture": ""})
            if "motion" in VIEWS[kind]:
                record["looks"] += [{**here, "views": ["motion"], "hidden": [], "frames": [start, min(start + SHEET - 1, last)], "every": None,
                                     "camera": "", "picture": ""} for start in range(first, last + 1, SHEET)]
    path.parent.mkdir(parents=True, exist_ok=True)
    save(path, record)
    print(f"{path}: {len(record['looks'])} pictures to take. Fill in the empty fields, then run check.")


def open_fault(record, path, entry, picture, sheet):
    """Adds an open fault and keeps its picture, which later serves as a known failure."""
    number = record["opened"] = record["opened"] + 1
    kept = Path(f"{path.stem}-faults") / f"F{number}{Path(picture).suffix}"
    (path.parent / kept).parent.mkdir(exist_ok=True)
    shutil.copyfile(picture, path.parent / kept)
    record["faults"].append({
        "id": f"F{number}", "status": "open", **entry, "input": record["input"], "build": record["build"], "found": kept.as_posix(),
        "sheet": sheet, "shown": showing(record, path.parent, entry), "round": record["rounds"][-1]["number"] if record["rounds"] else 0, "cause": "", "fix": "",
        "recheck": {"input": "", "view": "", "frame": None, **dict.fromkeys(RECHECK, "")}})
    return f"F{number}"


def fault(path, arguments):
    record, folder = load(path), path.parent
    entry = {key: getattr(arguments, key) for key in ("part", "stage", "view", "frame", "code", "what")}
    looks = [look for look in record["looks"] if (look["part"], look["stage"]) == (entry["part"], entry["stage"]) and entry["view"] in look["views"]]
    if not looks:
        raise Problem("no look has this part, stage and view")
    if not any(stage["name"] == entry["stage"] and stage["frames"][0] <= entry["frame"] <= stage["frames"][1] for stage in record["stages"]):
        raise Problem(f"frame {entry['frame']} is not in the stage '{entry['stage']}'")
    shown = [look for look in looks if span(look["frames"]) and look["frames"][0] <= entry["frame"] <= look["frames"][1]]
    picture = arguments.picture or next((folder / look["picture"] for look in shown if digest(folder, look["picture"])), None)
    if picture is None or not picture.is_file():
        raise Problem("no look shows this frame; name its picture with --picture")
    name = open_fault(record, path, {**entry, "found_by": "maker"}, picture, sheet_of(record, folder, entry["part"]))
    save(path, record)
    print(f"{name} is open.")


def blind(path, target):
    record, folder = load(path), path.parent
    gaps = [*blank(record), *coverage(record, folder)]
    if gaps:
        raise Problem("a judge gets the whole set or none. Missing:\n  " + "\n  ".join(gaps))
    if not record["controls"]:
        raise Problem("no known failure to hide: add one to 'controls', the kept picture of an earlier fault or a pose broken on purpose")
    if target.exists():
        raise Problem(f"{target} exists; every reading gets a new folder")
    parts, stages = {part["name"]: part for part in record["parts"]}, {stage["name"]: stage for stage in record["stages"]}
    current = {digest(folder, look["picture"]) for look in record["looks"]}
    shown = [{**look, "codes": [], "look": number} for number, look in enumerate(record["looks"])]
    for control in record["controls"]:
        codes, sha = control.get("codes"), digest(folder, control["picture"])
        if not codes or not set(codes) <= set(CODES):
            raise Problem(f"a control needs 'codes' from: {', '.join(CODES)}")
        if sha is None or sha in current:
            raise Problem(f"the control {control['picture']} is missing, or is one of the pictures to judge")
        if control["part"] not in parts or control["stage"] not in stages or not control["views"] or not span(control["frames"]):
            raise Problem(f"the control {control['picture']} needs a part and stage of this record, its views and frames, so that it stands out by nothing")
        if sorted(control["views"]) not in [sorted(look["views"]) for look in record["looks"] if look["part"] == control["part"]]:
            raise Problem(f"the control {control['picture']} needs the same views as a look of its part, so that it stands out by nothing")
        shown.append({**control, "look": None})
    random.shuffle(shown)
    target.mkdir(parents=True)
    key, rows = {}, []
    for number, entry in enumerate(shown, 1):
        name, source = f"{number:02}", folder / entry["picture"]
        shutil.copyfile(source, target / f"{name}{source.suffix}")
        key[name] = {**{field: entry[field] for field in ("part", "stage", "views", "frames", "picture", "codes", "look")}, "sha": digest(folder, entry["picture"]),
                     "digits": parts[entry["part"]].get("digits"), "sheet": sheet_of(record, folder, entry["part"])}
        rows.append(f"| {name}{source.suffix} | {entry['part']} | {parts[entry['part']]['design']} | {entry['stage']}: {stages[entry['stage']]['expect']} | "
                    f"{', '.join(view + ' (item hidden)' * (view in entry.get('without_item', [])) for view in entry['views'])} | {entry['frames'][0]} to {entry['frames'][1]} |")
    (target / "brief.md").write_text(BRIEF.format(
        actor=record["actor"], item=record["item"], rows="\n".join(rows), codes="\n".join(f"- `{code}`: {text}" for code, text in CODES.items())),
        encoding="utf-8")
    number = record["rounds"][-1]["number"] + 1 if record["rounds"] else 1
    record["rounds"].append({"number": number, "setting": setting(record), "key": key, "judges": []})
    save(path, record)
    print(f"Round {number}: give {target / 'brief.md'} to a fresh judge that sees well and made none of it. Say nothing about known failures, test "
          f"results or this record.\nThen run: acceptance.py take {path} {target / 'answers.json'} --judge <name>")


def answer(key, name, given):
    """One picture's answer, checked so that a skipped picture never reads as a clean one."""
    if not isinstance(given, dict) or not str(given.get("saw") or "").strip():
        raise Problem(f"picture {name}: 'saw' is empty")
    faults, unclear = given.get("faults"), given.get("unclear")
    if not isinstance(faults, list) or not isinstance(unclear, list):
        raise Problem(f"picture {name}: 'faults' and 'unclear' must be lists")
    for found in faults:
        if not isinstance(found, dict) or found.get("code") not in CODES or not found.get("what") or type(found.get("frame")) is not int:
            raise Problem(f"picture {name}: a fault needs a known code, a frame number and what is wrong: {found}")
        if found.get("view") not in key["views"] or not key["frames"][0] <= found["frame"] <= key["frames"][1]:
            raise Problem(f"picture {name}: a fault's view is one of: {', '.join(key['views'])}; its frame is in {key['frames']}")
    if not set(unclear) <= set(key["views"]):
        raise Problem(f"picture {name}: 'unclear' lists only: {', '.join(key['views'])}")
    if key["digits"] is not None:
        to_count, counted = {view for view in key["views"] if view in COUNTED and view not in unclear}, given.get("digits") or {}
        if not isinstance(counted, dict) or set(counted) != to_count or not all(type(number) is int for number in counted.values()):
            raise Problem(f"picture {name}: 'digits' needs a number for each of: {', '.join(sorted(to_count)) or 'nothing'}")
        other = {view: number for view, number in sorted(counted.items()) if number != key["digits"]}
        if other and "count" not in {found["code"] for found in faults}:
            what = f"digits counted: {', '.join(f'{view} {number}' for view, number in other.items())}; the design has {key['digits']}"
            faults = [*faults, {"code": "count", "view": min(other), "frame": key["frames"][0], "what": what}]
    return faults, unclear


def take(path, answers, judge):
    record = load(path)
    if not record["rounds"]:
        raise Problem("no reading was prepared; run blind first")
    newest, given = record["rounds"][-1], load(answers)
    if judge in [entry["name"] for entry in newest["judges"]]:
        raise Problem(f"judge {judge} was already taken in this round")
    if set(given) != set(newest["key"]):
        raise Problem(f"answers for {len(given)} of {len(newest['key'])} pictures, or for unknown ones; every picture needs one")
    order = sorted(given, key=lambda name: (newest["key"][name]["look"] is None, newest["key"][name]["look"] or 0, name))
    read = {name: answer(newest["key"][name], name, given[name]) for name in order}
    missed, opened, hidden = [], [], []
    for name, (faults, unclear) in read.items():
        entry = newest["key"][name]
        if entry["codes"]:
            if not set(entry["codes"]) & {found["code"] for found in faults}:
                missed.append(entry["picture"])
            continue
        picture = answers.parent / f"{name}{Path(entry['picture']).suffix}"
        if digest(answers.parent, picture.name) != entry["sha"]:
            raise Problem(f"{picture} is not the picture that was given to the judge")
        for found in faults:
            place = {"part": entry["part"], "stage": entry["stage"], "found_by": judge}
            opened.append(open_fault(record, path, {**place, **{key: found[key] for key in ("view", "frame", "code", "what")}}, picture, entry["sheet"]))
        hidden += [{"what": f"{entry['part']}, {entry['stage']}, {view}", "sha": entry["sha"]} for view in unclear]
    newest["judges"].append({"name": judge, "missed": missed, "unclear": hidden})
    save(path, record)
    print(f"Faults opened: {', '.join(opened) or 'none'}. Not clear: {'; '.join(entry['what'] for entry in hidden) or 'nothing'}.")
    if missed:
        print(f"This reading does not count: the judge did not see the known failure in {', '.join(missed)}. Take a fresh judge, or make it larger.")
    return 1 if missed else 0


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    made = {name: commands.add_parser(name) for name in ("new", "fault", "blind", "take", "check")}
    for name, command in made.items():
        command.add_argument("record", type=Path, nargs="+" if name == "check" else None)
    made["new"].add_argument("--part", action="append", required=True, help=f"<name>=<kind>; kinds: {', '.join(VIEWS)}")
    made["new"].add_argument("--stage", action="append", required=True, help="<name>=<first frame>-<last frame>")
    for name in ("part", "stage", "view", "what"):
        made["fault"].add_argument(f"--{name}", required=True)
    made["fault"].add_argument("--frame", type=int, required=True)
    made["fault"].add_argument("--code", choices=tuple(CODES), required=True)
    made["fault"].add_argument("--picture", type=Path)
    made["blind"].add_argument("folder", type=Path)
    made["take"].add_argument("answers", type=Path)
    made["take"].add_argument("--judge", required=True)
    given = parser.parse_args()
    try:
        if given.command == "check":
            return 0 if all([check(record) for record in given.record]) else 1
        if given.command == "take":
            return take(given.record, given.answers, given.judge)
        if given.command == "new":
            new(given.record, given.part, given.stage)
        elif given.command == "fault":
            fault(given.record, given)
        else:
            blind(given.record, given.folder)
        return 0
    except Problem as problem:
        print(f"acceptance.py: {problem}", file=sys.stderr)
    except (OSError, KeyError, TypeError, ValueError, AttributeError) as error:
        print(f"acceptance.py: the record is incomplete or malformed: {type(error).__name__}: {error}", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
