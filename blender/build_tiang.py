"""Tiang: lampu jalan bengkok yang mencabut diri dari trotoar dan berjalan dengan kaki pipa.

Jalankan: blender -b --factory-startup -P build_tiang.py
Hasil: tiang.blend dan tiang_preview.png di folder ini, tiang.glb (mesh, rig, klip) di game/models
"""
import math
import os
import random
import sys

from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from lowpoly import UP, Part, build_stage, new_scene, panel, rect, rod, save_all, strap, surface, tube  # noqa: E402
from rigging import Poser, add_leg_ik, bind, build_rig, cycle, export_glb, leg_bones, smooth  # noqa: E402

PALETTE = {
    "Concrete": "8B8E95",
    "ConcreteDark": "63666E",
    "Steel": "4A5160",
    "SteelLight": "66708A",
    "Rust": "9A5630",
    "Cable": "1D1F27",
    "Copper": "D08A4C",
    "Glow": ("FFB53A", 1.4),
    "Glass": "DCE8E2",
    "Paper": "D5CEBC",
    "PaperPink": "B9717B",
    "Pedestal": "3F4660",
}
FRONT = Vector((0, -1, 0))
NECK = [Vector(p) for p in ((0, -0.130, 1.500), (0, 0.010, 1.880), (0, -0.090, 2.230), (0, -0.330, 2.400))]
TILT = math.radians(42)  # moncong mendongak supaya lampunya menghadap lawan
ALONG, DOWNWARD = Vector((0, -math.cos(TILT), math.sin(TILT))), Vector((0, -math.sin(TILT), -math.cos(TILT)))
HIP, HOCK, ANKLE = Vector((0.170, 0.030, 1.200)), Vector((0.215, 0.250, 0.670)), Vector((0.215, -0.010, 0.120))
TAIL = [Vector(p) for p in ((0, 0.300, 1.300), (0, 0.520, 1.230), (0, 0.720, 1.060), (0, 0.860, 0.840))]


def shell_point(d, side, down):
    """Titik di kepala lampu: d sepanjang moncong, side ke kiri, down ke arah kaca."""
    return NECK[3] + ALONG * d + Vector((side, 0, 0)) + DOWNWARD * down


def build_body():
    body = Part("Tiang_Badan")
    # Pondasi beton: balok bersudut potong yang pecah di kedua ujungnya
    def section(y, wide, high, z, cut):
        corners = [(wide - cut, -high), (wide, -high + cut), (wide, high - cut), (wide - cut, high)]
        corners += [(-x, h) for x, h in reversed(corners)]
        return [Vector((x + random.uniform(-0.010, 0.010), y + random.uniform(-0.022, 0.022), z + h + random.uniform(-0.010, 0.010))) for x, h in corners]
    body.loft([section(-0.315, 0.110, 0.120, 1.345, 0.045), section(-0.245, 0.195, 0.195, 1.325, 0.060), section(0.010, 0.215, 0.205, 1.300, 0.050),
               section(0.215, 0.200, 0.195, 1.285, 0.060), section(0.325, 0.105, 0.110, 1.275, 0.045)],
              lambda band: ("ConcreteDark", "Concrete") if band in (1, 2) else "Concrete")
    # Retakan dan kertas tempelan
    for facing in (Vector((1, 0, 0)), Vector((-1, 0, 0))):
        at, s = surface(body, facing), facing.x
        strap(body, at, [(s * 0.13, 1.44), (s * 0.06, 1.37), (s * 0.09, 1.31), (s * -0.02, 1.24)], 0.014, -0.006, 0.004, "Cable", cuts=2)
        strap(body, at, [(s * 0.06, 1.37), (s * -0.06, 1.39)], 0.011, -0.009, 0.009, "Cable", cuts=2)
        panel(body, at, rect(s * -0.10, 1.31, 0.085, 0.110, 0.12 * s), -0.004, 0.007, "Paper")
        panel(body, at, rect(s * 0.02, 1.155, 0.080, 0.060, -0.16 * s), -0.004, 0.007, "PaperPink")
    # Pelat dasar tiang dengan empat baut
    lean = (NECK[1] - NECK[0]).normalized()
    side, ahead = Vector((1, 0, 0)), Vector((1, 0, 0)).cross(lean)
    body.box(NECK[0] + lean * 0.018, (side, ahead, lean), (0.250, 0.250, 0.036), "Steel", 0.94)
    for u in (-1, 1):
        for v in (-1, 1):
            foot = NECK[0] + side * 0.092 * u + ahead * 0.092 * v + lean * 0.034
            rod(body, foot, foot + lean * 0.030, 0.018, 0.015, "Rust")
    # Besi beton mencuat dari pecahan bawah
    for x, y, dx, dy, length in ((0.07, -0.12, 0.3, -0.5, 0.20), (-0.09, 0.02, -0.5, 0.1, 0.18), (0.04, 0.16, 0.2, 0.5, 0.21), (-0.03, -0.20, -0.1, -0.8, 0.17)):
        start = Vector((x, y, 1.165))
        rod(body, start, start + Vector((dx, dy, -1)).normalized() * length, 0.012, 0.011, "Rust", 5)
    return body


