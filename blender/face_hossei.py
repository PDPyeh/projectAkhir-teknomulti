"""Wajah Hossei: mata, alis, dan mulut, plus bentuk-bentuknya untuk ekspresi.

Semuanya pita tipis di atas kulit: satu garis atas dan satu garis bawah dengan jumlah titik sama. Tiap bentuk hanya
menggerakkan satu bagian wajah, jadi di game bisa dicampur bebas; campurannya ditulis di game/data/cast.json.
Menambah bentuk: tulis di BROWS, EYES, atau MOUTHS, lalu jalankan build_hossei.py.

Titik ditulis (x, tinggi dari dagu) dalam meter. Mata dan alis ditulis untuk sisi kiri karakter, sisi kanan dicerminkan.
"""
import math

from lowpoly import Part, profile
from rig_hossei import CHIN

DEEP = 0.012   # tebal pita, sebagian besar tenggelam di kulit
IRIS = (0.058, 0.122)
GAZE = 0.0045  # geseran iris saat melirik penuh


def cut(points, n):
    """Bagi tiap ruas jadi n; bentuk garisnya tidak berubah."""
    return [(x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n) for (x0, z0), (x1, z1) in zip(points, points[1:]) for k in range(n)] + [points[-1]]


def band(line, thick):
    """Garis atas dan bawah dari garis tengah dan tebal di tiap titiknya."""
    return [(x, z + t / 2) for (x, z), t in zip(line, thick)], [(x, z - t / 2) for (x, z), t in zip(line, thick)]


def both(*half):
    """Garis simetris dari separuh kanannya, ditulis dari ujung luar ke tengah."""
    return [(-x, z) for x, z in half] + [(x, z) for x, z in reversed(half[:-1])]


# ---------------------------------------------------------------- alis

BROW = cut([(0.034, 0.1835), (0.060, 0.1925), (0.087, 0.1842)], 2), cut([(0.033, 0.1765), (0.060, 0.1865), (0.087, 0.1838)], 2)
BROWS = {
    "angry": band([(0.028, 0.1555), (0.043, 0.1655), (0.058, 0.1745), (0.074, 0.1820), (0.091, 0.1865)], (0.0095, 0.0110, 0.0100, 0.0070, 0.0010)),
    "worried": band([(0.031, 0.1880), (0.045, 0.1860), (0.059, 0.1810), (0.073, 0.1735), (0.087, 0.1640)], (0.0075, 0.0080, 0.0070, 0.0050, 0.0010)),
    "raised": band([(0.034, 0.1900), (0.047, 0.1985), (0.060, 0.2020), (0.074, 0.1995), (0.087, 0.1920)], (0.0065, 0.0065, 0.0060, 0.0045, 0.0010)),
}

# ---------------------------------------------------------------- mata

WHITE = ([(0.036, 0.1243), (0.044, 0.1510), (0.054, 0.1515), (0.064, 0.1520), (0.079, 0.1283)],
         [(0.036, 0.1237), (0.042, 0.1030), (0.058, 0.0980), (0.073, 0.1040), (0.079, 0.1277)])
LASH = ([(0.033, 0.1390), (0.046, 0.1555), (0.0565, 0.1565), (0.067, 0.1575), (0.0795, 0.1540), (0.092, 0.1505)],
        [(0.038, 0.1370), (0.048, 0.1475), (0.0570, 0.14825), (0.066, 0.1490), (0.0740, 0.1430), (0.082, 0.1370)])
CIRCLE = [(0.0155 * math.cos(a), 0.0260 * math.sin(a)) for a in map(math.radians, (157.5, 112.5, 67.5, 22.5))]


def shut(line, thick):
    """Mata tertutup: tinggal satu garis bulu mata, isinya terlipat di baliknya."""
    return {"lash": band(line, thick), "top": line, "floor": line, "glint": 0}


