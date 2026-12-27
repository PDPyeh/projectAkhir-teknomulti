"""Kit environment kota malam: potongan modular untuk menyusun arena dari game/data/arenas/*.json.

Menambah potongan: tulis fungsi baru berhias @piece, jalankan ulang script ini, lalu pakai nama
fungsinya di file arena. Aturan semua potongan:
    titik nol di tengah tapak, z = 0 adalah permukaan jalan, muka menghadap -Y,
    ukuran modul jalan dan bangunan kelipatan 2 meter,
    potongan yang bercahaya memanggil shine() supaya cahayanya ikut ke game.

Jalankan: blender -b --factory-startup -P build_kit_kota.py
Hasil: kit_kota.blend dan kit_kota_preview.png di folder ini, kit_kota.glb di game/models
"""
import math
import os
import random
import sys

import bpy
from mathutils import Color, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from lowpoly import UP, Part, build_stage, new_scene, ring, rod, save_all, tube  # noqa: E402
from rigging import export_glb  # noqa: E402

PALETTE = {
    "Asphalt": "3D414A", "AsphaltDark": "343740", "AsphaltLight": "474B55", "Paint": "C4C1B7", "KerbBlack": "27282E",
    "Paving": "70717B", "PavingDark": "5F606B", "Concrete": "84868D", "ConcreteDark": "64666F",
    "WallCream": "B7A88B", "WallTeal": "4E7B78", "WallPink": "A57678", "WallBlue": "5B6D94", "WallWhite": "A9A9A6", "Brick": "8A4A3B",
    "Trim": "7C6B56", "TrimDark": "43444E", "Door": "6C7B88", "DoorDark": "56636F", "WindowDark": "242938",
    "WindowLit": ("FFB765", 0.85), "WindowCold": ("8FC7E8", 0.55),
    "Zinc": "7E858E", "ZincDark": "656B75", "Wood": "7C5B41", "WoodDark": "5A4232", "Steel": "4B5262", "Rust": "96532F",
    "Leaf": "437050", "LeafDark": "2F5542", "LeafLight": "5B8A5B", "Trunk": "5B4737", "Tank": "C4662D",
    "Red": "B1453D", "Blue": "3E6CA3", "Yellow": "D6A238", "Green": "4C8A58", "Pink": "BE6C86", "White": "D3CFC3", "Rubber": "202126",
    "PaintYellow": "A17A2C", "Lamp": ("FFC583", 1.5), "Flicker": ("FFC583", 1.4, 1), "LampB": ("FFC583", 1.5, 1), "LampC": ("FFC583", 1.5, 2), "Glass": "9FC0C6", "Cable": "1D1F27",
    "Night": "1C2136", "NightLight": "272E49", "NightWindow": ("FFB765", 0.55),
    "Pedestal": "3F4660",
}
PIECES, LIGHTS = {}, {}
X, Y = Vector((1, 0, 0)), Vector((0, 1, 0))


def piece(make):
    PIECES[make.__name__] = make
    return make


def shine(part, at, reach, power, halo=0.0, beam=0.0, color="Lamp", flicker=False):
    """Cahaya milik potongan ini: jangkauan (m), kuat, lebar pendar (m), dan tinggi sorot ke tanah (m)."""
    hex_color = PALETTE[color][0]
    rgb = Color([int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4)]).from_srgb_to_scene_linear()
    x, y, z = at
    LIGHTS.setdefault(part.name, []).extend((x, z, -y, *rgb, reach, power, halo, beam, float(flicker)))  # sumbu glTF: Y ke atas


def box(part, x0, x1, y0, y1, z0, z1, color, taper=1.0):
    part.box(Vector(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)), (X, Y, UP), (x1 - x0, y1 - y0, z1 - z0), color, taper)


def flat(part, outline, z0, z1, color):
    """Lempeng mendatar dari garis luar (x, y)."""
    part.loft([[Vector((x, y, z)) for x, y in outline] for z in (z0, z1)], color)


def patch(x, y, w, d, wobble=0.12):
    """Garis luar tak beraturan untuk tambalan aspal dan cat aus."""
    corners = [(-1, -1), (0.1, -1.05), (1, -0.9), (1.05, 0.2), (0.9, 1), (-0.2, 1.05), (-1, 0.9), (-1.05, -0.1)]
    return [(x + w / 2 * u * random.uniform(1 - wobble, 1 + wobble), y + d / 2 * v * random.uniform(1 - wobble, 1 + wobble)) for u, v in corners]


def stripe(x, y, w, d):
    """Garis luar cat marka: persegi dengan ujung sedikit aus."""
    return [(x + w / 2 * u + random.uniform(-0.012, 0.012), y + d / 2 * v + random.uniform(-0.030, 0.030)) for u, v in ((-1, -1), (0.2, -1), (1, -1), (1, 1), (-0.3, 1), (-1, 1))]


def sagging(part, a, b, drop, r, color, n=8, sides=4):
    a, b = Vector(a), Vector(b)
    path = [a.lerp(b, k / n) - UP * drop * 4 * (k / n) * (1 - k / n) for k in range(n + 1)]
    part.loft(tube(path, (r,) * (n + 1), sides, up=Y if abs((b - a).normalized().y) < 0.7 else X), color)
    return path


# ---------------------------------------------------------------- jalan (4 x 4 m)

