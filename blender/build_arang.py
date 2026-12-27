"""Arang: pedang Hossei beserta sarungnya. Bilah arang retak dengan inti bara, gagang webbing.

Jalankan: blender -b --factory-startup -P build_arang.py
Hasil: arang.blend dan arang_preview.png di folder ini, arang.glb di game/models

Bingkai model (dipakai semua senjata supaya bisa ditukar): titik nol di tengah genggaman,
bilah ke +Z, mata pedang ke +X. Sarung memakai bingkai yang sama, jadi pedang dan sarung yang
digambar di titik yang sama otomatis berarti pedang sedang disarungkan.
"""
import math
import os
import sys

from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from lowpoly import UP, Part, build_stage, new_scene, ring, save_all, tube  # noqa: E402
from rigging import export_glb  # noqa: E402

PALETTE = {
    "Coal": "2E2B31",
    "CoalDark": "1E1C21",
    "BladeEdge": "A9A5AE",
    "Ember": ("FF5F1C", 1.9),
    "Webbing": "D8D5CD",
    "WebbingShade": "B3AFA6",
    "Buckle": "17181B",
    "Metal": "C4C8CF",
    "SheathNavy": "2B2C52",
    "Pedestal": "7C8598",
}
GUARD, TIP = 0.106, 0.905   # tinggi pangkal dan ujung bilah
MOUTH, CAP = 0.170, 0.955   # tinggi mulut dan ujung sarung


def slab(outline, z):
    return [Vector((x, y, z)) for x, y in outline]


def chamfered(x0, x1, y, cut):
    """Persegi bersudut potong di bidang x-y."""
    return [(x0 + cut, -y), (x1 - cut, -y), (x1, -y + cut), (x1, y - cut),
            (x1 - cut, y), (x0 + cut, y), (x0, y - cut), (x0, -y + cut)]


def slanted(outline, z, slope):
    """Potongan miring: tinggi berubah mengikuti x, untuk retakan diagonal."""
    return [Vector((x, y, z + slope * x)) for x, y in outline]


