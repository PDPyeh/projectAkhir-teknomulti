"""Huruf judul "Marka": bersudut delapan seperti cat marka jalan. Jalankan: python tools/build_font.py

Tiap huruf ditulis sebagai garis luar (searah jarum jam) dan lubangnya, lalu disimpan sebagai TTF tanpa pustaka tambahan.
Huruf kecil memakai bentuk yang sama dengan huruf besar.
"""
import struct
from pathlib import Path

OUT = Path(__file__).parent.parent / "game/fonts/marka.ttf"
H, W, S, T, C = 720, 430, 140, 125, 85  # tinggi, lebar, tebal tiang, tebal palang, potongan sudut
M = H // 2
GAP = 46  # jarak antarhuruf


def hole(x0, y0, x1, y1, c=26):
    """Lubang bersudut delapan, berlawanan jarum jam."""
    return [(x0 + c, y0), (x1 - c, y0), (x1, y0 + c), (x1, y1 - c), (x1 - c, y1), (x0 + c, y1), (x0, y1 - c), (x0, y0 + c)]


def box(x0, y0, x1, y1):
    return [(x0, y0), (x0, y1), (x1, y1), (x1, y0)]


def turned(contours, width):
    """Putar setengah lingkaran, untuk 9 dari 6."""
    return [[(width - x, H - y) for x, y in contour] for contour in contours]


OCTAGON = [(C, 0), (0, C), (0, H - C), (C, H), (W - C, H), (W, H - C), (W, C), (W - C, 0)]
SIX = [[(C, 0), (0, C), (0, H - C), (C, H), (W - C, H), (W, H - C), (W, H - 200), (W - S, H - 200), (W - S, H - T), (S, H - T), (S, M + 62), (W - C, M + 62), (W, M + 62 - C), (W, C), (W - C, 0)],
       hole(S, T, W - S, M - 63)]
