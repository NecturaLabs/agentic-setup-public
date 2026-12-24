"""The pets: a cat, a dog and a parrot. Each part lies in the frame of its bone; y is up, z is where the pet looks.

The fur is one melted piece for each bone. What is painted on it is told for each point by MARKS, softly, as fur is.
"""

import math

import bpy
from mathutils import Matrix, Vector
from shapes import capsule, change, join, melt, thing, tidy, turned


def ball(name, at, r, scale=(1, 1, 1)):
    return capsule(name, at, at, r, r, scale, 24)


def oval(rx, ry, at, along, lean=0, point=0):
    """A bar with an oval outline that goes into a head at `at`, coming from the way `along` points.
    With `point` it narrows to its top, as the inside of an ear does."""
    bar = turned("oval", [(1e-3, 0), (1, 0), (1, 6), (1e-3, 6)], 40)
    turn = Vector((0, 0, 1)).rotation_difference(Vector(along).normalized()).to_matrix().to_4x4()
    flat = Matrix.Rotation(math.pi / 2, 4, "X") @ Matrix.Diagonal((rx, 1, ry, 1))
    bar.data.transform(flat)
    for corner in bar.data.vertices:
        corner.co.x *= 1 - point * (corner.co.y / ry + 1) / 2
    bar.data.transform(Matrix.Translation(at) @ turn @ Matrix.Rotation(lean, 4, "Z"))
    tidy(bar)
    return bar


def crescent(rx, ry, at, along, lean, up, wider):
    """The two bars of a line that hangs down: the second is taken from the first, and is longer at both ends."""
    along = Vector(along).normalized()
    second = oval(rx * wider, ry * 1.03, at + Vector((0, up, 0)) - along * 0.7, along, lean)
    for corner in second.data.vertices:
        corner.co += along * (1.4 if (corner.co - at).dot(along) > 3 else 0)
    return [oval(rx, ry, at, along, lean), second]


def inlay(name, head, bars, lift):
    """What the bar cuts out of the surface of a head, raised by a hair: it follows the surface and never stands out.
    A second bar is taken away from the first, which leaves a crescent."""
    skin = head.copy()
    skin.data = head.data.copy()
    bpy.context.collection.objects.link(skin)
    for point, normal in [(v, v.normal.copy()) for v in skin.data.vertices]:
        point.co += normal * lift
    first, *others = bars
    for other in others:
        change(first, "BOOLEAN", operation="DIFFERENCE", object=other, solver="EXACT")
        bpy.data.objects.remove(other)
    change(first, "BOOLEAN", operation="INTERSECT", object=skin, solver="EXACT")
    bpy.data.objects.remove(skin)
    change(first, "TRIANGULATE")
    first.name = name
    return first


def eye(pet, head, at, turn, size, pupil, lean=0.0):
    """Both eyes: a dark rim, a coloured ring, the pupil, a light, and the lid that is seen when they are shut."""
    rx, ry = size
    for way, side in ((-1, "R"), (1, "L")):
        x, y, z = at
        along = Vector((way * math.sin(turn), 0.06, math.cos(turn)))
        place = Vector((way * x, y, z)) - along * 1.2
        slant = way * lean
        yield f"{pet}-rim{side}", inlay("rim", head, [oval(rx, ry, place, along, slant)], 0.035)
        yield f"{pet}-ring{side}", inlay("ring", head, [oval(rx * 0.84, ry * 0.86, place, along, slant)], 0.06)
        yield f"{pet}-pupil{side}", inlay("pupil", head, [oval(rx * pupil[0], ry * pupil[1], place, along, slant)], 0.085)
        light = place + Vector((0.26 * rx, 0.36 * ry, 0))
        yield f"{pet}-light{side}", inlay("light", head, [oval(rx * 0.24, rx * 0.24, light, along)], 0.11)
        lid = crescent(rx, ry * 0.62, place, along, slant, 0.3 * ry, 1.12)
        yield f"{pet}-lid{side}", inlay("lid", head, lid, 0.05)


