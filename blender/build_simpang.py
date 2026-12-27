"""Simpang: lampu lalu lintas raksasa bertangan palang jalan dan kerucut. Bos kecil tahap pertama.

Tiga matanya memakai kanal cahaya terpisah (merah 0, kuning 1, hijau 2), jadi nanti game bisa
menyalakan salah satunya sebagai isyarat serangan berikutnya.

Jalankan: blender -b --factory-startup -P build_simpang.py
Hasil: simpang.blend dan simpang_preview.png di folder ini, simpang.glb (mesh, rig, klip) di game/models
"""
import math
import os
import random
import sys

from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from lowpoly import UP, Part, build_stage, new_scene, ring, rod, save_all, tube  # noqa: E402
from rigging import Poser, add_leg_ik, bind, build_rig, cycle, export_glb, leg_bones, pair, smooth  # noqa: E402

PALETTE = {
    "Housing": "34373F",
    "HousingLight": "4B505C",
    "Board": "1C1D22",
    "Hazard": "E2AC34",
    "Red": ("FF4030", 1.3, 0),
    "Yellow": ("FFB52E", 1.3, 1),
    "Green": ("2FE08A", 1.3, 2),
    "Pupil": "141418",
    "Steel": "5A6172",
    "Concrete": "8B8E95",
    "Asphalt": "3E4149",
    "Paint": "DDD9CE",
    "Cone": "C9492C",
    "Cable": "1D1F27",
    "Rust": "9A5630",
    "Pedestal": "3F4660",
}
X, FRONT = Vector((1, 0, 0)), Vector((0, -1, 0))
EYES = ((1.655, "Red"), (1.290, "Yellow"), (0.925, "Green"))
SHOULDER, ELBOW, WRIST = Vector((0.345, 0.000, 1.600)), Vector((0.625, -0.020, 1.230)), Vector((0.745, -0.150, 0.660))
REACH = (WRIST - ELBOW).normalized()
HIP, KNEE, ANKLE = Vector((0.170, 0.020, 0.720)), Vector((0.195, -0.030, 0.430)), Vector((0.215, 0.030, 0.140))


def plank(x, z0, z1, cut, y):
    """Garis luar papan bersudut potong menghadap depan."""
    return [Vector((u, y, v)) for u, v in ((-x + cut, z0), (x - cut, z0), (x, z0 + cut), (x, z1 - cut), (x - cut, z1), (-x + cut, z1), (-x, z1 - cut), (-x, z0 + cut))]


def build_housing():
    box = Part("Simpang_Badan")
    # Papan belakang berbingkai kuning, lalu rumah lampu di depannya
    box.loft([plank(0.455, 0.640, 1.940, 0.110, y) for y in (0.150, 0.105)], "Hazard")
    for front, back in ((0.088, 0.112), (0.143, 0.164)):
        box.loft([plank(0.420, 0.675, 1.905, 0.100, y) for y in (back, front)], "Board")
    box.loft([plank(0.225, 0.720, 1.860, 0.050, 0.110), plank(0.240, 0.705, 1.875, 0.055, 0.020), plank(0.240, 0.705, 1.875, 0.055, -0.125),
              plank(0.215, 0.730, 1.850, 0.050, -0.160)], lambda band: "HousingLight" if band == 2 else "Housing")
    box.loft([plank(0.190, 0.800, 1.780, 0.050, y) for y in (0.140, 0.235)] + [plank(0.150, 0.850, 1.730, 0.050, 0.265)], "Housing")
    for z, color in EYES:
        def disc(y, r, n=10, wide=1.0, c=z):
            return [Vector((r * wide * math.cos(a), y, c + r * math.sin(a))) for a in (math.tau * (i + 0.5) / n for i in range(n))]
        box.loft([disc(-0.150, 0.144), disc(-0.186, 0.138)], "Board")
        box.loft([disc(-0.176, 0.124), disc(-0.200, 0.118), disc(-0.222, 0.070)], color)
        box.loft([disc(-0.205, 0.060, 6, 0.42), disc(-0.232, 0.054, 6, 0.42)], "Pupil")
    # Tiang patah di kepala dan pinggul baja
    stub = [Vector((0.060, 0.030, 1.860)), Vector((0.085, 0.036, 1.960)), Vector((0.100, 0.040, 2.050))]
    box.loft(tube(stub, (0.066, 0.060, 0.056), 7, up=(0, 1, 0)), "Steel")
    for a, high in ((0.4, 0.085), (2.3, 0.050), (4.2, 0.070)):
        root = stub[2] + Vector((math.cos(a), math.sin(a), 0)) * 0.034 - UP * 0.012
        rod(box, root, root + Vector((math.cos(a) * 0.03, math.sin(a) * 0.03, high)), 0.024, 0, "Rust", 4)
    box.loft([ring(0.610, 0.170, 0.120, 8, cy=0.010), ring(0.665, 0.215, 0.150, 8, cy=0.010), ring(0.740, 0.195, 0.135, 8, cy=0.010)], "Steel")
    # Garis bahaya di pinggang rumah lampu
    for s in (1, -1):
        for k in range(4):
            z = 0.90 + 0.235 * k
            box.loft([[Vector((s * x, y, v)) for y, v in ((-0.095, z - 0.055), (0.000, z + 0.030), (0.000, z + 0.085), (-0.095, z))] for x in (0.232, 0.2455)], "Hazard")
    return box


