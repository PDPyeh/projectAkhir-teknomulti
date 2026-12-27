"""Rig dan klip animasi Hossei. Dipanggil oleh build_hossei.py setelah mesh jadi.

Menambah gerakan baru: tulis fungsi yang mengembalikan Performer.perform(...), daftarkan di CLIPS, jalankan ulang build_hossei.py.
Arti isi pose ada di rigging.Poser dan motion.Performer; nilai yang tidak ditulis ikut pose siaga STANCE.
Kain dan rambut di sini hanya jatuh menurut arah badan; ayunannya dihitung game, lihat game/src/engine/sway.js.
"""
import math

from mathutils import Vector

from motion import Performer, Stride, alive, breath, plant, wave
from rigging import add_leg_ik, bind, blend, build_rig, leg_bones, smooth, spin

CHIN = 1.270  # tinggi dagu; kepala, rambut, dan leher mengikuti angka ini, baju tidak
FRONT, BACK = (0, -1, 0), (0, 1, 0)
SHOULDER, ELBOW, WRIST = Vector((0.150, 0.005, 1.115)), Vector((0.285, 0.015, 0.910)), Vector((0.345, -0.035, 0.712))
REACH = (WRIST - Vector((0.318, -0.012, 0.805))).normalized()  # arah telapak, sama dengan build_body()
OUT = (Vector((1, 0, 0)) - REACH * REACH.x).normalized()        # punggung tangan
FORE = REACH.cross(OUT)                                         # sisi telunjuk
GRIP = WRIST + REACH * 0.040 - OUT * 0.027                      # tengah genggaman
BEND = (ELBOW - SHOULDER).normalized() + (WRIST - ELBOW).normalized()


SWAY = ("Hair", "Sheath", *(name + tip + side for name in ("HairSide", "HairBack", "PonchoFront", "PonchoBack") for tip in ("", "Tip") for side in (".L", ".R")))


def strand(name, points, out):
    """Dua ruas tulang untuk kain atau helai rambut di sisi kiri; pasangannya di kanan dibuat build_rig()."""
    return [(name + ".L", "Chest", points[0], points[1], out), (name + "Tip.L", name + ".L", points[1], points[2], out)]


def bones():
    hinge = (ELBOW - SHOULDER).cross(WRIST - ELBOW)
    sheath_dir = Vector((0.500, 0.135, -0.855)).normalized()
    sheath_at = Vector((-0.235, 0.172, 1.205))
    return [
        ("Hips", "Root", (0, 0, 0.72), (0, 0, 0.82), FRONT),
        ("Spine", "Hips", (0, 0, 0.82), (0, 0, 0.96), FRONT),
        ("Chest", "Spine", (0, 0, 0.96), (0, 0, 1.15), FRONT),
        ("Neck", "Chest", (0, 0.010, 1.15), (0, 0.006, CHIN - 0.015), FRONT),
        ("Head", "Neck", (0, 0.006, CHIN - 0.015), (0, 0.010, CHIN + 0.295), FRONT),
        # Yang berayun sendiri di game (SWAY): sumbu z menjauhi badan, panjang tulang = lengan ayunnya
        ("Hair", "Head", (0, 0.015, CHIN + 0.29), (0, 0.015, CHIN + 0.09), FRONT),
        *strand("HairSide", ((0.165, -0.010, 1.260), (0.210, -0.080, 1.140), (0.250, -0.150, 1.020)), (0.8, -0.6, 0)),
        *strand("HairBack", ((0.060, 0.205, 1.300), (0.066, 0.230, 1.190), (0.064, 0.244, 1.050)), BACK),
        *strand("PonchoFront", ((0.075, -0.150, 1.070), (0.085, -0.192, 0.905), (0.082, -0.222, 0.735)), FRONT),
        *strand("PonchoBack", ((0.080, 0.150, 1.070), (0.086, 0.194, 0.905), (0.080, 0.226, 0.740)), BACK),
        ("Sheath", "Chest", sheath_at, sheath_at + sheath_dir * 0.45, BACK),
        ("Shoulder.L", "Chest", (0.035, 0.002, 1.120), SHOULDER, (0, 0, 1)),
        ("UpperArm.L", "Shoulder.L", SHOULDER, ELBOW, hinge.cross(ELBOW - SHOULDER)),
        ("LowerArm.L", "UpperArm.L", ELBOW, WRIST, hinge.cross(WRIST - ELBOW)),
        ("Hand.L", "LowerArm.L", WRIST, WRIST + REACH * 0.055, OUT),
        ("Fingers.L", "Hand.L", WRIST + REACH * 0.053, WRIST + REACH * 0.086, OUT),
        ("FingerTips.L", "Fingers.L", WRIST + REACH * 0.086 - OUT * 0.004, WRIST + REACH * 0.116 - OUT * 0.016, OUT),
        ("Thumb.L", "Hand.L", WRIST + REACH * 0.014 + FORE * 0.026, WRIST + REACH * 0.062 + FORE * 0.050 - OUT * 0.010, OUT),
        ("Weapon.L", "Hand.L", GRIP, GRIP + FORE * 0.12, OUT),
        *leg_bones("Hips", (0.097, 0.004, 0.72), (0.102, -0.012, 0.478), (0.118, 0.012, 0.085),
                   (0.138, -0.130, 0.030), (0.112, -0.62, 0.478)),
    ]


# ---------------------------------------------------------------- bobot tiap bagian

def side_of(x):
    return ".L" if x > 0 else ".R"


def head(co, middle, size):
    if size.x < 0.12 and size.z > 0.15:  # leher
        return blend("Neck", "Head", smooth(1.18, CHIN + 0.025, co.z))
    return {"Head": 1}


def hair(co, middle, size):
    if size.x > 0.25:  # lapisan dasar
        return {"Head": 1}
    if middle.z - size.z / 2 < CHIN - 0.02:  # helai panjang: pangkal ikut kepala, ujung ikut kain tempatnya rebah
        rest = smooth(CHIN + 0.10, CHIN - 0.09, co.z)
        cloth = {bone: w * rest for bone, w in drape(co, lifted=0.15).items()}
        loose, tip = cloth.pop("Chest"), smooth(1.19, 1.07, co.z)
        name, left = ("HairBack", smooth(-0.05, 0.05, middle.x)) if middle.y > 0.10 else ("HairSide", float(middle.x > 0))
        return {"Head": 1 - rest, **cloth, **both(name, loose, left, tip)}
    loose = 0.25 if middle.y < -0.08 else 0.75  # poni hampir diam supaya tidak masuk ke wajah
    return blend("Head", "Hair", loose * smooth(CHIN + 0.24, CHIN + 0.07, co.z))


def both(name, weight, left, tip):
    """Bagi satu bobot ke dua ruas strand(): sebesar `left` ke kiri, sebesar `tip` ke ruas ujungnya."""
    return {name + part + side: weight * a * b for side, a in ((".L", left), (".R", 1 - left)) for part, b in (("", 1 - tip), ("Tip", tip))}