def build_neck():
    neck = Part("Tiang_Leher")
    for (a, b), r0, r1 in zip(zip(NECK, NECK[1:]), (0.060, 0.051, 0.043), (0.052, 0.044, 0.038)):
        middle, along = (a + b) / 2, (b - a).normalized()
        rod(neck, a + along * 0.012, b, r0, r1, "SteelLight" if r0 == 0.051 else "Steel", 8)
        rod(neck, middle - along * 0.014, middle + along * 0.014, r0 + 0.007, r0 + 0.007, "Rust", 8)
    for p, r in zip(NECK[1:], (0.071, 0.062, 0.054)):  # sendi bulat menutup celah saat menekuk
        neck.blob(p, r, "Rust", 1, 0.03)
    # Kabel lepas yang melilit longgar dari kepala ke badan
    for s, sag in ((1, 0.115), (-1, 0.150)):
        a, b = NECK[3] + Vector((s * 0.040, 0.020, 0.010)), Vector((s * 0.105, 0.060, 1.500))
        path = [a.lerp(b, t) + Vector((s * sag * math.sin(math.pi * t), 0.140 * math.sin(math.pi * t), 0)) for t in (0, 0.2, 0.4, 0.6, 0.8, 1)]
        neck.loft(tube(path, (0.013,) * 6, 5, up=(0, 1, 0.2)), "Cable")
    return neck


def build_head():
    head = Part("Tiang_Kepala")

    def section(d, wide, high, drop=0.0):
        return [shell_point(d, wide * math.cos(a), drop + high * math.sin(a)) for a in (math.tau * (i + 0.5) / 10 for i in range(10))]

    head.loft([section(-0.060, 0.050, 0.042), section(0.030, 0.095, 0.066), section(0.190, 0.158, 0.088, -0.004), section(0.360, 0.150, 0.078, -0.004),
               section(0.480, 0.092, 0.050, 0.004), section(0.520, 0.045, 0.026, 0.010)], lambda band: "SteelLight" if band in (1, 2) else "Steel")
    # Bingkai dan kaca menyala di sisi bawah
    lens = [(0.075, 0.050), (0.150, 0.112), (0.330, 0.116), (0.430, 0.070)]
    outline = lens + [(d, -w) for d, w in reversed(lens)]
    head.loft([[shell_point(0.25 + (d - 0.25) * k, w * k, h) for d, w in outline] for k, h in ((1.10, 0.030), (1.16, 0.092), (1.04, 0.104))], "Steel")
    head.loft([[shell_point(0.25 + (d - 0.25) * k, w * k, h) for d, w in outline] for k, h in ((0.98, 0.080), (0.92, 0.124), (0.60, 0.142))], "Glow")
    return head