@piece
def aspal(p):
    box(p, -2, 2, -2, 2, -0.20, 0, "Asphalt")
    flat(p, patch(-0.7, 0.6, 1.5, 1.0), -0.02, 0.004, "AsphaltDark")
    flat(p, patch(1.0, -0.9, 1.1, 0.7), -0.02, 0.004, "AsphaltLight")


@piece
def aspal_tambal(p):
    box(p, -2, 2, -2, 2, -0.20, 0, "Asphalt")
    flat(p, patch(0.5, 0.2, 2.0, 1.5, 0.06), -0.02, 0.004, "AsphaltLight")
    flat(p, patch(-1.2, -1.0, 0.8, 1.0), -0.02, 0.004, "AsphaltDark")
    p.loft([ring(z, r, r, 10, cx=-1.0, cy=1.0) for z, r in ((-0.02, 0.36), (0.006, 0.36))], "Steel")
    p.loft([ring(z, r, r, 10, cx=-1.0, cy=1.0) for z, r in ((-0.01, 0.29), (0.010, 0.29))], "AsphaltDark")


@piece
def aspal_garis(p):
    box(p, -2, 2, -2, 2, -0.20, 0, "Asphalt")
    flat(p, patch(0.9, 1.0, 1.3, 0.8), -0.02, 0.004, "AsphaltDark")
    for x in (-1.0, 1.0):
        flat(p, [(x + v, u) for u, v in stripe(0, 0, 0.14, 1.15)][::-1], -0.02, 0.005, "Paint")


@piece
def zebra(p):
    box(p, -2, 2, -2, 2, -0.20, 0, "Asphalt")
    for k in range(4):
        flat(p, stripe(-1.5 + k, 0, 0.50, 2.9), -0.02, 0.005, "Paint")


@piece
def kotak_kuning(p):
    """Marka kotak kuning 8 x 8 m, ditumpuk di atas aspal; jadi lantai arena."""
    def paint(a, b, top, width=0.13):
        a, b = Vector((*a, 0)), Vector((*b, 0))
        along, length = (b - a).normalized(), (b - a).length
        side, d = Vector((-along.y, along.x, 0)) * width / 2, 0.0
        while d < length - 0.05:
            end = min(d + random.uniform(1.1, 2.6), length)
            quad = [a + along * d - side, a + along * end - side, a + along * end + side, a + along * d + side]
            p.loft([[q + UP * z for q in quad] for z in (-0.02, top)], "PaintYellow")
            d = end + random.uniform(0.03, 0.16)
    s = 3.90
    for a, b in (((-s, -s), (s, -s)), ((s, -s), (s, s)), ((s, s), (-s, s)), ((-s, s), (-s, -s))):
        paint(a, b, 0.008, 0.20)
    for c in (-5.2, -2.6, 0, 2.6, 5.2):
        lo, hi = max(-s, c - s), min(s, c + s)
        paint((lo, lo - c), (hi, hi - c), 0.005)
        paint((lo, c - lo), (hi, c - hi), 0.006)


# ---------------------------------------------------------------- trotoar (tinggi 0,16 m)

def kerb(p, length, y):
    """Kanstin cat hitam putih sepanjang sumbu x."""
    n = int(length)
    rings = [[Vector((-length / 2 + k * length / n, y + dy, z)) for dy, z in ((0, -0.20), (0.20, -0.20), (0.20, 0.165), (0.045, 0.165), (0, 0.120))] for k in range(n + 1)]
    p.loft(rings, lambda band: "Paint" if band % 2 == 0 else "KerbBlack")


@piece
def trotoar(p):
    kerb(p, 4, -1)
    box(p, -1.995, 1.995, -0.85, 1, -0.19, 0.150, "ConcreteDark")
    for i in range(4):
        for j in range(2):
            x, y = -1.5 + i, -0.35 + 0.9 * j
            box(p, x - 0.485, x + 0.485, y - 0.435, y + 0.435, 0.10, 0.162, "Paving" if (i + j) % 2 else "PavingDark")


@piece
def trotoar_sudut(p):
    """Sudut 2 x 2 m; kanstin di sisi depan (-Y) dan kiri (-X)."""
    kerb(p, 2, -1)
    rings = [[Vector((-1 + dx, -0.80 + k * 0.90, z)) for dx, z in ((0, -0.20), (0.20, -0.20), (0.20, 0.165), (0.045, 0.165), (0, 0.120))] for k in range(3)]
    p.loft(rings, lambda band: "KerbBlack" if band % 2 == 0 else "Paint")
    box(p, -0.85, 0.995, -0.85, 0.995, -0.19, 0.150, "ConcreteDark")
    for i in range(2):
        for j in range(2):
            x, y = -0.35 + 0.9 * i, -0.35 + 0.9 * j
            box(p, x - 0.435, x + 0.435, y - 0.435, y + 0.435, 0.10, 0.162, "Paving" if (i + j) % 2 else "PavingDark")


# ---------------------------------------------------------------- bangunan