def drape(co, lifted=0.88, low=(1.07, 0.88), tip=(0.97, 0.80)):
    """Bobot kain ponco. lifted: sekuat apa ikut terangkat lengan. low, tip: di tinggi berapa ia mulai dan selesai ikut ruas ayunnya."""
    if co.z > 1.19:  # kerah dan tudung
        return {"Chest": 1}
    around = abs(math.degrees(math.atan2(co.x, -co.y)))  # 0 depan, 180 belakang
    arm = lifted * smooth(36, 74, around) * smooth(146, 108, around) * smooth(1.17, 1.02, co.z)
    loose, end, left = 0.95 * smooth(*low, co.z), smooth(*tip, co.z), smooth(-0.11, 0.11, co.x)
    front, back = smooth(56, 24, around) * loose, smooth(118, 158, around) * loose
    return {"Chest": 1 - arm - max(front, back), "UpperArm" + side_of(co.x): arm, **both("PonchoFront", front, left, end), **both("PonchoBack", back, left, end)}


def poncho(co, middle, size):
    if size.x > 0.5:
        return drape(co)
    return drape(co, low=(1.07, 1.02), tip=(0.94, 0.87))  # hiasan: menekuk tepat di garis lipat kainnya, supaya tidak terbenam


def arm_weights(co, s):
    p = Vector((abs(co.x), co.y, co.z))
    bent = smooth(-0.045, 0.045, (p - ELBOW).dot(BEND.normalized()))
    free = smooth(-0.050, 0.075, (p - SHOULDER).dot((ELBOW - SHOULDER).normalized()))
    return {"Chest": 1 - free, "UpperArm" + s: free * (1 - bent), "LowerArm" + s: free * bent}


def jacket(co, middle, size):
    if abs(middle.x) > 0.2:
        return arm_weights(co, side_of(middle.x))
    up, mid = smooth(0.92, 1.03, co.z), smooth(0.74, 0.86, co.z)
    return {"Chest": up, "Spine": mid * (1 - up), "Hips": 1 - mid}


def body(co, middle, size):
    s = side_of(middle.x)
    if size.z > 0.15:  # lutut
        return blend("UpperLeg" + s, "LowerLeg" + s, smooth(0.520, 0.440, co.z))
    p, m = (Vector((abs(v.x), v.y, v.z)) - WRIST for v in (co, middle))
    if m.dot(FORE) > 0.031 and m.dot(REACH) < 0.055:  # jempol
        return blend("Hand" + s, "Thumb" + s, smooth(0.010, 0.030, p.dot(REACH)))
    if m.dot(REACH) > 0.062:  # jari
        curl, tip = smooth(0.044, 0.060, p.dot(REACH)), smooth(0.070, 0.096, p.dot(REACH))
        return {"Hand" + s: 1 - curl, "Fingers" + s: curl * (1 - tip), "FingerTips" + s: curl * tip}
    return {"Hand" + s: 1}


def shorts(co, middle, size):
    return blend("Hips", "UpperLeg" + side_of(middle.x), smooth(0.722, 0.640, co.z))


def leg_covers(co, middle, size):
    s = side_of(middle.x)
    return blend("LowerLeg" + s, "Foot" + s, 0.35 * smooth(0.135, 0.060, co.z))


def shoes(co, middle, size):
    return {"Foot" + side_of(middle.x): 1}


WEIGHTS = {"Head": head, "Face": head, "Hair": hair, "Poncho": poncho, "Jacket": jacket, "Body": body,
           "Shorts": shorts, "LegCovers": leg_covers, "Shoes": shoes}
RIGID_BELOW = {"Poncho": 0.150, "Jacket": 0.090, "Shorts": 0.130, "LegCovers": 0.120}


# ---------------------------------------------------------------- pose

def sword(at, blade, edge=None, elbow=(-0.7, 0.6, -0.2), **more):
    return {"at": at, "blade": blade, "edge": edge, "elbow": elbow, **more}


def palm(at, fingers, back, elbow=(0.7, 0.6, -0.3), **more):
    return {"at": at, "fingers": fingers, "back": back, "elbow": elbow, **more}


STANCE = {  # siaga tempur: kaki kiri di depan, lutut lentur, pedang rendah di sisi kanan
    "Hips": (5, 0, -21), "Hips@": (0, 0.018, -0.066), "Spine": (4, 0, -6), "Chest": (3, 0, -6), "look": (2, 0, -2),
    "foot.L": ((0.040, -0.145, 0), (0, 0, 8)), "foot.R": ((-0.062, 0.160, 0), (0, 0, -40)),
    "arm.R": sword((-0.330, -0.075, 0.705), (-0.28, -0.84, -0.46), (0, -0.5, -1)),
    "arm.L": palm((0.262, -0.215, 0.815), (-0.10, -0.80, -0.55), (0.85, -0.25, 0.45)),
    "grip.R": 1, "grip.L": 0.35, "glow": (1, 0, 0),
}
LEFT, RIGHT = (0.040, -0.145, 8), (-0.062, 0.160, -40)  # pijakan STANCE


def pose(base=STANCE, **changes):
    """Pose `base` dengan perubahan; nama berisi titik atau @ ditulis arm_R, foot_L, Hips_at."""
    fixed = {}
    for key, value in changes.items():
        key = "Hips@" if key == "Hips_at" else key
        fixed[key[:-2] + "." + key[-1] if key[-2:] in ("_L", "_R") else key] = value
    return {**base, **fixed}


# ---------------------------------------------------------------- gerakan; semua angka frame memakai 30 frame per detik

def idle(perform):
    """Siaga: bernapas, dan beratnya berpindah pelan di antara dua kaki."""
    shift = pose(
        Hips=(6, 0, -17), Hips_at=(0.014, 0.004, -0.076), Spine=(4, 0, -7), Chest=(4, 0, -9), look=(1, 0, -1),
        arm_R=sword((-0.340, -0.050, 0.718), (-0.36, -0.84, -0.38), (0, -0.5, -1)),
        arm_L=palm((0.272, -0.236, 0.838), (-0.14, -0.78, -0.46), (0.85, -0.25, 0.45)), grip_L=0.52, glow=(1.5, 0, 0))
    return perform({0: STANCE, 66: shift, 132: STANCE}, loop=True, life=lambda f: alive(f, 66, 1.5, 132, 1.9))


def stand(perform):
    """Santai: bertumpu di kaki kanan, pedang menggantung ke belakang, sesekali menengok."""
    ease = pose(
        Hips=(1, 3.5, 5), Hips_at=(-0.030, 0.006, -0.016), Spine=(1, -3, -2), Chest=(1, -3, -4), look=(3, 1, 0),
        foot_L=((0.034, -0.060, 0), (0, 0, 16)), foot_R=((-0.022, 0.030, 0), (0, 0, -14)),
        arm_R=sword((-0.330, 0.020, 0.690), (-0.16, 0.80, -0.56), (0, -0.56, -0.8), (-0.85, 0.45, 0.1)),
        arm_L=palm((0.318, -0.050, 0.672), (0.02, -0.24, -0.97), (0.92, -0.32, 0.1), (0.5, 0.8, 0)), grip_L=0.32)
    sigh = pose(ease, Hips_at=(-0.033, 0.010, -0.020), Chest=(2, -3, -5), look=(5, 2, -2))
    glance = pose(
        ease, Hips=(1, 1.5, 7), Hips_at=(-0.014, 0.004, -0.014), Spine=(1, -1.5, 0), Chest=(1, -1.5, 2), look=(2, -2, 17),
        arm_R=sword((-0.334, 0.006, 0.688), (-0.22, 0.78, -0.58), (0, -0.56, -0.8), (-0.85, 0.45, 0.1)), grip_L=0.45)
    return perform({0: ease, 80: sigh, 132: glance, 186: pose(glance, look=(3, -1, 12)), 270: ease}, loop=True,
                   life=lambda f: alive(f, 90, 1.4, 270, 1.3))


