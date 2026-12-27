"""Helper modelling low-poly yang dipakai semua script build_*.py."""
import math
import os
import random

import bmesh
import bpy
from mathutils import Color, Euler, Vector
from mathutils.bvhtree import BVHTree

UP = Vector((0, 0, 1))


def material(name, palette):
    """Material polos. Isi palette: hex sRGB, atau (hex, kekuatan emisi[, kanal cahaya 0-2]).

    Kanal menentukan sumbu tulang Glow mana yang mengatur terangnya di game.
    """
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    value = palette[name]
    hex_color, glow, *channel = value if isinstance(value, tuple) else (value, 0)
    rgb = [int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    color = (*Color(rgb).from_srgb_to_scene_linear(), 1.0)
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = color
    mat.use_backface_culling = True  # semua mesh tertutup rapat; sisi dalam tidak perlu digambar
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = 0.8
    if glow:
        bsdf.inputs["Emission Color"].default_value = color
        bsdf.inputs["Emission Strength"].default_value = glow
        mat["glow"] = channel[0] if channel else 0
    return mat


def profile(rows, z):
    """Interpolasi linear nilai dari baris (z, *nilai) yang urut naik."""
    for (z0, *low), (z1, *high) in zip(rows, rows[1:]):
        if z <= z1:
            break
    t = (z - z0) / (z1 - z0)
    return [a + (b - a) * t for a, b in zip(low, high)]


def ring(z, rx, ry, n=12, cx=0.0, cy=0.0):
    angles = (math.tau * (i + 0.5) / n for i in range(n))
    return [Vector((cx + rx * math.cos(a), cy + ry * math.sin(a), z)) for a in angles]


def tube(path, radii, n=6, up=UP, flat=1.0, phase=0.5):
    """Cincin di sepanjang path; radius 0 jadi ujung lancip.

    `up` satu vektor, atau list satu vektor per titik; tidak boleh sejajar path.
    """
    points = [Vector(p) for p in path]
    ups = up if isinstance(up, list) else [up] * len(points)
    rings = []
    for i, (p, r) in enumerate(zip(points, radii)):
        if r == 0:
            rings.append([p])
            continue
        along = points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]
        side = along.cross(Vector(ups[i])).normalized()
        top = side.cross(along).normalized()
        angles = (math.tau * (k + phase) / n for k in range(n))
        rings.append([p + side * r * math.cos(a) + top * r * flat * math.sin(a) for a in angles])
    return rings


def foot_ring(side, center, z, rx, front, back):
    """Garis luar telapak kaki; ujungnya sedikit membuka ke luar."""
    points = []
    for i in range(10):
        a = math.tau * (i + 0.5) / 10
        x = rx * math.copysign(abs(math.cos(a)) ** 0.8, math.cos(a))
        y = (back if math.sin(a) > 0 else -front) * math.copysign(abs(math.sin(a)) ** 0.8, math.sin(a))
        points.append(Vector((side * center + x - side * y * 0.14, y, z)))
    return points


