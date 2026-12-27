"""Menghidupkan pose: dari beberapa pose kunci jadi gerakan yang mengalir, dihitung tiap frame.

Yang membuat gerakan terlihat seperti manusia, bukan robot yang berpindah pose:
    mengalir     pose yang cuma dilewati tidak membuatnya berhenti (Track)
    bergiliran   pinggul duluan, lalu dada, lengan, dan paling akhir pedangnya (ORDER)
    memantul     tiap bagian berhenti seperti pegas, jadi masih ada ayunan sisa (spring)
    melingkar    tangan mengitari bahu, bukan lurus dari titik ke titik
    menapak      telapak diam di tanah sampai ia melangkah, lalu menggulung dari tumit ke ujung (Steps)
    bernapas     badan tidak pernah benar-benar beku (alive)
"""
import math

import numpy as np
from mathutils import Quaternion, Vector

from rigging import FPS, Poser, smooth, spin

STILL = Quaternion()
LEGS = 0.995  # kaki tidak pernah lurus terkunci
ORDER = {  # bagian: (menyusul sekian frame, getaran per detik, redaman 0-1, sigap 0-1)
    "Hips@": (0.0, 5.0, 0.95, 1.0),
    "Hips": (0.0, 5.0, 0.85, 1.0),
    "Spine": (0.7, 5.0, 0.80, 1.0),
    "Chest": (1.4, 5.0, 0.72, 1.0),
    "Shoulder": (1.6, 5.0, 0.72, 1.0),
    "look": (0.8, 3.6, 0.85, 0.8),
    "arm": (2.0, 5.5, 0.68, 0.8),
    "hand": (2.8, 5.0, 0.62, 0.8),
    "grip": (1.0, 5.0, 0.90, 1.0),
    "glow": (0.0, 6.0, 1.00, 1.0),
}
BODY = ("Hips", "Spine", "Chest", "Shoulder.L", "Shoulder.R")


def ease(t):
    """0 ke 1 dengan percepatan yang ikut halus, seperti tangan yang meraih sesuatu."""
    t = min(max(t, 0.0), 1.0)
    return t * t * t * (10 - 15 * t + 6 * t * t)


def wave(turns, shift=0.0):
    return math.sin(math.tau * (turns + shift))


def breath(turns):
    """Isi dada 0-1; menarik napas lebih cepat daripada mengembuskannya, dan ada jeda sebelum napas berikutnya."""
    t = turns % 1
    return ease(t / 0.38) if t < 0.38 else 1 - ease((t - 0.38) / 0.52)


class Track:
    """Kurva lewat semua kunci {frame: angka atau deret angka}: terus melaju di kunci yang searah, melambat di titik balik.

    loop: panjang satu putaran, supaya ujungnya menyambung. turns: nilainya Quaternion.
    """

    def __init__(self, keys, loop=None, turns=False):
        at, values = zip(*sorted(keys.items()))
        values = [np.atleast_1d(np.array(value, float)) for value in values]
        if loop:
            at, values = [f + loop * lap for lap in (-1, 0, 1) for f in at], values * 3
        if turns:  # Quaternion q dan -q sama; pilih yang terdekat dari sebelumnya
            for i in range(1, len(values)):
                values[i] = values[i] if values[i] @ values[i - 1] >= 0 else -values[i]
        self.at, self.values = np.array(at, float), np.array(values)
        self.slope = np.zeros_like(self.values)
        if len(at) > 2:
            gap = np.diff(self.at)[:, None]
            rate = np.diff(self.values, axis=0) / gap
            before, after = 2 * gap[1:] + gap[:-1], gap[1:] + 2 * gap[:-1]
            with np.errstate(divide="ignore", invalid="ignore"):
                self.slope[1:-1] = np.where(rate[:-1] * rate[1:] > 0, (before + after) / (before / rate[:-1] + after / rate[1:]), 0)

    def __call__(self, frame):
        if len(self.at) == 1:
            return self.values[0]
        i = min(max(int(np.searchsorted(self.at, frame, "right")) - 1, 0), len(self.at) - 2)
        gap = self.at[i + 1] - self.at[i]
        t = min(max((frame - self.at[i]) / gap, 0.0), 1.0)
        a, b = t * t * (3 - 2 * t), t * (1 - t)
        return (self.values[i] * (1 - a) + self.values[i + 1] * a
                + gap * b * (self.slope[i] * (1 - t) - self.slope[i + 1] * t))


