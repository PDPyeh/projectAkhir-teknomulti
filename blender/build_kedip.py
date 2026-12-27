"""Kedip: ngengat yang lahir dari bohlam lampu jalan yang retak. Monster kecil yang terbang.

Jalankan: blender -b --factory-startup -P build_kedip.py
Hasil: kedip.blend dan kedip_preview.png di folder ini, kedip.glb (mesh, rig, klip) di game/models
"""
import math
import os
import random
import sys

from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from lowpoly import UP, Part, build_stage, new_scene, panel, ring, save_all, strap, surface, tube  # noqa: E402
from rigging import Poser, bind, blend, build_rig, cycle, export_glb, pair, smooth  # noqa: E402

PALETTE = {
    "Wing": "77669A",
    "WingEdge": "3E3556",
    "WingVein": "9A8ABB",
    "Fluff": "D3CBDF",
    "FluffDark": "9387AC",
    "Chitin": "2B2735",
    "Metal": "A3A9B0",
    "GlassTop": "5E7F78",
    "Glow": ("74F0BF", 1.1),
    "Pedestal": "3F4660",
}
HOVER = 1.12  # tinggi dada saat melayang
FOLD = 0.335   # jarak engsel ujung sayap dari pangkalnya
FRONT = Vector((0, -1, 0))
UPPER = [(0.000, -0.045), (0.160, -0.085), (0.300, -0.075), (0.420, -0.035), (0.505, 0.020), (0.480, 0.060), (0.590, 0.095),
         (0.665, 0.190), (0.628, 0.218), (0.700, 0.305), (0.645, 0.372), (0.480, 0.352), (0.300, 0.255), (0.140, 0.135), (0.000, 0.045)]
UPPER_IN = [(0.050, -0.022), (0.180, -0.050), (0.340, -0.036), (0.435, 0.030), (0.525, 0.125), (0.585, 0.240), (0.560, 0.305),
            (0.450, 0.285), (0.280, 0.192), (0.130, 0.090), (0.050, 0.025)]
LOWER = [(0.000, -0.030), (0.120, -0.050), (0.260, -0.110), (0.365, -0.200), (0.395, -0.290), (0.340, -0.325), (0.358, -0.405),
         (0.270, -0.460), (0.226, -0.405), (0.190, -0.540), (0.138, -0.400), (0.080, -0.250), (0.000, -0.100)]
LOWER_IN = [(0.040, -0.050), (0.130, -0.085), (0.245, -0.148), (0.320, -0.225), (0.330, -0.292), (0.265, -0.368),
            (0.195, -0.335), (0.130, -0.268), (0.068, -0.165)]


def wing_at(s, back):
    """(u, v, tebal) -> titik di sayap sisi s; ujungnya sedikit tertarik ke belakang."""
    return lambda u, v, out: Vector((s * (0.045 + u), back + 0.16 * u + out, HOVER + v))


def split(outline, outer, gap=0.0):
    """Belah garis luar sayap di engsel FOLD; tiap belahan kaku supaya polanya tidak robek saat menekuk."""
    side = 1 if outer else -1
    fold = FOLD + side * gap
    kept = []
    for (u0, v0), (u1, v1) in zip(outline, outline[1:] + outline[:1]):
        a, b = side * (u0 - fold), side * (u1 - fold)
        if a >= 0:
            kept.append((u0, v0))
        if a * b < 0:
            kept.append((fold, v0 + (v1 - v0) * a / (a - b)))
    return kept


def circle(u, v, r, n=8):
    return [(u + r * math.cos(a), v + r * math.sin(a)) for a in (math.tau * (i + 0.5) / n for i in range(n))]


