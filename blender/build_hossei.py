"""Hossei: karakter low-poly orisinal dengan outfit techwear berlapis, dibangun dari kode.

Jalankan: blender -b --factory-startup -P build_hossei.py
Hasil: hossei.blend dan hossei_preview.png di folder ini, hossei.glb (mesh, rig, klip) di game/models
Rig dan animasinya ada di rig_hossei.py; pedangnya di build_arang.py.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)  # Blender tidak memasukkan folder script ke path
import build_arang  # noqa: E402
from face_hossei import build_face  # noqa: E402
from lowpoly import (UP, Part, build_stage, dring, foot_ring, new_scene, panel, profile, rect, ring,  # noqa: E402
                     save_all, strap, surface, tube)
from rig_hossei import CHIN, rig_hossei  # noqa: E402
from rigging import add_shapes, export_glb, hold  # noqa: E402

FRONT = Vector((0, -1, 0))

PALETTE = {  # hex sRGB
    "Skin": "E6B795",
    "SkinShade": "C98F6E",
    "Hair": "3F3436",
    "HairLight": "5E504F",
    "HairGlint": "5B7385",
    "HairInner": "5AA9AC",
    "Lash": "1D191E",
    "EyeWhite": "F5F0EA",
    "Iris": "F0962E",
    "IrisDark": "9A4313",
    "Mouth": "A3574A",
    "MouthInside": "4A1A1E",
    "Tongue": "C9645A",
    "Poncho": "D8D5CD",
    "PonchoTrim": "B9B6AD",
    "PonchoInner": "8D8B87",
    "Jacket": "2B2C52",
    "JacketDark": "1D1E3A",
    "Shorts": "3A3D42",
    "ShortsDark": "2C2F33",
    "LegCover": "303236",
    "Belt": "4B4E55",
    "Black": "17181B",
    "Silver": "C4C8CF",
    "Shoe": "383B42",
    "Sole": "1B1C20",
    "Pedestal": "7C8598",
}

# Semua profil urut naik supaya bisa diinterpolasi profile()
HEAD = [  # tinggi dari dagu, radius x, radius y, pusat y
    (0.000, 0.026, 0.026, -0.090),
    (0.028, 0.068, 0.074, -0.046),
    (0.080, 0.106, 0.114, -0.014),
    (0.168, 0.130, 0.1398, 0.002),  # rasio rx:ry sama dengan baris di atasnya, jadi bidang mata datar
    (0.225, 0.133, 0.147, 0.008),
    (0.278, 0.118, 0.131, 0.012),
    (0.310, 0.082, 0.092, 0.015),
    (0.322, 0.042, 0.048, 0.016),
]
PONCHO = [  # tinggi, radius x, radius y
    (0.700, 0.385, 0.232),
    (0.950, 0.358, 0.212),
    (1.050, 0.308, 0.188),
    (1.140, 0.245, 0.158),
    (1.195, 0.185, 0.130),
    (1.225, 0.125, 0.108),
]
HEM = {  # derajat dari depan: tinggi ujung ponco (runcing di 15 dan 180)
    0: 0.860, 8: 0.785, 15: 0.715, 28: 0.785, 45: 0.855, 62: 0.910, 78: 0.948, 90: 0.960,
    102: 0.948, 118: 0.915, 135: 0.870, 152: 0.815, 166: 0.765, 180: 0.725,
}
SHORTS = [  # tinggi, pusat x, radius x, radius y
    (0.500, 0.106, 0.100, 0.123),
    (0.518, 0.106, 0.101, 0.124),
    (0.620, 0.101, 0.097, 0.121),
    (0.735, 0.097, 0.096, 0.120),
]
COVER = [  # tinggi, pusat x, pusat y, radius
    (0.150, 0.118, 0.004, 0.106),
    (0.235, 0.114, 0.004, 0.097),
    (0.330, 0.109, 0.002, 0.086),
    (0.395, 0.106, 0.000, 0.079),
    (0.456, 0.104, 0.000, 0.078),
]
ARM = ((0.150, 0.005, 1.115), (0.222, 0.012, 1.008), (0.285, 0.015, 0.910), (0.318, -0.012, 0.805), (0.345, -0.035, 0.712))


def arm(s):
    return [Vector((s * x, y, z)) for x, y, z in ARM]


def on_head(phi, z, out=0.0):
    """Titik di kepala; phi = derajat dari depan, positif ke kiri karakter."""
    rx, ry, cy = profile(HEAD, z)
    a = math.radians(phi - 90)
    p = Vector((rx * math.cos(a), cy + ry * math.sin(a), CHIN + z))
    return p + (p - Vector((0, 0.01, CHIN + min(z, 0.20)))).normalized() * out


def poncho_point(phi, z, out=0.0):
    rx, ry = profile(PONCHO, z)
    a = math.radians(phi - 90)
    return Vector(((rx + out) * math.cos(a), (ry + out) * math.sin(a), z))


def stud(part, at, u, z, lo, hi, r=0.0048):
    panel(part, at, [(u - r, z), (u, z - r), (u + r, z), (u, z + r)], lo, hi, "Silver")


def cargo_pocket(part, at, u, z, w, h, depth, body, flap, lo=-0.008):
    panel(part, at, rect(u, z, w, h), lo, depth, body, 0.90)
    panel(part, at, rect(u, z + h * 0.34, w * 1.08, h * 0.40), -0.002, depth * 1.25, flap, 0.94)


def build_skull(name):
    skull = Part(name)
    skull.loft([ring(CHIN + z, rx, ry, cy=cy) for z, rx, ry, cy in HEAD], "Skin")
    return skull


def build_head():
    """Kepala tanpa mata, alis, dan mulut; hasil kedua adalah letak di kulit wajah untuk build_face()."""
    head = build_skull("Hossei_Head")
    face = surface(head, FRONT)
    for s in (1, -1):
        ear = [(-0.012, 0.152), (0.018, 0.160), (0.030, 0.135), (0.014, 0.098), (-0.010, 0.100)]
        head.loft([
            [Vector((s * 0.108, y, CHIN + z)) for y, z in ear],
            [Vector((s * 0.146, y * 0.8 + 0.012, CHIN + 0.13 + (z - 0.13) * 0.8)) for y, z in ear],
        ], "Skin")
    head.loft([[face(-0.009, CHIN + 0.086, -0.005), face(0.009, CHIN + 0.086, -0.005), face(0, CHIN + 0.113, -0.005)],
               [face(0, CHIN + 0.089, 0.015)]], "SkinShade")
    head.loft([ring(1.135, 0.047, 0.047, 8, cy=0.012), ring(CHIN + 0.070, 0.046, 0.046, 8, cy=0.012)], "Skin")
    return head, face


MIDDLE = Vector((0, 0.008, CHIN + 0.190))  # tengah tengkorak; rambut disisir menjauhi titik ini


def curve(points, steps):
    """Kurva halus (Catmull-Rom) lewat semua titik, dibagi rata menurut panjangnya."""
    ends = [points[0], *points, points[-1]]
    fine = [0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3)
            for a, b, c, d in zip(ends, ends[1:], ends[2:], ends[3:]) for t in (k / 8 for k in range(8))] + [points[-1]]
    far = [0]
    for a, b in zip(fine, fine[1:]):
        far.append(far[-1] + (b - a).length)
    path = []
    for goal in (far[-1] * k / steps for k in range(steps)):
        i = next(i for i in range(len(far) - 1) if far[i + 1] > goal)
        path.append(fine[i].lerp(fine[i + 1], (goal - far[i]) / (far[i + 1] - far[i])))
    return path + [points[-1]]


def build_hair():
    """Belahan di kanan karakter; poni menyapu ke kirinya, samping tiga tingkat, helai panjang jatuh ke dada."""
    hair, skull = Part("Hossei_Hair"), build_skull("Tengkorak")
    tree = skull.bvh()
    skull.bm.free()

    def comb(root, side, lift, base=0.010):
        """Awal helai: dari belahan ke sisi kepala lewat busur terpendek; arah (derajat dari depan, derajat dari mendatar)."""
        ways = []
        for phi, el in (root, side):
            a, e = math.radians(phi - 90), math.radians(el)
            ways.append(Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))))
        ways.insert(1, (ways[0] + ways[1]).normalized())
        return [tree.ray_cast(MIDDLE, way)[0] + way * out for way, out in zip(ways, (base, lift, lift))]

    def hang(phi, z, r):
        """Menggantung di sekeliling kepala; z dari dagu, r jarak dari sumbu kepala."""
        a = math.radians(phi - 90)
        return Vector((r * math.cos(a), 0.010 + 1.08 * r * math.sin(a), CHIN + z))

    def over_hood(phi, z, out):
        """Di luar tudung yang terlipat di belakang; phi 180 = tepat di belakang."""
        a = math.radians(phi - 90)
        return Vector(((0.190 + out) * math.cos(a), 0.012 + (0.198 + out) * math.sin(a), z))

    def lock(points, width, steps=6, outer="Hair", glow=None, facing=0.0):
        """Helai lancip beratap dua: dua bidang luar, satu bidang dalam.

        glow: warna kilau di lengkung atas; facing: seberapa jauh bidang luarnya diputar menghadap depan.
        """
        path, out, rings = curve(points, steps), None, []
        for i, p in enumerate(path[:-1]):
            along = (path[i + 1] - path[max(i - 1, 0)]).normalized()
            away = (p - Vector((0, MIDDLE.y, min(p.z, MIDDLE.z)))).normalized() + FRONT * facing
            away = away if out is None else away * 0.5 + out  # ujung yang melentik keluar tidak ikut terpuntir
            out = (away - along * away.dot(along)).normalized()
            t = i / steps
            w = width * min(1, 0.55 + 0.45 * t / 0.35) * (1 - max(0, (t - 0.45) / 0.55) ** 1.7)
            side = along.cross(out)
            rings.append([p - side * w, p + out * w * 0.42, p + side * w])

        def shade(band):
            inner = "HairInner" if rings[band][1].z < CHIN + 0.262 else "Hair"  # toska hanya di bawah garis dahi
            if glow and band == 1:
                return ["HairLight", "HairLight", inner]
            if glow and band == 2:
                return [(glow, outer), ("HairLight", outer), inner]
            return [outer, outer, inner]
        hair.loft(rings + [[path[-1]]], shade)

    # Dasar gelap yang menutup kulit kepala; garis rambut tiap 30 derajat mulai dari belakang telinga kiri
    hairline = [0.150, 0.085, 0.045, 0.045, 0.085, 0.150, 0.160, 0.235, 0.262, 0.262, 0.235, 0.160]
    levels = (0, *(row[0] for row in HEAD[2:]))
    cap = [[on_head(105 + 30 * i, z0, -0.010) for i, z0 in enumerate(hairline)]]
    cap += [[on_head(105 + 30 * i, max(level, z0 + 0.004 * k), 0.012) for i, z0 in enumerate(hairline)]
            for k, level in enumerate(levels)]
    hair.loft(cap, "Hair")

    light, glint = "HairLight", "HairGlint"
    # Poni: akar di belahan, sisi kepala, tiga titik gantung (derajat, tinggi, jarak), lebar
    for i, (root, side, lift, hangs, width, glow) in enumerate((
            ((-9, 45), (1, 20), 0.030, ((4, 0.160, 0.160), (8, 0.118, 0.158), (19, 0.088, 0.156)), 0.026, light),
            ((-9, 53), (14, 21), 0.037, ((20, 0.160, 0.167), (26, 0.110, 0.166), (39, 0.077, 0.166)), 0.033, light),
            ((-9, 61), (30, 23), 0.042, ((36, 0.160, 0.173), (43, 0.106, 0.174), (58, 0.065, 0.180)), 0.035, glint),
            ((-10, 69), (47, 25), 0.047, ((53, 0.155, 0.180), (60, 0.095, 0.185), (74, 0.052, 0.206)), 0.036, light),
            ((-12, 77), (64, 26), 0.051, ((70, 0.150, 0.186), (77, 0.082, 0.194), (90, 0.038, 0.222)), 0.037, light),
            ((-10, 47), (-26, 20), 0.030, ((-35, 0.160, 0.160), (-41, 0.108, 0.160), (-36, 0.062, 0.152)), 0.027, light),
            ((-11, 55), (-43, 22), 0.038, ((-49, 0.155, 0.170), (-54, 0.090, 0.172), (-64, 0.046, 0.186)), 0.033, glint),
            ((-12, 64), (-60, 24), 0.045, ((-66, 0.150, 0.180), (-70, 0.076, 0.186), (-82, 0.030, 0.212)), 0.036, light))):
        lock(comb(root, side, lift, 0.006 + 0.0028 * (i % 5)) + [hang(*h) for h in hangs], width, 7, glow=glow)

    # Samping dan belakang, tiga tingkat yang ujungnya melentik; tiap baris (derajat, tinggi ujung, jarak ujung)
    for i, (phi, tip, r) in enumerate(((58, 0.208, 0.214), (79, 0.246, 0.242), (99, 0.216, 0.246), (120, 0.246, 0.240), (142, 0.216, 0.236), (164, 0.242, 0.230),
                        (-62, 0.230, 0.224), (-82, 0.206, 0.244), (-102, 0.242, 0.244), (-123, 0.212, 0.240), (-145, 0.240, 0.234), (-167, 0.214, 0.230))):
        s = math.copysign(1, phi)
        lock(comb((-12, 80) if abs(phi) < 90 else (phi, 80), (phi, 36), 0.056 if abs(phi) < 70 else 0.064, 0.012 + 0.003 * (i % 4))
             + [hang(phi, tip + 0.044, 0.200), hang(phi + 2 * s, tip + 0.010, 0.217), hang(phi + 8 * s, tip, r)], 0.038, 6,
             glow=glint if phi in (99, -82) else light)
    for i, (phi, tip, r) in enumerate(((87, 0.146, 0.236), (107, 0.118, 0.238), (128, 0.144, 0.234), (149, 0.116, 0.230), (171, 0.140, 0.224),
                        (-90, 0.118, 0.236), (-111, 0.146, 0.236), (-132, 0.114, 0.234), (-153, 0.140, 0.228), (-175, 0.112, 0.224))):
        s = math.copysign(1, phi)
        lock(comb((phi, 64), (phi, 12), 0.045 + 0.006 * (i % 2), 0.005 + 0.007 * (i % 2))
             + [hang(phi, tip + 0.050, 0.192), hang(phi + 2 * s, tip + 0.012, 0.209), hang(phi + 7 * s, tip, r)], 0.037, 6)
    for phi, tip, r in ((96, 0.050, 0.218), (115, 0.024, 0.222), (134, 0.050, 0.220), (153, 0.026, 0.218), (172, 0.048, 0.212),
                        (-98, 0.024, 0.220), (-117, 0.050, 0.220), (-136, 0.022, 0.220), (-155, 0.048, 0.216), (-174, 0.024, 0.212)):
        s = math.copysign(1, phi)
        lock([on_head(phi, 0.190, 0.024), hang(phi, 0.110, 0.178), hang(phi + 2 * s, tip + 0.014, 0.196), hang(phi + 7 * s, tip, r)], 0.034, 5)

    # Helai panjang di samping: lewat luar kerah lalu jatuh di dada; titik gantung, lalu titik di atas ponco
    for s, drop in ((1, 0.0), (-1, 0.030)):
        for hangs, rests, width, steps, color in (
                (((80, 0.150, 0.136), (78, 0.050, 0.158), (73, -0.020, 0.170)), ((60, 1.180, 0.020), (46, 1.105, 0.017), (33, 1.030, 0.024)), 0.024, 7, "HairInner"),
                (((94, 0.165, 0.138), (92, 0.060, 0.178), (87, -0.020, 0.190)), ((69, 1.170, 0.028), (53, 1.090, 0.025), (44, 0.975, 0.036)), 0.037, 8, "Hair"),
                (((102, 0.150, 0.138), (100, 0.020, 0.198), (95, -0.050, 0.213)), ((80, 1.150, 0.044), (67, 1.075, 0.052)), 0.026, 7, "Hair"),
                (((112, 0.160, 0.138), (110, 0.030, 0.196), (106, -0.040, 0.210)), ((95, 1.160, 0.040), (88, 1.125, 0.068)), 0.026, 6, "Hair")):
            lock([hang(s * phi, z, r) for phi, z, r in hangs]
                 + [poncho_point(s * phi, z + drop * k / len(rests), out) for k, (phi, z, out) in enumerate(rests, 1)], width, steps, color, facing=0.9)

    # Tengkuk panjang: menyampir di atas tudung; (derajat, tinggi ujung, lebar, warna)
    for i, (phi, tip, width, color) in enumerate(((134, 1.130, 0.026, "Hair"), (149, 1.055, 0.022, "HairInner"), (162, 1.100, 0.032, "Hair"), (180, 1.035, 0.034, "Hair"),
                                   (196, 1.075, 0.022, "HairInner"), (207, 1.110, 0.028, "Hair"), (223, 1.150, 0.026, "Hair"))):
        lock([hang(phi, 0.140, 0.118), hang(phi, 0.050, 0.184), over_hood(phi, 1.285, 0.014 + 0.007 * (i % 2)),
              over_hood(phi, 1.205, 0.022 + 0.007 * (i % 2)), over_hood(phi, tip, 0.036)], width, 6, color)

    bmesh.ops.recalc_face_normals(hair.bm, faces=hair.bm.faces)
    return hair


def build_poncho():
    poncho = Part("Hossei_Poncho")
    phis = list(HEM) + [-phi for phi in reversed(list(HEM)) if 0 < phi < 180]

    def level(z, out=0.0):
        return [poncho_point(phi, z, out) for phi in phis]

    def skirt(drop, lift=0.0, out=0.0):
        """drop 0..1 dari bahu ke ujung kain; sisi dan belakang diberi lipatan."""
        points = []
        for i, phi in enumerate(phis):
            fold = 0.009 * drop * (-1) ** i if abs(phi) > 30 else 0
            points.append(poncho_point(phi, 1.050 + (HEM[abs(phi)] - 1.050) * drop + lift, out + fold))
        return points

    shell = [level(1.225), level(1.195), level(1.140), skirt(0), skirt(0.5), skirt(1, 0.016), skirt(1),
             skirt(1, 0, -0.012), skirt(0.5, 0, -0.012), skirt(0, 0, -0.012), level(1.140, -0.014), level(1.185, -0.014)]
    shades = ["Poncho"] * 5 + ["PonchoTrim"] * 2 + ["PonchoInner"] * 4
    poncho.loft(shell, lambda band: shades[band])

    # Panel depan kiri yang menumpuk ke kanan
    def flap_point(x, z, out):
        rx, ry = profile(PONCHO, z)
        return Vector((x, -(ry + out) * math.sqrt(1 - (x / (rx + out)) ** 2), z))

    rows = ((1.205, -0.026, 0.108), (1.130, -0.050, 0.116), (1.040, -0.078, 0.118), (0.925, -0.112, 0.118),
            (0.815, -0.004, 0.118), (0.706, 0.094, 0.104))
    flap = []
    for z, left, right in rows:
        xs = [left + (right - left) * k / 3 for k in range(4)]
        flap.append([flap_point(x, z, 0.012) for x in xs] + [flap_point(x, z, 0.003) for x in reversed(xs)])  # melayang tipis, seperti kain bertumpuk
    poncho.loft(flap, "Poncho")

    # Kerah corong (depan lebih rendah) dan tudung terlipat di belakang
    collar = ((1.185, 0.120, 0.102), (1.255, 0.147, 0.131), (1.300, 0.145, 0.136), (1.316, 0.143, 0.135),
              (1.318, 0.126, 0.118), (1.262, 0.104, 0.097))
    shades = ["Poncho", "Poncho", "PonchoTrim", "PonchoTrim", "PonchoInner"]
    poncho.loft([[p + UP * (0.030 * p.y / ry) for p in ring(z, rx, ry, 14)] for z, rx, ry in collar],
                lambda band: shades[band])
    hood = [(0.140 * math.cos(a), 0.012 + 0.148 * math.sin(a), 1.252 + 0.012 * math.sin(a))
            for a in map(math.radians, (8, 35, 62, 90, 118, 145, 172))]
    poncho.loft(tube(hood, (0.014, 0.034, 0.046, 0.050, 0.046, 0.034, 0.014), 7, flat=1.35), "Poncho")

    front = surface(poncho, FRONT)
    strap(poncho, front, [(-0.020, 1.192), (-0.040, 1.130), (-0.067, 1.040), (-0.098, 0.937), (0.000, 0.832), (0.089, 0.733)],
          0.010, -0.004, 0.006, "PonchoTrim", cuts=3)
    for s in (1, -1):
        strap(poncho, front, [(s * 0.086, 1.212), (s * 0.098, 1.165), (s * 0.100, 1.116)], 0.022, -0.003, 0.010, "PonchoTrim", cuts=2)
        dring(poncho, front, s * 0.100, 1.106, 0.009, 0.015)
        panel(poncho, front, rect(s * 0.092, 1.262, 0.022, 0.026), -0.003, 0.012, "Black", 0.8)
        cord = [front(s * u, z, 0.008) for u, z in ((0.050, 1.262), (0.052, 1.230), (0.053, 1.200), (0.055, 1.150), (0.056, 1.100))]
        poncho.loft(tube(cord, [0.0038] * 5, 4, up=(1, 0, 0)), "Black")
        poncho.loft(tube([cord[-1], cord[-1] - UP * 0.028], (0.0072, 0.0072), 6, up=(1, 0, 0)), "Black")

    # Tali diagonal di dada
    strap(poncho, front, [(0.014, 1.105), (-0.050, 1.036), (-0.088, 0.995), (-0.124, 0.956)], 0.024, -0.003, 0.009, "PonchoTrim")
    panel(poncho, front, rect(-0.050, 1.036, 0.034, 0.042, -0.75), -0.006, 0.018, "Black", 0.8)
    panel(poncho, front, rect(0.000, 1.090, 0.034, 0.016, -0.75), -0.0015, 0.014, "Black", 0.9)

    # Ritsleting vertikal
    strap(poncho, front, [(-0.153, 1.030), (-0.157, 0.955), (-0.160, 0.880)], 0.011, -0.003, 0.006, "Black", cuts=2)
    panel(poncho, front, rect(-0.153, 1.016, 0.014, 0.030), -0.006, 0.010, "Black", 0.8)

    # Dua saku kargo ber-gesper
    for z, w, h in ((1.040, 0.086, 0.096), (0.905, 0.090, 0.100)):
        cargo_pocket(poncho, front, 0.098, z, w, h, 0.024, "Poncho", "PonchoTrim", lo=-0.0065)
        strap(poncho, front, [(0.098, z + h * 0.42), (0.098, z - h * 0.36)], 0.018, 0.006, 0.034, "Poncho")
        panel(poncho, front, rect(0.098, z + 0.002, 0.030, 0.030), 0.012, 0.041, "Black", 0.8)
        dring(poncho, front, 0.098, z - h / 2 - 0.012, 0.008)
    strap(poncho, front, [(0.098, 0.838), (0.098, 0.790)], 0.018, -0.003, 0.014, "PonchoTrim")  # menutup bagian bawah cincin

    # Webbing menggantung dari ujung kain
    for s in (1, -1):
        for phi, length, buckled in ((28, 0.085, False), (45, 0.130, False), (62, 0.115, True)):
            a = math.radians(s * phi - 90)
            out = Vector((math.cos(a), math.sin(a), 0))
            axes = (UP.cross(out), out, UP)
            top = poncho_point(s * phi, HEM[phi] + 0.020, -0.010)
            poncho.box(top - UP * length / 2, axes, (0.022, 0.006, length), "PonchoTrim")
            poncho.box(top - UP * (length - 0.006), axes, (0.027, 0.011, 0.018), "Black")
            poncho.torus(top - UP * (length + 0.014), axes[0], UP, 0.011, 0.003, "Black")
            if buckled:
                poncho.box(top - UP * length * 0.55, axes, (0.032, 0.015, 0.034), "Black")
    return poncho


def build_jacket():
    jacket = Part("Hossei_Jacket")
    torso = ((1.150, 0.095, 0.080), (1.115, 0.162, 0.112), (0.960, 0.178, 0.126), (0.820, 0.194, 0.140),
             (0.715, 0.212, 0.157), (0.692, 0.213, 0.158), (0.675, 0.207, 0.152))
    jacket.loft([ring(*row) for row in torso], lambda band: "JacketDark" if band == 5 else "Jacket")
    front = surface(jacket, FRONT)
    strap(jacket, front, [(0, 0.900), (0, 0.690)], 0.012, -0.004, 0.006, "Black", cuts=2)
    for z in (0.815, 0.755):
        panel(jacket, front, rect(0, z, 0.066, 0.015), -0.007, 0.009, "Black", 0.9)
    for s in (1, -1):
        strap(jacket, front, [(s * 0.080, 0.765), (s * 0.080, 0.700)], 0.017, -0.004, 0.008, "Black")
        dring(jacket, front, s * 0.080, 0.688, 0.006, 0.014, "Silver", 3)

        path = arm(s)
        jacket.loft(tube(path, (0.050, 0.062, 0.067, 0.064, 0.049), 8, up=(0, 1, 0)), "Jacket")
        reach = (path[4] - path[3]).normalized()
        jacket.loft(tube([path[4] - reach * 0.030, path[4] + reach * 0.008], (0.057, 0.053), 8, up=(0, 1, 0)), "JacketDark")
        # Kiri: ban lengan di bawah ponco; kanan: tali lengan bawah dengan gesper
        i, half, r = (2, 0.016, 0.071) if s > 0 else (3, 0.011, 0.068)
        along = (path[i + 1] - path[i - 1]).normalized()
        jacket.loft(tube([path[i] - along * half, path[i] + along * half], (r, r), 8, up=(0, 1, 0)), "Black")
        if s < 0:
            out = Vector((-0.5, -0.85, 0))
            out = (out - along * out.dot(along)).normalized()
            jacket.box(path[i] + out * 0.068, (along.cross(out), along, out), (0.036, 0.034, 0.018), "Belt", 0.8)
    return jacket


def build_body():
    """Kulit yang terlihat: lutut dan tangan."""
    body = Part("Hossei_Body")
    for s in (1, -1):
        body.loft([ring(z, r, r, 8, cx=s * cx) for z, cx, r in ((0.600, 0.100, 0.056), (0.480, 0.103, 0.052), (0.420, 0.104, 0.046))], "Skin")
        path = arm(s)
        wrist, reach = path[4], (path[4] - path[3]).normalized()
        out = Vector((s, 0, 0))
        out = (out - reach * out.dot(reach)).normalized()
        fore = reach.cross(out) * s  # ke depan badan
        palm = ((-0.004, 0.024, 0.017), (0.022, 0.033, 0.017), (0.060, 0.034, 0.013))
        body.loft([[wrist + reach * d + fore * a * wide + out * b * thick for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                   for d, wide, thick in palm], "Skin")
        for k, length in enumerate((0.058, 0.064, 0.060, 0.046)):
            base = wrist + reach * 0.052 + fore * (0.0255 - 0.017 * k)
            body.loft(tube([base, base + reach * length * 0.55 - out * 0.004, base + reach * length - out * 0.016],
                           (0.0098, 0.0094, 0.0066), 4, up=out), "Skin")
        body.loft(tube([wrist + reach * 0.008 + fore * 0.022, wrist + reach * 0.034 + fore * 0.044 - out * 0.006,
                        wrist + reach * 0.062 + fore * 0.050 - out * 0.010], (0.0130, 0.0115, 0.0080), 5, up=out), "Skin")
    return body


def build_shorts():
    shorts = Part("Hossei_Shorts")
    rows = list(reversed(SHORTS)) + [(0.502, 0.106, 0.088, 0.108), (0.590, 0.101, 0.078, 0.094)]
    shades = ("Shorts", "Shorts", "ShortsDark", "Black", "Black")
    for s in (1, -1):
        shorts.loft([ring(z, rx, ry, 10, cx=s * cx) for z, cx, rx, ry in rows], lambda band: shades[band])
    front = surface(shorts, FRONT)
    for s in (1, -1):
        side = surface(shorts, Vector((s, 0, 0)))
        band = [(z, *profile(SHORTS, z)) for z in (0.549, 0.571)]
        shorts.loft([ring(z, rx + 0.006, ry + 0.006, 10, cx=s * cx) for z, cx, rx, ry in band], "Black")
        panel(shorts, front, rect(s * 0.128, 0.560, 0.036, 0.032), 0.003, 0.016, "Belt", 0.85)

        cargo_pocket(shorts, side, 0, 0.602, 0.104, 0.104, 0.028, "Shorts", "ShortsDark")
        strap(shorts, side, [(0, 0.654), (0, 0.568)], 0.018, 0.002, 0.039, "Black")
        panel(shorts, side, rect(0, 0.606, 0.028, 0.026), 0.006, 0.046, "Silver", 0.85)

        # Tali vertikal berlis terang, ujungnya lepas di bawah celana
        for w, lo, hi, top, tail, color in ((0.034, -0.005, 0.010, 0.690, 0.016, "Poncho"), (0.024, 0.004, 0.013, 0.684, 0.020, "Black")):
            x = s * 0.074
            rings = [[front(x - w / 2, z, lo), front(x + w / 2, z, lo), front(x + w / 2, z, hi), front(x - w / 2, z, hi)]
                     for z in (top, 0.610, 0.506)]
            shorts.loft(rings + [[p - UP * tail for p in rings[-1]]], color)
    return shorts


def build_leg_covers():
    covers = Part("Hossei_LegCovers")
    rows = ([(0.405, 0.104, 0.000, 0.050), (0.452, 0.104, 0.000, 0.066)] + list(reversed(COVER))
            + [(0.130, 0.119, 0.004, 0.094), (0.106, 0.120, 0.002, 0.108), (0.086, 0.120, 0.000, 0.096),
               (0.062, 0.120, -0.004, 0.106), (0.056, 0.120, -0.004, 0.096)])
    belts = (0.428, 0.364)
    for s in (1, -1):
        covers.loft([ring(z, r, r, 10, cx=s * cx, cy=cy) for z, cx, cy, r in rows], lambda band: "Black" if band == 0 else "LegCover")
    front = surface(covers, FRONT)  # sebelum sabuk, jadi semua tebal dihitung dari kain
    for s in (1, -1):
        for z in belts:
            band = [(h, *profile(COVER, h)) for h in (z - 0.013, z + 0.013)]
            covers.loft([ring(h, r + 0.007, r + 0.007, 10, cx=s * cx, cy=cy) for h, cx, cy, r in band], "Belt")
            panel(covers, front, rect(s * 0.098, z, 0.042, 0.038), -0.004, 0.0140, "Silver", 0.92)
            panel(covers, front, rect(s * 0.098, z, 0.025, 0.021), 0.003, 0.0160, "Black")
            panel(covers, front, rect(s * 0.098, z, 0.028, 0.005), 0.010, 0.0185, "Silver")
            panel(covers, front, rect(s * 0.146, z, 0.013, 0.042), -0.004, 0.0125, "LegCover")
        for x in (0.066, 0.128):
            stud(covers, front, s * x, belts[1], 0.003, 0.0130)
        facing = Vector((s * 0.5, -0.866, 0)).normalized()
        outer = surface(covers, facing)
        u = UP.cross(facing).dot(Vector((s * 0.114, 0.004, 0)))
        cargo_pocket(covers, outer, u, 0.232, 0.092, 0.104, 0.022, "LegCover", "Shorts")
        stud(covers, outer, u, 0.262, 0.004, 0.032)
        stud(covers, outer, u, 0.212, 0.004, 0.027)
    return covers


def build_shoes():
    shoes = Part("Hossei_Shoes")
    rows = ((0.000, 0.060, -0.195, 0.088), (0.012, 0.064, -0.202, 0.092), (0.044, 0.064, -0.200, 0.092), (0.050, 0.060, -0.192, 0.088),
            (0.052, 0.056, -0.186, 0.084), (0.084, 0.056, -0.166, 0.082), (0.112, 0.052, -0.105, 0.075), (0.150, 0.048, -0.060, 0.065))
    for s in (1, -1):
        shoes.loft([foot_ring(s, 0.118, *row) for row in rows], lambda band: "Sole" if band < 2 else "Belt" if band < 4 else "Shoe")
    return shoes


def main():
    scene, collection, root = new_scene("Hossei")
    head, skin = build_head()
    face, shapes = build_face(skin)
    parts = [head, face, build_hair(), build_poncho(), build_jacket(), build_body(), build_shorts(),
             build_leg_covers(), build_shoes()]
    objects = [part.finish(collection, root, PALETTE) for part in parts]
    add_shapes(objects[1], shapes)
    iris = bpy.data.materials["Iris"]
    iris["glow"], iris["shine"] = 2, 1.0  # gelap di sini; di game menyala sekuat `shine` ekspresinya
    build_stage(scene, PALETTE, (0.47, 0.51, 0.58), (
        ("Key", 95, (1.0, 0.95, 0.88), (2.0, -2.7, 2.8), (0, 0, 1.0), 1.4),
        ("Fill", 34, (0.78, 0.84, 1.0), (-2.7, -2.0, 1.5), (0, 0, 0.8), 2.5),
        ("RimLeft", 125, (0.90, 0.92, 1.0), (-1.7, 2.4, 2.4), (0, 0, 0.9), 1.2),
        ("RimRight", 70, (1.0, 0.86, 0.74), (1.9, 2.2, 1.5), (0, 0, 0.7), 1.2),
    ), (-1.08, -3.52, 1.14), (0, 0, 0.80))
    rig = rig_hossei(collection, root, objects)
    export_glb("hossei", (rig, *objects))
    # Pedang hanya menempel di file .blend; di game ia model terpisah supaya bisa ditukar
    for part, bone in ((build_arang.build_blade(), "Weapon.R"), (build_arang.build_sheath(), "Sheath")):
        hold(part.finish(collection, None, build_arang.PALETTE), rig, bone, collection)
    save_all(scene, objects, HERE, "hossei")


if __name__ == "__main__":
    main()