def spring(goals, hertz, damping, alert, loop=False):
    """Ikuti deretan nilai seperti beban di ujung pegas: berangkat halus, lewat sedikit, lalu diam."""
    pull, parts = math.tau * hertz, 8
    dt = 1 / FPS / parts
    at, speed = goals[0].copy(), np.zeros_like(goals[0])
    for _ in range(4 if loop else 1):  # loop diputar beberapa kali sampai ujungnya bertemu
        path = []
        for i, goal in enumerate(goals):
            last = goals[i - 1] if i or loop else goal
            rate = (goal - last) * FPS
            for k in range(1, parts + 1):
                speed = speed + (pull * pull * (last + (goal - last) * k / parts - at) + 2 * damping * pull * (alert * rate - speed)) * dt
                at = at + speed * dt
            path.append(at.copy())
    return np.array(path)


def plant(sole, x, y, turn, tilt, lift=0.0):
    """Kontrol telapak di satu letak: jinjit (tilt +) bertumpu di ujung kaki, menengadah (tilt -) bertumpu di tumit."""
    pivot = sole[0 if tilt > 0 else 1]
    roll = spin((0, 0, turn)) @ (pivot - spin((tilt, 0, 0)) @ pivot)
    return (x + roll.x, y + roll.y, lift + roll.z), (tilt, 0, turn)


class Stride:
    """Jalur satu telapak sepanjang satu putaran jalan atau lari; fase 0 = saat menyentuh tanah.

    front   letaknya saat mendarat; travel = jarak yang ditempuh tanah selama ia menapak, keduanya di sumbu y
    duty    bagian putaran saat ia menapak
    tilt    {fase: jinjit}, lift = {fase: tinggi} selama terayun
    """

    def __init__(self, sole, front, travel, duty, tilt, lift, wide=0.0, turn=0.0):
        self.sole, self.front, self.travel, self.duty, self.wide, self.turn = sole, front, travel, duty, wide, turn
        self.tilt, self.lift = Track(tilt, 1), Track({0: 0, duty: 0, **lift}, 1)

    def __call__(self, phase, side):
        t = phase % 1
        if t < self.duty:
            y, lift = self.front + self.travel * t / self.duty, 0
        else:  # masih terbawa ke belakang sebentar, terayun ke depan, lalu ditarik mundur menyambut tanah
            rest = 1 - self.duty
            u, pull = (t - self.duty) / rest, self.travel / self.duty * rest
            y = self.front + self.travel * (1 - u * u * (3 - 2 * u)) + pull * u * (1 - u) * (1 - 2 * u)
            lift = max(float(self.lift(t)[0]), 0)
        return plant(self.sole, side * self.wide, y, side * self.turn, float(self.tilt(t)[0]), lift)

    def speed(self, frames):
        """Laju tanah dalam meter per detik kalau satu putaran selama `frames` frame."""
        return self.travel / (self.duty * frames / FPS)