GLYPHS = {  # huruf -> (lebar, garis-garisnya)
    " ": (190, []),
    "A": (W, [[(0, 0), (0, H - C), (C, H), (W - C, H), (W, H - C), (W, 0), (W - S, 0), (W - S, 190), (S, 190), (S, 0)], hole(S, 190 + T, W - S, H - T)]),
    "B": (W, [[(0, 0), (0, H), (W - C, H), (W, H - C), (W, M + 48), (W - 42, M), (W, M - 48), (W, C), (W - C, 0)], hole(S, M + 55, W - S, H - T), hole(S, T, W - S, M - 55)]),
    "C": (W, [[(C, 0), (0, C), (0, H - C), (C, H), (W - C, H), (W, H - C), (W, H - 235), (W - S, H - 235), (W - S, H - T), (S, H - T), (S, T), (W - S, T), (W - S, 235), (W, 235), (W, C), (W - C, 0)]]),
    "D": (W, [[(0, 0), (0, H), (W - C, H), (W, H - C), (W, C), (W - C, 0)], hole(S, T, W - S, H - T)]),
    "E": (375, [[(0, 0), (0, H), (375, H), (375, H - T), (S, H - T), (S, M + 60), (335, M + 60), (335, M - 60), (S, M - 60), (S, T), (375, T), (375, 0)]]),
    "F": (365, [[(0, 0), (0, H), (365, H), (365, H - T), (S, H - T), (S, M + 50), (330, M + 50), (330, M - 72), (S, M - 72), (S, 0)]]),
    "G": (W, [[(C, 0), (0, C), (0, H - C), (C, H), (W - C, H), (W, H - C), (W, H - 215), (W - S, H - 215), (W - S, H - T), (S, H - T), (S, T), (W - S, T), (W - S, M - 78), (W - S - 62, M - 78), (W - S - 62, M + 40), (W, M + 40), (W, C), (W - C, 0)]]),
    "H": (W, [[(0, 0), (0, H), (S, H), (S, M + 60), (W - S, M + 60), (W - S, H), (W, H), (W, 0), (W - S, 0), (W - S, M - 62), (S, M - 62), (S, 0)]]),
    "I": (S, [box(0, 0, S, H)]),
    "J": (400, [[(C, 0), (0, C), (0, 220), (S, 220), (S, T), (260, T), (260, H), (400, H), (400, C), (400 - C, 0)]]),
    "K": (448, [[(0, 0), (0, H), (S, H), (S, 448), (264, H), (440, H), (240, 384), (448, 0), (284, 0), (S, 264), (S, 0)]]),
    "L": (360, [[(0, 0), (0, H), (S, H), (S, T), (360, T), (360, 0)]]),
    "M": (570, [[(0, 0), (0, H), (160, H), (285, 440), (410, H), (570, H), (570, 0), (432, 0), (432, 415), (330, 190), (240, 190), (138, 415), (138, 0)]]),
    "N": (450, [[(0, 0), (0, H), (140, H), (312, 330), (312, H), (450, H), (450, 0), (312, 0), (138, 396), (138, 0)]]),
    "O": (W, [OCTAGON, hole(S, T, W - S, H - T)]),
    "P": (W, [[(0, 0), (0, H), (W - C, H), (W, H - C), (W, 255 + C), (W - C, 255), (S, 255), (S, 0)], hole(S, 255 + T, W - S, H - T)]),
    "Q": (W, [[(C, 0), (0, C), (0, H - C), (C, H), (W - C, H), (W, H - C), (W, 118), (W + 38, 60), (W - 62, -50), (W - 118, 0)], hole(S, T, W - S, H - T)]),
    "R": (440, [[(0, 0), (0, H), (W - C, H), (W, H - C), (W, 372), (W - 66, 296), (440, 0), (292, 0), (226, 262), (S, 262), (S, 0)], hole(S, 262 + T, W - S, H - T)]),
    "S": (W, [[(C, 0), (0, C), (0, 215), (S, 215), (S, T), (W - S, T), (W - S, M - 60), (C, M - 60), (0, M - 60 + C), (0, H - C), (C, H), (W - C, H), (W, H - C), (W, H - 215), (W - S, H - 215), (W - S, H - T), (S, H - T), (S, M + 60), (W - C, M + 60), (W, M + 60 - C), (W, C), (W - C, 0)]]),
    "T": (410, [[(135, 0), (135, H - T), (0, H - T), (0, H), (410, H), (410, H - T), (275, H - T), (275, 0)]]),
    "U": (W, [[(C, 0), (0, C), (0, H), (S, H), (S, T), (W - S, T), (W - S, H), (W, H), (W, C), (W - C, 0)]]),
    "V": (456, [[(150, 0), (0, H), (148, H), (228, 250), (308, H), (456, H), (306, 0)]]),
    "W": (650, [[(92, 0), (0, H), (140, H), (180, 270), (252, 610), (398, 610), (470, 270), (510, H), (650, H), (558, 0), (404, 0), (325, 380), (246, 0)]]),
    "X": (452, [[(0, 0), (144, 368), (6, H), (160, H), (228, 520), (294, H), (446, H), (310, 368), (452, 0), (298, 0), (226, 212), (154, 0)]]),
    "Y": (452, [[(156, 0), (156, 282), (0, H), (150, H), (226, 452), (302, H), (452, H), (296, 282), (296, 0)]]),
    "Z": (405, [[(0, 0), (0, 132), (232, H - T), (12, H - T), (12, H), (400, H), (400, H - 132), (168, T), (405, T), (405, 0)]]),
    "0": (W, [OCTAGON, hole(S, T, W - S, H - T)]),
    "1": (260, [[(120, 0), (120, 545), (0, 478), (0, 612), (140, H), (260, H), (260, 0)]]),
    "2": (W, [[(0, 0), (0, M + 60 - C), (C, M + 60), (W - S, M + 60), (W - S, H - T), (S, H - T), (S, H - 215), (0, H - 215), (0, H - C), (C, H), (W - C, H), (W, H - C), (W, M - 60 + C), (W - C, M - 60), (S, M - 60), (S, T), (W, T), (W, 0)]]),
    "3": (W, [[(C, 0), (0, C), (0, 215), (S, 215), (S, T), (W - S, T), (W - S, M - 58), (120, M - 58), (120, M + 58), (W - S, M + 58), (W - S, H - T), (S, H - T), (S, H - 215), (0, H - 215), (0, H - C), (C, H), (W - C, H), (W, H - C), (W, M + 48), (W - 42, M), (W, M - 48), (W, C), (W - C, 0)]]),
    "4": (460, [[(255, 0), (255, 140), (0, 140), (0, 262), (178, H), (326, H), (154, 262), (255, 262), (255, 420), (392, 420), (392, 262), (460, 262), (460, 140), (392, 140), (392, 0)]]),
    "5": (W, [[(C, 0), (0, C), (0, 205), (S, 205), (S, T), (W - S, T), (W - S, 330), (0, 330), (0, H), (410, H), (410, H - T), (S, H - T), (S, 330 + T), (W - C, 330 + T), (W, 330 + T - C), (W, C), (W - C, 0)]]),
    "6": (W, SIX),
    "7": (415, [[(78, 0), (250, H - T), (0, H - T), (0, H), (415, H), (415, H - 140), (228, 0)]]),
    "8": (W, [[(C, 0), (0, C), (0, M - 48), (42, M), (0, M + 48), (0, H - C), (C, H), (W - C, H), (W, H - C), (W, M + 48), (W - 42, M), (W, M - 48), (W, C), (W - C, 0)], hole(S, M + 55, W - S, H - T), hole(S, T, W - S, M - 55)]),
    "9": (W, turned(SIX, W)),
    ".": (S, [box(0, 0, S, 140)]),
    ",": (S, [[(0, 0), (0, 140), (S, 140), (S, 0), (50, -130), (-20, -130)]]),
    ":": (S, [box(0, 90, S, 230), box(0, 430, S, 570)]),
    "!": (S, [box(0, 0, S, 140), [(18, 210), (0, H), (S, H), (S - 18, 210)]]),
    "?": (410, [box(130, 0, 270, 140), [(130, 205), (130, 350), (270, 440), (270, H - T), (S, H - T), (S, H - 225), (0, H - 225), (0, H - C), (C, H), (410 - C, H), (410, H - C), (410, 395), (270, 300), (270, 205)]]),
    "-": (270, [box(0, 300, 270, 420)]),
    "+": (380, [[(130, 170), (130, 300), (0, 300), (0, 420), (130, 420), (130, 550), (250, 550), (250, 420), (380, 420), (380, 300), (250, 300), (250, 170)]]),
    "/": (360, [[(0, -40), (220, H + 40), (360, H + 40), (140, -40)]]),
    "%": (640, [[(150, 0), (370, H), (490, H), (270, 0)], [(55, 400), (0, 455), (0, 665), (55, H), (195, H), (250, 665), (250, 455), (195, 400)], hole(92, 480, 158, 640, 10), [(445, 0), (390, 55), (390, 265), (445, 320), (585, 320), (640, 265), (640, 55), (585, 0)], hole(482, 80, 548, 240, 10)]),
    "×": (360, [[(0, 260), (100, 360), (0, 460), (80, 540), (180, 440), (280, 540), (360, 460), (260, 360), (360, 260), (280, 180), (180, 280), (80, 180)]]),
    "'": (S - 20, [[(15, 480), (0, H), (120, H), (105, 480)]]),
}