class Part:
    """Satu objek mesh bernama; tiap potongannya tertutup rapat (watertight)."""

    def __init__(self, name):
        self.name, self.bm, self.colors = name, bmesh.new(), []

    def slot(self, color):
        if color not in self.colors:
            self.colors.append(color)
        return self.colors.index(color)

    def face(self, verts, color):
        self.bm.faces.new(verts).material_index = self.slot(color)

    def loft(self, rings, color, closed=False):
        """Sambung cincin jadi kulit; closed menyambung ujung ke awal, tanpa tutup.

        color: nama, atau f(pita); tuple = dua segitiga beda warna, list = satu warna per sisi.
        """
        pick = color if callable(color) else lambda band: color
        loops = [[self.bm.verts.new(p) for p in r] for r in rings]
        if closed:
            loops.append(loops[0])
        for band, (a, b) in enumerate(zip(loops, loops[1:])):
            n = max(len(a), len(b))
            for i in range(n):
                j = (i + 1) % n
                c = pick(band)
                if isinstance(c, list):
                    c = c[i]
                if isinstance(c, tuple):
                    self.face((a[i], a[j], b[i]), c[0])
                    self.face((a[j], b[j], b[i]), c[1])
                else:
                    quad = (a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)])
                    self.face(list(dict.fromkeys(quad)), c)
        if closed:
            return
        for loop, band in ((loops[0], 0), (loops[-1], len(loops) - 2)):
            if len(loop) > 2:
                c = pick(band)
                self.face(loop, c[0] if isinstance(c, list) else c)

    def box(self, center, axes, size, color, taper=1.0):
        """Kotak berorientasi; taper mengecilkan sisi ke arah axes[2]."""
        u, v, w = axes
        self.loft([[center + u * x * size[0] / 2 * k + v * y * size[1] / 2 * k + w * d * size[2] / 2
                    for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for d, k in ((-1, 1), (1, taper))], color)

    def torus(self, center, u, v, radius, thick, color, n=6):
        """Cincin di bidang u-v; n=3 jadi segitiga."""
        w = u.cross(v)
        rings = []
        for a in (math.tau * (i + 0.5) / n for i in range(n)):
            out = u * math.cos(a) + v * math.sin(a)
            rings.append([center + out * (radius + thick * math.cos(b)) + w * thick * math.sin(b)
                          for b in (math.tau * (k + 0.5) / 4 for k in range(4))])
        self.loft(rings, color, closed=True)

    def blob(self, center, radius, color, detail=1, jitter=0.1):
        verts = bmesh.ops.create_icosphere(self.bm, subdivisions=detail, radius=radius)["verts"]
        turn = Euler([random.uniform(0, math.tau) for _ in range(3)]).to_matrix()
        for v in verts:
            v.co = Vector(center) + turn @ v.co * random.uniform(1 - jitter, 1 + jitter)
        for f in {f for v in verts for f in v.link_faces}:
            f.material_index = self.slot(color)

    def bvh(self):
        self.bm.verts.index_update()
        self.bm.faces.index_update()
        return BVHTree.FromBMesh(self.bm)

    def finish(self, collection, root, palette):
        bmesh.ops.triangulate(self.bm, faces=[f for f in self.bm.faces if len(f.verts) > 4])
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        assert all(e.is_manifold for e in self.bm.edges), f"{self.name} bocor"
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for color in self.colors:
            mesh.materials.append(material(color, palette))
        ob = bpy.data.objects.new(self.name, mesh)
        ob.parent = root
        collection.objects.link(ob)
        return ob


def surface(part, facing):
    """Pemetaan (u, z, out) ke permukaan `part` dilihat dari arah `facing`; u = ke kanan pandangan."""
    tree, across = part.bvh(), UP.cross(facing)

    def at(u, z, out=0.0):
        hit = tree.ray_cast(across * u + UP * z + facing * 2, -facing)[0]
        assert hit, f"{part.name}: tidak ada permukaan di u={u:.3f} z={z:.3f}"
        return hit + facing * out
    return at


def rect(u, z, w, h, tilt=0.0):
    c, s = math.cos(tilt), math.sin(tilt)
    return [(u + x * c - y * s, z + x * s + y * c)
            for x, y in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2))]


def panel(part, at, outline, lo, hi, color, shrink=1.0):
    """Lempeng di permukaan, dari kedalaman lo ke hi; shrink < 1 memiringkan tepinya."""
    cu, cz = (sum(c) / len(outline) for c in zip(*outline))
    part.loft([[at(cu + (u - cu) * k, cz + (z - cz) * k, out) for u, z in outline]
               for k, out in ((1, lo), (shrink, hi))], color)