def gait(perform, frames, stride, step):
    """Klip jalan atau lari dari step(fase): kaki kanan setengah putaran di belakang kaki kiri."""
    poses = {f: step(f / frames) for f in range(frames)}
    return perform({**poses, frames: poses[0]}, loop=True, life=None,
                   steps=lambda f: {"foot.L": stride(f / frames, 1), "foot.R": stride(f / frames + 0.5, -1)})


SOLE = (Vector((0, -0.172, -0.085)), Vector((0, 0.073, -0.085)))  # ujung kaki dan tumit sepatu, dari pergelangan
WALK = 28, Stride(SOLE, -0.265, 0.672, 0.60, {0: -17, 0.06: -5, 0.11: 0, 0.33: 0, 0.48: 22, 0.60: 56, 0.70: 44, 0.82: 4, 0.92: -13},
                  {0.75: 0.040, 0.88: 0.026}, wide=-0.020, turn=5)
RUN = 17, Stride(SOLE, -0.240, 0.714, 0.28, {0: -3, 0.05: 0, 0.11: 2, 0.20: 22, 0.28: 52, 0.40: 80, 0.60: 56, 0.80: 8, 0.92: -8},
                 {0.40: 0.135, 0.54: 0.250, 0.67: 0.215, 0.84: 0.110}, wide=-0.022, turn=3)


def walk(perform):
    """Berjalan: pinggul naik di atas kaki yang menumpu, bahu berputar berlawanan dengan pinggul."""
    def step(t):
        swing, rise, over = wave(t, 0.25), wave(2 * t, 0.15), wave(t, -0.05)
        return pose(
            Hips=(3, -3.5 * wave(t, 0.05), -6 * swing), Hips_at=(0.017 * over, 0, -0.030 - 0.013 * rise),
            Spine=(2, 2 * wave(t, 0.05), 5 * swing), Chest=(2, 2 * wave(t, 0.05), 8 * swing), look=(2 - 0.8 * rise, 0, 1.5 * swing),
            arm_L=palm((0.306 - 0.012 * swing * swing + 0.014 * swing, -0.050 + 0.145 * swing, 0.690 + 0.030 * (1 - swing) / 2), (-0.02 - 0.05 * swing, -0.38 + 0.12 * swing, -0.90),
                       (0.92, -0.30, 0.1), (0.5, 0.85, 0), own=1),
            arm_R=sword((-0.332, 0.045 - 0.055 * swing, 0.700), (-0.16, 0.84, -0.50 - 0.04 * swing), (0, -0.5, -0.85), (-0.85, 0.45, 0.1), own=1), grip_L=0.40)
    return gait(perform, *WALK, step)


def run(perform):
    """Berlari: melayang sesaat di tiap langkah, badan condong, siku kiri mengayun tertekuk, pedang terseret di belakang."""
    def step(t):
        swing, dip, over = wave(t, 0.25), wave(2 * t, -0.05), wave(t, 0.10)  # dip = 1 saat badan paling rendah di tengah tumpuan
        front = (1 - swing) / 2  # tangan kiri: 0 di belakang, 1 di depan
        return pose(
            Hips=(10 + 1.5 * dip, -3.5 * over, -9 * swing), Hips_at=(0.010 * over, -0.018, -0.057 - 0.016 * dip),
            Spine=(4, 2 * over, 8 * swing), Chest=(3 + 1.5 * dip, 2 * over, 13 * swing), look=(3 - 1.5 * dip, 0, 2 * swing),
            arm_L=palm((0.272 - 0.135 * front ** 1.6, 0.135 - 0.400 * front, 0.852 + 0.150 * front ** 2), (-0.12 - 0.25 * front, -0.80, -0.32 + 0.95 * front),
                       (0.9, -0.05, 0.25), (0.45, 1, 0.1), own=1),
            arm_R=sword((-0.338, 0.100 - 0.075 * swing, 0.800 - 0.022 * swing), (-0.20, 0.92, -0.22 - 0.07 * swing), (-0.3, 0.1, -1), (-0.8, 0.5, 0.15), own=1),
            grip_L=0.78)
    return gait(perform, *RUN, step)


def slash(perform):
    """Tebasan miring dari atas bahu kanan. Tenaganya dari bawah: pinggul berputar duluan, pedang menyusul seperti cambuk."""
    load = pose(
        Hips=(5, 0, -34), Hips_at=(-0.014, 0.060, -0.102), Spine=(4, 0, -9), Chest=(3, 0, -12), look=(4, 0, 0),
        arm_R=sword((-0.355, 0.010, 0.870), (-0.52, -0.40, 0.75), (0.1, -0.9, -0.4), (-0.9, 0.5, 0.0)),
        arm_L=palm((0.215, -0.330, 0.930), (-0.20, -0.85, 0.30), (0.6, -0.2, 0.8), (0.8, 0.2, -0.4)), glow=(1.6, 0, 0))
    raised = pose(
        Hips=(-2, 0, -43), Hips_at=(0, 0.056, -0.072), Spine=(-4, 0, -13), Chest=(-8, 0, -18), look=(1, 0, 1),
        arm_R=sword((-0.270, 0.165, 1.290), (-0.26, 0.70, 0.66), (0.15, -0.65, 0.72), (-0.9, 0.3, 0.3)),
        arm_L=palm((0.130, -0.335, 1.010), (-0.35, -0.80, 0.45), (0.5, -0.3, 0.8), (0.8, 0.2, -0.4)), glow=(2.4, 0, 0))
    turn = pose(
        Hips=(7, 0, -10), Hips_at=(0.012, -0.060, -0.080), Spine=(2, 0, -6), Chest=(0, 0, -8), look=(2, 0, 0),
        arm_R=sword((-0.245, -0.050, 1.360), (-0.44, 0.38, 0.80), (0.45, -0.78, 0.42), (-0.9, 0.2, 0.2)),
        arm_L=palm((0.265, -0.185, 0.880), (0.10, -0.80, -0.30), (0.7, 0.1, 0.7), (0.7, 0.6, -0.2)), glow=(4.0, 0, 0))
    strike = pose(
        Hips=(14, 0, 16), Hips_at=(0.020, -0.140, -0.116), Spine=(8, 0, 9), Chest=(9, 0, 13), look=(6, 1, 11),
        arm_R=sword((-0.140, -0.530, 1.010), (-0.02, -0.98, 0.10), (0.62, 0.0, -0.78), (-0.8, 0.1, 0.0)),
        arm_L=palm((0.330, 0.050, 0.860), (0.55, 0.45, -0.60), (0.6, 0.2, 0.7), (0.5, 0.8, 0.1)), glow=(5.5, 0, 0))
    through = pose(
        Hips=(18, 0, 31), Hips_at=(0.028, -0.160, -0.136), Spine=(10, 0, 15), Chest=(11, 0, 21), look=(7, 3, 18),
        arm_R=sword((0.190, -0.430, 0.760), (0.86, -0.18, -0.42), (0.35, 0.75, -0.5), (-0.6, -0.5, -0.3)),
        arm_L=palm((0.360, 0.110, 0.900), (0.60, 0.55, -0.45), (0.5, 0.2, 0.8), (0.5, 0.8, 0.1)), glow=(4.0, 0, 0))
    settle = pose(
        through, Hips=(15, 0, 29), Hips_at=(0.026, -0.150, -0.122), Spine=(8, 0, 13), Chest=(8, 0, 18), look=(5, 2, 13),
        arm_R=sword((0.215, -0.395, 0.780), (0.90, 0.02, -0.36), (0.25, 0.80, -0.5), (-0.6, -0.5, -0.3)),
        arm_L=palm((0.352, 0.060, 0.850), (0.50, 0.30, -0.70), (0.6, 0.1, 0.7), (0.5, 0.8, 0.1)), glow=(2.4, 0, 0))
    back = pose(
        Hips=(8, 0, -4), Hips_at=(0.006, -0.040, -0.092), Spine=(5, 0, -2), Chest=(4, 0, -2), look=(4, 0, -2),
        arm_R=sword((-0.215, -0.300, 0.860), (0.24, -0.84, -0.42), None, (-0.8, 0.4, -0.2)),
        arm_L=palm((0.310, -0.110, 0.800), (0.10, -0.50, -0.80), (0.85, 0.0, 0.4), (0.6, 0.7, 0)), glow=(1.4, 0, 0))
    return perform(
        {0: STANCE, 3: load, 7.5: raised, 9.8: turn, 12: strike, 14.5: through, 21: settle, 29: back, 37: STANCE}, after=5, life=None,
        steps={".R": [(0, *RIGHT), (7.5, *RIGHT), (12.5, -0.060, -0.330, -4), (22.5, -0.060, -0.330, -4), (30, *RIGHT)],
               ".L": [(0, *LEFT), (9, *LEFT), (13, *LEFT, 20), (22, *LEFT, 18), (29, *LEFT)]})