def build_wings():
    wings = Part("Kedip_Sayap")
    for s in (1, -1):
        upper, lower = wing_at(s, 0.030), wing_at(s, 0.056)
        for at, outer, inner in ((upper, split(UPPER, False), split(UPPER_IN, False, 0.004)), (upper, split(UPPER, True), split(UPPER_IN, True, 0.004)),
                                 (lower, LOWER, LOWER_IN)):
            panel(wings, at, outer, -0.0045, 0.0045, "WingEdge")
            panel(wings, at, inner, -0.0075, 0.0075, "Wing")
        for at, line in ((upper, [(0.06, 0.00), (0.20, 0.040), (0.325, 0.070)]), (upper, [(0.10, 0.045), (0.325, 0.172)]),
                         (upper, [(0.348, 0.185), (0.470, 0.260)]), (lower, [(0.06, -0.07), (0.13, -0.15), (0.18, -0.21)])):
            strap(wings, at, line, 0.011, -0.0105, 0.0105, "WingVein")
        for at, u, v, r in ((upper, 0.436, 0.160, 0.078), (lower, 0.245, -0.262, 0.050)):
            panel(wings, at, circle(u, v, r), -0.0130, 0.0130, "Glow")
            panel(wings, at, circle(u, v, r * 0.58), -0.0160, 0.0160, "Chitin")
            panel(wings, at, circle(u + r * 0.10, v + r * 0.12, r * 0.22, 5), -0.0190, 0.0190, "Glow")
    return wings


def build_torso():
    torso = Part("Kedip_Badan")
    # Dada, kepala, mata majemuk
    torso.loft([ring(HOVER - 0.105, 0.052, 0.050, 8), ring(HOVER - 0.030, 0.082, 0.076, 8), ring(HOVER + 0.050, 0.070, 0.066, 8),
                ring(HOVER + 0.090, 0.040, 0.040, 8)], "Chitin")
    torso.loft([ring(HOVER + 0.085, 0.045, 0.045, 8, cy=-0.020), ring(HOVER + 0.125, 0.074, 0.066, 8, cy=-0.034),
                ring(HOVER + 0.180, 0.068, 0.060, 8, cy=-0.034), ring(HOVER + 0.215, 0.034, 0.032, 8, cy=-0.026)], "Chitin")
    for s in (1, -1):
        base, out = Vector((s * 0.044, -0.070, HOVER + 0.150)), Vector((s * 0.62, -0.78, 0.05)).normalized()
        torso.loft(tube([base, base + out * 0.026, base + out * 0.040], (0.044, 0.040, 0.020), 6), "Glow")
        # Antena berbulu: pelepah bergerigi
        along, wide = Vector((s * 0.50, -0.42, 0.76)).normalized(), Vector((s * 0.80, 0.10, -0.47)).normalized()
        thick = along.cross(wide).normalized()
        root = Vector((s * 0.026, -0.040, HOVER + 0.205))
        leaf = [(0.0, -0.007), (0.05, -0.010)]
        for k in range(5):
            leaf += [(0.075 + 0.040 * k, -0.046 + 0.006 * k), (0.092 + 0.040 * k, -0.012)]
        leaf += [(0.300, 0.0)] + [(u, -v) for u, v in reversed(leaf)]
        panel(torso, lambda u, v, w, r=root, a=along, b=wide, c=thick: r + a * u + b * v + c * w, leaf, -0.004, 0.004, "FluffDark")
        # Kaki dari kabel yang menjuntai, ujungnya colokan
        for y, reach in ((-0.045, 1.0), (0.010, 0.8)):
            cable = [Vector((s * 0.050, y, HOVER - 0.060)), Vector((s * 0.105 * reach, y - 0.050, HOVER - 0.110)),
                     Vector((s * 0.135 * reach, y - 0.055, HOVER - 0.200)), Vector((s * 0.120 * reach, y - 0.040, HOVER - 0.270))]
            torso.loft(tube(cable, (0.010, 0.009, 0.008, 0.008), 4, up=(0, 1, 0)), "Chitin")
            torso.loft(tube([cable[-1], cable[-1] - UP * 0.028], (0.015, 0.013), 4, up=(0, 1, 0)), "Metal")
    # Kerah bulu dua lapis
    for count, z, r, tip_r, drop, color, turn in ((9, 0.070, 0.050, 0.150, 0.055, "Fluff", 0), (9, 0.035, 0.058, 0.158, 0.110, "FluffDark", 0.5)):
        for i in range(count):
            a = math.tau * (i + turn) / count
            out = Vector((math.cos(a), math.sin(a), 0))
            wobble = random.uniform(0.92, 1.08)
            path = [out * r + UP * (HOVER + z), out * (tip_r * 0.72) + UP * (HOVER + z - drop * 0.25), out * tip_r * wobble + UP * (HOVER + z - drop)]
            torso.loft(tube(path, (0.030, 0.034, 0), 4, flat=0.6), color)
    return torso


