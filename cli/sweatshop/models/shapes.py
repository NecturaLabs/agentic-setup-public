"""Shapes for the models, made in Blender from numbers."""

import math

import bmesh
import bpy
from mathutils import Matrix, Vector

def thing(name, points, faces):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.validate()
    one = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(one)
    return one


def marks(half, r, arc, flat, seams=()):
    """Where the lines of a rounded box's grid lie along one axis: close together on the round, wide apart between."""
    out = [half - r + r * math.tan(math.pi / 4 * i / arc) for i in range(arc + 1)]
    inner = [(half - r) * i / flat for i in range(flat)] if half - r > 1e-6 else [0.0]
    lines = {round(v, 6) for v in [*inner, *out]}
    lines |= {-v for v in lines}
    for at, wide in seams:
        lines = {v for v in lines if abs(v - at) > wide * 1.7}
        lines |= {round(at + wide * k, 6) for k in (-1.5, -0.6, 0.6, 1.5)}
    return sorted(lines)


def box(name, w, h, d, r, arc=4, flat=2, seam=None):
    """A rounded box, and around it a groove: (axis, where, how wide, how deep)."""
    half = (w / 2, h / 2, d / 2)
    r = min(r, *(v - 1e-4 for v in half))
    grid = [marks(half[a], r, arc, flat, [seam[1:3]] if seam and seam[0] == a else ()) for a in range(3)]
    points, faces, known = [], [], {}

    def corner(p):
        key = tuple(round(v, 5) for v in p)
        if key not in known:
            core = Vector([max(-half[a] + r, min(half[a] - r, p[a])) for a in range(3)])
            out = (Vector(p) - core).normalized()
            at = core + out * r
            if seam and abs(p[seam[0]] - seam[1]) < seam[2]:
                at -= out * seam[3]
            known[key] = len(points)
            points.append(at)
        return known[key]

    for a in range(3):
        b, c = (a + 1) % 3, (a + 2) % 3
        for way in (-1, 1):
            for i in range(len(grid[b]) - 1):
                for j in range(len(grid[c]) - 1):
                    ring = []
                    for u, v in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)):
                        p = [0, 0, 0]
                        p[a], p[b], p[c] = way * half[a], grid[b][u], grid[c][v]
                        ring.append(corner(p))
                    faces.append(ring if way > 0 else ring[::-1])
    return thing(name, points, faces)


def turned(name, line, sides=28):
    """Turned around y from pairs of radius and height."""
    points, faces = [], []
    for r, y in line:
        points += [(r * math.sin(2 * math.pi * i / sides), y, r * math.cos(2 * math.pi * i / sides)) for i in range(sides)]
    for k in range(len(line) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            faces.append((k * sides + i, k * sides + j, (k + 1) * sides + j, (k + 1) * sides + i))
    return thing(name, points, faces)


def capsule(name, a, b, ra, rb, scale=(1, 1, 1), sides=16):
    """A round-ended bar from `a` to `b`, thicker at one end than at the other if need be."""
    a, b = Vector(a), Vector(b)
    long = (b - a).length
    rings = 6
    line = [(ra * math.cos(t), -ra * math.sin(t)) for t in (math.pi / 2 * (1 - i / rings) for i in range(rings + 1))]
    line += [(rb * math.cos(t), long + rb * math.sin(t)) for t in (math.pi / 2 * i / rings for i in range(rings + 1))]
    one = turned(name, [(max(r, 1e-4), y) for r, y in line], sides)
    turn = Vector((0, 1, 0)).rotation_difference((b - a).normalized() if long else Vector((0, 1, 0)))
    one.data.transform(Matrix.Translation(a) @ turn.to_matrix().to_4x4() @ Matrix.Diagonal((*scale, 1)))
    tidy(one)
    return one


def tidy(one):
    mesh = bmesh.new()
    mesh.from_mesh(one.data)
    bmesh.ops.remove_doubles(mesh, verts=mesh.verts, dist=1e-3)
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    mesh.to_mesh(one.data)
    mesh.free()


def join(name, parts):
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    parts[0].name = name
    return parts[0]


def change(one, kind, **how):
    """Applies one of Blender's modifiers."""
    step = one.modifiers.new(kind, kind)
    for key, value in how.items():
        setattr(step, key, value)
    bpy.ops.object.select_all(action="DESELECT")
    one.select_set(True)
    bpy.context.view_layer.objects.active = one
    bpy.ops.object.modifier_apply(modifier=step.name)
    return one


def melt(name, parts, fine, faces, smooth=6):
    """Melts parts together as if they were cast in one, with about so many triangles."""
    one = change(join(name, parts), "REMESH", mode="VOXEL", voxel_size=fine)
    change(one, "SMOOTH", factor=0.5, iterations=smooth)
    change(one, "TRIANGULATE")
    change(one, "DECIMATE", ratio=min(1, faces / len(one.data.polygons)))
    return one