def skill(perform):
    """Jurus: merunduk mengumpulkan bara, pedang diangkat sambil menarik napas panjang, lalu dihunjamkan ke depan."""
    gather = pose(
        Hips=(12, 0, -30), Hips_at=(0, 0.036, -0.138), Spine=(9, 0, -8), Chest=(9, 0, -12), look=(10, 0, -3),
        arm_R=sword((-0.330, 0.090, 0.690), (-0.45, 0.76, -0.30), (-0.2, -0.2, -1), (-0.8, 0.5, 0.1)),
        arm_L=palm((0.180, -0.330, 0.915), (-0.20, -0.75, 0.55), (0.3, -0.5, 0.8), (0.8, 0.3, -0.3)), glow=(2.5, 0, 0))
    coil = pose(gather, Hips=(14, 0, -34), Hips_at=(-0.004, 0.044, -0.156), Chest=(11, 0, -15), look=(13, 0, -4), grip_L=0.7, glow=(3.4, 0, 0),
                arm_R=sword((-0.340, 0.115, 0.685), (-0.40, 0.82, -0.24), (-0.2, -0.2, -1), (-0.8, 0.5, 0.1)))
    lift = pose(
        Hips=(-2, 0, -12), Hips_at=(0, 0.012, -0.034), Spine=(-4, 0, -2), Chest=(-8, 0, -2), look=(-14, 0, -1),
        arm_R=sword((-0.105, -0.335, 1.095), (-0.04, -0.06, 1.0), (0.1, -1, 0), (-0.9, 0.0, -0.4)),
        arm_L=palm((0.045, -0.365, 1.195), (-0.55, -0.10, 0.80), (0.75, -0.55, 0.35), (0.9, 0.0, -0.4)), grip_L=0.05, glow=(6.0, 0, 0))
    charge = pose(lift, Hips=(-4, 0, -14), Hips_at=(0, 0.022, -0.022), Spine=(-5, 0, -2), Chest=(-11, 0, -3), look=(-18, 0, -1), glow=(9.0, 0, 0),
                  arm_R=sword((-0.105, -0.315, 1.135), (0.02, 0.08, 1.0), (0.1, -1, 0), (-0.9, 0.0, -0.4)),
                  arm_L=palm((0.050, -0.350, 1.240), (-0.55, -0.05, 0.82), (0.75, -0.55, 0.35), (0.9, 0.0, -0.4)))
    cock = pose(charge, Hips=(0, 0, -22), Hips_at=(0, 0.048, -0.070), Chest=(-9, 0, -8), look=(-6, 0, 0), glow=(10.0, 0, 0),
                arm_R=sword((-0.160, -0.215, 1.150), (-0.10, 0.34, 0.94), (0.1, -0.95, 0.3), (-0.9, 0.2, -0.3)))
    release = pose(
        Hips=(13, 0, 8), Hips_at=(0.010, -0.120, -0.104), Spine=(7, 0, 7), Chest=(6, 0, 11), look=(7, 0, 3),
        arm_R=sword((-0.110, -0.505, 0.920), (0.02, -0.99, 0.10), (0, -0.1, -1), (-0.75, 0.15, 0.45)),
        arm_L=palm((0.285, -0.190, 0.985), None, (0.5, 0.3, 0.8), (0.7, 0.6, 0.0)), grip_L=0.3, glow=(10.0, 0, 0))
    hold = pose(release, Hips=(11, 0, 5), Hips_at=(0.010, -0.100, -0.092), Chest=(4, 0, 9), look=(5, 0, 2), glow=(5.0, 0, 0),
                arm_R=sword((-0.115, -0.480, 0.915), (0.02, -0.97, 0.20), (0, -0.2, -1), (-0.75, 0.15, 0.40)),
                arm_L=palm((0.345, 0.100, 0.900), None, (0.6, 0.1, 0.7), (0.5, 0.8, 0.0)), grip_L=0.6)
    sink = pose(Hips=(8, 0, -10), Hips_at=(0.004, -0.030, -0.092), Spine=(5, 0, -3), Chest=(6, 0, -2), look=(6, 0, 0), glow=(2.0, 0, 0),
                arm_R=sword((-0.250, -0.330, 0.800), (-0.06, -0.92, -0.38), (0, -0.4, -1), (-0.8, 0.3, -0.3)))

    def tremble(f):  # makin kuat selama baranya ditahan
        force = max(0, min((f - 20) / 8, 1)) * (f < 35)
        return {"Chest": (0.7 * force * wave(f / 2.7), 0, 0.5 * force * wave(f / 3.4)), "Hips@": (0, 0, 0.0016 * force * wave(f / 2.3)), "shrug": 2.5 * breath((f - 14) / 46) if 14 < f < 60 else 0}
    return perform({0: STANCE, 7: gather, 13: coil, 20: lift, 30: charge, 33: cock, 35.5: release, 41: hold, 50: hold, 59: sink, 68: STANCE},
                   after=4, life=tremble,
                   steps={".L": [(0, *LEFT), (32, *LEFT), (36, 0.045, -0.265, 6), (52, 0.045, -0.265, 6), (59, *LEFT)],
                          ".R": [(0, *RIGHT), (33, *RIGHT), (37, *RIGHT, 22), (50, *RIGHT, 16), (56, *RIGHT)]})


