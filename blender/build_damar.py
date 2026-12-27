"""Damar, penjaga lentera: karakter low-poly orisinal, dibangun dari kode.

Jalankan: blender -b --factory-startup -P build_damar.py (butuh lowpoly.py di folder yang sama)
Hasil di folder yang sama: damar.blend, damar.glb, damar_preview.png
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)  # Blender tidak memasukkan folder script ke path
from lowpoly import UP, Part, build_stage, foot_ring, new_scene, profile, ring, save_all, tube  # noqa: E402

CHIN = 1.24  # tinggi dagu; semua ukuran kepala relatif ke sini

PALETTE = {  # hex sRGB
    "Skin": "A9683F",
    "SkinDark": "8C5232",
    "Hair": "2B1B17",
    "HairLight": "442C23",
    "Eye": "1C1210",
    "EyeShine": "FFFFFF",
    "Mouth": "6E2F28",
    "Mustard": "E0A526",
    "MustardDark": "B57F18",
    "Maroon": "8C2F2B",
    "Cream": "F1E3C6",
    "Teal": "2F7F79",
    "Pants": "46513F",
    "Boot": "6B3A25",
    "BootCuff": "A87A4F",
    "Sole": "2E211C",
    "Iron": "3A3A40",
    "Brass": "C2913F",
    "Flame": ("FFB03B", 1.0),  # menyala
    "Pedestal": "6E6183",
}

# Profil kepala: tinggi dari dagu, radius x, radius y, pusat y
HEAD = [
    (0.000, 0.050, 0.045, -0.060),
    (0.037, 0.100, 0.100, -0.028),
    (0.100, 0.138, 0.140, -0.004),
    (0.205, 0.150, 0.152, 0.004),
    (0.275, 0.142, 0.148, 0.010),
    (0.320, 0.108, 0.115, 0.014),
    (0.340, 0.055, 0.060, 0.016),
]
# Garis rambut per sudut (12 titik mulai 15 derajat, berlawanan jarum jam dari +X)
HAIRLINE = [0.190, 0.085, 0.045, 0.045, 0.085, 0.190, 0.190, 0.250, 0.275, 0.275, 0.250, 0.190]

# Ponco: tinggi, radius x, radius y, bobot jatuhnya kain, geser setengah segmen
PONCHO = [
    (1.190, 0.080, 0.080, 0.00, 0.0),
    (1.155, 0.175, 0.125, 0.00, 0.0),
    (1.085, 0.262, 0.172, 0.00, 0.0),
    (1.000, 0.302, 0.205, 0.35, 0.0),
    (0.940, 0.325, 0.228, 0.75, 0.0),
    (0.918, 0.331, 0.234, 0.85, 0.0),
    (0.850, 0.347, 0.252, 1.00, 0.5),
    (0.828, 0.350, 0.256, 1.00, 0.5),
]
RAISED_ARM = math.radians(212)  # arah lengan kanan yang memegang lentera


def on_head(angle, z, out=0.0):
    """Titik di permukaan kepala, didorong keluar sejauh `out`."""
    rx, ry, cy = profile(HEAD, z)
    p = Vector((rx * math.cos(angle), cy + ry * math.sin(angle), CHIN + z))
    return p + (p - Vector((0, 0.01, CHIN + 0.17))).normalized() * out


def poncho_ring(z, rx, ry, drape, shift, inset=0.0):
    points = []
    for i in range(16):
        a = math.tau * (i + shift) / 16
        off = (a - RAISED_ARM + math.pi) % math.tau - math.pi
        lift = math.exp(-(off / 0.5) ** 2)
        grow = 1 + 0.12 * drape * lift
        fall = 0.07 * math.cos(a) ** 2 - 0.02 * math.sin(a) ** 2 + 0.11 * lift
        points.append(Vector((
            (rx - inset) * grow * math.cos(a),
            (ry - inset) * grow * math.sin(a),
            z + drape * fall,
        )))
    return points


def build_head():
    head = Part("Damar_Head")
    head.loft([ring(CHIN + z, rx, ry, cy=cy) for z, rx, ry, cy in HEAD], "Skin")
    skin = head.bvh()

    def on_face(x, z, out):
        hit = skin.ray_cast(Vector((x, -1, CHIN + z)), Vector((0, 1, 0)))[0]
        return hit - Vector((0, out, 0))

    def sticker(outline, color, out=0.004):
        head.loft([[on_face(x, z, d) for x, z in outline] for d in (out - 0.014, out)], color)

    for s in (1, -1):
        angles = [math.tau * (i + 0.5) / 8 for i in range(8)]
        sticker([(s * 0.070 + 0.022 * math.cos(a), 0.150 + 0.034 * math.sin(a)) for a in angles], "Eye")
        x = s * 0.070 + 0.008
        sticker([(x - 0.007, 0.158), (x + 0.007, 0.158), (x + 0.007, 0.172), (x - 0.007, 0.172)],
                "EyeShine", 0.007)
        sticker([(s * 0.042, 0.215), (s * 0.044, 0.230), (s * 0.075, 0.236), (s * 0.100, 0.222),
                 (s * 0.074, 0.222)], "Hair", 0.007)
        ear = [(-0.014, 0.183), (0.020, 0.193), (0.034, 0.165), (0.016, 0.125), (-0.012, 0.128)]
        head.loft([
            [Vector((s * 0.130, y, CHIN + z)) for y, z in ear],
            [Vector((s * 0.172, y * 0.8 + 0.014, CHIN + 0.16 + (z - 0.16) * 0.8)) for y, z in ear],
        ], "Skin")

    head.loft([[on_face(-0.018, 0.102, -0.006), on_face(0.018, 0.102, -0.006), on_face(0, 0.150, -0.006)],
               [on_face(0, 0.108, 0.024)]], "SkinDark")
    sticker([(-0.027, 0.066), (-0.012, 0.059), (0.012, 0.059), (0.027, 0.066), (0.013, 0.050),
             (-0.013, 0.050)], "Mouth", 0.003)
    head.loft([ring(1.12, 0.055, 0.055, 8), ring(CHIN + 0.06, 0.052, 0.052, 8)], "Skin")
    return head


def build_hair():
    hair = Part("Damar_Hair")
    angles = [math.tau * (i + 0.5) / 12 for i in range(12)]
    cap = []
    for t, out, rough in ((0, -0.012, 0), (0, 0.020, 0), (0.4, 0.034, 0.006), (0.75, 0.036, 0.006), (1, 0.032, 0.004)):
        cap.append([
            on_head(a, z0 + (0.34 - z0) * t, out) + Vector([random.uniform(-rough, rough) for _ in range(3)])
            for a, z0 in zip(angles, HAIRLINE)
        ])
    hair.loft(cap, "Hair")

    # Ikal: sudut (270 = depan), tinggi, radius
    for deg, z, r in ((208, 0.262, 0.040), (229, 0.285, 0.046), (251, 0.300, 0.050), (274, 0.296, 0.047),
                      (296, 0.300, 0.050), (317, 0.280, 0.045), (335, 0.255, 0.039),
                      (240, 0.330, 0.050), (285, 0.332, 0.052), (190, 0.300, 0.045), (350, 0.300, 0.045),
                      (55, 0.315, 0.050), (90, 0.325, 0.050), (125, 0.315, 0.050),
                      (14, 0.255, 0.046), (40, 0.215, 0.050), (68, 0.235, 0.052), (95, 0.215, 0.050),
                      (122, 0.235, 0.052), (146, 0.215, 0.050), (168, 0.255, 0.046),
                      (52, 0.130, 0.046), (78, 0.145, 0.050), (104, 0.140, 0.050), (130, 0.130, 0.046),
                      (60, 0.075, 0.042), (90, 0.060, 0.046), (120, 0.075, 0.042)):
        hair.blob(on_head(math.radians(deg), z, 0.022), r, "Hair", jitter=0.12)

    tie = CHIN + 0.390
    hair.loft([ring(tie + dz, r, r, 8, cy=0.045) for dz, r in ((-0.03, 0.050), (0, 0.062), (0.02, 0.048))], "Teal")
    hair.blob((0, 0.048, CHIN + 0.468), 0.082, "Hair", detail=2, jitter=0.07)

    bmesh.ops.recalc_face_normals(hair.bm, faces=hair.bm.faces)
    for f in hair.bm.faces:
        if f.normal.z > 0.6 and f.material_index == hair.slot("Hair"):
            f.material_index = hair.slot("HairLight")
    return hair


def build_poncho():
    poncho = Part("Damar_Poncho")
    outer = [poncho_ring(*row) for row in PONCHO]
    inner = [poncho_ring(z - dz, rx, ry, drape, 0.5, inset=0.014)
             for dz, (z, rx, ry, drape, _) in ((0, PONCHO[7]), (0.010, PONCHO[3]), (0.014, PONCHO[1]))]
    # Pita 5 = motif tumpal (deret segitiga)
    bands = ["Mustard"] * 4 + ["Maroon", ("Cream", "Maroon"), "Maroon", "Maroon", "MustardDark", "MustardDark"]
    poncho.loft(outer + inner, lambda band: bands[band])
    return poncho


def build_scarf(cloth):
    scarf = Part("Damar_Scarf")
    rings = []
    for z, r in ((1.165, 0.085), (1.176, 0.126), (1.206, 0.138), (1.236, 0.118), (1.240, 0.085), (1.220, 0.048)):
        rings.append([p + Vector((0, 0, 0.13 * p.y + random.uniform(-0.004, 0.004))) for p in ring(z, r, r, 10)])
    scarf.loft(rings, "Teal")
    scarf.blob((0.058, -0.122, 1.180), 0.036, "Teal")
    tail = []
    for x, z, w in ((0.060, 1.165, 0.020), (0.072, 1.085, 0.030), (0.080, 1.000, 0.034), (0.084, 0.900, 0.038)):
        left, right = (cloth.ray_cast(Vector((x + dx, -1, z)), Vector((0, 1, 0)))[0] for dx in (-w, w))
        tail.append([left - Vector((0, 0.016, 0)), right - Vector((0, 0.016, 0)),
                     right + Vector((0, 0.004, 0)), left + Vector((0, 0.004, 0))])
    scarf.loft(tail, "Teal")
    return scarf


def build_body():
    body = Part("Damar_Body")
    tunic = ((1.150, 0.100, 0.075), (1.100, 0.170, 0.110), (0.970, 0.165, 0.112), (0.860, 0.158, 0.108),
             (0.745, 0.150, 0.105), (0.660, 0.178, 0.130), (0.625, 0.190, 0.140), (0.600, 0.196, 0.145))
    body.loft([ring(*row) for row in tunic], lambda band: "Maroon" if band == 6 else "Cream")
    sash = ((0.712, 0.140, 0.100), (0.716, 0.172, 0.127), (0.772, 0.168, 0.122), (0.776, 0.140, 0.100))
    body.loft([ring(*row) for row in sash], "Teal")
    body.blob((0.085, -0.118, 0.742), 0.030, "Teal")
    for dx, length in ((0.012, 0.150), (-0.022, 0.115)):
        path = [(0.085, -0.122, 0.742), (0.085 + dx, -0.152, 0.742 - length / 2), (0.085 + dx * 2, -0.160, 0.742 - length)]
        body.loft(tube(path, (0.012, 0.022, 0.026), 4, up=(0, 1, 0), flat=0.4), "Teal")
    for s in (1, -1):
        legs = ((0.650, 0.085, 0.0, 0.080), (0.520, 0.095, -0.008, 0.080), (0.360, 0.100, 0.002, 0.079), (0.295, 0.100, 0.002, 0.058))
        body.loft([ring(z, r, r, 8, cx=s * cx, cy=cy) for z, cx, cy, r in legs], "Pants")
    return body


def build_boots():
    boots = Part("Damar_Boots")

    shoe = ((0.000, 0.062, -0.180, 0.074), (0.030, 0.065, -0.186, 0.078), (0.032, 0.057, -0.174, 0.069),
            (0.078, 0.058, -0.158, 0.068), (0.118, 0.055, -0.098, 0.066), (0.160, 0.053, -0.062, 0.064), (0.270, 0.062, -0.066, 0.068))
    cuff = ((0.232, 0.060, -0.062, 0.064), (0.238, 0.080, -0.084, 0.086), (0.303, 0.085, -0.089, 0.091), (0.310, 0.062, -0.066, 0.068))
    for s in (1, -1):
        boots.loft([foot_ring(s, 0.100, *row) for row in shoe], lambda band: "Sole" if band < 2 else "Boot")
        boots.loft([foot_ring(s, 0.100, *row) for row in cuff], "BootCuff")
    return boots


def build_arms():
    """Kembalikan juga pemetaan koordinat genggaman kanan, dipakai lentera."""
    arms = Part("Damar_Arms")
    elbow, wrist = Vector((-0.262, -0.045, 0.895)), Vector((-0.385, -0.265, 0.935))
    arms.loft(tube([(-0.165, 0, 1.070), (-0.235, -0.010, 0.950), elbow, (-0.300, -0.115, 0.900), wrist],
                   (0.048, 0.051, 0.052, 0.050, 0.043), 8, up=(1, 0, 0)), "Cream")
    reach = (wrist - elbow).normalized()
    arms.loft(tube([wrist - reach * 0.028, wrist + reach * 0.014], (0.050, 0.053), 8, up=(1, 0, 0)), "Maroon")

    forward = Vector((reach.x, reach.y, 0)).normalized()
    inward = UP.cross(forward)  # ke arah badan
    grip = wrist + forward * 0.062 + UP * 0.014

    def held(rings):
        return [[grip + inward * p[0] + forward * p[1] + UP * p[2] for p in r] for r in rings]

    palm = ((-0.070, 0.026, -0.030, 0.014), (-0.028, 0.037, -0.018, 0.030), (0.008, 0.037, -0.008, 0.031))
    arms.loft(held([[(-w, y, lo), (w, y, lo), (w, y, hi), (-w, y, hi)] for y, w, lo, hi in palm]), "Skin")
    for k in range(4):
        x = (k - 1.5) * 0.0205
        curl = [(x, 0.000, 0.019), (x, 0.031, 0.013), (x, 0.034, -0.013), (x, 0.010, -0.026)]
        arms.loft(held(tube(curl, (0.0120, 0.0125, 0.0120, 0.0100), 4, up=(1, 0, 0))), "Skin")
    thumb = [(0.036, -0.034, 0.000), (0.040, -0.006, -0.020), (0.018, 0.010, -0.034)]
    arms.loft(held(tube(thumb, (0.015, 0.015, 0.010), 5)), "Skin")

    elbow, wrist = Vector((0.275, 0.005, 0.860)), Vector((0.318, -0.045, 0.665))
    arms.loft(tube([(0.165, 0, 1.070), (0.245, 0.010, 0.930), elbow, wrist],
                   (0.048, 0.051, 0.051, 0.043), 8, up=(0, 1, 0)), "Cream")
    reach = (wrist - elbow).normalized()
    arms.loft(tube([wrist - reach * 0.028, wrist + reach * 0.014], (0.050, 0.053), 8, up=(0, 1, 0)), "Maroon")
    hand = ((-0.010, 0.027, 0.024), (0.050, 0.040, 0.028), (0.095, 0.038, 0.025), (0.145, 0.021, 0.015))
    arms.loft([[wrist + reach * d + Vector((thick * math.cos(a), wide * math.sin(a), 0))
                for a in (math.tau * (i + 0.5) / 6 for i in range(6))] for d, wide, thick in hand], "Skin")
    base = wrist + reach * 0.030
    arms.loft(tube([base + Vector((0, -0.020, 0)), base + Vector((-0.004, -0.052, -0.030)), base + Vector((-0.004, -0.058, -0.062))],
                   (0.015, 0.014, 0.008), 5, up=(1, 0, 0)), "Skin")
    return arms, held


def build_lantern(held):
    lantern = Part("Damar_Lantern")

    def hexes(*rows):
        return held([ring(z, r, r, 6) for z, r in rows])

    arc = [(0.056 * math.cos(a), 0, -0.124 + 0.124 * math.sin(a)) for a in (math.pi * i / 8 for i in range(9))]
    lantern.loft(held(tube(arc, [0.006] * 9, 5, up=(0, 1, 0))), "Brass")
    lantern.loft(hexes((-0.146, 0.084), (-0.134, 0.084), (-0.104, 0.042), (-0.082, 0.020)), "Iron")
    for i in range(6):
        a = math.tau * (i + 0.5) / 6
        x, y = 0.068 * math.cos(a), 0.068 * math.sin(a)
        lantern.loft(held(tube([(x, y, -0.150 + 0.008), (x, y, -0.300)], (0.0075, 0.0075), 4, up=(x, y, 0))), "Iron")
    lantern.loft(hexes((-0.292, 0.084), (-0.312, 0.084), (-0.316, 0.062), (-0.332, 0.062)), "Iron")
    lantern.loft(hexes((-0.296, 0.030), (-0.268, 0.024)), "Brass")
    lantern.loft(held([ring(-0.272, 0.014, 0.014, 6), ring(-0.240, 0.036, 0.036, 6), ring(-0.208, 0.024, 0.024, 6), [Vector((0, 0, -0.158))]]), "Flame")
    return lantern


def main():
    random.seed(7)
    scene, collection, root = new_scene("Damar")
    poncho = build_poncho()
    arms, held = build_arms()
    parts = [build_head(), build_hair(), poncho, build_scarf(poncho.bvh()), build_body(), build_boots(), arms,
             build_lantern(held)]
    objects = [part.finish(collection, root, PALETTE) for part in parts]
    build_stage(scene, PALETTE, (0.36, 0.31, 0.43), (
        ("Key", 130, (1.0, 0.93, 0.84), (1.8, -2.6, 2.9), (0, 0, 1.0), 1.6),
        ("Fill", 45, (0.72, 0.78, 1.0), (-2.8, -1.8, 1.6), (0, 0, 0.9), 2.5),
        ("Rim", 160, (0.85, 0.80, 1.0), (-1.2, 2.6, 2.6), (0, 0, 1.1), 1.2),
        ("LanternGlow", 7, (1.0, 0.62, 0.25), held([[(0, 0, -0.215)]])[0][0], None, None),
    ), (-1.25, -3.75, 1.25), (-0.03, 0, 0.87))
    for ob in (root, *objects):
        ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(HERE, "damar.glb"), export_format="GLB", use_selection=True)
    save_all(scene, objects, HERE, "damar")


main()