EYES = {  # lash = bulu mata, top dan floor = batas isi mata, iris = ukurannya
    "narrow": {"lash": ([(0.031, 0.1290), (0.046, 0.1430), (0.0565, 0.1475), (0.067, 0.1515), (0.0800, 0.1530), (0.095, 0.1545)],
                        [(0.036, 0.1245), (0.048, 0.1335), (0.0570, 0.1375), (0.066, 0.1415), (0.0745, 0.1410), (0.083, 0.1385)]),
               "floor": [(0.036, 0.1220), (0.042, 0.1075), (0.058, 0.1035), (0.073, 0.1090), (0.079, 0.1290)]},
    "half": {"lash": ([(0.032, 0.1260), (0.046, 0.1345), (0.0565, 0.1355), (0.067, 0.1340), (0.0795, 0.1285), (0.092, 0.1195)],
                      [(0.037, 0.1235), (0.048, 0.1280), (0.0570, 0.1285), (0.066, 0.1265), (0.0740, 0.1215), (0.083, 0.1150)])},
    "wide": {"lash": ([(0.031, 0.1430), (0.045, 0.1615), (0.0560, 0.1650), (0.067, 0.1650), (0.0805, 0.1600), (0.093, 0.1530)],
                      [(0.036, 0.1405), (0.0475, 0.1535), (0.0570, 0.1565), (0.066, 0.1560), (0.0750, 0.1500), (0.083, 0.1410)]),
             "white": ([(0.034, 0.1253), (0.043, 0.1565), (0.054, 0.1595), (0.065, 0.1590), (0.081, 0.1283)],
                       [(0.034, 0.1247), (0.041, 0.0990), (0.058, 0.0925), (0.074, 0.0995), (0.081, 0.1277)]),
             "iris": 0.72},
    "shut": shut([(0.034, 0.1225), (0.046, 0.1145), (0.0565, 0.1115), (0.067, 0.1120), (0.0790, 0.1165), (0.092, 0.1240)],
                 (0.0015, 0.0048, 0.0058, 0.0060, 0.0052, 0.0010)),
    "happy": shut([(0.033, 0.1110), (0.045, 0.1230), (0.0565, 0.1275), (0.068, 0.1265), (0.0790, 0.1195), (0.089, 0.1070)],
                  (0.0020, 0.0056, 0.0066, 0.0066, 0.0056, 0.0012)),
    "squeeze": shut([(0.034, 0.1100), (0.046, 0.1175), (0.0570, 0.1215), (0.068, 0.1240), (0.0800, 0.1280), (0.094, 0.1355)],
                    (0.0030, 0.0074, 0.0086, 0.0086, 0.0070, 0.0010)),
}
LOOKS = {"left": (1, 0), "right": (-1, 0), "up": (0, 1), "down": (0, -1)}  # kiri dan kanan karakter


def eye(s, lash=LASH, top=None, floor=WHITE[1], white=WHITE, iris=1.0, glint=1, look=(0, 0), plain=False):
    """Pita satu mata: (warna, jarak dari kulit, garis atas, garis bawah). s = 1 mata kiri, -1 mata kanan.

    plain: wajah tenang, dipakai persis seperti rancangannya tanpa dipotong kelopak.
    """
    top = top or [(x, z + 0.003) for x, z in lash[1]]  # isi mata menyelip sedikit di balik bulu mata
    if white is not WHITE:
        top, floor = white

    def lids(points, under=0.0):
        """Potong di kelopak atas dan bawah; under = sejauh apa di bawah kelopak atas."""
        if plain:
            return points
        high, low = ([profile(line, x)[0] for x, _ in points] for line in (top, floor))
        return [(x, max(min(z, h - under), min(l, h - under))) for (x, z), h, l in zip(points, high, low)]

    def ball(*lines, under=0.0):
        """Bagian bola mata, ditulis dari tengah iris."""
        dx, dz = IRIS[0] + s * look[0] * GAZE, IRIS[1] + look[1] * GAZE * 0.8
        return [lids([(dx + x * iris, dz + z * iris) for x, z in line], under) for line in lines]

    shine = [s * 0.007 + 0.00425 * glint * side for side in (-1, 1)]  # kilaunya di sisi yang sama untuk kedua mata
    return [
        ("EyeWhite", 0.0015, *map(lids, white)),
        ("Iris", 0.0035, *ball(CIRCLE, [(x, -z) for x, z in CIRCLE])),
        ("IrisDark", 0.0055, *ball([(-0.0115, 0.0080), (-0.004, 0.0205), (0.004, 0.0205), (0.0115, 0.0080)], [(x, 0.005) for x in (-0.0115, -0.004, 0.004, 0.0115)])),
        ("Lash", 0.0075, *ball([(-0.004, 0.012), (0.004, 0.012)], [(-0.004, -0.011), (0.004, -0.011)])),
        ("EyeWhite", 0.0095, *ball([(x, 0.01775) for x in shine], [(x, 0.00825) for x in shine], under=0.004 * glint)),  # di depan bulu mata, jadi berhenti di bawahnya
        ("Lash", 0.0075, *lash),
    ]


# ---------------------------------------------------------------- mulut

def lips(upper, lower):
    """Mulut tertutup: satu garis. Isi mulutnya terlipat di dalam garis itu."""
    folded = band([((x0 + x1) * 0.45, (z0 + z1) / 2) for (x0, z0), (x1, z1) in zip(upper, lower)], [0.0008] * 7)
    return [("Mouth", 0.0020, upper, lower), ("MouthInside", 0.0014, *folded), ("Tongue", 0.0016, *folded),
            ("EyeWhite", 0.0018, *folded), ("EyeWhite", 0.0018, *folded)]