class Steps:
    """Satu telapak kaki. pijakan: (frame, x, y, arah[, jinjit]); di antara dua pijakan yang berbeda letaknya ia melangkah.

    x dan y geseran dari pose diam; arah dan jinjit dalam derajat, lihat plant().
    """

    def __init__(self, spots, sole):
        self.sole = sole
        self.spots = spots = [(*spot, 0)[:5] for spot in spots]
        tilt = {}
        for (start, ax, ay, _, high), (end, bx, by, _, low) in zip(spots, spots[1:]):
            far = math.hypot(bx - ax, by - ay)
            if far < 1e-4:
                tilt.setdefault(start, high)
                tilt.setdefault(end, low)
                continue
            size, span = min(far / 0.22, 1.0), end - start
            forward = (ay - by) / far
            push, reach, land = (24, 32, -9) if forward > -0.3 else (-5, 10, 15)  # mundur: mendarat dengan ujung kaki
            tilt[start - 3] = high
            tilt[start] = high + push * size
            tilt[start + span * 0.30] = high * 0.5 + reach * size
            tilt[start + span * 0.85] = land * size
            tilt[end] = land * size * 0.6
            tilt[end + 3] = low
        tilt.setdefault(spots[0][0], spots[0][4])
        self.tilt = Track(tilt)

    def __call__(self, frame):
        spots = self.spots
        i = max(sum(spot[0] <= frame for spot in spots) - 1, 0)
        (start, ax, ay, a, _), (end, bx, by, b, _) = spots[i], spots[min(i + 1, len(spots) - 1)]
        t = (frame - start) / (end - start) if end > start else 0
        far, go = math.hypot(bx - ax, by - ay), ease(t)
        lift = (0.030 + 0.20 * far) * math.sin(math.pi * min(max(t, 0), 1) ** 0.85) ** 1.3 if far > 1e-4 else 0
        return plant(self.sole, ax + (bx - ax) * go, ay + (by - ay) * go, a + (b - a) * go, float(self.tilt(frame)[0]), lift)


def alive(frame, pace=84, deep=1.0, sway=168, drift=1.0):
    """Gerak kecil yang selalu ada: napas tiap `pace` frame, dan berat badan yang berpindah pelan tiap `sway` frame."""
    fill, side = breath(frame / pace), frame / sway
    return {
        "Hips@": (0.011 * drift * wave(side), 0.005 * drift * wave(2 * side, 0.2), 0.007 * deep * fill - 0.003 * drift * (1 - wave(2 * side, 0.25))),
        "Hips": (0, 0.7 * drift * wave(side, -0.04), 1.4 * drift * wave(side, -0.10)),
        "Spine": (0.8 * deep * fill, 0, 0), "Chest": (-2.6 * deep * fill, 0, 0.8 * drift * wave(side, -0.18)),
        "shrug": 3.2 * deep * fill, "look": (0.7 * deep * wave(frame / pace, -0.2), 0, 1.0 * drift * wave(side, 0.15)),
    }


class Flow:
    """Kurva dan pegas satu klip; semua bagian badan memakai panjang dan giliran yang sama."""

    def __init__(self, count, loop, order):
        self.count, self.loop, self.order = count, loop, {**ORDER, **order}

    def curve(self, part, keys, turns=False):
        late, track = self.order[part][0], Track(keys, self.count if self.loop else None, turns)
        return np.array([track((f - late) % self.count if self.loop else f - late) for f in range(self.count)])

    def settle(self, part, path, turns=False):
        path = spring(path, *self.order[part][1:], self.loop)
        return path / np.linalg.norm(path, axis=1)[:, None] if turns else path

    def __call__(self, part, keys, turns=False):
        return self.settle(part, self.curve(part, keys, turns), turns)