def horn(name, line, steps=26, sides=24):
    """A smooth curved horn, from rows of y, z, half its height, half its width and, if need be, x."""
    line = [(*row, 0)[:5] for row in line]
    rows = []
    for i in range(steps + 1):
        # A smooth curve through all the rows (Catmull and Rom).
        k, t = divmod(i / steps * (len(line) - 1), 1)
        a, b, c, d = (line[max(0, min(len(line) - 1, int(k) + n))] for n in (-1, 0, 1, 2))
        rows.append([
            0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t**2 + (3 * q - p - 3 * r + s) * t**3)
            for p, q, r, s in zip(a, b, c, d)
        ])
    points = []
    for i, (y, z, high, wide, x) in enumerate(rows):
        before, after = rows[max(0, i - 1)], rows[min(steps, i + 1)]
        ahead = Vector((0, after[0] - before[0], after[1] - before[1])).normalized()
        up = Vector((0, ahead.z, -ahead.y))
        for j in range(sides):
            turn = 2 * math.pi * j / sides
            points.append(Vector((x + max(wide, 0.02) * math.sin(turn), y, z)) + up * max(high, 0.02) * math.cos(turn))
    faces = [
        (i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j)
        for i in range(steps)
        for j in range(sides)
    ]
    faces += [tuple(range(sides)), tuple(range(steps * sides, (steps + 1) * sides))]
    one = thing(name, points, faces)
    tidy(one)
    return one


def feather(long, wide, at=(0, 0, 0), fan=0.0):
    """One flat feather that lies along -z from `at`, turned to the side by `fan`."""
    line = [(0, 0, 0.1, wide * 0.55), (0.05, -long * 0.4, 0.17, wide), (0, -long * 0.8, 0.14, wide * 0.9)]
    one = horn("feather", [*line, (-0.05, -long * 0.96, 0.08, wide * 0.42), (-0.06, -long, 0.02, 0.05)], 12, 10)
    one.data.transform(Matrix.Translation(at) @ Matrix.Rotation(-fan, 4, "Y"))
    return one


def soft(value, low, high):
    """From 0 below `low` to 1 above `high`, without an edge."""
    t = max(0, min(1, (value - low) / (high - low)))
    return t * t * (3 - 2 * t)


# --- one skin over a skeleton ----------------------------------------------------------------------

BONES = ["hips", "chest", "neck", "head", *(f"tail{i}" for i in range(1, 6))]
BONES += [f"{part}{side}" for part in ("arm", "fore", "hand", "thigh", "shin", "heel", "toes") for side in "LR"]
# What the page has to know of a skin: which bones pull at each point and how strongly, and where they lie at rest.
SKINS = {}


def skeleton(joints, tail_way, tail_long):
    """From the joints of one side: (from, to) of each bone, at rest."""
    bones = {}
    for name, (a, b) in joints.items():
        if name in ("hips", "chest", "neck", "head"):
            bones[name] = (Vector(a), Vector(b))
        else:
            for side, way in (("L", 1), ("R", -1)):
                bones[name + side] = tuple(Vector((v[0] * way, v[1], v[2])) for v in (a, b))
    at = Vector(tail_way[0])
    for i, angle in enumerate(tail_way[1]):
        to = at + Vector((0, math.sin(angle), -math.cos(angle))) * tail_long
        bones[f"tail{i + 1}"] = (at, to)
        at = to
    return bones


def rig(name, skin, bones):
    """Lets Blender tell which bones move each point: the heat of a bone spreads over the skin next to it."""
    frame = bpy.data.objects.new(f"{name}-bones", bpy.data.armatures.new(f"{name}-bones"))
    bpy.context.collection.objects.link(frame)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = frame
    bpy.ops.object.mode_set(mode="EDIT")
    for bone, (a, b) in bones.items():
        if bone != "head":
            one = frame.data.edit_bones.new(bone)
            one.head, one.tail = a, b
    bpy.ops.object.mode_set(mode="OBJECT")
    skin.select_set(True)
    frame.select_set(True)
    bpy.context.view_layer.objects.active = frame
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    index = {group.index: BONES.index(group.name) for group in skin.vertex_groups}
    pulls = []
    for point in skin.data.vertices:
        most = sorted(((group.weight, index[group.group]) for group in point.groups), reverse=True)[:3]
        whole = sum(weight for weight, _ in most)
        if whole <= 0:
            raise RuntimeError(f"nothing moves a point of {name}")
        most += [(0, 0)] * (3 - len(most))
        pulls.append([(bone, weight / whole) for weight, bone in most])
    SKINS[name] = {"pulls": pulls, "rest": {bone: [round(v, 4) for v in a] for bone, (a, _) in bones.items()}}
    SKINS[name]["ends"] = {bone: [round(v, 4) for v in b] for bone, (_, b) in bones.items()}
    skin.parent = None
    for modifier in list(skin.modifiers):
        skin.modifiers.remove(modifier)
    bpy.data.objects.remove(frame)