def strap(part, at, points, width, lo, hi, color, cuts=1):
    """Webbing pipih menyusuri titik (u, z); cuts membagi tiap ruas supaya ikut lengkung."""
    points = [(u0 + (u1 - u0) * k / cuts, z0 + (z1 - z0) * k / cuts)
              for (u0, z0), (u1, z1) in zip(points, points[1:]) for k in range(cuts)] + [points[-1]]
    rings = []
    for i, (u, z) in enumerate(points):
        (u0, z0), (u1, z1) = points[max(i - 1, 0)], points[min(i + 1, len(points) - 1)]
        half = width / 2 / math.hypot(u1 - u0, z1 - z0)
        du, dz = (z1 - z0) * half, (u0 - u1) * half
        rings.append([at(u - du, z - dz, lo), at(u + du, z + dz, lo), at(u + du, z + dz, hi), at(u - du, z - dz, hi)])
    part.loft(rings, color)


def dring(part, at, u, z, out, radius=0.013, color="Black", n=6):
    right = (at(u + 0.005, z) - at(u - 0.005, z)).normalized()
    down = (at(u, z - 0.005) - at(u, z + 0.005)).normalized()
    part.torus(at(u, z, out), right, down, radius, 0.0032, color, n)


def rod(part, a, b, r0, r1, color, n=6):
    """Batang lurus dari a ke b; r1 = 0 jadi lancip."""
    a, b = Vector(a), Vector(b)
    up = Vector((0, 1, 0)) if abs((b - a).normalized().z) > 0.8 else UP
    part.loft(tube([a, b], (r0, r1), n, up=up), color)


def new_scene(name):
    """Scene kosong dengan satu koleksi dan satu empty induk bernama `name`."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    collection = bpy.data.collections.new(name)
    scene.collection.children.link(collection)
    root = bpy.data.objects.new(name, None)
    collection.objects.link(root)
    return scene, collection, root


def build_stage(scene, palette, background, lights, camera_at, camera_to, size=1.0):
    """Alas, kamera, dan lampu untuk render; tidak ikut diekspor ke .glb.

    lights: (nama, energi, warna, posisi, arah, ukuran); arah None = lampu titik.
    size: skala alas, untuk model yang lebih lebar dari manusia.
    """
    stage = bpy.data.collections.new("Preview")
    scene.collection.children.link(stage)

    def add(name, data, location, look_at):
        ob = bpy.data.objects.new(name, data)
        ob.location = location
        if look_at:
            ob.rotation_euler = (Vector(look_at) - Vector(location)).to_track_quat("-Z", "Y").to_euler()
        stage.objects.link(ob)
        return ob

    for name, energy, color, location, look_at, spread in lights:
        data = bpy.data.lights.new(name, "AREA" if look_at else "POINT")
        data.energy, data.color = energy, color
        if look_at:
            data.size = spread
        else:
            data.use_shadow = False  # lampu titik ditaruh di dalam mesh api
        add(name, data, location, look_at)

    pedestal = Part("Pedestal")
    pedestal.loft([ring(z, r * size, r * size, 14) for z, r in ((-0.080, 0.62), (-0.014, 0.62), (-0.001, 0.60))], "Pedestal")
    pedestal.finish(stage, None, palette)

    camera = bpy.data.cameras.new("Camera")
    camera.lens = 60
    scene.camera = add("Camera", camera, camera_at, camera_to)

    scene.world = bpy.data.worlds.new("World")
    sky = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    sky.inputs["Color"].default_value = (*Color(background).from_srgb_to_scene_linear(), 1)
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 1080, 1350
    scene.view_settings.view_transform = "Standard"


def save_all(scene, objects, folder, name):
    """Simpan <name>.blend dan render <name>_preview.png."""
    scene.render.filepath = f"//{name}_preview.png"
    bpy.context.preferences.filepaths.save_version = 0  # tanpa cadangan .blend1
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(folder, f"{name}.blend"))
    bpy.ops.render.render(write_still=True)
    tris = {ob.name: sum(len(p.vertices) - 2 for p in ob.data.polygons) for ob in objects}
    print("TRIS", sum(tris.values()), tris)