class Performer(Poser):
    """Poser untuk badan manusia. Tulang yang dipakai: Hips, Spine, Chest, Neck, Head, lengan, dan kaki."""

    SOLE = (Vector((0, -0.16, -0.08)), Vector((0, 0.07, -0.08)))  # ujung kaki dan tumit, dari pergelangan

    def perform(self, name, keys, *, steps=None, life=alive, loop=False, order=None, after=0):
        """Buat satu klip dari pose kunci.

        keys     {frame: pose}; frame = saat pinggulnya sampai, bagian lain menyusul menurut ORDER
        steps    {".L": [pijakan], ".R": [pijakan]}, lihat Steps; atau fungsi(frame) -> {"foot.L": ..., "foot.R": ...}
        life     fungsi(frame) -> gerak kecil di atasnya, lihat alive(); None = tanpa
        after    frame tambahan di ujung, supaya ayunan sisanya sempat habis
        Selain isi pose biasa: "look" = arah kepala di dunia, jadi wajah tetap ke sasaran walau badannya berputar;
        None = pakai "Neck" dan "Head" yang ikut dada.
        Tangan ikut dada, kecuali di pose yang menulis "plant.R": 1; di situ ia diam di dunia, misalnya bertumpu di pedang.
        Target tangan yang berisi "own": 1 ditulis seolah dadanya sedang tegak lurus.
        """
        end = max(keys)
        assert not loop or keys[end] is keys[0], f"{name}: frame terakhir harus pose pertama"
        poses = {f: self._with_shoulders(pose) for f, pose in keys.items() if not loop or f < end}
        flow = Flow(end if loop else end + after + 1, loop, order or {})
        frames = range(flow.count)

        def of(part, still):
            return {f: pose.get(part, still) for f, pose in poses.items()}

        extra = [life(f) if life else {} for f in frames]
        move = flow("Hips@", of("Hips@", (0, 0, 0))) + np.array([add.get("Hips@", (0, 0, 0)) for add in extra])
        spins = {bone: flow(bone.split(".")[0], {f: spin(turn) for f, turn in of(bone, (0, 0, 0)).items()}, True) for bone in BODY}
        bodies = []
        for f, add in enumerate(extra):
            shrug = add.get("shrug", 0)
            small = {**add, "Shoulder.L": (0, -shrug, 0), "Shoulder.R": (0, shrug, 0)}
            bodies.append(self._body({bone: Quaternion(path[f]) @ spin(small.get(bone, (0, 0, 0))) for bone, path in spins.items()}, move[f]))
        keyed = {f: self._body({bone: spin(pose.get(bone, (0, 0, 0))) for bone in BODY}, pose.get("Hips@", (0, 0, 0))) for f, pose in poses.items()}
        look = flow("look", {f: spin(pose["look"]) if pose.get("look") else keyed[f]["Chest"][1] @ spin(pose["Neck"]) @ spin(pose["Head"]) for f, pose in poses.items()}, True)
        arms = {side: self._arm_path(side, poses, keyed, bodies, flow) for side in (".L", ".R")}
        plain = {part: flow(part.split(".")[0], of(part, still)) for part, still in (("grip.L", 0), ("grip.R", 0), ("glow", (1, 1, 1)))}
        knees = {side: flow("Hips@", of("knee" + side, (0, 0, 0))) for side in (".L", ".R")}
        feet = steps if callable(steps) else self._feet(steps or {}, poses[min(poses)])

        solved, self.sunk = [], 0.0  # sunk: seberapa jauh pinggulnya terpaksa diturunkan, untuk diperiksa
        for f, body in enumerate(bodies):
            pose = {"Hips@": move[f], **feet(f), "glow": plain["glow"][f], **{grip: float(plain[grip][f][0]) for grip in ("grip.L", "grip.R")}}
            pose["Hips@"], body = self._within_reach(pose, body)
            pose.update({bone: body[bone][2] for bone in BODY})
            nod = body["Chest"][1].inverted() @ Quaternion(look[f]) @ spin(extra[f].get("look", (0, 0, 0)))
            pose["Neck"] = STILL.slerp(nod, 0.45)
            pose["Head"] = pose["Neck"].inverted() @ nod
            for side in (".L", ".R"):
                at, grip, elbow = arms[side][f]
                pose["arm" + side] = {"at": at, "grip": grip, "elbow": elbow}
                pose["knee" + side] = self._knee_aim(side, pose, body, knees[side][f])
            solved.append(self.solve(self.dress(pose, body)))
        at = list(frames)
        if loop:
            at, solved = [*at, end], [*solved, solved[0]]
        return self.record(name, at, solved, loop, handles=None)

    def dress(self, pose, body):
        """Tempat sebuah model menambah tulang yang mengikuti badannya, seperti kain."""
        return pose

    # ------------------------------------------------------------ badan

    def _body(self, spins, move):
        """Letak badan di dunia: {tulang: (pangkal, putaran dari pose diam, putaran dari induknya)}."""
        body = {}
        for bone in (*BODY, "UpperArm.L", "UpperArm.R", "UpperLeg.L", "UpperLeg.R"):
            up, at, own = self.bones[bone].parent.name, self.rest[bone].translation, spins.get(bone, STILL)
            if up in body:
                base, turn, _ = body[up]
                body[bone] = base + turn @ (at - self.rest[up].translation), turn @ own, own
            else:
                body[bone] = at + Vector(move), own, own
        return body

    def _within_reach(self, pose, body):
        """Turunkan pinggul kalau telapaknya terlalu jauh, supaya kaki yang menapak tidak terangkat dari tanah."""
        most, drop = LEGS * sum(self.bones[bone].length for bone in ("UpperLeg.L", "LowerLeg.L")), 0.0
        for side in (".L", ".R"):
            line = body["UpperLeg" + side][0] - self._ankle(side, pose)
            flat = line.x ** 2 + line.y ** 2
            if line.length > most and flat < most ** 2:
                drop = max(drop, line.z - math.sqrt(most ** 2 - flat))
        self.sunk = max(self.sunk, drop)
        down = Vector((0, 0, -drop))
        return Vector(pose["Hips@"]) + down, {bone: (at + down, turn, own) for bone, (at, turn, own) in body.items()}

    def _ankle(self, side, pose):
        return self.rest["IK_Foot" + side].translation + Vector(pose["foot" + side][0])

    def _knee_aim(self, side, pose, body, push):
        """Lutut mengarah di antara hadapan pinggul dan ujung kaki. Hasilnya geseran kontrol lutut."""
        hip, turn, _ = body["UpperLeg" + side]
        ankle, facing = self._ankle(side, pose), pose["foot" + side][1][2]
        front = turn @ Vector((0, -1, 0))
        toe = (facing - math.degrees(math.atan2(front.x, -front.y)) + 180) % 360 - 180
        goal = (hip + ankle) / 2 + turn @ (spin((0, 0, toe * 0.55)) @ Vector((0, -0.6, 0))) + Vector(push)
        return goal - self.rest["IK_Knee" + side].translation - Vector(pose["foot" + side][0]) * 0.5

    def knee(self, side, pose, body):
        """Letak lutut di dunia, sama dengan hasil kontrol IK-nya."""
        hip, ankle = body["UpperLeg" + side][0], self._ankle(side, pose)
        aim = self.rest["IK_Knee" + side].translation + Vector(pose["foot" + side][0]) * 0.5 + Vector(pose["knee" + side]) - hip
        line, a, b = ankle - hip, self.bones["UpperLeg" + side].length, self.bones["LowerLeg" + side].length
        far = min(line.length, (a + b) * 0.9999)
        line.normalize()
        out = (aim - line * aim.dot(line)).normalized()
        cos = (a * a + far * far - b * b) / (2 * a * far)
        return hip + line * a * cos + out * a * math.sqrt(max(0, 1 - cos * cos))

    def _feet(self, steps, first):
        """Langkah tiap kaki; kaki yang tidak ditulis diam di pijakan pose pertamanya."""
        walk = {}
        for side in (".L", ".R"):
            (x, y, _), (tilt, _, turn) = first["foot" + side]
            walk["foot" + side] = Steps(steps.get(side) or [(0, x, y, turn, tilt)], self.SOLE)
        return lambda frame: {foot: step(frame) for foot, step in walk.items()}

    # ------------------------------------------------------------ lengan

    def _natural(self, side, goal, line, out):
        """Isi "edge" atau "fingers" yang ditulis None: telapaknya lurus dengan lengan bawah, jadi pergelangannya tidak tertekuk."""
        if None not in (goal.get("edge", 0), goal.get("fingers", 0)):
            return goal
        a, b = (self.bones[bone + side].length for bone in ("UpperArm", "LowerArm"))
        far, along = min(line.length, (a + b) * 0.95), line.normalized()
        out = (out - along * out.dot(along)).normalized()
        cos = (a * a + far * far - b * b) / (2 * a * far)
        fore = along * far - along * a * cos - out * a * math.sqrt(max(0, 1 - cos * cos))
        return {**goal, "edge" if "blade" in goal else "fingers": fore}

    def _with_shoulders(self, pose):
        """Pangkal bahu ikut naik dan maju bersama tangannya; tanpa ini lengan seperti menempel di papan."""
        turn = self._body({bone: spin(pose.get(bone, (0, 0, 0))) for bone in BODY}, pose.get("Hips@", (0, 0, 0)))
        full = {}
        for side, out in ((".L", 1), (".R", -1)):
            goal = pose["arm" + side]
            line = Vector(goal["at"]) - (self.rest["UpperArm" + side].translation if goal.get("own") else turn["UpperArm" + side][0])
            line = line if goal.get("own") else turn["Chest"][1].inverted() @ line
            line /= sum(self.bones[bone + side].length for bone in ("UpperArm", "LowerArm"))
            up, fore = 24 * smooth(-0.35, 0.90, line.z), 18 * max(-line.y, -0.45) + 10 * max(-out * line.x, 0)
            full["Shoulder" + side] = (0, -out * up, -out * min(fore, 22))
        return {**full, **pose}

    def _stretch(self, far, most):
        """Lengan yang terjulur berhenti sebelum sikunya terkunci lurus, dan melambat menjelang batas itu."""
        top, soft = most * 0.985, most * 0.90
        return far if far < soft else top - (top - soft) * math.exp((soft - far) / (top - soft))

    def _arm_path(self, side, poses, keyed, bodies, flow):
        """Letak genggaman, arahnya, dan arah siku satu lengan di tiap frame."""
        way, far, grip, elbow, planted = {}, {}, {}, {}, {}
        for f, pose in poses.items():
            goal, body = pose["arm" + side], keyed[f]
            at, out = Vector(goal["at"]), Vector(goal["elbow"]).normalized()
            back, shoulder = body["Chest"][1].inverted(), body["UpperArm" + side][0]
            if goal.get("own"):
                back, shoulder = STILL, self.rest["UpperArm" + side].translation
            line = back @ (at - shoulder)
            hold = self.grip(side, self._natural(side, goal, at - shoulder, out))
            way[f], far[f], grip[f], elbow[f] = line.normalized(), line.length, back @ hold, back @ out
            if pose.get("plant" + side):
                planted[f] = at, hold, out
        way, far, elbow, grip = flow.curve("arm", way), flow.curve("arm", far), flow.curve("arm", elbow), flow.curve("hand", grip, True)
        ats, grips, elbows = [], [], []
        for f, body in enumerate(bodies):
            turn, hold = body["Chest"][1], np.array(body["Chest"][1] @ Quaternion(grip[f]))
            ats.append(body["UpperArm" + side][0] + turn @ (Vector(way[f]).normalized() * float(far[f][0])))
            elbows.append(turn @ Vector(elbow[f]).normalized())
            grips.append(-hold if grips and hold @ grips[-1] < 0 else hold)
        ats, elbows = flow.settle("arm", np.array(ats)), flow.settle("arm", np.array(elbows))
        grips = flow.settle("hand", np.array(grips), True)
        if planted:  # diam di dunia, dan berpindah halus dari atau ke gerakan yang ikut dada
            share = flow.curve("arm", {f: float(f in planted) for f in poses})
            spots = [Track({f: spot[i] for f, spot in planted.items()}, turns=i == 1) for i in range(3)]
            for f in range(flow.count):
                at, hold, out = (spot(f) for spot in spots)
                hold = -hold if hold @ grips[f] < 0 else hold
                ats[f], grips[f], elbows[f] = (a + (b - a) * share[f] for a, b in ((ats[f], at), (grips[f], hold), (elbows[f], out)))
        path = [(Vector(at), Quaternion(hold).normalized(), Vector(out)) for at, hold, out in zip(ats, grips, elbows)]
        if side in self.HOLDS:
            path = [(at, self._off_ground(at, hold, 1 - share[f][0] if planted else 1), out) for f, (at, hold, out) in enumerate(path)]
        return path

    BLADE, FLOOR = 0.0, 0.05  # panjang senjata dari genggaman, dan seberapa rendah ujungnya boleh turun

    def _off_ground(self, at, hold, force):
        """Angkat ujung senjata yang hampir menyentuh tanah; makin dekat makin tertahan."""
        blade = hold @ Vector((0, 1, 0))
        flat = Vector((blade.y, -blade.x, 0))
        if flat.length < 1e-3:
            return hold
        gap = (at.z + blade.z * self.BLADE - self.FLOOR) / 0.04
        lift = 0.04 * math.log1p(math.exp(-abs(gap))) - 0.04 * min(gap, 0)  # sama dengan softplus(gap) - gap
        to = min(max(blade.z + force * lift / self.BLADE, -1), 1)
        return Quaternion(flat, math.asin(to) - math.asin(min(max(blade.z, -1), 1))) @ hold