def shophouse(p, wall, trim, door, windows, tank, shutter_gap):
    """Ruko dua lantai, tapak 4 x 3 m."""
    box(p, -1.97, 1.97, -1.35, 1.49, 0.01, 6.0, wall)
    box(p, -2.0, 2.0, -1.47, 1.5, 5.85, 6.35, trim)
    box(p, -1.99, 1.99, -1.46, -1.29, 3.05, 3.22, trim)
    for x in (-1.87, 1.87):
        box(p, x - 0.11, x + 0.11, -1.45, -1.30, 0, 5.90, trim)
    # Pintu gulung; celah bawahnya bisa bocor cahaya
    box(p, -1.62, 1.62, -1.40, -1.30, 0.15, 2.59, "WindowLit" if shutter_gap else "WindowDark")
    low = 0.14 + shutter_gap
    slats = 7
    rings = []
    for k in range(slats * 2 + 1):
        z = low + (2.60 - low) * k / (slats * 2)
        y = -1.455 if k % 2 else -1.425
        rings.append([Vector((x, yy, z)) for x, yy in ((-1.60, y), (1.60, y), (1.60, -1.36), (-1.60, -1.36))])
    p.loft(rings, lambda band: door if band % 4 < 2 else door + "Dark" if door + "Dark" in PALETTE else door)
    box(p, -1.75, 1.75, -1.52, -1.32, 2.56, 2.98, "TrimDark")
    # Kanopi miring dan papan nama polos
    p.loft([[Vector((x, y, z)) for y, z in ((-1.42, 3.16), (-2.25, 2.86), (-2.25, 2.90), (-1.42, 3.22))] for x in (-1.92, 1.92)], "Zinc")
    box(p, -1.45, 1.45, -1.56, -1.40, 3.34, 3.94, trim)
    box(p, -1.37, 1.37, -1.585, -1.50, 3.41, 3.87, "White")
    box(p, -1.20, -0.86, -1.605, -1.55, 3.47, 3.81, "Red")
    box(p, -0.70, 1.10, -1.605, -1.55, 3.68, 3.77, "TrimDark")
    box(p, -0.70, 0.55, -1.605, -1.55, 3.51, 3.59, "TrimDark")
    for x, lit in zip((-0.95, 0.95), windows):
        box(p, x - 0.62, x + 0.62, -1.43, -1.30, 4.24, 5.56, "White")
        box(p, x - 0.54, x + 0.54, -1.455, -1.36, 4.32, 5.48, lit)
        box(p, x - 0.030, x + 0.030, -1.475, -1.40, 4.29, 5.51, "White")
        box(p, x - 0.56, x + 0.56, -1.480, -1.39, 5.04, 5.10, "White")
    # Mesin AC, pipa, dan tandon air
    box(p, 0.02 - 0.24, 0.02 + 0.24, -1.72, -1.34, 4.22, 4.62, "White")
    p.loft([[Vector((0.02 + 0.14 * math.cos(a), y, 4.42 + 0.14 * math.sin(a))) for a in (math.tau * (i + 0.5) / 8 for i in range(8))] for y in (-1.70, -1.735)], "TrimDark")
    rod(p, (1.68, -1.42, 0.10), (1.68, -1.42, 5.80), 0.035, 0.035, "ZincDark", 5)
    if tank:
        for x in (-1.25, -0.55):
            box(p, x - 0.05, x + 0.05, -0.30, 0.60, 6.30, 6.75, "Steel")
        p.loft([ring(z, r, r, 9, cx=-0.90, cy=0.15) for z, r in ((6.74, 0.52), (7.55, 0.52), (7.72, 0.40), (7.80, 0.16))], "Tank")


@piece
def ruko_krem(p):
    shophouse(p, "WallCream", "Trim", "Door", ("WindowLit", "WindowDark"), True, 0)


@piece
def ruko_tosca(p):
    shophouse(p, "WallTeal", "TrimDark", "Door", ("WindowDark", "WindowCold"), False, 0.42)
    shine(p, (0, -1.90, 0.40), 3.6, 0.9)


@piece
def ruko_merah(p):
    shophouse(p, "WallPink", "TrimDark", "Door", ("WindowDark", "WindowLit"), True, 0)


@piece
def warung(p):
    """Warung kecil yang masih buka, tapak 4 x 2 m."""
    box(p, -1.9, 1.9, -0.55, 1.0, 0, 0.18, "Concrete")
    box(p, -1.85, 1.85, 0.80, 0.95, 0.18, 2.60, "WindowLit")
    for x in (-1.80, 1.80):
        box(p, x - 0.06, x + 0.06, -0.50, 0.93, 0.17, 2.55, "WallBlue")
    box(p, -1.75, 1.75, -0.52, -0.40, 0.17, 1.03, "WallBlue")
    box(p, -1.80, 1.80, -0.66, -0.20, 1.02, 1.09, "Wood")
    for x in (-1.10, 0.0, 1.10):
        box(p, x - 0.42, x + 0.42, -0.545, -0.48, 0.32, 0.88, "White")
    # Etalase, toples, dan rak
    box(p, 0.55, 1.60, -0.55, -0.15, 1.09, 1.62, "Glass")
    for x, c in ((0.75, "Red"), (1.00, "Yellow"), (1.25, "Green"), (1.45, "Blue")):
        box(p, x - 0.085, x + 0.085, -0.575, -0.50, 1.16, 1.42, c)
    for x, c in ((-1.45, "Yellow"), (-1.18, "Red"), (-0.91, "White")):
        p.loft([ring(z, r, r, 7, cx=x, cy=-0.42) for z, r in ((1.09, 0.095), (1.30, 0.100), (1.33, 0.070), (1.38, 0.070))], lambda band, c=c: "Red" if band == 2 else c)
    for z in (1.45, 1.95):
        box(p, -1.60, 1.60, 0.52, 0.82, z, z + 0.04, "WoodDark")
        for k in range(9):
            x, h = -1.40 + 0.35 * k, random.uniform(0.18, 0.30)
            box(p, x - 0.10, x + 0.10, 0.56, 0.74, z + 0.03, z + 0.04 + h, random.choice(("Red", "Blue", "Yellow", "Green", "Pink", "White")))
    # Renteng saset
    for x in (-1.55, -1.30, -0.40, -0.15, 0.10):
        box(p, x - 0.007, x + 0.007, -0.549, -0.541, 1.80, 2.53, "Cable")
        for k in range(4):
            z = 2.30 - 0.155 * k
            box(p, x - 0.055, x + 0.055, -0.555, -0.535, z - 0.065, z + 0.065, ("Red", "Green", "Yellow", "Pink", "Blue")[(k + int(x * 10)) % 5])
    # Atap seng bergelombang dan tiang bambu
    n = 16
    profile = [(-2.0 + 4.0 * k / n, 0.028 * (-1) ** k) for k in range(n + 1)]
    p.loft([[Vector((x, y, z + w + t)) for x, w in profile] + [Vector((x, y, z + w + t - 0.03)) for x, w in reversed(profile)]
            for y, z, t in ((-1.30, 2.36, 0), (1.0, 2.84, 0))], "Zinc")
    for x in (-1.86, 1.86):
        rod(p, (x, -1.16, 0), (x, -1.16, 2.37), 0.045, 0.040, "Wood", 6)
    rod(p, (0, -0.30, 2.50), (0, -0.30, 2.22), 0.010, 0.010, "Cable", 4)
    p.blob((0, -0.30, 2.16), 0.075, "Lamp", 1, 0)
    shine(p, (0, -0.55, 2.10), 7.5, 1.7, 1.5)
    # Bangku kayu panjang
    box(p, -1.55, -0.15, -1.10, -0.82, 0.42, 0.47, "Wood")
    for x in (-1.42, -0.28):
        box(p, x - 0.04, x + 0.04, -1.06, -0.86, 0, 0.42, "WoodDark")