def both(make):
    return [one for way in (-1, 1) for one in make(way)]


def limb(way, line, flat=1.0):
    """A leg along joints with their radii, its sides flattened."""
    parts = []
    for (a, ra), (b, rb) in zip(line, line[1:]):
        a, b = (Vector((v[0] * way, v[1], v[2])) for v in (a, b))
        one = capsule("limb", a, b, ra, rb, sides=20)
        if flat != 1:
            middle = (a.x + b.x) / 2
            for point in one.data.vertices:
                point.co.x = middle + (point.co.x - middle) * flat
        parts.append(one)
    return parts


def paws(way, x, z, r):
    """A paw, flat below, with three toes that only just show."""
    parts = [ball("paw", (way * x, r * 0.72, z), r, (0.98, 0.8, 1.2))]
    for i in (-1, 0, 1):
        parts.append(ball("toe", (way * x + i * r * 0.56, r * 0.5, z + r * (1.0 if i else 1.12)), r * 0.46))
    return parts


# --- the cat -------------------------------------------------------------------------------------


def cat():
    joints = {
        "hips": ((0, 7.5, -3.6), (0, 7.4, -0.6)),
        "chest": ((0, 7.4, -0.6), (0, 7.6, 3.4)),
        "neck": ((0, 8.0, 3.8), (0, 11.0, 5.8)),
        "head": ((0, 11.9, 6.5), (0, 14.0, 6.5)),
        "thigh": ((1.35, 7.0, -3.7), (1.75, 4.5, -2.1)),
        "shin": ((1.75, 4.5, -2.1), (1.65, 2.6, -4.4)),
        "heel": ((1.65, 2.6, -4.4), (1.65, 0.8, -4.0)),
        "toes": ((1.65, 0.8, -4.0), (1.65, 0.6, -2.9)),
        "arm": ((1.35, 6.9, 3.6), (1.6, 4.5, 2.5)),
        "fore": ((1.6, 4.5, 2.5), (1.5, 1.0, 2.9)),
        "hand": ((1.5, 1.0, 2.9), (1.5, 0.6, 4.0)),
    }
    bones = skeleton(joints, ((0, 8.4, -4.9), (0.35, 0.7, 1.05, 1.35, 1.5)), 2.05)
    line = [bones[f"tail{i}"][0] for i in range(1, 6)] + [bones["tail5"][1]]
    radii = (1.0, 0.86, 0.8, 0.77, 0.74, 0.66)
    skin = melt(
        "cat-skin",
        [
            ball("chest", (0, 6.9, 2.4), 1, (2.05, 2.5, 2.6)),
            ball("ribs", (0, 7.2, 0.2), 1, (2.0, 2.15, 2.9)),
            ball("loin", (0, 7.7, -2.0), 1, (1.8, 1.65, 2.6)),
            ball("rump", (0, 7.5, -3.7), 1, (2.0, 1.95, 1.85)),
            capsule("neck", (0, 8.0, 3.5), (0, 11.2, 6.0), 1.95, 1.6, sides=28),
            *both(lambda way: limb(way, [((1.0, 7.1, -3.6), 1.9), ((1.5, 4.9, -2.6), 1.3)], 0.72)),
            *both(lambda way: limb(way, [((1.5, 4.9, -2.6), 1.2), ((1.65, 2.6, -4.2), 0.72), ((1.65, 1.0, -3.9), 0.7)])),
            *both(lambda way: limb(way, [((1.0, 7.1, 3.0), 1.7), ((1.5, 4.5, 2.7), 1.02)], 0.8)),
            *both(lambda way: limb(way, [((1.5, 4.5, 2.7), 0.98), ((1.5, 1.0, 2.9), 0.72)])),
            *both(lambda way: paws(way, 1.65, -3.55, 0.98)),
            *both(lambda way: paws(way, 1.5, 3.3, 0.98)),
            *(capsule("tail", a, b, ra, rb, sides=16) for a, b, ra, rb in zip(line, line[1:], radii, radii[1:])),
        ],
        0.27,
        9999,
        3,
    )
    rig("cat-skin", skin, bones)
    yield "cat-skin", skin
    ears = []
    for way in (-1, 1):
        ears.append(capsule("ear", (way * 2.0, 1.9, -0.1), (way * 2.9, 4.9, -0.2), 1.75, 0.3, (1, 1, 0.6), 24))
    head = melt(
        "cat-head",
        [
            ball("skull", (0, 0, 0), 3.65, (1.12, 0.96, 0.96)),
            *(ball("cheek", (way * 1.75, -1.0, 1.3), 2.1, (1.05, 0.85, 1)) for way in (-1, 1)),
            ball("muzzle", (0, -0.95, 2.9), 1.35, (1.3, 0.8, 0.85)),
            *ears,
        ],
        0.31,
        9999,
        2,
    )
    yield "cat-head", head
    yield from eye("cat", head, (1.62, 0.35, 3.1), 0.42, (0.98, 1.12), (0.5, 0.8), -0.12)
    ahead = Vector((0, 0, 1))
    yield "cat-nose", inlay("nose", head, [oval(0.5, 0.34, Vector((0, -0.52, 2.6)), ahead)], 0.1)
    for way, side in ((-1, "R"), (1, "L")):
        at = Vector((way * 0.42, -1.12, 2.4))
        yield f"cat-smile{side}", inlay("smile", head, crescent(0.46, 0.34, at, ahead, 0, 0.17, 1.08), 0.05)
    # The inside of its ears lies in the front of them, within an edge of fur.
    for way, name in ((-1, "R"), (1, "L")):
        yield f"cat-ear{name}", inlay("inner", head, [oval(0.9, 1.15, Vector((way * 2.45, 3.45, -0.1)), ahead, way * -0.27, 0.72)], 0.04)


