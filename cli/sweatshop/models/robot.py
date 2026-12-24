"""Models the parts of the robots and the pets in Blender and writes them for the page.

    blender --background --factory-startup --python models/robot.py

It writes web/src/models.txt. Everything is made from numbers here, so the same Blender gives the same file; it was
made with Blender 5.3. Each part lies in the frame of the bone that carries it: y is up, z is where the robot looks.
Beside its place and its normal every point has a shade: how open it lies, for the soft dark in seams and corners.
A pet's points have two marks as well: how much of its second and third colour they take. A skin tells for each point
which three bones move it, and how strongly.
"""

import base64
import json
import math
import re
import struct
import sys
import tempfile
from pathlib import Path

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE))
from pets import MARKS, SKINS, pets  # noqa: E402
from shapes import box, capsule, change, melt, tidy, turned  # noqa: E402

SOURCES = HERE.parent / "web" / "src"
STEP = 1 / 1024  # a place is kept in whole steps of this
RAYS = 96
FAR = 7.0  # what is further away than this casts no soft dark


MITTEN = 1.42  # half as thick as the part of a hand that closes


# --- the parts ---------------------------------------------------------------------------------


def emblem(name):
    """The mark of a maker as a flat curve, in its square of 24 by 24 around the middle."""
    text = (SOURCES / "icons.ts").read_text()
    path = re.search(rf'{name}:\s*"([^"]+)"', text).group(1)
    with tempfile.TemporaryDirectory() as folder:
        file = Path(folder) / "mark.svg"
        # The square itself comes along, to measure by.
        file.write_text(
            '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">'
            f'<path d="M0 0H24V24H0Z"/><path fill-rule="evenodd" d="{path}"/></svg>'
        )
        before = set(bpy.data.objects)
        bpy.ops.import_curve.svg(filepath=str(file))
    square, mark = sorted(set(bpy.data.objects) - before, key=lambda one: len(one.data.splines[0].bezier_points) != 4 or len(one.data.splines) > 1)
    spots = [square.matrix_world @ p.co for p in square.data.splines[0].bezier_points]
    low = Vector([min(p[a] for p in spots) for a in range(3)])
    size = max(p.x for p in spots) - low.x
    mark.data.dimensions = "2D"
    mark.data.fill_mode = "BOTH"
    mark.data.resolution_u = 4
    mark.data.extrude = size  # deep enough to reach through what it cuts
    bpy.ops.object.select_all(action="DESELECT")
    mark.select_set(True)
    bpy.context.view_layer.objects.active = mark
    bpy.ops.object.convert(target="MESH")
    solid = bpy.context.view_layer.objects.active
    centre = Vector((low.x + size / 2, low.y + size / 2, 0))
    solid.data.transform(Matrix.Scale(24 / size, 4) @ Matrix.Translation(-centre) @ solid.matrix_world)
    solid.matrix_world = Matrix()
    bpy.data.objects.remove(square)
    tidy(solid)
    return solid


CHEST = (13.4, 10.6, 9.8, 4.2)
DEEP = 0.12  # how deep the mark lies: an inlay, which looks the same from every side


def paint(one, index):
    """Gives the whole of it one of the materials: 0 the suit, 1 the mark."""
    one.data.materials.clear()
    for i in range(2):
        one.data.materials.append(bpy.data.materials.get(f"m{i}") or bpy.data.materials.new(f"m{i}"))
    for face in one.data.polygons:
        face.material_index = index


def chest(maker):
    w, h, d, r = CHEST
    whole = box(f"chest-{maker}", w, h, d, r, arc=5, flat=2)
    core = box("core", w - 2 * DEEP, h - 2 * DEEP, d - 2 * DEEP, r - DEEP, arc=5, flat=2)
    if maker == "other":
        cut = capsule("cut", (0, 0.2, 3), (0, 0.2, 9), 2.3, 2.3, sides=32)
    else:
        cut = emblem(maker)
        cut.data.transform(Matrix.Translation((0, 0.2, 5)) @ Matrix.Scale(0.285, 4, (1, 0, 0)) @ Matrix.Scale(0.285, 4, (0, 1, 0)) @ Matrix.Scale(8 / 48, 4, (0, 0, 1)))
        tidy(cut)
    paint(whole, 0)
    paint(core, 1)
    paint(cut, 1)
    change(cut, "BOOLEAN", operation="DIFFERENCE", object=core, solver="EXACT", material_mode="INDEX")
    change(whole, "BOOLEAN", operation="DIFFERENCE", object=cut, solver="EXACT", material_mode="INDEX")
    bpy.data.objects.remove(core)
    bpy.data.objects.remove(cut)
    change(whole, "TRIANGULATE")
    return whole