def build_bulb():
    bulb = Part("Kedip_Bohlam")
    top = HOVER - 0.085
    thread = [(0.000, 0.040), (0.008, 0.056), (0.024, 0.060), (0.032, 0.052), (0.044, 0.060), (0.058, 0.060), (0.066, 0.052), (0.078, 0.060),
              (0.094, 0.058), (0.102, 0.048)]
    bulb.loft([ring(top - d, r, r, 10) for d, r in thread], "Metal")
    glass = [(0.096, 0.050), (0.140, 0.072), (0.205, 0.128), (0.285, 0.158), (0.355, 0.146), (0.415, 0.096), (0.440, 0.040)]
    bulb.loft([ring(top - d, r, r, 10) for d, r in glass], lambda band: "GlassTop" if band == 0 else "Glow")
    # Retakan gelap di kaca, depan dan belakang
    for facing, flip in ((FRONT, 1), (-FRONT, -1)):
        at = surface(bulb, facing)
        for k, line in enumerate(([(0.075, 0.820), (0.030, 0.775), (0.052, 0.735), (0.000, 0.690)], [(0.030, 0.775), (-0.030, 0.800), (-0.062, 0.770)],
                                  [(0.052, 0.735), (0.092, 0.715)])):
            strap(bulb, at, [(flip * u, z) for u, z in line], 0.0095, -0.004 - 0.0025 * k, 0.0040 + 0.0035 * k, "Chitin", cuts=3)
    return bulb


BONES = [
    ("Body", "Root", (0, 0, HOVER), (0, 0, HOVER + 0.10), FRONT),
    ("Head", "Body", (0, -0.020, HOVER + 0.090), (0, -0.030, HOVER + 0.210), FRONT),
    ("Antenna.L", "Head", (0.026, -0.040, HOVER + 0.205), (0.120, -0.120, HOVER + 0.350), FRONT),
    ("Bulb", "Body", (0, 0, HOVER - 0.080), (0, 0, HOVER - 0.300), FRONT),
    ("Legs", "Body", (0, -0.020, HOVER - 0.050), (0, -0.060, HOVER - 0.200), FRONT),
    ("Wing.L", "Body", (0.045, 0.030, HOVER), (0.385, 0.084, HOVER + 0.120), FRONT),
    ("WingTip.L", "Wing.L", (0.385, 0.084, HOVER + 0.120), (0.690, 0.130, HOVER + 0.260), FRONT),
    ("LowerWing.L", "Body", (0.045, 0.056, HOVER - 0.050), (0.280, 0.094, HOVER - 0.300), FRONT),
]


def wing_weights(co, middle, size):
    s = ".L" if middle.x > 0 else ".R"
    if middle.z < HOVER - 0.08:
        return {"LowerWing" + s: 1}
    return {("WingTip" if abs(middle.x) > 0.045 + FOLD else "Wing") + s: 1}


def torso_weights(co, middle, size):
    s = ".L" if middle.x > 0 else ".R"
    if middle.z > HOVER + 0.24:
        return blend("Head", "Antenna" + s, smooth(HOVER + 0.200, HOVER + 0.225, co.z))
    if middle.z > HOVER + 0.125:
        return {"Head": 1}
    if middle.z < HOVER - 0.12:
        return blend("Body", "Legs", smooth(HOVER - 0.05, HOVER - 0.12, co.z))
    return {"Body": 1}