def cat_coat(at, _):
    """Stripes over the back that thin out down the sides, rings on the legs and the tail, white below."""
    if at.z < -5.6 or (at.y > 9.4 and at.z < -4):
        ring = math.sin((at.y - at.z) * 1.55)
        return max(soft(ring, 0.25, 0.65), soft(at.y, 15.6, 16.2)), 0
    back = math.sin(at.z * 2.1 + abs(at.x) * 0.4 + math.sin(at.x * 0.9) * 0.3)
    stripes = soft(back, 0.3, 0.65) * soft(at.y, 6.0, 7.6)
    legs = soft(math.sin(at.y * 2.7), 0.4, 0.75) * soft(5.9 - at.y, 0, 0.6) * soft(at.y, 2.1, 2.9) * soft(abs(at.x), 0.9, 1.5)
    socks = soft(2.3 - at.y, 0, 0.7)
    bib = soft(at.z, 2.9, 4.2) * soft(9.6 - at.y, 0, 1.6) * soft(1.75 - abs(at.x), 0, 0.7) * soft(at.y, 4.2, 5.4)
    belly = soft(5.7 - at.y, 0, 0.6) * soft(1.15 - abs(at.x), 0, 0.5) * soft(2.6 - abs(at.z), 0, 0.8)
    pale = max(socks, bib, belly)
    return max(stripes, legs) * (1 - pale), pale


def cat_face(at, _):
    pale = soft(1 - Vector((at.x / 2.7, (at.y + 1.75) / 1.75, (at.z - 3.0) / 2.2)).length, -0.05, 0.16)
    brow = soft(at.y, 1.3, 2.1) * soft(at.z, 0.2, 1.4) * soft(1.75 - abs(at.x), 0, 0.3)
    bars = brow * soft(math.cos(at.x * 4.4), 0.35, 0.7)
    sides = soft(abs(at.x), 2.7, 3.3) * soft(math.cos(at.y * 3.1 + 0.6), 0.3, 0.7) * soft(2.0 - at.y, 0, 0.5)
    crown = soft(at.y, 2.2, 3.0) * soft(-at.z, -0.3, 0.6) * soft(math.cos(at.x * 3.2), 0.4, 0.8) * soft(2.0 - abs(at.x), 0, 0.4)
    return max(bars, sides * 0.9, crown), pale


# --- the dog ---------------------------------------------------------------------------------------


