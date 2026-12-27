"""Rig, bobot kulit, dan klip animasi untuk semua karakter game Nyala.

Alurnya: build_rig() membuat tulang, bind() menempelkan mesh, Poser menulis klip dari pose,
export_glb() mengirim hasilnya ke game/models.

Sumbu pose memakai sumbu dunia Blender saat karakter berdiri netral, jadi tidak perlu
memikirkan arah tiap tulang:
    x = menunduk ke depan (+), y = miring ke kiri karakter (+), z = menoleh ke kiri karakter (+)
"""
import math
import os

import bmesh
import bpy
from bpy_extras import anim_utils
from mathutils import Euler, Matrix, Quaternion, Vector

FPS = 30
GRIP = {"Fingers": 74, "FingerTips": 88, "Thumb": 38}  # derajat saat tangan mengepal penuh
MODELS = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "game", "models"))


def mirror(v):
    return Vector((-v[0], v[1], v[2]))


def other_side(name):
    return name[:-2] + ".R" if name and name.endswith(".L") else name


def smooth(a, b, x):
    """0 di a, 1 di b, halus di antaranya; a boleh lebih besar dari b."""
    t = min(max((x - a) / (b - a), 0.0), 1.0)
    return t * t * (3 - 2 * t)


def spin(turn):
    """Putaran pose jadi Quaternion: (x, y, z) derajat, atau Quaternion apa adanya."""
    return turn if isinstance(turn, Quaternion) else Euler([math.radians(a) for a in turn]).to_quaternion()


def frame(y, z):
    """Matriks 3x3 dengan sumbu y tepat dan sumbu z sedekat mungkin ke arah yang diminta."""
    y = Vector(y).normalized()
    x = y.cross(Vector(z)).normalized()
    return Matrix((x, y, x.cross(y))).transposed()


# ---------------------------------------------------------------- tulang

def build_rig(name, bones, collection, parent):
    """bones: (nama, induk, pangkal, ujung, arah sumbu z[, ikut_deform]).

    Nama berakhiran .L otomatis dapat pasangan .R yang dicerminkan.
    Root dan Glow selalu dibuat; posisi Glow (x, y, z) = terang kanal cahaya 0, 1, 2 di game.
    """
    data = bpy.data.armatures.new(name)
    rig = bpy.data.objects.new(name, data)
    rig.parent = parent
    collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")

    def add(bone, parent_name, head, tail, z, deform=True):
        eb = data.edit_bones.new(bone)
        eb.head, eb.tail = head, tail
        eb.align_roll(Vector(z))
        eb.use_deform = deform
        if parent_name:
            eb.parent = data.edit_bones[parent_name]

    base = ((0, 0, 0), (0, 0, 0.12), (0, 1, 0))
    add("Root", None, *base)
    add("Glow", "Root", *base)
    for bone, parent_name, head, tail, z, *deform in bones:
        add(bone, parent_name, head, tail, z, *deform)
        if bone.endswith(".L"):
            add(other_side(bone), other_side(parent_name), mirror(head), mirror(tail), mirror(z), *deform)
    bpy.ops.object.mode_set(mode="OBJECT")

    controls, joints = data.collections.new("Kontrol IK"), data.collections.new("Tulang")
    for bone in data.bones:
        (joints if bone.use_deform else controls).assign(bone)
    for pb in rig.pose.bones:
        pb.rotation_mode = "QUATERNION"
    data.display_type = "OCTAHEDRAL"
    rig.show_in_front = True
    return rig


def leg_bones(side_parent, hip, knee, ankle, toe, pole):
    """Kaki dua ruas + kontrol IK telapak (IK_Foot) dan arah lutut (IK_Knee)."""
    front = (0, -1, 0)
    return [
        ("UpperLeg.L", side_parent, hip, knee, front),
        ("LowerLeg.L", "UpperLeg.L", knee, ankle, front),
        ("Foot.L", "LowerLeg.L", ankle, toe, (0, 0, 1)),
        ("IK_Foot.L", "Root", ankle, toe, (0, 0, 1), False),
        ("IK_Knee.L", "Root", pole, Vector(pole) + Vector((0, 0, 0.06)), (0, 1, 0), False),
    ]


def add_leg_ik(rig):
    bones = rig.data.bones
    for s in (".L", ".R"):
        upper, lower = bones["UpperLeg" + s], bones["LowerLeg" + s]
        pole = bones["IK_Knee" + s].head_local
        along = upper.tail_local - upper.head_local
        plane = (lower.tail_local - upper.head_local).cross(pole - upper.head_local)
        toward = plane.cross(along)
        angle = upper.x_axis.angle(toward)
        if upper.x_axis.cross(toward).dot(along) > 0:
            angle = -angle
        ik = rig.pose.bones["LowerLeg" + s].constraints.new("IK")
        ik.target = ik.pole_target = rig
        ik.subtarget, ik.pole_subtarget = "IK_Foot" + s, "IK_Knee" + s
        ik.chain_count, ik.pole_angle = 2, angle
        turn = rig.pose.bones["Foot" + s].constraints.new("COPY_ROTATION")
        turn.target, turn.subtarget = rig, "IK_Foot" + s