def opening(upper, lower, teeth=0.0, under=0.0, tongue=0.0, rim=0.0017):
    """Mulut terbuka: bibir jadi bingkai tipis. teeth, under, tongue = tinggi gigi atas, gigi bawah, dan lidah."""
    wide = max(x for x, _ in upper)

    def rimmed(line, out):
        return [(x * (1 + rim / wide), z + out) for x, z in line]

    def inner(tall, side, dome=0.0, gap=0.0010):
        """Pita dari tepi atas (side -1) atau tepi bawah (side 1) ke tengah, tidak pernah keluar dari bukaan."""
        near, far = [], []
        for x in (x * 0.92 for x, _ in upper):
            high, low = profile(upper, x)[0] - gap, profile(lower, x)[0] + gap
            edge, end = (low, high) if side > 0 else (high, low)
            room = max(high - low, 0)
            if teeth and under:  # dua baris gigi: sisakan celah gelap di antaranya
                room = max(room * tall / (teeth + under) - 0.0011, 0)
            near.append((x, edge if high > low else (high + low) / 2))
            far.append((x, near[-1][1] + side * min(tall * (1 - dome * (x / wide) ** 2), room)))
        return (far, near) if side > 0 else (near, far)

    return [("Mouth", 0.0014, rimmed(upper, rim), rimmed(lower, -rim)), ("MouthInside", 0.0034, upper, lower), ("Tongue", 0.0048, *inner(tongue, 1, 0.8)),
            ("EyeWhite", 0.0062, *inner(teeth, -1)), ("EyeWhite", 0.0062, *inner(under, 1))]


MOUTH = lips(cut([(-0.016, 0.0535), (0.000, 0.0505), (0.018, 0.0550)], 3), cut([(-0.014, 0.0495), (0.000, 0.0460), (0.016, 0.0510)], 3))
THICK = (0.0016, 0.0036, 0.0044, 0.0046, 0.0044, 0.0036, 0.0016)
MOUTHS = {
    "smile": lips(*band(both((0.0230, 0.0600), (0.0165, 0.0535), (0.0085, 0.0495), (0, 0.0480)), THICK)),
    "smirk": lips(*band([(-0.0150, 0.0510), (-0.0090, 0.0490), (-0.0025, 0.0482), (0.0050, 0.0490), (0.0125, 0.0520), (0.0195, 0.0575), (0.0245, 0.0645)], THICK)),
    "frown": lips(*band(both((0.0160, 0.0445), (0.0115, 0.0490), (0.0060, 0.0515), (0, 0.0522)), THICK)),
    "grin": opening(both((0.0230, 0.0620), (0.0155, 0.0590), (0.0080, 0.0572), (0, 0.0566)), both((0.0230, 0.0605), (0.0170, 0.0465), (0.0095, 0.0365), (0, 0.0335)),
                    teeth=0.0060, tongue=0.0085),
    "grit": opening(both((0.0255, 0.0480), (0.0195, 0.0605), (0.0100, 0.0650), (0, 0.0650)), both((0.0255, 0.0390), (0.0195, 0.0375), (0.0100, 0.0385), (0, 0.0390)),
                    teeth=0.0098, under=0.0088),  # sudutnya turun, supaya terbaca menahan dan bukan tersenyum
    "shout": opening(both((0.0245, 0.0625), (0.0180, 0.0700), (0.0090, 0.0715), (0, 0.0705)), both((0.0245, 0.0565), (0.0200, 0.0365), (0.0105, 0.0260), (0, 0.0240)),
                     teeth=0.0080, tongue=0.0135),
    "wail": opening(both((0.0245, 0.0385), (0.0175, 0.0600), (0.0090, 0.0695), (0, 0.0715)), both((0.0245, 0.0330), (0.0185, 0.0280), (0.0100, 0.0265), (0, 0.0270)),
                    teeth=0.0065, under=0.0055),
    "gasp": opening(both((0.0105, 0.0500), (0.0085, 0.0580), (0.0048, 0.0620), (0, 0.0632)), both((0.0105, 0.0450), (0.0085, 0.0365), (0.0048, 0.0325), (0, 0.0315))),
    "pant": opening(both((0.0145, 0.0465), (0.0105, 0.0525), (0.0055, 0.0550), (0, 0.0555)), both((0.0145, 0.0435), (0.0105, 0.0410), (0.0055, 0.0400), (0, 0.0400)),
                    teeth=0.0030),
}

# ---------------------------------------------------------------- rakitan

SHAPES = {  # nama bentuk -> bagian yang berubah dari wajah tenang
    **{f"brows_{name}": {"brow": brow} for name, brow in BROWS.items()},
    **{f"eyes_{name}": {"eyes": eyes} for name, eyes in EYES.items()},
    **{f"look_{name}": {"eyes": {"look": look}} for name, look in LOOKS.items()},
    **{f"mouth_{name}": {"mouth": mouth} for name, mouth in MOUTHS.items()},
}


def build_face(at):
    """at: letak di kulit wajah, dari lowpoly.surface(). Hasilnya Part wajah tenang, dan letak semua titiknya per bentuk."""
    def make(brow=BROW, eyes={"plain": True}, mouth=MOUTH):
        part = Part("Hossei_Face")
        pieces = [(s, *piece) for s in (1, -1) for piece in (*eye(s, **eyes), ("Hair", 0.0040, *brow))] + [(1, *piece) for piece in mouth]
        for s, color, out, upper, lower in pieces:
            part.loft([[at(s * x, CHIN + z, d) for (x, z), d in ((a, out), (b, out), (b, out - DEEP), (a, out - DEEP))]
                       for a, b in zip(upper, lower, strict=True)], color)
        return part

    points = {}
    for name, change in SHAPES.items():
        part = make(**change)
        points[name] = [v.co.copy() for v in part.bm.verts]
        part.bm.free()
    return make(), points