BRACE = pose(  # pedang melintang di depan dada, kaki menahan dorongan
    Hips=(10, 0, -26), Hips_at=(0, 0.045, -0.108), Spine=(6, 0, -4), Chest=(6, 0, -2), look=(13, 0, -2),
    foot_L=((0.045, -0.150, 0), (0, 0, 6)), foot_R=((-0.070, 0.185, 0), (0, 0, -42)),
    arm_R=sword((-0.270, -0.330, 1.055), (0.95, -0.14, -0.20), (0.1, -0.35, 1), (-0.8, 0.2, -0.7)),
    arm_L=palm((0.235, -0.330, 0.940), (-0.10, -0.25, 0.95), (0.25, 0.9, 0.3), (0.8, 0.2, -0.5)), grip_L=0.0, glow=(1.6, 0, 0))


def guard(perform):
    """Bertahan: menunggu pukulan sambil menekan pedangnya ke depan."""
    press = pose(BRACE, Hips_at=(0.004, 0.056, -0.122), Chest=(9, 0, -3), look=(12, 0, -2), glow=(2.4, 0, 0),
                 arm_R=sword((-0.272, -0.318, 1.040), (0.95, -0.14, -0.17), (0.1, -0.35, 1), (-0.8, 0.2, -0.7)),
                 arm_L=palm((0.232, -0.318, 0.926), (-0.10, -0.25, 0.95), (0.25, 0.9, 0.3), (0.8, 0.2, -0.5)))
    return perform({0: BRACE, 50: press, 100: BRACE}, loop=True, life=lambda f: alive(f, 50, 1.2, 100, 0.9))


def block(perform):
    """Pukulan yang tertahan: pedangnya terdorong ke dada, lututnya menekuk meredam, lalu ia mendorong balik."""
    crush = pose(
        BRACE, Hips=(4, 0, -30), Hips_at=(0.002, 0.086, -0.146), Spine=(3, 0, -7), Chest=(1, 2, -6), look=(15, 3, -7), glow=(5.0, 0, 0),
        arm_R=sword((-0.250, -0.185, 1.015), (0.96, -0.12, -0.10), (0.1, -0.35, 1), (-0.8, 0.45, -0.5)),
        arm_L=palm((0.215, -0.185, 0.925), (-0.10, -0.05, 0.98), (0.25, 0.9, 0.3), (0.85, 0.5, -0.3)))
    give = pose(
        crush, Hips=(11, 0, -29), Hips_at=(0.003, 0.098, -0.190), Spine=(9, 0, -6), Chest=(12, 1, -5), look=(20, 2, -4), glow=(3.4, 0, 0),
        arm_R=sword((-0.255, -0.235, 0.985), (0.96, -0.12, -0.12), (0.1, -0.35, 1), (-0.8, 0.4, -0.5)),
        arm_L=palm((0.220, -0.230, 0.895), (-0.10, -0.10, 0.97), (0.25, 0.9, 0.3), (0.85, 0.45, -0.3)))
    shove = pose(
        BRACE, Hips=(14, 0, -21), Hips_at=(0, 0.006, -0.112), Spine=(8, 0, -2), Chest=(9, 0, 2), look=(10, 0, -1), glow=(3.0, 0, 0),
        arm_R=sword((-0.262, -0.385, 1.060), (0.95, -0.10, -0.22), (0.1, -0.35, 1), (-0.8, 0.1, -0.7)),
        arm_L=palm((0.232, -0.385, 0.945), (-0.10, -0.30, 0.93), (0.25, 0.9, 0.3), (0.8, 0.1, -0.5)))
    return perform({0: BRACE, 2.4: crush, 7: give, 13.5: shove, 23: BRACE}, after=4, life=None, order={
        "arm": (0, 7.5, 0.6, 1), "hand": (0, 7.5, 0.55, 1), "Chest": (0.8, 6, 0.6, 1), "Shoulder": (0.6, 6, 0.6, 1), "Spine": (1.0, 6, 0.65, 1),
        "Hips": (1.4, 5, 0.75, 1), "Hips@": (1.2, 5, 0.85, 1), "look": (1.2, 5, 0.5, 0.9)})  # tangannya kena duluan, badannya menyusul


JOLT = {"Chest": (0, 7, 0.55, 1), "Shoulder": (0, 7, 0.55, 1), "Spine": (0.5, 7, 0.6, 1), "Hips": (1.2, 5, 0.7, 1), "Hips@": (0.8, 5, 0.9, 1),
        "look": (1.0, 5, 0.5, 0.8), "arm": (1.6, 4.5, 0.55, 0.7), "hand": (2.4, 4.2, 0.5, 0.7)}  # dipukul: dada kena duluan, pinggul dan tangan terseret


def hit(perform):
    """Kena pukul: dada terdorong, kepala dan tangan terseret menyusul, lalu kaki kanan mundur menahan jatuh."""
    jolt = pose(
        Hips=(-10, 0, -30), Hips_at=(0, 0.095, -0.080), Spine=(-10, 0, -8), Chest=(-16, 5, -12), look=(-14, 0, -12),
        arm_R=sword((-0.430, 0.020, 0.855), (-0.70, -0.62, -0.24), (-0.3, -0.4, -1), (-0.6, 0.7, 0.2)),
        arm_L=palm((0.330, -0.290, 1.030), (0.35, -0.60, 0.70), (0.5, 0.2, 0.8), (0.8, 0.4, -0.2)), grip_L=0.1, glow=(0.4, 0, 0))
    fold = pose(  # membungkuk menahan sakit
        Hips=(12, 0, -28), Hips_at=(0, 0.120, -0.128), Spine=(11, 0, -8), Chest=(12, 0, -10), look=(20, 2, -6),
        arm_R=sword((-0.395, -0.020, 0.775), (-0.48, -0.78, -0.36), (-0.1, -0.5, -1), (-0.7, 0.7, 0.1)),
        arm_L=palm((0.120, -0.265, 0.880), (-0.75, -0.45, 0.10), (0.4, -0.8, 0.3), (0.8, 0.4, -0.3)), grip_L=0.45, glow=(0.5, 0, 0))
    recover = pose(
        Hips=(8, 0, -24), Hips_at=(0, 0.062, -0.094), Spine=(6, 0, -7), Chest=(6, 0, -7), look=(6, 0, -3),
        arm_L=palm((0.215, -0.240, 0.850), (-0.30, -0.78, -0.25), (0.75, -0.4, 0.5)), glow=(0.8, 0, 0))
    return perform({0: STANCE, 2.4: jolt, 8.5: fold, 16: recover, 25: STANCE}, after=4, life=None, order=JOLT,
                   steps={".R": [(0, *RIGHT), (1.5, *RIGHT), (6, -0.066, 0.285, -36), (15, -0.066, 0.285, -36), (21, *RIGHT)],
                          ".L": [(0, *LEFT), (2, *LEFT), (5, 0.040, -0.145, 8, -14), (10, *LEFT)]})