def build_jaw():
    """Penutup kaca yang lepas engselnya; pecahan kacanya jadi gigi."""
    jaw = Part("Tiang_Rahang")
    rim = [(0.030, 0.062), (0.130, 0.140), (0.345, 0.146), (0.470, 0.088)]
    outline = rim + [(d, -w) for d, w in reversed(rim)]
    points = [shell_point(d, w, 0.128) for d, w in outline]
    for i, a in enumerate(points):  # bingkai dari batang pipih
        b = points[(i + 1) % len(points)]
        rod(jaw, a, b, 0.0145, 0.0145, "Rust", 5)
    for d, w, length in ((0.135, 0.118, 0.070), (0.210, 0.128, 0.050), (0.290, 0.128, 0.078), (0.375, 0.112, 0.056), (0.462, 0.050, 0.070),
                         (0.462, -0.040, 0.052), (0.385, -0.106, 0.076), (0.300, -0.128, 0.052), (0.225, -0.128, 0.074), (0.145, -0.120, 0.050)):
        base = shell_point(d, w, 0.126)
        tip = shell_point(0.25 + (d - 0.25) * 0.62, w * 0.62, 0.126 + length)
        jaw.loft(tube([base, tip], (0.020, 0), 4, up=ALONG if abs(w) > 0.06 else Vector((1, 0, 0)), flat=0.45), "Glass")
    return jaw


def build_legs():
    legs = Part("Tiang_Kaki")
    for s in (1, -1):
        hip, hock, ankle = (Vector((s * p.x, p.y, p.z)) for p in (HIP, HOCK, ANKLE))
        legs.blob(hip, 0.108, "ConcreteDark", 1, 0.10)
        rod(legs, hip, hock, 0.056, 0.040, "Steel", 8)
        middle, along = hip.lerp(hock, 0.52), (hock - hip).normalized()
        rod(legs, middle - along * 0.020, middle + along * 0.020, 0.060, 0.060, "Rust", 8)
        legs.blob(hock, 0.062, "Rust", 1, 0.04)
        rod(legs, hock, ankle, 0.037, 0.031, "SteelLight", 8)
        legs.blob(ankle, 0.074, "Concrete", 1, 0.12)
        for x, y in ((0.075, -0.215), (-0.075, -0.215), (0.000, 0.165)):  # cakar besi beton
            knuckle = ankle + Vector((s * x * 0.55, y * 0.55, -0.030))
            tip = Vector((ankle.x + s * x, ankle.y + y, 0.004))
            legs.loft(tube([ankle + Vector((0, 0, -0.020)), knuckle, tip], (0.026, 0.024, 0), 5), "Rust")
    return legs


def build_tail():
    tail = Part("Tiang_Ekor")
    for x, z, reach in ((0.000, 0.000, 1.00), (0.055, 0.045, 0.86), (-0.055, 0.030, 0.92)):
        path = [TAIL[0].lerp(p, reach) + Vector((x * (1 + 1.6 * k), 0, z)) for k, p in enumerate(TAIL)]
        smoothed = [path[0], path[0].lerp(path[1], 0.5), path[1], path[1].lerp(path[2], 0.5), path[2], path[2].lerp(path[3], 0.5), path[3]]
        tail.loft(tube(smoothed, (0.021, 0.020, 0.019, 0.018, 0.017, 0.016, 0.015), 5), "Cable")
        end = (path[3] - path[2]).normalized()
        for k in range(3):  # serabut tembaga
            a = math.tau * k / 3 + x * 20
            spread = (end + Vector((math.cos(a), 0, math.sin(a))) * 0.55).normalized()
            tail.loft(tube([path[3] - end * 0.004, path[3] + spread * 0.075], (0.0075, 0), 3, up=(1, 0, 0.3)), "Copper")
    return tail


BONES = [
    ("Body", "Root", (0, 0.020, 1.180), (0, 0.020, 1.400), FRONT),
    ("Neck1", "Body", NECK[0], NECK[1], FRONT),
    ("Neck2", "Neck1", NECK[1], NECK[2], FRONT),
    ("Neck3", "Neck2", NECK[2], NECK[3], FRONT),
    ("Head", "Neck3", NECK[3], NECK[3] + ALONG * 0.300, -DOWNWARD),
    ("Jaw", "Head", shell_point(0.020, 0, 0.115), shell_point(0.300, 0, 0.128), -DOWNWARD),
    ("Tail1", "Body", TAIL[0], TAIL[1], UP),
    ("Tail2", "Tail1", TAIL[1], TAIL[2], UP),
    ("Tail3", "Tail2", TAIL[2], TAIL[3], UP),
    *leg_bones("Body", HIP, HOCK, ANKLE, (0.215, -0.200, 0.020), (0.215, 1.150, 0.670)),
]