# ---------------------------------------------------------------- kulit

def bind(ob, rig, weigh, rigid_below=0.0):
    """Bobot dari fungsi weigh(titik, tengah, ukuran) -> {tulang: bobot}, maksimal 4 tulang per titik.

    Potongan mesh yang lebih kecil dari rigid_below (gesper, saku, ring) memakai satu bobot dari
    titik tengahnya, jadi ikut bergerak tanpa melar.
    """
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    seen, weights = set(), {}
    for start in bm.verts:
        if start in seen:
            continue
        piece, queue = [], [start]
        seen.add(start)
        while queue:
            v = queue.pop()
            piece.append(v)
            for e in v.link_edges:
                w = e.other_vert(v)
                if w not in seen:
                    seen.add(w)
                    queue.append(w)
        lo = Vector([min(v.co[i] for v in piece) for i in range(3)])
        hi = Vector([max(v.co[i] for v in piece) for i in range(3)])
        middle, size = (lo + hi) / 2, hi - lo
        rigid = max(size) < rigid_below
        for v in piece:
            weights[v.index] = weigh(middle if rigid else v.co.copy(), middle, size)
    bm.free()

    groups = {}
    for index, raw in weights.items():
        best = sorted(((w, b) for b, w in raw.items() if w > 0.02), reverse=True)[:4]
        total = sum(w for w, _ in best)
        assert total > 0, f"{ob.name}: titik {index} tanpa bobot"
        for w, b in best:
            assert b in rig.data.bones, f"{ob.name}: tulang {b} tidak ada"
            if b not in groups:
                groups[b] = ob.vertex_groups.new(name=b)
            groups[b].add([index], w / total, "REPLACE")
    modifier = ob.modifiers.new("Rig", "ARMATURE")
    modifier.object = rig
    ob.parent = rig


def add_shapes(ob, shapes):
    """Bentuk tambahan (shape key) dari letak semua titiknya: {nama: [titik, ...]}. Di game jadi ekspresi."""
    ob.shape_key_add(name="Tenang", from_mix=False)
    for name, points in shapes.items():
        key = ob.shape_key_add(name=name, from_mix=False)
        key.value = 0
        for spot, co in zip(key.data, points, strict=True):
            spot.co = co


def blend(a, b, t):
    """Bobot campuran dua tulang: t=0 penuh a, t=1 penuh b."""
    return {a: 1 - t, b: t}


def hold(ob, rig, bone, collection):
    """Tempelkan senjata (bingkai: bilah +Z, mata +X) ke tulang, untuk dilihat di Blender."""
    grip = bpy.data.objects.new(ob.name + "_Pegangan", None)
    grip.empty_display_size = 0.05
    collection.objects.link(grip)
    follow = grip.constraints.new("COPY_TRANSFORMS")
    follow.target, follow.subtarget = rig, bone
    ob.parent = grip
    ob.rotation_euler.x = -math.pi / 2


# ---------------------------------------------------------------- pose dan klip

def pair(name, turn):
    """Putaran simetris untuk pasangan tulang .L dan .R."""
    x, y, z = turn
    return {name + ".L": (x, y, z), name + ".R": (x, -y, -z)}


def cycle(length, step, pose_at):
    """Klip loop dari fungsi pose_at(t), t berjalan 0..1."""
    poses = {f: pose_at(f / length) for f in range(0, length, step)}
    poses[length] = poses[0]
    return poses