def dog():
    joints = {
        "hips": ((0, 8.9, -3.9), (0, 8.7, -0.6)),
        "chest": ((0, 8.7, -0.6), (0, 8.7, 3.6)),
        "neck": ((0, 9.3, 4.0), (0, 12.6, 6.0)),
        "head": ((0, 13.4, 6.6), (0, 15.6, 6.6)),
        "thigh": ((1.5, 8.3, -4.0), (1.95, 5.4, -2.3)),
        "shin": ((1.95, 5.4, -2.3), (1.85, 3.0, -4.9)),
        "heel": ((1.85, 3.0, -4.9), (1.85, 0.9, -4.5)),
        "toes": ((1.85, 0.9, -4.5), (1.85, 0.7, -3.2)),
        "arm": ((1.55, 8.2, 3.9), (1.85, 5.3, 2.7)),
        "fore": ((1.85, 5.3, 2.7), (1.75, 1.1, 3.1)),
        "hand": ((1.75, 1.1, 3.1), (1.75, 0.7, 4.4)),
    }
    bones = skeleton(joints, ((0, 9.8, -5.3), (0.6, 0.95, 1.25, 1.45, 1.6)), 1.4)
    line = [bones[f"tail{i}"][0] for i in range(1, 6)] + [bones["tail5"][1]]
    radii = (1.15, 1.0, 0.9, 0.78, 0.66, 0.45)
    skin = melt(
        "dog-skin",
        [
            ball("chest", (0, 7.8, 2.6), 1, (2.6, 3.2, 3.0)),
            ball("ribs", (0, 8.0, 0.0), 1, (2.6, 2.95, 3.4)),
            ball("loin", (0, 8.3, -2.2), 1, (2.45, 2.55, 3.0)),
            ball("rump", (0, 8.4, -3.9), 1, (2.45, 2.5, 2.2)),
            capsule("neck", (0, 9.3, 3.6), (0, 12.8, 6.1), 2.3, 1.85, sides=28),
            *both(lambda way: limb(way, [((1.1, 8.1, -3.8), 2.35), ((1.7, 5.7, -3.0), 1.7)], 0.72)),
            *both(lambda way: limb(way, [((1.7, 5.7, -3.0), 1.55), ((1.85, 3.0, -4.6), 0.98), ((1.85, 1.1, -4.4), 0.95)])),
            *both(lambda way: limb(way, [((1.2, 8.4, 3.2), 1.9), ((1.75, 5.3, 2.9), 1.16)], 0.8)),
            *both(lambda way: limb(way, [((1.75, 5.3, 2.9), 1.2), ((1.75, 1.1, 3.1), 0.98)])),
            *both(lambda way: paws(way, 1.85, -4.0, 1.12)),
            *both(lambda way: paws(way, 1.75, 3.55, 1.12)),
            *(capsule("tail", a, b, ra, rb, sides=16) for a, b, ra, rb in zip(line, line[1:], radii, radii[1:])),
        ],
        0.3,
        9999,
        3,
    )
    rig("dog-skin", skin, bones)
    yield "dog-skin", skin
    head = melt(
        "dog-head",
        [
            ball("skull", (0, 0.3, 0), 3.5, (1.04, 0.98, 1)),
            capsule("snout", (0, -0.95, 2.0), (0, -1.1, 3.95), 2.1, 1.65, (1.06, 0.92, 1), 24),
            *(ball("lip", (way * 0.85, -1.6, 3.5), 1.25, (1, 0.85, 1.15)) for way in (-1, 1)),
            *(ball("brow", (way * 1.35, 1.6, 2.3), 1.1, (1.1, 0.7, 0.8)) for way in (-1, 1)),
        ],
        0.34,
        9999,
        3,
    )
    yield "dog-head", head
    yield from eye("dog", head, (1.5, 0.95, 2.9), 0.4, (0.84, 0.98), (0.5, 0.56), 0.1)
    for way, side in ((-1, "R"), (1, "L")):
        # The corners of its mouth turn up along the snout.
        at, along = Vector((way * 0.6, -1.5, 2.9)), Vector((way * 0.75, 0, 0.66))
        yield f"dog-smile{side}", inlay("smile", head, crescent(1.5, 0.9, at, along, 0, 0.2, 1.08), 0.05)
    yield "dog-nose", ball("nose", (0, -0.25, 5.4), 0.95, (1.15, 0.8, 0.72))
    # A broad soft ear, for the left: it folds over at its root and hangs down the cheek. The page mirrors it.
    line = [(0.4, 0, 0.3, 0.3, 0), (-0.1, 0, 0.78, 0.44, 0.12), (-1.3, 0.05, 1.02, 0.44, 0.32), (-2.5, 0.15, 1.2, 0.42, 0.42)]
    yield "dog-ear", horn("dog-ear", [*line, (-3.25, 0.2, 0.92, 0.34, 0.4), (-3.65, 0.22, 0.2, 0.12, 0.34)])
    collar = turned("collar", [(2.05, -0.55), (2.5, -0.5), (2.62, 0), (2.5, 0.5), (2.05, 0.55)], 32)
    tidy(collar)
    yield "dog-collar", collar