def build_visors():
    visors = Part("Simpang_Kelopak")
    angles = [math.radians(a) for a in range(-14, 195, 26)]
    for z, _ in EYES:
        def section(y, r, drop):
            outer = [Vector((r * math.cos(a), y, z + r * math.sin(a) - drop)) for a in angles]
            inner = [Vector(((r - 0.013) * math.cos(a), y, z + (r - 0.013) * math.sin(a) - drop)) for a in reversed(angles)]
            return outer + inner
        visors.loft([section(-0.150, 0.180, 0), section(-0.270, 0.177, 0.006), section(-0.360, 0.162, 0.016)], "HousingLight")
    return visors


def build_arms():
    arms = Part("Simpang_Tangan")
    for s in (1, -1):
        shoulder, elbow, wrist = (Vector((s * p.x, p.y, p.z)) for p in (SHOULDER, ELBOW, WRIST))
        reach = (wrist - elbow).normalized()
        arms.blob(shoulder, 0.118, "Steel", 1, 0.06)
        rod(arms, shoulder, elbow, 0.062, 0.056, "Housing", 8)
        for t in (0.42, 0.66):
            middle, along = shoulder.lerp(elbow, t), (elbow - shoulder).normalized()
            rod(arms, middle - along * 0.022, middle + along * 0.022, 0.072, 0.072, "Rust", 8)
        arms.blob(elbow, 0.090, "Steel", 1, 0.06)
        # Lengan bawah: papan palang bergaris serong
        flat = (FRONT - reach * FRONT.dot(reach)).normalized()
        wide = reach.cross(flat) * s
        bands, length = 7, (wrist - elbow).length + 0.050
        sections = []
        for k in range(bands + 1):
            d = -0.020 + length * k / bands
            slope = 0.055 if 0 < k < bands else 0
            sections.append([elbow + reach * (d + slope * u) + wide * u * 0.118 + flat * v * 0.030 for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        arms.loft(sections, lambda band: "Hazard" if band % 2 == 0 else "Board")
        # Kepalan: kerucut lalu lintas
        base = wrist + reach * 0.028
        arms.box(base + reach * 0.012, (wide, flat, reach), (0.290, 0.290, 0.044), "Board", 0.94)
        cone = [(0.030, 0.118), (0.115, 0.093), (0.205, 0.066), (0.330, 0.030), (0.352, 0.018)]
        arms.loft(tube([base + reach * d for d, _ in cone], [r for _, r in cone], 9, up=flat), lambda band: "Paint" if band == 1 else "Cone")
    return arms


def build_legs():
    legs = Part("Simpang_Kaki")
    for s in (1, -1):
        hip, knee, ankle = (Vector((s * p.x, p.y, p.z)) for p in (HIP, KNEE, ANKLE))
        rod(legs, hip, knee, 0.082, 0.078, "Housing", 8)
        legs.blob(knee, 0.098, "Steel", 1, 0.05)
        shin = [knee.lerp(ankle, t) for t in (0.10, 0.36, 0.62, 1.10)]
        legs.loft(tube(shin, (0.104, 0.118, 0.124, 0.130), 9, up=(0, 1, 0)), lambda band: "Hazard" if band == 1 else "Concrete")
        # Telapak dari bongkahan aspal, masih ada sisa marka jalan
        sole = [(-0.135, -0.250), (0.020, -0.285), (0.140, -0.230), (0.155, 0.020), (0.120, 0.170), (-0.060, 0.190), (-0.150, 0.080)]
        def slab(z, k):
            return [Vector((ankle.x + s * x * k, y * k, z + (random.uniform(-0.008, 0.008) if z else 0))) for x, y in sole]
        legs.loft([slab(0, 0.95), slab(0.055, 1.03), slab(0.118, 0.92)], "Asphalt")
        legs.loft([[Vector((ankle.x + s * x, y, z)) for x, y in ((-0.030, -0.232), (0.040, -0.236), (0.056, -0.100), (-0.014, -0.096))] for z in (0.090, 0.131)], "Paint")
    return legs


def build_cape():
    cape = Part("Simpang_Kabel")
    for x, spread, low, r in ((-0.150, -0.110, 0.560, 0.019), (-0.080, -0.040, 0.400, 0.022), (0.000, 0.030, 0.700, 0.018), (0.075, 0.060, 0.470, 0.022), (0.150, 0.120, 0.620, 0.019)):
        zs = [1.700 + (low - 1.700) * t for t in (0, 0.10, 0.30, 0.52, 0.76, 1.0)]
        ys = (0.240, 0.300, 0.330, 0.330, 0.320, 0.330)
        path = [Vector((x + spread * k / 5 + 0.014 * math.sin(2.4 * k + x * 30), y, z)) for k, (y, z) in enumerate(zip(ys, zs))]
        cape.loft(tube(path, (r, r, r, r * 0.95, r * 0.9, r * 0.85), 5, up=(0, 1, 0.2)), "Cable")
        rod(cape, path[-1] + UP * 0.004, path[-1] - UP * 0.050, r * 1.25, r * 1.1, "Rust", 5)
    return cape


BONES = [
    ("Hips", "Root", (0, 0, 0.690), (0, 0, 0.800), FRONT),
    ("Torso", "Hips", (0, 0, 0.740), (0, 0, 1.500), FRONT),
    *[(f"Visor{k + 1}", "Torso", (0, -0.150, z + 0.160), (0, -0.350, z + 0.150), UP) for k, (z, _) in enumerate(EYES)],
    ("Cape1", "Torso", (0, 0.270, 1.660), (0, 0.330, 1.180), FRONT),
    ("Cape2", "Cape1", (0, 0.330, 1.180), (0, 0.330, 0.700), FRONT),
    ("UpperArm.L", "Torso", SHOULDER, ELBOW, FRONT),
    ("LowerArm.L", "UpperArm.L", ELBOW, WRIST, FRONT),
    ("Fist.L", "LowerArm.L", WRIST, WRIST + REACH * 0.330, FRONT),
    *leg_bones("Hips", HIP, KNEE, ANKLE, (0.225, -0.200, 0.040), (0.215, -1.000, 0.430)),
]


def arm_weights(co, middle, size):
    s, p = (".L" if middle.x > 0 else ".R"), Vector((abs(middle.x), middle.y, middle.z))
    if (p - WRIST).dot(REACH) > 0.010:
        return {"Fist" + s: 1}
    return {("LowerArm" if (p - ELBOW).dot(REACH) > 0.050 else "UpperArm") + s: 1}


def leg_weights(co, middle, size):
    s = ".L" if middle.x > 0 else ".R"
    if middle.z < 0.13:
        return {"Foot" + s: 1}
    return {("UpperLeg" if middle.z > 0.40 else "LowerLeg") + s: 1}


def cape_weights(co, middle, size):
    a, b = smooth(1.66, 1.45, co.z), smooth(1.30, 1.00, co.z)
    return {"Torso": 1 - a, "Cape1": a * (1 - b), "Cape2": a * b}


WEIGHTS = {"Simpang_Badan": lambda co, middle, size: {"Hips" if middle.z < 0.70 else "Torso": 1},
           "Simpang_Kelopak": lambda co, middle, size: {f"Visor{1 + min(range(3), key=lambda k: abs(middle.z - EYES[k][0] - 0.06))}": 1},
           "Simpang_Tangan": arm_weights, "Simpang_Kaki": leg_weights, "Simpang_Kabel": cape_weights}


def lamps(red, yellow, green):
    """Terang tiap mata; kelopak mata yang padam ikut turun."""
    lids = {f"Visor{k + 1}": (34 * (1 - min(v, 1.0)) - 8 * max(0, min(v - 1, 1)), 0, 0) for k, v in enumerate((red, yellow, green))}
    return {**lids, "glow": (red, yellow, green)}


def stand(**changes):
    base = {
        "Hips@": (0, 0, -0.050), "Hips": (0, 0, 0), "Torso": (6, 0, 0), "Cape1": (0, 0, 0), "Cape2": (0, 0, 0),
        **pair("UpperArm", (-10, 4, 0)), **pair("LowerArm", (-16, 0, 0)), **pair("Fist", (0, 0, 0)),
        "foot.L": ((0.050, -0.050, 0), (0, 0, 12)), "foot.R": ((-0.050, 0.060, 0), (0, 0, -14)), **lamps(1, 0.05, 0.05),
    }
    return {**base, **{key.replace("_at", "@").replace("_L", ".L").replace("_R", ".R"): value for key, value in changes.items()}}


def eye(k, power=1.0):
    """Satu mata menyala: 0 merah, 1 kuning, 2 hijau."""
    return lamps(*[power if i == k else 0.05 for i in range(3)])


def loom(t):
    """Siaga: napas berat, matanya bergantian hijau, kuning, merah."""
    a, b, late = math.sin(2 * math.tau * t), math.cos(math.tau * t), math.sin(2 * math.tau * t - 1.0)
    lit = [max(0.05, min(1.0, 1.0 - 6.0 * max(0, abs(((t - c + 0.5) % 1) - 0.5) - 0.13))) for c in (5 / 6, 1 / 2, 1 / 6)]
    return {**stand(Hips_at=(0.022 * b, 0, -0.058 + 0.014 * a), Hips=(0, 2.0 * b, 2 * b), Torso=(6 + 2.2 * a, -1.0 * b, 3 * b),
                    Cape1=(3 * late, 0, 4 * b), Cape2=(5 * late, 0, 6 * b)),
            "UpperArm.L": (-10 - 4 * late, 4 + 2 * a, 0), "UpperArm.R": (-10 - 4 * late, -4 - 2 * a, 0),
            "LowerArm.L": (-16 - 5 * a, 0, 0), "LowerArm.R": (-16 - 5 * late, 0, 0), **lamps(*lit)}


def green(t):
    """Hijau: siap jalan, serangannya biasa."""
    return {**loom(t), **eye(2, 1.1)}


def yellow(t):
    """Kuning: merendah dan menarik lengan ke belakang, sebentar lagi menerobos."""
    a, shake = math.sin(math.tau * t), math.sin(math.tau * 6 * t)
    return {**stand(Hips_at=(0.004 * shake, 0.090, -0.150 + 0.012 * a), Hips=(4, 0, 0), Torso=(20 + 2 * a, 0, 0), Cape1=(8 * a, 0, 0), Cape2=(12 * a, 0, 0), foot_L=((0.070, -0.090, 0), (0, 0, 16)),
                    foot_R=((-0.070, 0.130, 0), (0, 0, -20))),
            **pair("UpperArm", (40 + 3 * a, 16, 0)), **pair("LowerArm", (-44, 0, 0)), **pair("Fist", (-8, 0, 0)), **eye(1, 1.6 + 0.9 * (round(t * 48) % 8 < 4))}


def red(t):
    """Merah: berhenti, kedua palang diangkat. Yang nekat menyerang akan ditilang."""
    a = math.sin(math.tau * t)
    return {**stand(Hips_at=(0, 0.030, -0.070 + 0.008 * a), Torso=(-3 + a, 0, 0), Cape1=(2 * a, 0, 0), Cape2=(4 * a, 0, 0)),
            **pair("UpperArm", (-58 - 2 * a, -14, 16)), **pair("LowerArm", (-66, 0, 24)), **pair("Fist", (-6, 0, 0)), **eye(0, 1.5 + 0.3 * a)}


def walk(t):
    """Langkah berat: badan oleng ke kaki yang menapak, lengan berayun berlawanan."""
    def step(u, s):
        u %= 1
        if u < 0.58:
            return ((s * 0.040, -0.22 + 0.44 * u / 0.58, 0), (0, 0, s * 12))
        k = (u - 0.58) / 0.42
        return ((s * 0.040, 0.22 - 0.44 * smooth(0, 1, k), 0.11 * math.sin(math.pi * k)), (16 * math.sin(math.pi * k) * (1 - k), 0, s * 12))
    side, up = math.sin(math.tau * t), math.cos(2 * math.tau * t)
    swing = math.cos(math.tau * t)
    return {**stand(Hips_at=(0.055 * side, 0, -0.095 - 0.014 * up), Hips=(3, 4 * side, -7 * swing), Torso=(9, -7 * side, 11 * swing), Cape1=(-7 + 3 * up, 0, 6 * side), Cape2=(-9 + 4 * up, 0, 8 * side),
                    foot_L=step(t, 1), foot_R=step(t + 0.5, -1)),
            "UpperArm.L": (-8 + 26 * swing, 6, 0), "UpperArm.R": (-8 - 26 * swing, -6, 0), "LowerArm.L": (-22 + 8 * swing, 0, 0), "LowerArm.R": (-22 - 8 * swing, 0, 0), **eye(2)}


def barge():
    """Terobos lampu kuning: menyeruduk dengan seluruh badan."""
    rest = yellow(0)
    coil = {**rest, "Hips@": (0, 0.150, -0.200), "Torso": (30, 0, 0), **pair("UpperArm", (62, 20, 0)), **eye(1, 4.0)}
    ram = {**stand(Hips_at=(0, -0.300, -0.170), Hips=(14, 0, 0), Torso=(35, 0, 0), Cape1=(-34, 0, 0), Cape2=(-26, 0, 0), foot_L=((0.060, -0.360, 0), (0, 0, 10)), foot_R=((-0.060, -0.060, 0.105), (24, 0, -12))),
           **pair("UpperArm", (-116, 20, 0)), **pair("LowerArm", (-8, -6, 0)), **pair("Fist", (10, 0, 0)), **eye(1, 8.0)}
    press = {**ram, "Hips@": (0, -0.330, -0.190), "Torso": (38, 0, 0), "Cape1": (10, 0, 0), "Cape2": (16, 0, 0), **eye(1, 2.0)}
    rise = {**stand(Hips_at=(0, -0.120, -0.110), Torso=(16, 0, 0), foot_L=((0.055, -0.200, 0.030), (0, 0, 12))), **pair("UpperArm", (-36, 14, 0)), **pair("LowerArm", (-18, 0, 0)), **eye(0, 0.8)}
    return {0: rest, 9: coil, 13: coil, 18: ram, 26: press, 38: rise, 50: red(0)}


def ticket():
    """Tilang: balasan cepat saat diserang waktu merah."""
    rest = red(0)
    wind = {**rest, "Torso": (-10, 0, 24), "UpperArm.R": (-70, 34, -20), "LowerArm.R": (-50, 0, 0), **eye(0, 3.5)}
    swat = {**stand(Hips_at=(0, -0.110, -0.130), Hips=(8, 0, -10), Torso=(20, 0, -34), Cape1=(-16, 0, 14), Cape2=(-12, 0, 18), foot_L=((0.055, -0.160, 0), (0, 0, 10))),
            "UpperArm.L": (10, 14, 0), "UpperArm.R": (-92, 0, 30), "LowerArm.L": (-30, 0, 0), "LowerArm.R": (-4, 0, 0), **eye(0, 8.0)}
    hold = {**swat, "Torso": (22, 0, -40), **eye(0, 3.0)}
    return {0: rest, 5: wind, 9: swat, 15: hold, 28: rest}


def attack():
    rest = green(0)
    wind = {**stand(Hips_at=(0, 0.070, -0.110), Hips=(-6, 0, 0), Torso=(-16, 0, 0), Cape1=(10, 0, 0), Cape2=(12, 0, 0)),
            **pair("UpperArm", (-142, 26, 0)), **pair("LowerArm", (-38, 0, 0)), **pair("Fist", (-10, 0, 0)), **eye(2, 2.0)}
    peak = {**wind, "Hips@": (0, 0.080, -0.030), "Torso": (-20, 0, 0), **pair("UpperArm", (-156, 30, 0)), **eye(2, 4.0)}
    slam = {**stand(Hips_at=(0, -0.140, -0.200), Hips=(12, 0, 0), Torso=(30, 0, 0), Cape1=(-24, 0, 0), Cape2=(-20, 0, 0), foot_L=((0.060, -0.200, 0), (0, 0, 12))),
            **pair("UpperArm", (-86, 26, 0)), **pair("LowerArm", (10, -4, 0)), **pair("Fist", (12, 0, 0)), **eye(2, 7.0)}
    press = {**slam, "Hips@": (0, -0.150, -0.225), "Torso": (33, 0, 0), "Cape1": (8, 0, 0), "Cape2": (14, 0, 0), **eye(2, 1.6)}
    rise = {**stand(Hips_at=(0, -0.050, -0.100), Torso=(14, 0, 0), foot_L=((0.055, -0.120, 0.040), (0, 0, 12))),
            **pair("UpperArm", (-40, 14, 0)), **pair("LowerArm", (-14, 0, 0)), **eye(2, 0.6)}
    return {0: rest, 11: wind, 17: peak, 21: slam, 28: press, 39: rise, 50: rest}


def hit():
    rest = loom(0)
    jolt = {**stand(Hips_at=(0, 0.080, -0.080), Hips=(-6, 4, 6), Torso=(-16, 6, 12), Cape1=(14, 0, -8), Cape2=(16, 0, -10)),
            "UpperArm.L": (14, -16, 0), "UpperArm.R": (-34, 22, 0), **pair("LowerArm", (-30, 0, 0)), **lamps(0.1, 2.2, 0.1)}
    sway = {**stand(Hips_at=(0, 0.040, -0.075), Torso=(12, -3, -5), Cape1=(-8, 0, 4), Cape2=(-10, 0, 6)), **pair("UpperArm", (-20, 8, 0)), **lamps(0.4, 0.2, 1.2)}
    return {0: rest, 3: jolt, 8: jolt, 16: sway, 26: rest}


def down():
    rest = loom(0)
    stagger = {**stand(Hips_at=(0.050, 0.080, -0.100), Hips=(-4, 6, 6), Torso=(-10, 8, 8)), "UpperArm.L": (10, -20, 0), "UpperArm.R": (-20, 24, 0), **lamps(2.0, 0.1, 0.1)}
    drop = {**stand(Hips_at=(0, 0.060, -0.300), Hips=(10, 0, 0), Torso=(14, 4, 0), Cape1=(-10, 0, 0), foot_L=((0.080, -0.130, 0), (0, 0, 20)), foot_R=((-0.080, 0.000, 0), (0, 0, -22))),
            **pair("UpperArm", (-46, -14, 0)), **pair("LowerArm", (-10, 0, 0)), **lamps(0.1, 1.8, 0.1)}
    # Terduduk membungkuk dengan lengan terkulai, mata padam satu per satu
    slump = {**drop, "Hips@": (0, 0.080, -0.420), "Hips": (12, 0, 0), "Torso": (26, 5, 4), "Cape1": (-20, 0, 0), "Cape2": (26, 0, 0),
             **pair("UpperArm", (-62, -18, 0)), **pair("LowerArm", (-22, 6, 0)), **pair("Fist", (-14, 0, 0)), **lamps(0.05, 0.05, 1.4)}
    dark = {**slump, "Torso": (31, 6, 5), **lamps(0.0, 0.0, 0.0)}
    return {0: rest, 7: stagger, 17: drop, 25: slump, 34: {**slump, **lamps(0.6, 0, 0)}, 39: dark, 54: dark}


CLIPS = {"Idle": (lambda: cycle(72, 3, loom), True), "Walk": (lambda: cycle(34, 2, walk), True), "Green": (lambda: cycle(72, 3, green), True),
         "Yellow": (lambda: cycle(48, 2, yellow), True), "Red": (lambda: cycle(60, 3, red), True), "Attack": (attack, False), "Barge": (barge, False), "Ticket": (ticket, False), "Hit": (hit, False), "Down": (down, False)}


def main():
    random.seed(21)
    scene, collection, root = new_scene("Simpang")
    parts = (build_housing(), build_visors(), build_arms(), build_legs(), build_cape())
    objects = [part.finish(collection, root, PALETTE) for part in parts]
    rig = build_rig("Simpang_Rig", BONES, collection, root)
    add_leg_ik(rig)
    for ob in objects:
        bind(ob, rig, WEIGHTS[ob.name])
    poser = Poser(rig)
    actions = {name: poser.clip(name, make(), loop) for name, (make, loop) in CLIPS.items()}
    poser.rest_on(actions["Idle"])
    export_glb("simpang", (rig, *objects))
    rig["sheet_scale"] = 1.30
    build_stage(scene, PALETTE, (0.13, 0.15, 0.24), (
        ("Key", 130, (0.90, 0.94, 1.0), (2.2, -3.4, 3.0), (0, 0, 1.1), 1.6),
        ("Fill", 44, (0.55, 0.60, 1.0), (-3.0, -2.2, 1.4), (0, 0, 1.0), 2.8),
        ("Rim", 150, (1.0, 0.70, 0.55), (-1.6, 2.8, 2.4), (0, 0, 1.2), 1.4),
        ("RimKanan", 80, (0.55, 0.95, 0.80), (2.2, 2.2, 1.6), (0, 0, 1.0), 1.4),
    ), (-1.55, -4.75, 1.55), (0, 0, 1.00), 1.45)
    save_all(scene, objects, HERE, "simpang")


if __name__ == "__main__":
    main()