def neck_weights(co, middle, size):
    if size.z > 0.6:  # kabel longgar: ujung atas ikut leher, ujung bawah ikut badan
        t = smooth(1.52, 2.36, co.z)
        return {"Body": max(0, 1 - 2 * t), "Neck2": 1 - abs(2 * t - 1), "Neck3": max(0, 2 * t - 1)}
    nearest = min(range(3), key=lambda k: (middle - (NECK[k] + NECK[k + 1]) / 2).length)
    joint = [k for k, p in enumerate(NECK) if (middle - p).length < 0.03]
    return {f"Neck{joint[0] if joint else nearest + 1}": 1}


def leg_weights(co, middle, size):
    s = ".L" if middle.x > 0 else ".R"
    if middle.z < 0.17:
        return {"Foot" + s: 1}
    return {("UpperLeg" if middle.z > 0.60 else "LowerLeg") + s: 1}


def tail_weights(co, middle, size):
    a, b = smooth(0.42, 0.62, co.y), smooth(0.62, 0.82, co.y)
    return {"Tail1": 1 - a, "Tail2": a * (1 - b), "Tail3": a * b}


WEIGHTS = {"Tiang_Badan": lambda *_: {"Body": 1}, "Tiang_Leher": neck_weights, "Tiang_Kepala": lambda *_: {"Head": 1},
           "Tiang_Rahang": lambda *_: {"Jaw": 1}, "Tiang_Kaki": leg_weights, "Tiang_Ekor": tail_weights}


def stand(**changes):
    base = {
        "Body@": (0, 0, -0.030), "Body": (0, 0, 0), "Neck1": (4, 0, 0), "Neck2": (4, 0, 0), "Neck3": (0, 0, 0), "Head": (4, 0, 0), "Jaw": (-10, 0, 0),
        "Tail1": (0, 0, 0), "Tail2": (0, 0, 0), "Tail3": (0, 0, 0),
        "foot.L": ((0.020, -0.100, 0), (0, 0, 8)), "foot.R": ((-0.020, 0.110, 0), (0, 0, -10)), "glow": (1, 0, 0),
    }
    return {**base, **{key.replace("_at", "@").replace("_L", ".L").replace("_R", ".R"): value for key, value in changes.items()}}


def prowl(t):
    """Siaga: badan naik turun pelan, kepala menyorot kiri kanan, cahaya kadang tersendat."""
    a, b = math.sin(math.tau * t), math.cos(math.tau * t)
    late = math.sin(math.tau * t - 0.9)
    stutter = {0.35: 0.35, 0.40: 1.2, 0.45: 0.2}.get(round(t, 2), 1 + 0.10 * a)
    return stand(Body_at=(0.018 * b, 0, -0.045 + 0.018 * a), Body=(1.5 * a, 2 * b, 2 * b), Neck1=(3 + 3 * a, 2 * late, 2 * b), Neck2=(5 - 4 * late, 0, 3 * b),
                 Neck3=(-3 + 3 * a, 0, 4 * b), Head=(5 - 4 * a, 4 * late, 5 * b), Jaw=(-9 - 5 * late, 0, 0), Tail1=(5 * a, 0, 8 * late),
                 Tail2=(6 * late, 0, 12 * late), Tail3=(8 * late, 0, 14 * b), glow=(stutter, 0, 0))