def build_blade():
    blade = Part("Arang")
    # Inti bara sepanjang bilah; terlihat di alur tengah dan di sela retakan
    core = [(-0.026, 0), (-0.008, -0.0062), (0.010, -0.0062), (0.030, 0), (0.010, 0.0062), (-0.008, 0.0062)]
    tip_core = [(x * 0.55 - 0.010, y * 0.5) for x, y in core]
    blade.loft([slab(core, GUARD - 0.004), slab(core, 0.765), slab(tip_core, 0.800)], "Ember")

    spine = [(-0.036, -0.0050), (-0.030, -0.0088), (-0.0055, -0.0088), (-0.0055, 0.0088), (-0.030, 0.0088), (-0.036, 0.0050)]
    body = [(0.0060, -0.0088), (0.0300, -0.0066), (0.0300, 0.0066), (0.0060, 0.0088)]
    edge = [(0.0290, -0.0062), (0.0460, 0.0), (0.0290, 0.0062)]
    # Tiga bongkah arang; sela antarbongkah jadi retakan menyala
    cuts, slope = ((GUARD, 0.330), (0.340, 0.565), (0.575, 0.770)), 0.55
    for k, (low, high) in enumerate(cuts):
        bottom = slope if k else 0
        for shape, color in ((spine, "Coal"), (body, "Coal"), (edge, "BladeEdge")):
            top = slope if k < 2 else -0.9 if shape is not spine else 0
            blade.loft([slanted(shape, low, bottom), slanted(shape, high, top)], color)

    # Ujung menyudut: punggung lurus, sisi tajam memotong miring ke atas
    def tip_ring(shape, z, pull):
        return [Vector((-0.030 + (x + 0.030) * (1 - pull), y * (1 - pull * 0.7), z)) for x, y in shape]
    cap = [(-0.036, -0.0050), (-0.030, -0.0088), (0.0300, -0.0066), (0.0300, 0.0066), (-0.030, 0.0088), (-0.036, 0.0050)]
    low = [Vector((x, y, 0.780 - 0.9 * max(x, 0))) for x, y in cap]
    blade.loft([low, tip_ring(cap, 0.840, 0.42), [Vector((-0.033, 0, TIP))]], "Coal")
    blade.loft([[Vector((x, y, 0.780 - 0.9 * x)) for x, y in edge],
                [Vector((0.0040, -0.0040, 0.838)), Vector((0.0175, 0, 0.834)), Vector((0.0040, 0.0040, 0.838))],
                [Vector((-0.0325, 0, TIP + 0.001))]], "BladeEdge")

    # Pelindung tangan: badan gesper dengan dua cabang memeluk pangkal bilah
    blade.loft([slab(chamfered(-0.046, 0.056, 0.0175, 0.007), 0.078), slab(chamfered(-0.050, 0.060, 0.0190, 0.007), 0.092),
                slab(chamfered(-0.044, 0.054, 0.0160, 0.007), 0.110)], "Buckle")
    for x, lean in ((-0.050, 1), (0.060, -1)):
        blade.loft([slab(chamfered(x - 0.007, x + 0.007, 0.0100, 0.003), 0.088),
                    slab(chamfered(x - 0.006 - lean * 0.003, x + 0.006 - lean * 0.003, 0.0085, 0.003), 0.136),
                    slab(chamfered(x - lean * 0.004 - 0.003, x - lean * 0.004 + 0.003, 0.0045, 0.0015), 0.160)], "Webbing")
    for s in (-1, 1):
        blade.box(Vector((0.005, s * 0.0185, 0.094)), (Vector((1, 0, 0)), UP * -s, Vector((0, s, 0))), (0.040, 0.012, 0.006), "Metal", 0.85)

    # Gagang: balutan webbing miring di atas inti hitam
    blade.loft([ring(-0.080, 0.0125, 0.0105, 8), ring(0.080, 0.0125, 0.0105, 8)], "Buckle")
    for k in range(6):
        z, lean = -0.064 + 0.0255 * k, 0.35 * (-1) ** k
        wrap = [[p + UP * (lean * p.x) for p in ring(z + dz, 0.0125 + r, 0.0105 + r, 8)]
                for dz, r in ((-0.0095, 0.0022), (0.0, 0.0036), (0.0095, 0.0022))]
        blade.loft(wrap, "Webbing" if k % 2 == 0 else "WebbingShade")

    # Pangkal gagang: blok, D-ring, dan ekor webbing
    blade.loft([slab(chamfered(-0.013, 0.013, 0.0110, 0.004), -0.108), slab(chamfered(-0.018, 0.018, 0.0145, 0.005), -0.096),
                slab(chamfered(-0.015, 0.015, 0.0125, 0.005), -0.079)], "Buckle")
    blade.torus(Vector((0, 0, -0.119)), Vector((1, 0, 0)), UP, 0.013, 0.0030, "Metal", 6)
    tail = [(0.000, 0.0, -0.126), (-0.006, 0.002, -0.160), (-0.020, 0.004, -0.196), (-0.040, 0.004, -0.226)]
    blade.loft([[Vector(p) + Vector((u * 0.0095, v * 0.0022, 0)) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for p in tail], "Webbing")
    blade.loft([[Vector(p) + Vector((u * 0.0115, v * 0.0045, 0)) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                for p in ((-0.0375, 0.004, -0.222), (-0.0500, 0.004, -0.240))], "Buckle")
    return blade


def build_sheath():
    sheath = Part("Arang_Sarung")
    shell = chamfered(-0.050, 0.058, 0.0205, 0.009)
    sheath.loft([slab(shell, MOUTH + 0.030), slab(shell, 0.800), slab([(x * 0.95 - 0.002, y * 0.95) for x, y in shell], 0.862)], "Webbing")
    # Mulut dan ujung hitam; ujungnya menyudut mengikuti bilah
    lip = chamfered(-0.055, 0.063, 0.0255, 0.010)
    sheath.loft([slab([(x * 0.94, y * 0.92) for x, y in lip], MOUTH), slab(lip, MOUTH + 0.010), slab(lip, MOUTH + 0.036)], "Buckle")
    end = chamfered(-0.054, 0.062, 0.0245, 0.010)
    sheath.loft([slab(end, 0.826), [Vector((x, y, 0.880 - 0.35 * x)) for x, y in end],
                 [Vector((-0.036 + (x + 0.036) * 0.42, y * 0.62, CAP - 0.30 * (x + 0.036) * 0.42)) for x, y in end]], "Buckle")
    # Celah menyala di kedua sisi
    for s in (-1, 1):
        for k in range(5):
            z = 0.335 + 0.056 * k
            quad = [(-0.018, z - 0.010), (0.026, z + 0.014), (0.026, z + 0.026), (-0.018, z + 0.002)]
            sheath.loft([[Vector((x * k2 + 0.004 * (1 - k2), s * y, h)) for x, h in quad] for y, k2 in ((0.0150, 1), (0.0218, 0.94))], "Ember")
    # Dua sabuk webbing dengan gesper; tali gendong di sisi punggung
    for z in (0.262, 0.690):
        band = chamfered(-0.054, 0.062, 0.0245, 0.010)
        sheath.loft([slab(band, z - 0.019), slab(band, z + 0.019)], "SheathNavy")
        sheath.box(Vector((0.004, -0.0265, z)), (Vector((1, 0, 0)), UP, Vector((0, -1, 0))), (0.040, 0.046, 0.010), "Buckle", 0.88)
        sheath.box(Vector((0.004, -0.0315, z)), (Vector((1, 0, 0)), UP, Vector((0, -1, 0))), (0.028, 0.009, 0.008), "Metal", 0.9)
    strap = [(0.004, 0.026, 0.262), (0.004, 0.040, 0.330), (0.004, 0.044, 0.476), (0.004, 0.040, 0.622), (0.004, 0.026, 0.690)]
    sheath.loft([[Vector(p) + Vector((u * 0.013, v * 0.0028, 0)) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for p in strap], "SheathNavy")
    return sheath


def main():
    scene, collection, root = new_scene("Arang_Set")
    blade, sheath = (part.finish(collection, root, PALETTE) for part in (build_blade(), build_sheath()))
    export_glb("arang", (blade, sheath))
    # Tampilan preview: pedang dan sarung berdampingan
    root.location.z = 0.26
    blade.location.x, sheath.location.x = -0.13, 0.15
    build_stage(scene, PALETTE, (0.47, 0.51, 0.58), (
        ("Key", 60, (1.0, 0.95, 0.88), (1.6, -2.4, 2.0), (0, 0, 0.65), 1.2),
        ("Fill", 22, (0.78, 0.84, 1.0), (-2.2, -1.8, 1.2), (0, 0, 0.6), 2.2),
        ("Rim", 60, (1.0, 0.86, 0.74), (0.6, 2.2, 1.6), (0, 0, 0.6), 1.2),
    ), (-0.55, -2.75, 0.95), (0.01, 0, 0.58))
    save_all(scene, (blade, sheath), HERE, "arang")


if __name__ == "__main__":
    main()
