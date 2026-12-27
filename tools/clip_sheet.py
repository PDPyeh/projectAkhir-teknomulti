"""Render frame-frame klip jadi PNG kecil untuk dicek mata; gabungkan dengan tile.py.

blender -b model.blend -P clip_sheet.py -- folder awalan sudut Klip[:f1,f2,...] ...
Sudut: front (serong depan), battle (belakang bahu kanan), side, left, hand, face.
Karakter besar: isi properti "sheet_scale" di objek armature.
"""
import sys
import bpy
from mathutils import Vector

out, prefix, view, *clips = sys.argv[sys.argv.index("--") + 1:]
scene = bpy.context.scene
rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
scale = float(rig.get("sheet_scale", 1.0))
VIEWS = {"front": ((-1.7, -3.4, 1.35), (0, -0.08, 0.80), 3.0), "battle": ((-1.9, 2.9, 1.75), (0, -0.15, 0.80), 3.0),
         "side": ((-3.9, -0.1, 0.95), (0, -0.1, 0.80), 3.0), "left": ((3.9, -0.1, 0.95), (0, -0.1, 0.80), 3.0),
         "hand": ((-1.1, -1.0, 0.95), (-0.30, -0.10, 0.75), 0.9), "face": ((-0.5, -2.0, 1.45), (0, 0, 1.38), 1.0)}
at, to, _ = VIEWS[view]
cam = scene.camera
cam.location = Vector(at) * (scale if view not in ("hand",) else 1)
cam.rotation_euler = (Vector(to) * scale - cam.location).to_track_quat("-Z", "Y").to_euler()
cam.data.lens = 58 if view != "hand" else 60
for ob in bpy.data.objects:
    if ob.name == "Pedestal":
        ob.hide_render = True
scene.render.engine = "BLENDER_WORKBENCH"
shade = scene.display.shading
shade.light, shade.color_type = "STUDIO", "MATERIAL"
shade.show_cavity = shade.show_backface_culling = True
scene.render.resolution_x, scene.render.resolution_y = 400, 440
scene.render.film_transparent = False
scene.render.image_settings.file_format = "PNG"
for spec in clips:
    name, _, frames = spec.partition(":")
    act = bpy.data.actions[name]
    rig.animation_data.action, rig.animation_data.action_slot = act, act.slots[0]
    f0, f1 = act.frame_range
    frames = [float(f) for f in frames.split(",")] if frames else [f0 + (f1 - f0) * i / 7 for i in range(8)]
    for i, f in enumerate(frames):
        scene.frame_set(int(f), subframe=f % 1)
        scene.render.filepath = f"{out}/{prefix}_{name}_{view}_{i:02d}.png"
        bpy.ops.render.render(write_still=True)