def dog_face(at, _):
    blaze = soft(0.85 + 0.2 * max(0, at.z - 1.5) - abs(at.x), -0.15, 0.3) * soft(at.z, 0.2, 1.4)
    snout = soft(at.z, 2.7, 3.9)
    chin = soft(-1.3 - at.y, 0, 0.7) * soft(at.z, -0.6, 0.8)
    return 1 - max(blaze, snout, chin), 0


def saddle(at, _):
    """A beagle's coat: white, a brown mantle with a dark saddle, brown hips and the root of the tail."""
    if at.z < -5.9 or (at.y > 10.9 and at.z < -4):
        return 1 - soft(at.y, 12.9, 13.7), 0
    # One soft mantle from the shoulders over the back and down the thighs.
    low = 7.3 - 2.0 * soft(-at.z, 1.6, 4.0) + 0.5 * soft(at.z, 0.5, 3.0)
    brown = soft(at.y, low - 0.7, low + 0.7) * soft(5.6 - at.z, 0, 1.6)
    dark = soft(1.25 - Vector(((at.z + 0.7) / 3.9, (at.y - 11.2) / 2.5)).length, 0, 0.45)
    return brown, dark


# --- the parrot ------------------------------------------------------------------------------------


def parrot():
    yield "parrot-body", melt(
        "parrot-body",
        [
            capsule("trunk", (0, -0.2, 0), (0, 2.2, 0.4), 2.5, 2.15, (1, 1, 0.95), 28),
            capsule("neck", (0, 2.2, 0.4), (0, 4.4, 0.5), 2.1, 1.8, sides=28),
            capsule("root", (0, -0.6, -0.4), (0, -2.35, -2.1), 2.1, 0.8, sides=24),
        ],
        0.34,
        9999,
        9,
    )
    head = melt(
        "parrot-head",
        [ball("skull", (0, 0.9, 0.2), 2.3, (0.98, 1, 1.05)), ball("nape", (0, -0.1, -0.1), 1.85)],
        0.26,
        9999,
        5,
    )
    yield "parrot-head", head
    for way, side in ((-1, "R"), (1, "L")):
        along = Vector((way * math.sin(1.05), 0.05, math.cos(1.05)))
        at = Vector((0, 1.15, 0.3)) + along * 0.8
        yield f"parrot-cheek{side}", inlay("cheek", head, [oval(1.12, 1.0, at + Vector((0, -0.12, 0)), along)], 0.04)
        yield f"parrot-ring{side}", inlay("ring", head, [oval(0.56, 0.56, at, along)], 0.06)
        yield f"parrot-eye{side}", inlay("eye", head, [oval(0.3, 0.3, at, along)], 0.08)
        yield f"parrot-light{side}", inlay("light", head, [oval(0.12, 0.12, at + Vector((0, 0.15, 0.06)), along)], 0.11)
        yield f"parrot-lid{side}", inlay("lid", head, [oval(0.5, 0.12, at, along)], 0.09)
    # Its upper beak arches out of the face and hooks down over the lower one.
    arch = [(0.7, 1.5, 1.0, 0.94), (0.8, 2.4, 0.95, 0.85), (0.55, 3.1, 0.76, 0.68), (0.0, 3.5, 0.53, 0.48), (-0.6, 3.6, 0.29, 0.27)]
    yield "parrot-beak", horn("parrot-beak", [*arch, (-1.1, 3.45, 0.03, 0.03)])
    scoop = [(-0.2, 1.4, 0.7, 0.74), (-0.4, 2.2, 0.52, 0.6), (-0.5, 2.75, 0.28, 0.38), (-0.45, 3.0, 0.05, 0.1)]
    yield "parrot-jaw", horn("parrot-jaw", scoop, 14, 18)
    # A left wing, spread: from its shoulder out along x, three rows of feathers over each other that trail back.
    rows = (("", 6, 1.7, 0.75, 0.3), ("-mid", 7, 3.1, 0.72, 0.12), ("-long", 8, 5.0, 0.7, -0.06))
    for row, count, long, wide, y in rows:
        wing = []
        for i in range(count):
            t = i / (count - 1)
            reach = long * (0.86 + 0.3 * math.sin(math.pi * (0.2 + 0.6 * t)))
            wing.append(feather(reach, wide, (0.35 + 4.9 * t, y + 0.03 * (i % 2), 0.1 + 0.2 * t), 0.08 + 0.85 * t**1.6))
        if not row:
            wing.append(capsule("arm", (0, 0.05, 0.1), (5.0, 0.05, 0.35), 0.72, 0.42, (1, 0.6, 1), 16))
        yield f"parrot-wing{row}", join(f"parrot-wing{row}", wing)
    # The same wing folded: each row ends in a lip that lies over the next, thinner one.
    red = [(1.0, 0.3, 0.2, 0.25, 0), (0.3, 0.3, 1.2, 0.62, 0.05), (-1.0, 0.1, 1.6, 0.74, 0.15), (-2.1, -0.15, 1.4, 0.62, 0.17)]
    yield "parrot-fold", horn("parrot-fold", [*red, (-2.65, -0.3, 1.0, 0.5, 0.15), (-2.9, -0.38, 0.6, 0.38, 0.13), (-3.0, -0.4, 0.2, 0.2, 0.1)], 36)
    gold = [(-0.8, 0.0, 0.8, 0.28, 0.1), (-2.0, -0.2, 1.24, 0.38, 0.12), (-3.1, -0.5, 1.16, 0.36, 0.1), (-3.6, -0.68, 0.86, 0.31, 0.08)]
    yield "parrot-fold-mid", horn("parrot-fold-mid", [*gold, (-3.82, -0.76, 0.52, 0.25, 0.06), (-3.92, -0.8, 0.16, 0.14, 0.04)], 36)
    blue = []
    for z, low, x in ((-0.15, 4.75, 0.07), (-0.6, 5.25, 0.0), (-1.05, 5.7, -0.07)):
        back = [z - 0.3 * (y - 3) for y in (2.6, 3.7, low - 0.5, low)]
        line = [(-2.6, back[0], 0.5, 0.1, x), (-3.7, back[1], 0.6, 0.15, x), (0.5 - low, back[2], 0.42, 0.12, x - 0.06)]
        blue.append(horn("quill", [*line, (-low, back[3], 0.03, 0.03, x - 0.12)], 14, 14))
    yield "parrot-fold-long", join("parrot-fold-long", blue)
    tail = [feather(long, r, (x * 0.3, y, 0), x * 0.09) for x, y, long, r in
            ((0, 0.12, 8.2, 0.7), (-1, 0.04, 7.1, 0.62), (1, 0.04, 7.1, 0.62), (-2, -0.05, 5.7, 0.55), (2, -0.05, 5.7, 0.55))]
    yield "parrot-tail", join("parrot-tail", tail)
    # Two toes ahead and two behind, as parrots have, each with a claw.
    foot = [capsule("leg", (0, 0, 0), (0, 1.5, 0), 0.31, 0.5, sides=16)]
    for turn, size in ((0.34, 1), (-0.34, 1), (math.pi - 0.42, 0.74), (math.pi + 0.42, 0.74)):
        line = [(-0.05, 0, 0.29, 0.27), (0.0, 0.5, 0.31, 0.27), (-0.08, 1.05, 0.26, 0.24), (-0.15, 1.4, 0.19, 0.17)]
        toe = horn("toe", [*line, (-0.31, 1.85, 0.03, 0.03)], 16, 14)
        toe.data.transform(Matrix.Rotation(turn, 4, "Y") @ Matrix.Diagonal((1, 1, size, 1)))
        foot.append(toe)
    yield "parrot-foot", join("parrot-foot", foot)


# How much of the second and of the third colour a point takes.
MARKS = {
    "cat-skin": cat_coat,
    "cat-head": cat_face,
    "dog-skin": saddle,
    "dog-head": dog_face,
    "parrot-body": lambda at, _: (soft(at.y, 3.3, 4.2), soft(at.z, 0.9, 2.1) * soft(3.4 - at.y, 0, 1.4)),
    "parrot-foot": lambda at, _: (soft(math.hypot(at.x, at.z), 1.4 if at.z > 0 else 1.02, 1.5 if at.z > 0 else 1.1), 0),
    "parrot-tail": lambda at, _: (soft(-at.z, 4.2, 5.4), 0),
}


def pets():
    yield from cat()
    yield from dog()
    yield from parrot()