KNEEL_LEFT, KNEEL_RIGHT = (0.048, -0.215, 8), (-0.034, 0.500, -8, 68)
KNEEL = pose(  # berlutut dengan satu kaki, bertumpu pada pedang yang ditancapkan
    Hips=(13, 0, -13), Hips_at=(0.012, 0.062, -0.388), Spine=(12, 0, -2), Chest=(12, 0, 0), look=(50, 0, 0),
    arm_R=sword((-0.325, -0.400, 0.815), (-0.05, -0.12, -1.0), (0, -1, 0.1), (-0.9, 0.1, -0.2)), plant_R=1,
    arm_L=palm((0.158, -0.265, 0.520), (-0.10, -0.85, -0.45), (0.3, -0.35, 0.9), (0.9, 0.3, 0.0)), glow=(0.35, 0, 0))
LIFTED = pose(KNEEL, Hips=(11, 0, -13), Hips_at=(0.012, 0.064, -0.380), Spine=(9, 0, -2), Chest=(8, 0, 0), look=(4, 0, 1), glow=(0.5, 0, 0))  # kepalanya diangkat lagi


def pant(f, start, pace, deep):
    """Terengah: dada dan bahu naik turun, makin terasa sejak frame `start`."""
    force = max(0, min((f - start + 16) / 16, 1))
    fill = breath((f - start) / pace) * force * deep
    return {"Chest": (-3.4 * fill, 0, 0), "Spine": (1.2 * fill, 0, 0), "shrug": 4.5 * fill, "Hips@": (0, 0, 0.005 * fill), "look": (-1.5 * fill, 0, 0)}


def down(perform):
    """Tumbang: terpental, lututnya menyerah, jatuh bertumpu pada pedang, lalu mengangkat kepala sambil terengah."""
    jolt = pose(
        Hips=(-10, 0, -28), Hips_at=(0, 0.090, -0.082), Spine=(-9, 0, -7), Chest=(-15, 4, -10), look=(-16, 0, -10),
        arm_R=sword((-0.460, 0.000, 0.860), (-0.72, -0.46, -0.40), (-0.2, -0.5, -1), (-0.6, 0.7, 0.2)),
        arm_L=palm((0.350, -0.260, 1.040), (0.45, -0.55, 0.70), (0.5, 0.2, 0.8), (0.8, 0.4, -0.2)), grip_L=0.1, glow=(0.6, 0, 0))
    buckle = pose(
        Hips=(4, 0, -22), Hips_at=(0.004, 0.105, -0.205), Spine=(7, 0, -5), Chest=(8, 0, -6), look=(20, 0, -5),
        arm_R=sword((-0.420, -0.230, 0.900), (-0.35, -0.55, -0.72), (0, -0.8, 0.5), (-0.8, 0.4, 0.0)),
        arm_L=palm((0.310, -0.300, 0.760), (0.20, -0.85, -0.10), (0.5, 0.0, 0.8), (0.8, 0.4, 0)), grip_L=0.2, glow=(0.5, 0, 0))
    thud = pose(KNEEL, Hips=(16, 0, -13), Hips_at=(0.012, 0.056, -0.402), Spine=(15, 0, -2), Chest=(16, 0, 0), look=(42, 0, 0))
    limp = pose(KNEEL, look=(45, 0, 0))
    sag = pose(KNEEL, Hips_at=(0.012, 0.068, -0.396), Chest=(16, 0, 0), look=(45, 0, -3), glow=(0.12, 0, 0))
    return perform({0: STANCE, 2.4: jolt, 8: buckle, 13.5: thud, 17: limp, 22: sag, 25: sag, 35: LIFTED, 126: LIFTED}, order={**JOLT, "arm": (1.2, 5, 0.6, 0.8), "hand": (1.6, 5, 0.6, 0.8)},
                   life=lambda f: pant(f, 54, 36, 1.8),
                   steps={".R": [(0, *RIGHT), (2, *RIGHT), (11, *KNEEL_RIGHT)], ".L": [(0, *LEFT), (6, *LEFT), (12, *KNEEL_LEFT)]})


def rise(perform):
    """Bangkit dari berlutut: berat badan maju ke kaki depan, mendorong dengan pedang, baru berdiri."""
    lean = pose(LIFTED, Hips=(24, 0, -14), Hips_at=(0.026, -0.030, -0.365), Spine=(13, 0, -2), Chest=(12, 0, 0), look=(10, 0, 0), glow=(0.8, 0, 0))
    push = pose(LIFTED, Hips=(22, 0, -18), Hips_at=(0.022, -0.030, -0.190), Spine=(12, 0, -4), Chest=(10, 0, -3), look=(8, 0, 0), glow=(1.2, 0, 0),
                arm_L=palm((0.180, -0.260, 0.600), (-0.05, -0.85, -0.50), (0.4, -0.35, 0.85), (0.9, 0.3, 0.0)))
    tall = pose(
        Hips=(5, 0, -20), Hips_at=(0.004, 0.012, -0.050), Spine=(2, 0, -6), Chest=(-1, 0, -6), look=(0, 0, -2),
        arm_R=sword((-0.330, -0.220, 0.800), (-0.20, -0.88, -0.40), (0, -0.4, -1), (-0.8, 0.4, -0.1)), glow=(1.6, 0, 0))
    return perform({0: LIFTED, 6: lean, 12: push, 19: tall, 28: STANCE}, after=4, life=None,
                   steps={".R": [(0, *KNEEL_RIGHT), (7, *KNEEL_RIGHT), (16, *RIGHT)], ".L": [(0, *KNEEL_LEFT), (17, *KNEEL_LEFT), (22, *LEFT)]})


def faint(perform):
    """Kalah: tenaganya habis, kepalanya terkulai, tangan kirinya jatuh, dan bara pedangnya padam."""
    slump = pose(KNEEL, Hips_at=(0.012, 0.072, -0.398), Spine=(14, 0, -2), Chest=(15, -2, 0), look=(46, -5, 2), glow=(0.15, 0, 0))
    limp = pose(KNEEL, Hips=(15, 2, -13), Hips_at=(0.018, 0.080, -0.408), Spine=(15, 3, -2), Chest=(17, 6, -4), look=(45, 13, -8), glow=(0, 0, 0),  # rebah ke kiri, sisi yang tidak ditopang pedang
                arm_L=palm((0.285, -0.160, 0.315), (0.05, -0.35, -0.93), (0.9, -0.3, 0.1), (0.8, 0.6, 0.0)), grip_L=0.2)
    return perform({0: KNEEL, 9: slump, 24: limp, 130: limp}, steps={".R": [(0, *KNEEL_RIGHT)], ".L": [(0, *KNEEL_LEFT)]},
                   life=lambda f: pant(f, 46, 84, 0.9))