def walk(t):
    """Jalan seperti burung: kaki menapak bergantian, leher mengangguk tiap langkah."""
    def step(u, s):
        u %= 1
        if u < 0.55:  # menapak, tubuh lewat di atasnya
            return ((s * 0.012, -0.40 + 0.76 * u / 0.55, 0), (0, 0, s * 5))
        k = (u - 0.55) / 0.45
        return ((s * 0.012, 0.36 - 0.76 * smooth(0, 1, k), 0.24 * math.sin(math.pi * k)), (38 * math.sin(math.pi * k) * (1 - k), 0, s * 5))
    side, up = math.sin(math.tau * t), math.cos(2 * math.tau * t)
    nod = math.sin(2 * math.tau * t - 0.7)
    return stand(Body_at=(0.040 * side, 0, -0.085 - 0.022 * up), Body=(6, 3 * side, 4 * side), Neck1=(9 + 9 * nod, -2 * side, -3 * side), Neck2=(4 - 11 * nod, 0, -2 * side),
                 Neck3=(-4 + 5 * nod, 0, 0), Head=(6 - 5 * nod, -3 * side, 2 * side), Jaw=(-12 - 7 * nod, 0, 0), Tail1=(5 * nod, 0, 9 * side), Tail2=(5 * nod, 0, 12 * side),
                 Tail3=(6 * nod, 0, 13 * side), foot_L=step(t, 1), foot_R=step(t + 0.5, -1), glow=(1 + 0.12 * nod, 0, 0))


def ready(t):
    """Ancang-ancang: kepala ditarik tinggi, rahang terbuka, lampunya memanas."""
    shake, slow = math.sin(math.tau * 6 * t), math.sin(math.tau * t)
    return stand(Body_at=(0.004 * shake, 0.100, -0.090 + 0.010 * slow), Body=(-11, 0, 0), Neck1=(-20 + slow, shake, 0), Neck2=(-24, 0, shake), Neck3=(-22, 0, 0),
                 Head=(43 + 2 * slow, 0, 1.5 * shake), Jaw=(-34 - 6 * slow, 0, 0), Tail1=(-14, 0, 6 * slow), Tail2=(-12, 0, 8 * slow), Tail3=(-9, 0, 9 * slow),
                 glow=(3.0 + 0.8 * slow + 0.5 * shake, 0, 0))


def attack():
    rest = prowl(0)
    rear = stand(Body_at=(0, 0.110, -0.090), Body=(-12, 0, 0), Neck1=(-22, 0, 0), Neck2=(-26, 0, 0), Neck3=(-24, 0, 0), Head=(46, 0, 0), Jaw=(-34, 0, 0),
                 Tail1=(-16, 0, 0), Tail2=(-14, 0, 0), Tail3=(-10, 0, 0), foot_L=((0.020, -0.080, 0.030), (-10, 0, 8)), glow=(3.0, 0, 0))
    peak = {**rear, "Body@": (0, 0.130, -0.105), "Neck3": (-28, 0, 0), "Jaw": (-46, 0, 0), "glow": (4.5, 0, 0)}
    strike = stand(Body_at=(0, -0.260, -0.250), Body=(28, 0, 0), Neck1=(50, 0, 0), Neck2=(24, 0, 0), Neck3=(-4, 0, 0), Head=(8, 0, 0), Jaw=(-6, 0, 0),
                   Tail1=(26, 0, 0), Tail2=(22, 0, 0), Tail3=(18, 0, 0), foot_L=((0.030, -0.420, 0), (0, 0, 6)), glow=(8.0, 0, 0))
    grind = {**strike, "Body@": (0, -0.270, -0.265), "Neck1": (53, 0, 0), "Head": (13, 0, 0), "Jaw": (-14, 0, 0), "Tail1": (6, 0, 0), "Tail2": (-4, 0, 0),
             "Tail3": (-8, 0, 0), "glow": (2.0, 0, 0)}
    lift = stand(Body_at=(0, -0.080, -0.080), Body=(6, 0, 0), Neck1=(14, 0, 6), Neck2=(10, 0, 8), Neck3=(4, 0, 6), Head=(-6, 0, 4),
                 foot_L=((0.022, -0.250, 0.050), (10, 0, 8)), glow=(0.7, 0, 0))
    return {0: rest, 10: rear, 15: peak, 19: strike, 24: grind, 34: lift, 44: rest}