class Poser:
    """Mengubah pose yang ditulis dengan sumbu dunia menjadi key animasi per tulang.

    Isi pose (semua opsional):
        "Tulang": (x, y, z)            putaran derajat, atau Quaternion
        "Tulang@": (x, y, z)           geseran meter
        "arm.R": dict(...)             tangan diarahkan ke target, lihat _aim_arm
        "foot.L": (geser, putar)       kontrol IK telapak kaki
        "knee.L": (x, y, z)            geseran arah lutut
        "grip.L": 0..1                 jari terbuka sampai mengepal
        "glow": (a, b, c)              terang tiap kanal cahaya
    """

    def __init__(self, rig):
        self.rig, self.bones = rig, rig.data.bones
        self.rest = {b.name: b.matrix_local.copy() for b in self.bones}
        rig.animation_data_create()

    def _local(self, name):
        parent = self.bones[name].parent
        return self.rest[parent.name].inverted() @ self.rest[name] if parent else self.rest[name]

    def _turned(self, name, turn, move):
        rest = self.rest[name].to_3x3()
        basis = (rest.inverted() @ spin(turn).to_matrix() @ rest).to_4x4()
        basis.translation = rest.inverted() @ Vector(move)
        return basis

    def solve(self, pose):
        basis, world = {}, {}
        for bone in self.bones:  # urutan data.bones selalu induk dulu
            name = bone.name
            if name not in basis:
                turn, move = pose.get(name, (0, 0, 0)), pose.get(name + "@", (0, 0, 0))
                if name == "Glow":
                    move = self.rest[name].to_3x3() @ Vector(pose.get("glow", (1, 1, 1)))
                if name.startswith("IK_Foot"):
                    move, turn = pose.get("foot" + name[-2:], ((0, 0, 0), (0, 0, 0)))
                if name.startswith("IK_Knee"):
                    foot = pose.get("foot" + name[-2:], ((0, 0, 0), (0, 0, 0)))
                    move = Vector(foot[0]) * 0.5 + Vector(pose.get("knee" + name[-2:], (0, 0, 0)))
                basis[name] = self._turned(name, turn, move)
                if name[:-2] in GRIP:  # jari menutup lewat sumbu x tulangnya sendiri
                    close = math.radians(GRIP[name[:-2]] * pose.get("grip" + name[-2:], 0))
                    basis[name] = Matrix.Rotation(-close, 4, "X")
            up = world[bone.parent.name] if bone.parent else Matrix.Identity(4)
            world[name] = up @ self._local(name) @ basis[name]
            side = name[-2:]
            if name.startswith("Shoulder") and "arm" + side in pose:
                self._aim_arm(side, pose["arm" + side], world, basis)
        return basis

    def grip(self, side, goal):
        """Arah genggaman dari sebuah target tangan, sebagai Quaternion:
            grip           sudah jadi
            blade + edge   arah bilah dan mata pedang (tangan memegang senjata)
            fingers + back arah jari dan punggung tangan (tangan kosong)
        """
        if "grip" in goal:
            return goal["grip"]
        if "blade" in goal:
            y = Vector(goal["blade"]).normalized()
            x = Vector(goal["edge"])
            x = (x - y * x.dot(y)).normalized()
            return Matrix((x, y, x.cross(y))).transposed().to_quaternion()
        hand, weapon = (self.rest[bone + side].to_3x3() for bone in ("Hand", "Weapon"))
        return (frame(goal["fingers"], goal["back"]) @ hand.inverted() @ weapon).to_quaternion()

    def _aim_arm(self, side, goal, world, basis):
        """goal: at = titik genggam, elbow = arah siku, dan arah genggamannya, lihat grip()."""
        upper, lower, hand, weapon = "UpperArm" + side, "LowerArm" + side, "Hand" + side, "Weapon" + side
        grip = self.grip(side, goal).to_matrix().to_4x4()
        grip.translation = goal["at"]
        held = grip @ (self.rest[hand].inverted() @ self.rest[weapon]).inverted()

        shoulder = (world["Shoulder" + side] @ self._local(upper)).translation
        a, b = self.bones[upper].length, self.bones[lower].length

        def bend(target):
            line = target.translation - shoulder
            dist = self._stretch(line.length, a + b)
            line.normalize()
            out = Vector(goal["elbow"])
            out = (out - line * out.dot(line)).normalized()
            cos = (a * a + dist * dist - b * b) / (2 * a * dist)
            return line, out, shoulder + line * a * cos + out * a * math.sqrt(max(0, 1 - cos * cos)), shoulder + line * dist

        target = held
        line, out, elbow, wrist = bend(target)
        for _ in range(3 if side in self.HOLDS else 0):  # letak pergelangan dan arah lengan bawah saling mempengaruhi
            target = self._ease_wrist(held, grip.translation, wrist - elbow)
            line, out, elbow, wrist = bend(target)
        target.translation = wrist
        hinge = -line.cross(out)

        rest_dir = [(self.bones[n].tail_local - self.bones[n].head_local).normalized() for n in (upper, lower)]
        rest_hinge = rest_dir[0].cross(rest_dir[1]).normalized()
        previous = world["Shoulder" + side]
        for name, start, along, rest_along in ((upper, shoulder, elbow - shoulder, rest_dir[0]),
                                               (lower, elbow, wrist - elbow, rest_dir[1])):
            turn = frame(along, hinge) @ frame(rest_along, rest_hinge).inverted()
            posed = (turn @ self.rest[name].to_3x3()).to_4x4()
            posed.translation = start
            basis[name] = (previous @ self._local(name)).inverted() @ posed
            basis[name].translation = (0, 0, 0)
            previous = posed
        basis[hand] = (previous @ self._local(hand)).inverted() @ target
        basis[hand].translation = (0, 0, 0)
        if side in self.HOLDS:
            basis[weapon] = (target @ self._local(weapon)).inverted() @ grip
            basis[weapon].translation = (0, 0, 0)

    HOLDS = ()  # sisi yang gagang senjatanya boleh miring di dalam genggaman

    def _stretch(self, far, most):
        """Jarak bahu ke pergelangan untuk tangan yang diminta sejauh `far`, dengan lengan sepanjang `most`."""
        return min(far, most * 0.998)

    def _ease_wrist(self, hand, at, forearm):
        """Kurangi tekukan pergelangan: tangan bergeser di gagang, sementara arah senjatanya tetap.

        Paling jauh LEAN derajat miring melintang telapak dan ROLL derajat mengitari gagangnya.
        """
        turn = hand.to_3x3()
        axis, angle = turn.col[1].rotation_difference(forearm).to_axis_angle()
        slip = Vector()
        for own, most in ((turn.col[2], self.LEAN), (turn.col[0], self.ROLL)):
            slip += own * most * math.tanh(math.degrees(angle) * axis.dot(own) / most)
        move = Quaternion(slip, math.radians(slip.length)) if slip.length > 1e-6 else Quaternion()
        eased = (move.to_matrix() @ turn).to_4x4()
        eased.translation = Vector(at) + move @ (hand.translation - Vector(at))
        return eased

    LEAN, ROLL = 28, 40

    def clip(self, name, poses, loop=False):
        """poses: {frame: pose}. Klip loop otomatis ditutup dengan pose pertama di frame terakhir."""
        frames = sorted(poses)
        if loop:
            assert poses[frames[-1]] is poses[frames[0]], f"{name}: frame terakhir harus pose pertama"
        return self.record(name, frames, [self.solve(poses[f]) for f in frames], loop)

    def record(self, name, frames, solved, loop=False, handles="AUTO_CLAMPED"):
        """Simpan hasil solve() tiap frame sebagai klip; handles None = garis lurus, untuk yang sudah dihitung tiap frame."""
        action = bpy.data.actions.new(name)
        action.use_fake_user = True
        slot = action.slots.new(id_type="OBJECT", name=self.rig.name)
        self.rig.animation_data.action, self.rig.animation_data.action_slot = action, slot
        bag = anim_utils.action_ensure_channelbag_for_slot(action, slot)
        for bone in self.bones:
            path = f'pose.bones["{bone.name}"].'
            keys = {"location": [], "rotation_quaternion": []}
            before = Quaternion()
            for basis in solved:
                location, turn, _ = basis[bone.name].decompose()
                if turn.dot(before) < 0:
                    turn.negate()
                before = turn
                keys["location"].append(location)
                keys["rotation_quaternion"].append(turn)
            still = {"location": Vector(), "rotation_quaternion": Quaternion()}
            for channel, values in keys.items():
                if all((Vector(v) - Vector(still[channel])).length < 1e-6 for v in values):
                    continue
                for i in range(len(values[0])):
                    curve = bag.fcurves.ensure(path + channel, index=i, group_name=bone.name)
                    curve.keyframe_points.add(len(frames))
                    for key, f, value in zip(curve.keyframe_points, frames, values):
                        key.co = f, value[i]
                        key.interpolation = "BEZIER" if handles else "LINEAR"
                        if handles:
                            key.handle_left_type = key.handle_right_type = handles
                    if loop:
                        curve.modifiers.new("CYCLES")  # sambungan loop ikut dihaluskan
                    curve.update()
        action.use_frame_range = True
        action.frame_start, action.frame_end, action.use_cyclic = frames[0], frames[-1], loop
        track = self.rig.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, frames[0], action)
        strip.action_slot = slot
        track.mute = True
        return action

    def rest_on(self, action):
        """Klip yang tampil saat file .blend dibuka."""
        scene = bpy.context.scene
        self.rig.animation_data.action = action
        self.rig.animation_data.action_slot = action.slots[0]
        scene.render.fps = FPS
        scene.frame_start, scene.frame_end = int(action.frame_start), int(action.frame_end)
        scene.frame_set(scene.frame_start)


# ---------------------------------------------------------------- ekspor

def export_glb(name, objects):
    """Tulis game/models/<name>.glb: mesh, tulang deform, dan semua klip."""
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objects:
        ob.select_set(True)
    os.makedirs(MODELS, exist_ok=True)
    path = os.path.join(MODELS, name + ".glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_extras=True, export_yup=True,
        export_texcoords=False, export_def_bones=True, export_animations=True, export_animation_mode="ACTIONS",
        export_force_sampling=True, export_optimize_animation_size=True, export_anim_slide_to_zero=True,
        export_morph_normal=False, export_morph_animation=False)  # ekspresi digerakkan game, bukan klip
    return path