def win(perform):
    """Menang: abu di pedang dikibaskan, lalu pedangnya disandarkan di bahu dan tangan kirinya di pinggang."""
    draw = pose(
        Hips=(5, 0, -10), Hips_at=(0, 0.012, -0.076), Chest=(2, 0, 2), look=(3, 0, -1),
        arm_R=sword((-0.090, -0.390, 0.960), (0.42, -0.60, 0.68), (-0.5, -0.7, -0.4), (-0.8, 0.1, -0.5)), glow=(2, 0, 0))
    flick = pose(
        Hips=(7, 0, -30), Hips_at=(-0.008, 0.012, -0.090), Spine=(4, 0, -9), Chest=(4, 0, -14), look=(4, 0, -4),
        arm_R=sword((-0.450, -0.150, 0.800), (-0.62, -0.74, -0.30), (-0.4, 0.4, -0.8), (-0.6, 0.6, 0.1)),
        arm_L=palm((0.230, -0.270, 0.900), (-0.30, -0.80, 0.20), (0.7, -0.3, 0.6)), glow=(3, 0, 0))
    calm = pose(flick, Hips=(5, 0, -24), Hips_at=(-0.006, 0.014, -0.070), Chest=(2, 0, -11), look=(2, 0, -3), glow=(2.4, 0, 0))
    twirl = pose(
        Hips=(2, 0, -6), Hips_at=(-0.012, 0.008, -0.036), Spine=(0, 0, -4), Chest=(-1, 0, -6), look=(-2, 1, -2),
        arm_R=sword((-0.400, -0.260, 1.000), (-0.60, -0.20, 0.78), (-0.3, -0.9, -0.3), (-0.8, 0.1, -0.5)),
        arm_L=palm((0.300, -0.130, 0.760), (-0.30, -0.60, -0.70), (0.8, -0.3, 0.5), (0.9, 0.45, 0.1)), grip_L=0.6, glow=(1.8, 0, 0))
    rest = pose(
        Hips=(0, 3.5, 8), Hips_at=(-0.028, 0.005, -0.014), Spine=(-2, -3, -2), Chest=(-3, -2, -4), look=(-6, 4, -2),
        arm_R=sword((-0.355, -0.225, 1.005), (0.08, 0.77, 0.63), (0.1, -0.7, 0.7), (-0.8, 0.0, -0.6)),
        arm_L=palm((0.285, -0.075, 0.785), (-0.60, -0.55, -0.45), (0.6, -0.35, 0.65), (0.9, 0.45, 0.1)), grip_L=0.7, glow=(1.6, 0, 0))

    def life(f):  # dari frame 46 berulang tiap 168 frame
        gentle = alive(f - 46, 84, 1.3, 168, 1.3)
        force = max(0, min((f - 22) / 24, 1))
        return {key: value * force if key == "shrug" else tuple(v * force for v in value) for key, value in gentle.items()}
    return perform({0: STANCE, 4: draw, 8: flick, 15: calm, 22: twirl, 30: rest, 214: rest}, life=life,
                   steps={".L": [(0, *LEFT), (14, *LEFT), (20, 0.030, -0.045, 14)], ".R": [(0, *RIGHT), (20, *RIGHT), (27, -0.020, 0.030, -16)]})


def use(perform):
    """Memakai barang: merogoh saku di pinggang kiri, meneguknya, lalu mengembuskan napas lega."""
    reach = pose(
        Hips=(5, 2, -15), Hips_at=(0.006, 0.020, -0.066), Spine=(4, 2, -2), Chest=(4, 3, 2), look=(24, 3, 15),
        arm_L=palm((0.285, 0.000, 0.720), (-0.35, 0.10, -0.92), (0.85, 0.45, -0.2), (0.75, 0.65, 0.1)), grip_L=0.15)
    grab = pose(reach, arm_L=palm((0.275, -0.010, 0.735), (-0.35, 0.05, -0.92), (0.85, 0.45, -0.2), (0.75, 0.65, 0.1)), grip_L=0.75)
    raised = pose(
        Hips=(2, 0, -15), Hips_at=(0, 0.020, -0.050), Spine=(2, 0, -4), Chest=(-2, 0, -3), look=(-12, 0, -3),
        arm_L=palm((0.080, -0.275, 1.215), None, (0.45, -0.80, 0.35), (0.9, -0.1, -0.5)), grip_L=0.75)
    sip = pose(raised, Hips_at=(0, 0.026, -0.048), Chest=(-6, 0, -3), look=(-25, 0, -3),
               arm_L=palm((0.050, -0.188, 1.292), None, (0.45, -0.75, 0.45), (0.9, -0.15, -0.35)))
    lower = pose(
        Hips=(5, 0, -18), Hips_at=(0, 0.018, -0.074), Spine=(5, 0, -5), Chest=(5, 0, -4), look=(5, 0, -2),
        arm_L=palm((0.235, -0.280, 0.880), (-0.35, -0.75, 0.15), (0.75, -0.35, 0.55)), grip_L=0.6)

    def swallow(f):  # dua teguk
        gulp = sum(math.exp(-((f - at) / 1.6) ** 2) for at in (24, 29))
        return {"look": (3.2 * gulp, 0, 0), "shrug": 3.5 * breath((f - 30) / 26) if 30 < f < 56 else 0}
    return perform({0: STANCE, 6: reach, 9: grab, 17: raised, 21: sip, 31: sip, 38: lower, 50: STANCE}, after=5, life=swallow)


def hop(perform):
    """Melompat mundur ke tempat semula tanpa berpaling dari lawan. Gesernya dikerjakan game dari frame 4 sampai 15."""
    crouch = pose(
        Hips=(14, 0, -16), Hips_at=(0, -0.010, -0.150), Spine=(8, 0, -5), Chest=(8, 0, -5), look=(4, 0, -2),
        arm_L=palm((0.300, -0.060, 0.700), (0.05, -0.50, -0.85), (0.9, -0.2, 0.2), (0.6, 0.8, 0)))
    air = pose(
        Hips=(12, 0, -24), Hips_at=(0, 0.000, 0.090), Spine=(6, 0, -7), Chest=(5, 0, -7), look=(8, 0, -2),
        arm_R=sword((-0.390, -0.180, 0.800), (-0.40, -0.84, -0.32), (0, -0.4, -1), (-0.8, 0.5, 0.1)),
        arm_L=palm((0.335, -0.270, 0.930), (0.25, -0.85, -0.10), (0.7, 0.1, 0.7), (0.8, 0.4, -0.1)), grip_L=0.2, glow=(1.6, 0, 0))
    land = pose(
        Hips=(11, 0, -24), Hips_at=(0, 0.040, -0.150), Spine=(7, 0, -7), Chest=(8, 0, -7), look=(5, 0, -2),
        arm_L=palm((0.270, -0.270, 0.800), (0.00, -0.85, -0.25), (0.7, -0.1, 0.6)))

    def leap(f, spot, tuck, late):  # telapak: menolak, terlipat selagi melayang, mendarat dengan ujung kaki
        x, y, turn = spot
        up = math.sin(math.pi * min(max((f - 4.5 - late) / 10, 0), 1))
        tilt = 30 * math.exp(-((f - 5 - late) / 2.0) ** 2) + 18 * math.exp(-((f - 14.5 - late) / 2.0) ** 2) + 12 * up
        return plant(SOLE, x, y - 0.06 * up, turn, tilt, tuck * up)
    return perform({0: STANCE, 3.5: crouch, 6: pose(air, Hips_at=(0, 0, 0.010)), 9.5: air, 13: pose(air, Hips_at=(0, 0.010, 0.000)), 16.5: land, 26: STANCE}, after=4, life=None,
                   steps=lambda f: {"foot.L": leap(f, LEFT, 0.170, 0.8), "foot.R": leap(f, RIGHT, 0.150, 0)})