def glyph_data(contours):
    if not contours:
        return b""
    points = [point for contour in contours for point in contour]
    xs, ys = [x for x, _ in points], [y for _, y in points]
    data = struct.pack(">hhhhh", len(contours), min(xs), min(ys), max(xs), max(ys))
    end = -1
    for contour in contours:
        end += len(contour)
        data += struct.pack(">H", end)
    data += struct.pack(">H", 0) + b"\x01" * len(points)  # tanpa instruksi; semua titik berada di garis
    for axis in (0, 1):
        last = 0
        for point in points:
            data += struct.pack(">h", point[axis] - last)
            last = point[axis]
    return data + b"\0" * (-len(data) % 4)


def build():
    names = list(GLYPHS)
    box_glyph = (400, [[(0, 0), (0, H), (400, H), (400, 0)], [(60, 60), (340, 60), (340, H - 60), (60, H - 60)]])
    glyphs = [box_glyph] + [GLYPHS[name] for name in names]
    codes = {ord(name): i + 1 for i, name in enumerate(names)}
    codes |= {ord(name.lower()): i + 1 for i, name in enumerate(names) if name.isalpha()}

    glyf, loca, hmtx = b"", [0], b""
    for width, contours in glyphs:
        shifted = [[(x + GAP // 2, y) for x, y in contour] for contour in contours]
        glyf += glyph_data(shifted)
        loca.append(len(glyf))
        left = min((x for contour in shifted for x, _ in contour), default=0)
        hmtx += struct.pack(">Hh", width + (GAP if contours else 0), left)
    everything = [(x + GAP // 2, y) for _, contours in glyphs for contour in contours for x, y in contour]
    x0, y0, x1, y1 = min(x for x, _ in everything), min(y for _, y in everything), max(x for x, _ in everything), max(y for _, y in everything)
    widest = max(width for width, _ in glyphs) + GAP

    order = sorted(codes)
    count = len(order) + 1
    search = 2 ** (count.bit_length() - 1) * 2
    ends, starts = order + [0xFFFF], order + [0xFFFF]
    deltas = [(codes[code] - code) % 65536 for code in order] + [1]
    segments = b"".join(struct.pack(f">{count}H", *part) for part in (starts, deltas, [0] * count))
    cmap4 = struct.pack(">HHHHHHH", 4, 16 + 8 * count, 0, count * 2, search, count.bit_length() - 1, count * 2 - search) + struct.pack(f">{count}H", *ends) + b"\0\0" + segments
    cmap = struct.pack(">HHHHL", 0, 1, 3, 1, 12) + cmap4

    texts = {1: "Marka", 2: "Regular", 3: "Nyala Marka 1", 4: "Marka", 5: "Version 1.0", 6: "Marka"}
    records, strings = b"", b""
    for key, text in texts.items():
        raw = text.encode("utf-16-be")
        records += struct.pack(">HHHHHH", 3, 1, 0x409, key, len(raw), len(strings))
        strings += raw
    name = struct.pack(">HHH", 0, len(texts), 6 + len(records)) + records + strings

    average = sum(width for width, _ in glyphs) // len(glyphs)
    tables = {
        b"OS/2": struct.pack(">HhHHHhhhhhhhhhhh10s4L4sHHHhhhHH2LhhHHH", 4, average, 900, 3, 0, 300, 300, 0, 0, 300, 300, 0, 0, 60, 300, 0, b"\0" * 10, 1, 0, 0, 0, b"NYLA", 0x40,
                             min(codes), max(codes), 780, -170, 60, 900, 200, 1, 0, H, H, 0, 32, 1),
        b"cmap": cmap,
        b"glyf": glyf,
        b"head": struct.pack(">LLLLHHqqhhhhHHhhh", 0x10000, 0x10000, 0, 0x5F0F3CF5, 0b11, 1000, 3_800_000_000, 3_800_000_000, x0, y0, x1, y1, 0, 8, 2, 1, 0),
        b"hhea": struct.pack(">LhhhHhhhhhhhhhhhH", 0x10000, 780, -170, 60, widest, 0, 0, x1, 1, 0, 0, 0, 0, 0, 0, 0, len(glyphs)),
        b"hmtx": hmtx,
        b"loca": struct.pack(f">{len(loca)}L", *loca),
        b"maxp": struct.pack(">LHHHHHHHHHHHHHH", 0x10000, len(glyphs), max(sum(map(len, contours)) for _, contours in glyphs), max(len(contours) for _, contours in glyphs), 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0),
        b"name": name,
        b"post": struct.pack(">LLhhLLLLL", 0x30000, 0, -100, 60, 0, 0, 0, 0, 0),
    }
    power = 2 ** (len(tables).bit_length() - 1) * 16
    checksum = lambda data: sum(struct.unpack(f">{(len(data) + 3) // 4}L", data + b"\0" * (-len(data) % 4))) & 0xFFFFFFFF
    header = struct.pack(">LHHHH", 0x10000, len(tables), power, len(tables).bit_length() - 1, len(tables) * 16 - power)
    offset, directory, body = 12 + 16 * len(tables), b"", b""
    for tag, data in sorted(tables.items()):
        directory += struct.pack(">4sLLL", tag, checksum(data), offset + len(body), len(data))
        body += data + b"\0" * (-len(data) % 4)
    font = bytearray(header + directory + body)
    head = font.index(b"\x5F\x0F\x3C\xF5") - 4
    font[head:head + 4] = struct.pack(">L", (0xB1B0AFBA - checksum(bytes(font))) & 0xFFFFFFFF)
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_bytes(font)
    print(OUT.name, len(font), "byte,", len(names), "huruf")


build()