def hit():
    rest = prowl(0)
    jolt = stand(Body_at=(0.030, 0.130, -0.080), Body=(-10, 8, -8), Neck1=(-16, 10, 6), Neck2=(-20, 8, 12), Neck3=(-12, 0, 14), Head=(24, -14, 18), Jaw=(-36, 0, 0),
                 Tail1=(-14, 0, -16), Tail2=(-12, 0, -20), Tail3=(-10, 0, -20), glow=(0.1, 0, 0))
    sway = stand(Body_at=(0, 0.060, -0.070), Body=(4, -4, 2), Neck1=(10, -5, -4), Neck2=(12, -4, -8), Neck3=(8, 0, -8), Head=(-8, 6, -8), Jaw=(-20, 0, 0),
                 Tail1=(8, 0, 10), Tail2=(6, 0, 12), Tail3=(4, 0, 12), glow=(1.5, 0, 0))
    return {0: rest, 3: jolt, 8: jolt, 15: sway, 24: rest}


def down():
    rest = prowl(0)
    stagger = stand(Body_at=(0.030, 0.100, -0.120), Body=(-8, 10, 0), Neck1=(-10, 12, 10), Neck2=(-14, 10, 10), Neck3=(-8, 0, 0), Head=(20, 0, 0), Jaw=(-30, 0, 0), glow=(1.8, 0, 0))
    # Kaki terlipat, badan jatuh ke tanah, leher terkulai ke depan
    drop = stand(Body_at=(0, 0.020, -0.700), Body=(6, 6, 0), Neck1=(30, 0, 0), Neck2=(24, 6, 0), Neck3=(10, 0, 0), Head=(10, 0, 0), Jaw=(-24, 0, 0),
                 Tail1=(12, 0, 6), Tail2=(8, 0, 10), Tail3=(6, 0, 10), foot_L=((0.110, -0.170, 0), (0, 0, 24)), foot_R=((-0.110, 0.030, 0), (0, 0, -24)), glow=(0.9, 0, 0))
    flat = {**drop, "Body@": (0, 0.020, -0.885), "Body": (4, 8, 0), "Neck1": (66, 0, -6), "Neck2": (44, 8, -10), "Neck3": (-4, 6, 0), "Head": (-44, 10, 8),
            "Jaw": (-4, 0, 0), "Tail1": (14, 0, 10), "Tail2": (12, 0, 16), "Tail3": (16, 0, 14), "glow": (0.4, 0, 0)}
    dim = {**flat, "glow": (0.02, 0, 0)}
    return {0: rest, 7: stagger, 17: drop, 23: flat, 29: {**flat, "glow": (0.7, 0, 0)}, 34: dim, 48: dim}


CLIPS = {"Idle": (lambda: cycle(60, 3, prowl), True), "Walk": (lambda: cycle(30, 2, walk), True), "Ready": (lambda: cycle(48, 2, ready), True), "Attack": (attack, False), "Hit": (hit, False), "Down": (down, False)}


def main():
    random.seed(9)
    scene, collection, root = new_scene("Tiang")
    parts = (build_body(), build_neck(), build_head(), build_jaw(), build_legs(), build_tail())
    objects = [part.finish(collection, root, PALETTE) for part in parts]
    rig = build_rig("Tiang_Rig", BONES, collection, root)
    add_leg_ik(rig)
    for ob in objects:
        bind(ob, rig, WEIGHTS[ob.name])
    poser = Poser(rig)
    actions = {name: poser.clip(name, make(), loop) for name, (make, loop) in CLIPS.items()}
    poser.rest_on(actions["Idle"])
    export_glb("tiang", (rig, *objects))
    rig["sheet_scale"] = 1.35
    build_stage(scene, PALETTE, (0.13, 0.15, 0.24), (
        ("Key", 130, (0.86, 0.92, 1.0), (2.2, -3.2, 3.2), (0, 0, 1.3), 1.6),
        ("Fill", 44, (0.55, 0.60, 1.0), (-3.0, -2.2, 1.6), (0, 0, 1.2), 2.8),
        ("Rim", 150, (1.0, 0.80, 0.52), (-1.6, 2.8, 2.6), (0, 0, 1.3), 1.4),
        ("Lampu", 16, (1.0, 0.72, 0.30), (0, -0.95, 2.35), None, 0),
    ), (-1.75, -4.95, 1.75), (0, 0.02, 1.24), 1.1)
    save_all(scene, objects, HERE, "tiang")


if __name__ == "__main__":
    main()