@piece
def tembok(p):
    """Tembok kampung 4 m dengan bata terkelupas dan kertas tempelan."""
    box(p, -1.985, 1.985, -0.09, 0.09, 0.01, 2.06, "WallWhite")
    box(p, -1.993, 1.993, -0.115, 0.115, 0, 0.32, "WallTeal")
    box(p, -2, 2, -0.14, 0.14, 2.05, 2.15, "ConcreteDark")
    for s in (-1, 1):
        for x, z, w, h in ((-1.15, 1.45, 0.75, 0.50), (0.85, 0.80, 0.95, 0.60)):
            outline = patch(x * s, z, w, h, 0.10)
            p.loft([[Vector((u, s * y, v)) for u, v in outline] for y in (0.05, 0.102)], "Brick")
        for x, z, c in ((0.10, 1.40, "White"), (0.42, 1.34, "Yellow"), (1.45, 1.50, "Pink")):
            p.loft([[Vector((x * s + u, s * y, z + v)) for u, v in ((-0.13, -0.18), (0.13, -0.17), (0.12, 0.18), (-0.13, 0.17))] for y in (0.05, 0.106)], c)


def gate(p, left, right, middle):
    """Gapura kampung, bentang 6 m; warna bohlam kiri, kanan, dan tengah bisa beda kanal cahaya."""
    for s in (-1, 1):
        x = s * 2.5
        for half, z0, z1, c in ((0.46, 0, 0.75, "ConcreteDark"), (0.38, 0.75, 0.90, "Paint"), (0.31, 0.90, 3.10, "WallTeal"), (0.40, 3.10, 3.28, "Paint"),
                                (0.33, 3.28, 3.62, "WallTeal"), (0.41, 3.62, 3.76, "Paint"), (0.25, 3.76, 4.05, "Yellow")):
            sink = 0.01 if half in (0.31, 0.33, 0.25) else 0  # yang ramping masuk sedikit ke pelat di atas bawahnya
            box(p, x - half, x + half, -half, half, z0 - sink, z1 + sink, c)
        p.loft([[Vector((x + u * 0.20, v * 0.20, 4.05)) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [Vector((x, 0, 4.60))]], "Yellow")
        for y in (-0.325, 0.325):
            for z in (1.35, 1.95, 2.55):
                box(p, x - 0.17, x + 0.17, y - 0.018, y + 0.018, z - 0.19, z + 0.19, "Yellow")
        p.blob((x, -0.50, 2.95), 0.10, left if s < 0 else right, 1, 0)
        shine(p, (x, -0.62, 2.92), 5.0, 1.0, 1.1)
        rod(p, (x, -0.28, 3.05), (x, -0.50, 3.02), 0.018, 0.018, "Steel", 5)
    beam = [(-2.25, 3.30), (2.25, 3.30), (2.25, 3.74), (1.10, 3.94), (0, 4.32), (-1.10, 3.94), (-2.25, 3.74)]
    inner = [(-2.10, 3.38), (2.10, 3.38), (2.10, 3.66), (1.05, 3.85), (0, 4.20), (-1.05, 3.85), (-2.10, 3.66)]
    p.loft([[Vector((x, y, z)) for x, z in beam] for y in (-0.14, 0.14)], "Paint")
    for s in (-1, 1):
        p.loft([[Vector((x, s * y, z)) for x, z in inner] for y in (0.10, 0.165)], "WallTeal")
        for x in (-1.5, -0.9, -0.3, 0.3, 0.9, 1.5):
            box(p, x - 0.18, x + 0.18, s * 0.185 - 0.03, s * 0.185 + 0.03, 3.44, 3.58, "Yellow")
        p.loft([[Vector((0.17 * math.cos(a), s * y, 3.93 + 0.17 * math.sin(a))) for a in (math.tau * i / 5 + math.pi / 2 for i in range(5))] for y in (0.12, 0.205)], middle)
    shine(p, (0, -0.24, 3.93), 3.0, 0.4, 0.9)


@piece
def gapura(p):
    """Titik pandang di ujung jalan."""
    gate(p, "Lamp", "Lamp", "Lamp")


# ---------------------------------------------------------------- perabot jalan

@piece
def lampu_jalan(p):
    p.loft([ring(z, r, r, 8) for z, r in ((0, 0.20), (0.22, 0.17), (0.26, 0.10))], "Concrete")
    rod(p, (0, 0, 0.20), (0, 0, 4.50), 0.070, 0.050, "Steel", 8)
    p.loft(tube([(0, 0, 4.42), (0, -0.10, 4.82), (0, -0.50, 5.02), (0, -1.00, 5.04)], (0.050, 0.046, 0.042, 0.040), 7, up=X), "Steel")
    p.loft([[Vector((x, y, z)) for x, z in ((-w, 5.02), (w, 5.02), (w * 0.7, 5.02 + h), (-w * 0.7, 5.02 + h))] for y, w, h in ((-0.92, 0.08, 0.07), (-1.10, 0.15, 0.11), (-1.52, 0.13, 0.09), (-1.64, 0.06, 0.04))], "Steel")
    box(p, -0.105, 0.105, -1.52, -1.10, 4.985, 5.035, "Lamp")
    shine(p, (0, -1.31, 4.90), 11.0, 2.6, 1.9, 4.9)


@piece
def lampu_padam(p):
    """Lampu yang patah; bohlamnya hilang jadi monster."""
    p.loft([ring(z, r, r, 8) for z, r in ((0, 0.20), (0.22, 0.17), (0.26, 0.10))], "ConcreteDark")
    bend = [(0, 0, 0.20), (0, 0, 2.70), (0.10, -0.06, 3.10), (0.42, -0.22, 3.36), (0.80, -0.42, 3.22)]
    p.loft(tube(bend, (0.070, 0.058, 0.056, 0.050, 0.046), 8, up=(0, 1, 0.3)), lambda band: "Rust" if band == 1 else "Steel")
    head = Vector((0.80, -0.42, 3.22))
    p.loft(tube([head, head + Vector((0.10, -0.05, -0.16)), head + Vector((0.20, -0.10, -0.46)), head + Vector((0.23, -0.12, -0.58))], (0.06, 0.13, 0.12, 0.05), 6, up=(0, 1, 0), flat=0.7), "Steel")
    for dx, dy, dz in ((0.10, 0.10, -0.62), (0.02, -0.22, -0.50)):
        p.loft(tube([head + Vector((0.12, -0.06, -0.20)), head + Vector((0.16 + dx * 0.5, dy * 0.6, -0.34)), head + Vector((0.18 + dx, dy, dz))], (0.012, 0.011, 0.010), 4, up=(0, 1, 0)), "Cable")
    p.blob(head + Vector((0.28, 0.10, -0.63)), 0.024, "Flicker", 1, 0.2)
    shine(p, head + Vector((0.28, 0.10, -0.63)), 3.0, 0.8, 0.7, color="Flicker", flicker=True)


@piece
def tiang_listrik(p):
    p.loft([ring(z, r, r, 8) for z, r in ((0, 0.24), (0.14, 0.20))], "Concrete")
    rod(p, (0, 0, 0.10), (0, 0, 7.2), 0.135, 0.095, "Concrete", 8)
    for z, half in ((6.75, 0.95), (6.20, 0.75)):
        box(p, -half, half, -0.17, -0.09, z - 0.05, z + 0.05, "Steel")
        for x in (-half + 0.10, -half * 0.35, half * 0.35, half - 0.10):
            rod(p, (x, -0.13, z + 0.04), (x, -0.13, z + 0.20), 0.045, 0.030, "White", 6)
    p.loft([ring(z, r, r, 9, cx=0.36, cy=0.02) for z, r in ((4.35, 0.23), (5.05, 0.23), (5.12, 0.17))], "ZincDark")
    box(p, 0.02, 0.20, -0.06, 0.10, 4.45, 4.95, "Steel")
    # Gulungan kabel semrawut
    for z, r, tilt in ((5.62, 0.24, 0.25), (5.50, 0.29, -0.2), (5.72, 0.20, 0.5)):
        c = Vector((-0.16, -0.06, z))
        p.torus(c, Vector((math.cos(tilt), 0, math.sin(tilt))), Vector((-math.sin(tilt) * 0.3, 0.5, math.cos(tilt))).normalized(), r, 0.020, "Cable", 9)
    for z, c in ((1.62, "White"), (1.36, "Yellow"), (1.95, "Pink")):
        box(p, -0.085, 0.085, -0.150, -0.10, z - 0.11, z + 0.11, c)


@piece
def kabel(p):
    """Bentangan 8 m antar tiang_listrik."""
    for x_off, y, z, drop in ((0, -0.13, 6.93, 0.42), (0, -0.13, 6.38, 0.50), (0, -0.04, 6.38, 0.72), (0, 0.04, 5.62, 0.60)):
        sagging(p, (-4, y, z), (4, y, z), drop, 0.016, "Cable", 8, 3)


@piece
def lampu_hias(p):
    """Untaian bohlam 8 m; dua bohlamnya mati."""
    path = sagging(p, (-4, 0, 4.60), (4, 0, 4.60), 0.75, 0.012, "Cable", 10, 3)
    for k, at in enumerate(path[1:-1]):
        rod(p, at, at - UP * 0.10, 0.024, 0.024, "Rubber", 5)
        p.blob(at - UP * 0.145, 0.062, "WindowDark" if k in (2, 6) else "Flicker" if k == 4 else "Lamp", 1, 0)
        if k not in (2, 6):
            shine(p, at - UP * 0.145, 3.4, 0.35, 0.55, flicker=k == 4)


@piece
def pohon(p):
    for k in range(4):
        a = math.tau * k / 4
        out, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
        p.box(out * 0.62 + UP * 0.17, (side, out, UP), (1.36 if k % 2 == 0 else 1.10, 0.13, 0.34), "Concrete")
    box(p, -0.56, 0.56, -0.56, 0.56, 0.05, 0.26, "Trunk")
    p.loft(tube([(0, 0, 0.20), (0.05, 0.02, 1.05), (-0.04, 0.05, 1.90), (0.06, 0, 2.60)], (0.15, 0.115, 0.095, 0.07), 7, up=Y), "Trunk")
    for end in ((0.62, -0.10, 2.65), (-0.58, 0.20, 2.75)):
        p.loft(tube([(0, 0.03, 1.85), (end[0] * 0.55, end[1] * 0.55, 2.30), end], (0.07, 0.055, 0.04), 5, up=Y), "Trunk")
    for c, r, color in (((0.05, 0.05, 3.25), 0.86, "Leaf"), ((0.72, -0.12, 2.86), 0.60, "LeafDark"), ((-0.68, 0.18, 2.94), 0.66, "LeafLight"), ((0.10, -0.52, 2.86), 0.52, "Leaf")):
        p.blob(c, r, color, 1, 0.12)


@piece
def pot(p):
    for x, y, r, h, color, leaf in ((-0.34, 0.02, 0.17, 0.30, "Tank", "Leaf"), (0.08, -0.05, 0.14, 0.24, "White", "LeafLight"), (0.42, 0.06, 0.19, 0.34, "Blue", "LeafDark")):
        p.loft([ring(z, k * r, k * r, 8, cx=x, cy=y) for z, k in ((0, 0.72), (h, 1.0), (h, 0.84), (h * 0.86, 0.80))], lambda band, c=color: c if band < 2 else "Trunk")
        for i in range(6):
            a = math.tau * i / 6 + x * 9
            out = Vector((math.cos(a), math.sin(a), 0))
            tall = random.uniform(0.75, 1.25)
            base = Vector((x, y, h * 0.84))
            p.loft(tube([base, base + out * r * 0.7 + UP * 0.26 * tall, base + out * r * 1.7 + UP * 0.34 * tall], (0.028, 0.050, 0), 4, flat=0.35), leaf)


@piece
def gerobak(p):
    """Gerobak makanan dengan lampu kecil yang masih menyala."""
    box(p, -0.80, 0.80, -0.36, 0.36, 0.42, 1.02, "Blue")
    box(p, -0.84, 0.84, -0.40, 0.40, 1.02, 1.08, "White")
    for x, c in ((-0.52, "White"), (0.0, "Yellow"), (0.52, "White")):
        box(p, x - 0.21, x + 0.21, -0.385, -0.34, 0.52, 0.92, c)
    box(p, -0.76, 0.22, -0.34, 0.10, 1.08, 1.52, "Glass")
    box(p, -0.78, 0.24, -0.36, 0.12, 1.52, 1.56, "White")
    for x, c in ((-0.60, "Yellow"), (-0.38, "White"), (-0.16, "Red"), (0.06, "Yellow")):
        box(p, x - 0.08, x + 0.08, -0.365, -0.30, 1.14, 1.32, c)
    p.loft([ring(z, r, r, 9, cx=0.52, cy=0.02) for z, r in ((1.06, 0.17), (1.32, 0.19), (1.35, 0.16), (1.42, 0.05))], "Zinc")
    for x in (-0.78, 0.78):
        for y in (-0.34, 0.34):
            rod(p, (x, y, 1.06), (x, y, 2.02), 0.020, 0.020, "Wood", 5)
    p.loft([[Vector((x, y, z)) for x, y in ((-w, -d), (w, -d), (w, d), (-w, d))] for z, w, d in ((2.00, 1.02, 0.58), (2.05, 1.02, 0.58), (2.24, 0.55, 0.12))], lambda band: "White" if band == 0 else "Red")
    rod(p, (0.40, -0.20, 2.04), (0.40, -0.20, 1.80), 0.008, 0.008, "Cable", 4)
    p.blob((0.40, -0.20, 1.78), 0.060, "Lamp", 1, 0)
    shine(p, (0.40, -0.42, 1.72), 3.6, 0.9, 0.8)
    for y in (-0.45, 0.45):
        for r, w, c in ((0.33, 0.030, "Rubber"), (0.245, 0.038, "Zinc"), (0.07, 0.055, "Rust")):
            p.loft([[Vector((0.30 + r * math.cos(a), y + dy, 0.33 + r * math.sin(a))) for a in (math.tau * (i + 0.5) / 10 for i in range(10))] for dy in (-w, w)], c)
    for y in (-0.26, 0.26):
        rod(p, (-0.78, y, 0.88), (-1.32, y, 0.94), 0.024, 0.024, "Wood", 5)
        rod(p, (-0.66, y, 0.44), (-0.70, y, 0), 0.028, 0.024, "WoodDark", 5)


@piece
def bangku(p):
    """Meja kecil dan tiga kursi plastik."""
    box(p, -0.42, 0.42, -0.30, 0.30, 0.66, 0.70, "Wood")
    for x in (-0.34, 0.34):
        for y in (-0.22, 0.22):
            rod(p, (x, y, 0.67), (x * 1.08, y * 1.10, 0), 0.020, 0.016, "Steel", 4)
    p.loft([ring(z, r, r, 7, cx=0.16, cy=0.06) for z, r in ((0.69, 0.045), (0.86, 0.050), (0.94, 0.018), (0.99, 0.018))], "Green")
    p.loft([ring(z, r, r, 8, cx=-0.16, cy=-0.06) for z, r in ((0.695, 0.05), (0.76, 0.10), (0.752, 0.085))], "White")
    for x, y, c in ((-0.86, -0.05, "Red"), (0.84, 0.12, "Blue"), (0.12, -0.72, "Red")):
        p.loft([[Vector((x + u * k, y + v * k, z)) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for z, k in ((0, 0.185), (0.41, 0.145), (0.45, 0.155), (0.47, 0.140))], c)


@piece
def skuter(p):
    """Skuter parkir, moncong ke -Y."""
    for y, r in ((-0.62, 0.245), (0.58, 0.245)):
        for rr, w, c in ((r, 0.050, "Rubber"), (r * 0.62, 0.056, "Zinc")):
            p.loft([[Vector((dx, y + rr * math.cos(a), r + rr * math.sin(a))) for a in (math.tau * (i + 0.5) / 10 for i in range(10))] for dx in (-w, w)], c)
    def hull(rows, color):
        p.loft([[Vector((u * w, y, z0 if v < 0 else z1)) for u, v in ((-1, -1), (1, -1), (0.82, 1), (-0.82, 1))] for y, w, z0, z1 in rows], color)
    hull(((-0.50, 0.10, 0.36, 0.78), (-0.40, 0.19, 0.30, 0.96), (-0.30, 0.17, 0.28, 0.98)), "WallTeal")
    hull(((-0.34, 0.15, 0.25, 0.35), (0.16, 0.16, 0.25, 0.35)), "TrimDark")
    hull(((0.06, 0.13, 0.30, 0.66), (0.30, 0.17, 0.36, 0.74), (0.78, 0.13, 0.50, 0.76), (0.92, 0.06, 0.60, 0.72)), "WallTeal")
    hull(((0.02, 0.10, 0.70, 0.76), (0.18, 0.14, 0.70, 0.79), (0.66, 0.13, 0.73, 0.83), (0.84, 0.09, 0.74, 0.80)), "Rubber")
    hull(((-0.80, 0.07, 0.47, 0.52), (-0.58, 0.09, 0.49, 0.56), (-0.44, 0.07, 0.44, 0.50)), "WallTeal")
    hull(((-0.52, 0.10, 0.92, 1.06), (-0.42, 0.13, 0.94, 1.12), (-0.32, 0.10, 0.96, 1.08)), "WallTeal")
    box(p, -0.055, 0.055, -0.545, -0.50, 0.945, 1.035, "Glass")
    box(p, -0.050, 0.050, 0.90, 0.945, 0.64, 0.70, "Red")
    rod(p, (0, -0.60, 0.30), (0, -0.42, 0.94), 0.032, 0.028, "Steel", 6)
    for s in (-1, 1):
        rod(p, (s * 0.08, -0.40, 1.04), (s * 0.33, -0.33, 1.06), 0.018, 0.022, "Rubber", 6)
        rod(p, (s * 0.20, -0.37, 1.05), (s * 0.27, -0.40, 1.24), 0.008, 0.008, "Steel", 4)
        box(p, s * 0.29 - 0.055, s * 0.29 + 0.055, -0.415, -0.395, 1.21, 1.31, "Rubber")
    rod(p, (0.10, 0.10, 0.28), (0.28, 0.16, 0.017), 0.016, 0.014, "Steel", 5)
    rod(p, (0.135, 0.12, 0.29), (0.18, 0.42, 0.29), 0.022, 0.030, "Steel", 6)
    rod(p, (0.18, 0.40, 0.29), (0.19, 0.86, 0.34), 0.044, 0.052, "Zinc", 7)


@piece
def kerucut(p):
    box(p, -0.19, 0.19, -0.19, 0.19, 0, 0.035, "Rubber")
    p.loft([ring(z, r, r, 9) for z, r in ((0.03, 0.135), (0.20, 0.100), (0.33, 0.072), (0.52, 0.032))], lambda band: "White" if band == 1 else "Red")


@piece
def pembatas(p):
    for z, h in ((0.88, 0.24), (0.48, 0.18)):
        rings = []
        for k in range(8):
            x, slope = -1.0 + 2.0 * k / 7, 0 if k in (0, 7) else 0.10
            rings.append([Vector((x - slope, -0.025, z - h / 2)), Vector((x - slope, 0.025, z - h / 2)), Vector((x + slope, 0.025, z + h / 2)), Vector((x + slope, -0.025, z + h / 2))])
        p.loft(rings, lambda band: "Yellow" if band % 2 == 0 else "KerbBlack")
    for x in (-0.80, 0.80):
        for y in (-0.30, 0.30):
            rod(p, (x, y * 0.08, 1.02), (x, y, 0), 0.026, 0.026, "Steel", 5)
    for x in (-0.80, 0.80):
        box(p, x - 0.03, x + 0.03, -0.19, 0.19, 0.46, 0.50, "Steel")
    box(p, 0.70, 0.90, -0.06, 0.06, 0.98, 1.10, "Rubber")
    p.blob((0.80, 0, 1.15), 0.062, "Flicker", 1, 0)
    shine(p, (0.80, 0, 1.15), 2.4, 0.5, 0.6, color="Flicker", flicker=True)


@piece
def sampah(p):
    p.loft([ring(z, r, r, 9, cx=-0.32, cy=0.05) for z, r in ((0, 0.23), (0.66, 0.28), (0.70, 0.30), (0.74, 0.27), (0.84, 0.10))], lambda band: "Green" if band < 2 else "LeafDark")
    for c, r, color in (((0.20, 0, 0.21), 0.24, "Rubber"), ((0.50, -0.16, 0.16), 0.19, "TrimDark")):
        p.blob(c, r, color, 1, 0.12)
        rod(p, Vector(c) + UP * r * 0.8, Vector(c) + UP * (r + 0.09), 0.035, 0.050, color, 5)


@piece
def latar(p):
    """Siluet kota 16 m untuk latar jauh."""
    x = -8.0
    k = 0
    while x < 8.0 - 0.1:
        w = min(random.choice((1.6, 2.0, 2.4, 3.0)), 8.0 - x)
        h, y = random.uniform(4.5, 11.0), random.uniform(-0.6, 0.6)
        box(p, x, x + w - 0.04, y - 0.5, y + 0.5, 0, h, "Night" if k % 2 else "NightLight")
        for i in range(int(w / 0.55)):
            for j in range(int(h / 1.1)):
                if random.random() < 0.13:
                    cx, cz = x + 0.32 + 0.55 * i, 0.9 + 1.1 * j
                    box(p, cx - 0.11, cx + 0.11, y - 0.53, y - 0.48, cz - 0.17, cz + 0.17, "NightWindow")
        if h > 8:
            rod(p, (x + w / 2, y, h), (x + w / 2, y, h + 1.4), 0.04, 0.02, "Night", 4)
        x += w
        k += 1


# ---------------------------------------------------------------- untuk stage yang disusun dari peta (game/src/world/city.js)

def paved(p, kerbed):
    """Trotoar 2 x 2 m; kerbed = ada kanstin di depan (-Y)."""
    if kerbed:
        kerb(p, 2, -1)
    front = -0.85 if kerbed else -1
    box(p, -0.995, 0.995, front, 1, -0.19, 0.150, "ConcreteDark")
    for i in range(2):
        for j in range(2):
            depth = (1 - front) / 2
            x, y = -0.5 + i, front + depth * (j + 0.5)
            box(p, x - 0.485, x + 0.485, y - depth / 2 + 0.015, y + depth / 2 - 0.015, 0.10, 0.162, "Paving" if (i + j) % 2 else "PavingDark")


@piece
def trotoar_2m(p):
    paved(p, True)


@piece
def trotoar_dalam(p):
    paved(p, False)


@piece
def gerbang(p):
    """Gapura penutup stage: tiga lampunya menyala satu per satu (kanal 0, 1, 2)."""
    gate(p, "Lamp", "LampB", "LampC")


@piece
def bohlam(p):
    """Barang temuan: bohlam menyala yang melayang."""
    p.loft([ring(z, r, r, 8) for z, r in ((0, 0.030), (0.03, 0.050), (0.13, 0.055))], "Steel")
    p.loft([ring(z, r, r, 8) for z, r in ((0.12, 0.050), (0.20, 0.085), (0.31, 0.140), (0.41, 0.130), (0.49, 0.070), (0.51, 0.020))], "Lamp")


def main():
    random.seed(17)
    scene, collection, root = new_scene("Kit_Kota")
    objects = []
    for name, make in PIECES.items():
        part = Part(name)
        make(part)
        objects.append(part.finish(collection, root, PALETTE))
        if name in LIGHTS:
            objects[-1]["lights"] = LIGHTS[name]
    export_glb("kit_kota", objects)
    # Tata berjajar supaya semua potongan terlihat di file .blend
    skyline = bpy.data.objects["latar"]
    skyline.location = (0, 10, 0)
    x, y, deepest = -13.0, 0.0, 0.0
    for ob in sorted((o for o in objects if o != skyline), key=lambda o: -o.dimensions.z):
        w, d = max(ob.dimensions.x, 1.4), max(ob.dimensions.y, 1.0)
        if x + w > 14:
            x, y, deepest = -13.0, y - deepest - 1.2, 0.0
        ob.location = (x + w / 2, y, 0)
        x, deepest = x + w + 0.8, max(deepest, d)
    build_stage(scene, PALETTE, (0.16, 0.19, 0.30), (
        ("Key", 5200, (0.90, 0.94, 1.0), (12, -26, 22), (0, -6, 0), 9),
        ("Fill", 2200, (0.62, 0.68, 1.0), (-18, -16, 12), (0, -6, 0), 12),
    ), (-3, -36, 24), (0.5, -5.5, 1.0), 0.01)
    scene.camera.data.lens = 40
    scene.render.resolution_x, scene.render.resolution_y = 1600, 1000
    save_all(scene, objects, HERE, "kit_kota")


if __name__ == "__main__":
    main()