def hand():
    """A left hand; the page mirrors it. It points along z, the thumb is up, and the palm looks along -x.
    A mitten: at the size it is seen, single fingers are thin, run together and look broken."""
    ball = capsule("palm", (0.3, 0, -0.5), (0.3, 0, 0.1), 1, 1, (1.7, 1, 2.3), 28)
    ball.data.transform(Matrix.Translation((0, 0, -0.2)) @ Matrix.Diagonal((1, 1, 1.95, 1)))
    parts = {"palm": ball}
    # Both halves of the mitten are as thick at the joint between them, so that no step shows however it bends.
    wide = 2.15 / MITTEN
    parts["near"] = capsule("near", (0, 0, 0), (0, 0, 1.3), MITTEN, MITTEN, (1, 1, wide), 24)
    parts["tip"] = capsule("tip", (0, 0, 0), (0, 0, 0.8), MITTEN, MITTEN * 0.96, (1, 1, wide), 24)
    parts["thumb"] = capsule("thumb", (0, 0, 0), (0, 0, 1.5), 1.08, 1.0, sides=20)
    return parts


def boot():
    upper = melt(
        "upper",
        [
            capsule("a", (0, 2.0, 2.3), (0, 2.0, 2.3), 1, 1, (2.95, 2.35, 3.0), 32),
            capsule("b", (0, 2.0, -1.0), (0, 2.0, -1.0), 1, 1, (2.6, 2.3, 2.35), 32),
            capsule("c", (0, 2.2, -0.9), (0, 3.2, -0.8), 2.25, 2.05, sides=32),
        ],
        0.16,
        900,
        24,
    )
    # Flat where the sole is.
    for point in upper.data.vertices:
        point.co.y = max(point.co.y, 1.05)
    return upper


def sole():
    """The outline of a shoe, drawn up."""
    one = box("sole", 6.6, 1.5, 9.1, 0.72, arc=2, flat=4)
    for point in one.data.vertices:
        x, y, z = point.co
        far = max(0, abs(z) - 1.6) / 2.95
        point.co.x = x * (1 - 0.34 * far * far) * (1 if z > 0 else 0.93)
        point.co.y = y + 0.75
        point.co.z = z + 1
    return one


def anvil():
    """A smith's anvil: a waisted foot, a flat face that overhangs at the heel, and a short horn that curves up."""
    foot = box("foot", 8.4, 1.3, 5.8, 0.5)
    foot.data.transform(Matrix.Translation((0, 0.65, 0)))
    waist = turned("waist", [(0.01, 0.6), (3.0, 0.9), (2.1, 1.7), (1.9, 2.3), (2.4, 3.0), (3.2, 3.4), (0.01, 3.5)])
    waist.data.transform(Matrix.Diagonal((1.05, 1, 0.8, 1)))
    tidy(waist)
    face = box("face", 9.4, 1.9, 4.6, 0.45)
    face.data.transform(Matrix.Translation((-0.4, 3.8, 0)))
    line = [(3.6, 3.7, 1.15), (5.2, 3.75, 0.98), (6.6, 3.95, 0.74), (7.6, 4.25, 0.46)]
    horn = [capsule(f"horn{i}", (a[0], a[1], 0), (b[0], b[1], 0), a[2], b[2]) for i, (a, b) in enumerate(zip(line, line[1:]))]
    return melt("anvil", [foot, waist, face, *horn], 0.17, 1300, 3)


def parts():
    yield "anvil", anvil(), ""
    yield from ((f"chest-{maker}", chest(maker), "trunk") for maker in ("claude", "openai", "gemini", "other"))
    for i, (w, h, d, r) in enumerate([(21, 15, 16, 6.2), (22.4, 14, 15.4, 6.9), (19.8, 16, 16, 7.6)]):
        skull = box(f"skull{i}", w, h, d, r, arc=5, flat=2, seam=(2, -1.2, 0.26, 0.3))
        skull.data.transform(Matrix.Translation((0, 7.4, 0)))
        yield f"skull{i}", skull, "head"
    for i, front in enumerate([6.6, 6.3, 6.7]):
        rim = box(f"rim{i}", 18, 10.8, 3, 1.49, arc=3, flat=2)
        rim.data.transform(Matrix.Translation((0, 7.2, front - 0.6)))
        yield f"rim{i}", rim, "head"
    ear = turned("ear", [(0.01, 1.05), (1.5, 1.05), (1.75, 0.8), (2.2, 0.72), (2.7, 0.95), (3.1, 0.7), (3.3, 0.2), (3.35, -0.95), (0.01, -0.95)])
    tidy(ear)
    yield "ear", ear, ""
    pack = box("pack", 7.4, 7.4, 3, 1.3, arc=3, flat=1, seam=(1, 1.4, 0.2, 0.22))
    pack.data.transform(Matrix.Translation((0, 0.8, -5.4)))
    yield "pack", pack, "trunk"
    yield "boot", boot(), "foot"
    yield "sole", sole(), "foot"
    cuff = turned("cuff", [(0.01, -0.85), (1.6, -0.85), (2.1, -1.25), (2.55, -1.05), (2.72, -0.6), (2.72, 0.0), (2.5, 0.12), (2.5, 0.36), (2.68, 0.48), (2.62, 0.9), (2.2, 1.6), (1.5, 1.85), (1.2, 1.8)])
    tidy(cuff)
    yield "cuff", cuff, ""
    yield from ((name, one, "") for name, one in hand().items())
    yield from ((name, one, "") for name, one in pets())