WEIGHTS = {"Kedip_Sayap": wing_weights, "Kedip_Badan": torso_weights, "Kedip_Bohlam": lambda co, middle, size: {"Bulb": 1}}


def wings(forward, tip=0.0, lift=0.0):
    """forward > 0 = sayap mengatup ke depan; tip = lengkung ujung; lift = sayap naik."""
    return {**pair("Wing", (0, -lift, -forward)), **pair("WingTip", (0, -lift * 0.5, -tip)), **pair("LowerWing", (0, -lift * 0.4, -forward * 0.8))}


def flutter(t, beats, **changes):
    beat, late = math.cos(math.tau * beats * t), math.cos(math.tau * beats * t - 1.1)
    bob, sway = math.sin(math.tau * t), math.cos(math.tau * t)
    # Cahayanya berkedip seperti lampu rusak
    blink = {0.50: 0.25, 0.55: 1.35, 0.60: 0.15, 0.65: 0.85}.get(round(t, 2), 1.0 + 0.12 * bob)
    base = {
        "Body@": (0.030 * sway, 0, 0.040 * bob - 0.014 * beat), "Body": (8 + 3 * bob, 4 * sway, 0), "Head": (-4 - 3 * bob, 0, 5 * sway),
        "Bulb": (-10 - 5 * sway, -7 * sway, 0), "Legs": (8 + 7 * sway, 0, 0), **pair("Antenna", (6 * late, 4 * bob, 0)),
        **wings(30 * beat + 4, 16 * late, 7), "glow": (blink, 0, 0),
    }
    return {**base, **{key.replace("_at", "@"): value for key, value in changes.items()}}


def ready(t):
    """Ancang-ancang: menegak, sayap bergetar, dan lampunya berkedip cepat. Isyarat untuk bertahan."""
    shake = math.sin(math.tau * 5 * t)
    return {**flutter(t, 10), "Body@": (0.012 * shake, 0.140, 0.130 + 0.020 * math.sin(math.tau * t)), "Body": (-17 + 2 * shake, 0, 0), "Head": (12, 0, 0),
            "Bulb": (20 + 4 * shake, 0, 0), "Legs": (-12, 0, 0), **pair("Antenna", (-12 + 4 * shake, 0, 0)),
            **wings(-26 + 13 * math.cos(math.tau * 10 * t), -12, 20), "glow": (3.4 if round(t * 40) % 4 < 2 else 0.2, 0, 0)}


def attack():
    rest = flutter(0, 4)
    rear = {"Body@": (0, 0.200, 0.190), "Body": (-24, 0, 0), "Head": (16, 0, 0), "Bulb": (30, 0, 0), "Legs": (-14, 0, 0),
            **pair("Antenna", (-14, 0, 0)), **wings(-46, -18, 24), "glow": (3.2, 0, 0)}
    dive = {"Body@": (0, -0.620, -0.200), "Body": (46, 0, 0), "Head": (-26, 0, 0), "Bulb": (-58, 0, 0), "Legs": (20, 0, 0),
            **pair("Antenna", (30, 0, 0)), **wings(-60, -30, 8), "glow": (4.5, 0, 0)}
    crash = {**dive, "Body@": (0, -0.900, -0.240), "Body": (14, 0, 0), "Bulb": (-96, 0, 0), **wings(62, 30, 0), "glow": (9, 0, 0)}
    bounce = {**crash, "Body@": (0, -0.700, 0.020), "Body": (-18, 0, 0), "Head": (6, 0, 0), "Bulb": (16, 0, 0), **wings(-34, -20, 18), "glow": (1.8, 0, 0)}
    drift = {**flutter(0.125, 4), "Body@": (0, -0.300, 0.100), **wings(38, 18, 8), "glow": (0.5, 0, 0)}
    late = {**flutter(0.125, 4), "Body@": (0, -0.080, 0.050), **wings(-26, -14, 7)}
    return {0: rest, 8: rear, 12: rear, 16: dive, 18: crash, 22: bounce, 27: drift, 32: late, 37: rest}