def float_(perform):
    """Jatuh telentang pelan di langit kota, untuk menu. Rebah dengan kepala ke +Y; tangan dan kaki melayang sendiri-sendiri."""
    def at(t):
        a, b, c = wave(t), wave(t, 0.25), wave(2 * t, 0.1)
        return pose(
            Hips=(-74 + 2.5 * a, 6 * b, 0), Hips_at=(0, 0, 0.016 * a), Spine=(-6 + 1.5 * c, 0, 3 * b), Chest=(-9 + 2.5 * wave(t, -0.08), 0, 3 * wave(t, 0.17)), look=None,
            Neck=(-4, 0, 4), Head=(-10 + 3 * wave(t, 0.13), 4, 12 + 3 * wave(t, -0.15)),
            knee_L=(0, 0, 0.35), knee_R=(0, 0, 0.35),
            arm_R=sword((-0.520 + 0.020 * wave(t, 0.10), 0.330, 1.080 + 0.045 * wave(t, -0.12)), (-0.42 + 0.06 * b, 0.30, 0.86), (-0.3, -0.9, 0.1), (-0.8, 0.4, -0.5)),
            arm_L=palm((0.225 + 0.022 * wave(t, -0.10), 0.180 + 0.025 * wave(t, 0.30), 1.205 + 0.040 * wave(t, 0.05)), (-0.10 + 0.08 * a, -0.32, 0.94), (0.35, 0.90, 0.25), (0.9, 0.35, -0.2)),
            grip_R=0.85, grip_L=0.16 + 0.10 * wave(t, -0.2), glow=(2.4 + 0.8 * a, 0, 0))

    def feet(f):
        t = f / 180
        return {"foot.L": ((0.050 + 0.010 * wave(t, 0.4), -0.520 + 0.022 * wave(t, 0.2), 0.930 + 0.034 * wave(t, -0.05)), (-62 + 5 * wave(t, 0.35), 0, 8)),
                "foot.R": ((-0.065, -0.590 + 0.020 * wave(t, 0.6), 0.615 + 0.040 * wave(t, 0.32)), (-88 + 6 * wave(t, 0.75), 0, -10))}
    poses = {f: at(f / 180) for f in range(0, 180, 3)}
    return perform({**poses, 180: poses[0]}, loop=True, life=None, steps=feet)


CLIPS = {
    "Idle": idle, "Stand": stand, "Walk": walk, "Run": run, "Slash": slash, "Skill": skill, "Guard": guard, "Block": block, "Hit": hit, "Down": down, "Rise": rise,
    "Faint": faint, "Hop": hop, "Win": win, "Use": use, "Float": float_,
}


class HosseiPoser(Performer):
    SOLE, HOLDS, BLADE = SOLE, (".R",), 0.906
    HANG = 0.75        # seberapa tegak kain menggantung saat badannya condong
    CLEAR = 0.128      # jarak ponco depan dari sumbu paha

    def dress(self, pose, body):
        """Kain dan rambut jatuh menurut arah badan: tidak menembus badan, dan ponco depan tersampir di atas paha yang terangkat."""
        chest_at, chest, _ = body["Chest"]
        down = chest.inverted() @ Vector((0, 0, -1))
        lean, side = math.degrees(math.atan2(-down.y, -down.z)), math.degrees(math.atan2(down.x, -down.z))
        hang = self.HANG * smooth(72, 48, abs(lean))  # rebah di udara: tidak ada arah jatuh
        front, back, roll = min(-hang * lean, 3), max(-hang * lean, -3), max(-14, min(-hang * side, 14))
        knees = {s: (body["UpperLeg" + s][0], self.knee(s, pose, body), self._ankle(s, pose)) for s in (".L", ".R")}
        gaze = pose["Neck"] @ pose["Head"] @ Vector((0, -1, 0))
        turn = math.degrees(math.atan2(gaze.x, -gaze.y))
        for s in (".L", ".R"):
            lift = self._over_thighs(s, front, roll, chest_at, chest, knees)
            pose["PonchoFront" + s], pose["PonchoFrontTip" + s] = (lift, roll, 0), ((front - lift) * 0.5, 0, 0)
            pose["PonchoBack" + s] = (back, roll, 0)
            pose["HairSide" + s] = (0.8 * front, 0.5 * roll, 0.4 * turn)
            pose["HairBack" + s] = (0.66 * back, 0.5 * roll, 0.25 * turn)
        pose["Sheath"] = (0.5 * back, 0, 0)
        return pose

    def _over_thighs(self, side, front, roll, chest_at, chest, legs):
        """Putaran ponco depan yang paling jatuh tanpa masuk ke kaki."""
        root, middle = (self.rest[name + side].translation for name in ("PonchoFront", "PonchoFrontTip"))
        tip = self.bones["PonchoFrontTip" + side].tail_local

        def clear(lift):
            upper = chest @ spin((lift, roll, 0))
            at = chest_at + chest @ (root - self.rest["Chest"].translation)
            bend = at + upper @ (middle - root)
            end = bend + upper @ (spin(((front - lift) * 0.5, 0, 0)) @ (tip - middle))
            return all(from_line(point, *bone) > room for point in (bend, (bend + end) / 2, end)
                       for hip, knee, ankle in legs.values() for bone, room in (((hip, knee), self.CLEAR), ((knee, ankle), 0.105)))
        if clear(front):
            return front
        low, high = front, -100.0
        for _ in range(12):
            middle_lift = (low + high) / 2
            low, high = (low, middle_lift) if clear(middle_lift) else (middle_lift, high)
        return high


def from_line(point, a, b):
    """Jarak titik ke ruas garis a-b."""
    along = b - a
    t = min(max((point - a).dot(along) / along.length_squared, 0), 1)
    return (point - a - along * t).length


def rig_hossei(collection, root, objects):
    rig = build_rig("Hossei_Rig", bones(), collection, root)
    add_leg_ik(rig)
    for name in SWAY:  # ikut ke game sebagai panjang lengan ayunnya
        rig.data.bones[name]["length"] = rig.data.bones[name].length
    for ob in objects:
        part = ob.name.removeprefix("Hossei_")
        bind(ob, rig, WEIGHTS[part], RIGID_BELOW.get(part, 0))
    animate(rig)
    return rig


def animate(rig, only=None):
    """Tulis semua klip ke rig, atau yang disebut di `only` saja."""
    poser = HosseiPoser(rig)
    actions = {}
    for name, make in CLIPS.items():
        if only and name not in only:
            continue
        actions[name] = make(lambda *args, name=name, **more: poser.perform(name, *args, **more))
        print(f"KLIP {name}: {int(actions[name].frame_end)} frame, pinggul terpaksa turun {poser.sunk * 100:.1f} cm")
    poser.rest_on(actions.get("Idle") or next(iter(actions.values())))
    return actions