# --- the soft dark, and the file -----------------------------------------------------------------


def directions(count):
    """Evenly over a half ball around z, denser towards its top."""
    golden = math.pi * (3 - math.sqrt(5))
    for i in range(count):
        out = math.sqrt((i + 0.5) / count)
        yield Vector((out * math.cos(i * golden), out * math.sin(i * golden), math.sqrt(1 - out * out)))


def shades(places, normals, around):
    trees = [BVHTree.FromPolygons(*one) for one in around]
    rays = list(directions(RAYS))
    out = []
    for place, normal in zip(places, normals):
        turn = Vector((0, 0, 1)).rotation_difference(normal)
        start = place + normal * 0.02
        shut = 0.0
        for ray in rays:
            way = turn @ ray
            hits = [tree.ray_cast(start, way, FAR)[3] for tree in trees]
            near = min((hit for hit in hits if hit is not None), default=FAR)
            shut += 1 - near / FAR
        out.append(1 - shut / RAYS)
    return out


def shell(one, move=(0, 0, 0)):
    return [v.co + Vector(move) for v in one.data.vertices], [tuple(p.vertices) for p in one.data.polygons]


def corners(one, angle=math.radians(38)):
    """Its points as the page draws them: apart where a sharp edge or another colour runs between two faces."""
    mesh = one.data
    mesh.shade_smooth()
    mesh.set_sharp_from_angle(angle=angle)
    mesh.calc_loop_triangles()
    known, points, faces = {}, [], []
    for triangle in mesh.loop_triangles:
        face = []
        for loop, vertex in zip(triangle.loops, triangle.vertices):
            normal = mesh.corner_normals[loop].vector
            key = (vertex, triangle.material_index, *(round(v * 40) for v in normal))
            if key not in known:
                known[key] = len(points)
                points.append((mesh.vertices[vertex].co.copy(), normal.copy(), triangle.material_index, vertex))
            face.append(known[key])
        if len(set(face)) == 3:
            faces.append(face)
    return points, faces


def main():
    for one in list(bpy.data.objects):
        bpy.data.objects.remove(one)
    made = list(parts())
    by_name = {name: one for name, one, _ in made}
    # What stands around each group while the robot just stands.
    skull = shell(by_name["skull0"], (0, 6, 0))
    around = {
        "trunk": [skull, shell(by_name["pack"])],
        "head": [shell(by_name["rim0"])],
        "foot": [shell(by_name["sole"]), shell(by_name["boot"])],
        "": [],
    }
    about, body = [], bytearray()
    for name, one, group in made:
        points, faces = corners(one)
        # The inside of the skull behind its rim is never seen, and the rim lies in the skull.
        walls = [shell(one), *(around[group] if name not in ("skull0", "skull1", "skull2") else [])]
        if name.startswith("rim"):
            walls = [shell(one), shell(by_name[f"skull{name[-1]}"])]
        shade = shades([p[0] for p in points], [p[1] for p in points], walls)
        order = sorted(range(len(faces)), key=lambda i: points[faces[i][0]][2])
        faces = [faces[i] for i in order]
        kinds = [points[face[0]][2] for face in faces]
        about.append({"name": name, "points": len(points), "faces": [kinds.count(i) for i in range(max(kinds) + 1)]})
        mark = MARKS.get(name)
        if mark:
            about[-1]["marks"] = 1
        skin = SKINS.get(name)
        if skin:
            about[-1] |= {"rest": skin["rest"], "ends": skin["ends"]}
        for place, *_ in points:
            body += struct.pack("<3h", *(max(-32768, min(32767, round(v / STEP))) for v in place))
        for (_, normal, *_), open_ in zip(points, shade):
            body += struct.pack("<3bB", *(round(v * 127) for v in normal), round(max(0, min(1, open_)) * 255))
        if mark:
            for place, normal, *_ in points:
                body += struct.pack("<2B", *(round(max(0, min(1, v)) * 255) for v in mark(place, normal)))
        if skin:
            for _, _, _, vertex in points:
                pulls = skin["pulls"][vertex]
                body += struct.pack("<6B", *(v for bone, weight in pulls for v in (bone, round(weight * 255))))
        for face in faces:
            body += struct.pack("<3H", *face)
        print(f"{name}: {len(points)} points, {len(faces)} faces, shade {min(shade):.2f} to {max(shade):.2f}")
    head = json.dumps(about, separators=(",", ":")).encode()
    head += b" " * (len(head) % 2)
    whole = struct.pack("<I", len(head)) + head + body
    (SOURCES / "models.txt").write_text(base64.b64encode(whole).decode() + "\n")
    print(f"models.txt: {len(whole) // 1024} KB")


main()