def hit():
    rest = flutter(0, 4)
    knock = {"Body@": (0.050, 0.260, -0.060), "Body": (-30, 16, 14), "Head": (22, 0, -14), "Bulb": (44, 10, 0), "Legs": (-26, 0, 0),
             **pair("Antenna", (-26, 0, 0)), **wings(58, 34, -10), "glow": (0.1, 0, 0)}
    reel = {**knock, "Body@": (0.030, 0.200, -0.100), "Body": (10, -10, -6), "Bulb": (-20, -8, 0), **wings(-30, -20, 14), "glow": (1.6, 0, 0)}
    return {0: rest, 3: knock, 7: knock, 12: reel, 16: {**flutter(0.125, 4), "Body@": (0, 0.070, -0.020), **wings(26, 14, 7), "glow": (0.3, 0, 0)}, 21: rest}


def down():
    rest = flutter(0, 4)
    spin = {"Body@": (0.040, 0.150, 0.060), "Body": (-20, 14, 20), "Head": (14, 0, 0), "Bulb": (30, 0, 0), "Legs": (-10, 0, 0),
            **pair("Antenna", (-20, 0, 0)), **wings(48, 26, -6), "glow": (2.4, 0, 0)}
    fall = {**spin, "Body@": (0.020, 0.100, -0.420), "Body": (-46, 22, 46), "Bulb": (10, 0, 0), **wings(-20, -34, 40), "glow": (0.2, 0, 0)}
    # Tergeletak telentang: bohlam miring di tanah, sayap terkulai
    land = {"Body@": (0, 0.060, -0.925), "Body": (-80, 6, 60), "Head": (24, 0, 10), "Bulb": (-6, 6, 0), "Legs": (-30, 0, 0),
            **pair("Antenna", (-30, 0, 0)), **wings(12, 6, 0), "glow": (0.7, 0, 0)}
    twitch = {**land, "Body@": (0, 0.060, -0.900), "Body": (-76, 4, 60), **wings(26, 16, 0), "glow": (0.05, 0, 0)}
    still = {**land, **wings(9, 4, 0), "glow": (0.02, 0, 0)}
    return {0: rest, 5: spin, 13: fall, 18: land, 22: twitch, 27: still, 40: still}


CLIPS = {"Idle": (lambda: cycle(40, 2, lambda t: flutter(t, 4)), True), "Ready": (lambda: cycle(40, 1, ready), True), "Attack": (attack, False), "Hit": (hit, False), "Down": (down, False)}


def main():
    random.seed(4)
    scene, collection, root = new_scene("Kedip")
    objects = [part.finish(collection, root, PALETTE) for part in (build_wings(), build_torso(), build_bulb())]
    rig = build_rig("Kedip_Rig", BONES, collection, root)
    for ob in objects:
        bind(ob, rig, WEIGHTS[ob.name])
    poser = Poser(rig)
    actions = {name: poser.clip(name, make(), loop) for name, (make, loop) in CLIPS.items()}
    poser.rest_on(actions["Idle"])
    export_glb("kedip", (rig, *objects))
    build_stage(scene, PALETTE, (0.13, 0.15, 0.24), (
        ("Key", 70, (0.86, 0.92, 1.0), (1.8, -2.6, 2.6), (0, 0, 1.0), 1.3),
        ("Fill", 26, (0.55, 0.60, 1.0), (-2.6, -1.8, 1.2), (0, 0, 1.0), 2.4),
        ("Rim", 90, (0.60, 1.0, 0.85), (-1.2, 2.3, 2.0), (0, 0, 1.0), 1.2),
        ("Bohlam", 9, (0.62, 1.0, 0.82), (0, -0.40, 0.62), None, 0),
    ), (-1.15, -3.70, 1.30), (0, 0, 0.80))
    save_all(scene, objects, HERE, "kedip")


if __name__ == "__main__":
    main()
