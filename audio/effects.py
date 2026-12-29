"""Semua efek suara Nyala. Tiap fungsi bertanda @sound mengembalikan satu bunyi; angkanya = keras yang dituju (dB, dinilai seperti telinga)."""
import numpy as np

import synth as s
from music import CHORDS, Song, pitch

SOUNDS = {}


def sound(loud, takes=1):
    """Daftarkan sebuah bunyi; takes > 1 = beberapa versi acak, supaya yang sering terdengar tidak seperti mesin."""
    def register(make):
        SOUNDS[make.__name__] = (loud, takes, make)
        return make
    return register


def layers(seconds, *parts, hall=None):
    """Tumpuk bunyi: (bunyi, mulai detik, keras, letak kiri-kanan, banyaknya gema)."""
    mix = s.Mix(seconds, loop=False)
    for part, at, gain, *rest in parts:
        pan, wet = (*rest, 0, 0)[:2]
        mix.put(part, at, gain, pan, **({"hall": wet} if wet else {}))
    return mix.spaces(hall=hall or (0.9, 0.7))


def ping(seconds, tones):
    """Bunyi benda dipukul: tones = [(frekuensi, keras, cepat habis)]."""
    t = s.clock(seconds)
    return s.fade(sum(level * np.sin(2 * np.pi * f * t) * np.exp(-t * decay) for f, level, decay in tones), 0.0006)


def thump(seconds, start, end, speed=30, decay=12, amount=1.8):
    """Hentakan rendah yang nadanya jatuh dari start ke end."""
    t = s.clock(seconds)
    return s.fade(s.drive(np.sin(2 * np.pi * np.cumsum(end + (start - end) * np.exp(-t * speed)) / s.RATE) * np.exp(-t * decay), amount), 0.001, 0.05)


def puff(seconds, curve, decay, attack=0.002):
    t = s.clock(seconds)
    return s.fade(s.noise(seconds, curve) * np.clip(t / attack, 0, 1) * np.exp(-t * decay), 0.0005, 0.03)


def whoosh(seconds, path, peak=0.5, width=0.6):
    t = s.clock(seconds) / seconds
    return s.fade(s.sweep(seconds, path, width) * np.where(t < peak, t / peak, (1 - t) / (1 - peak)) ** 1.6)


def moving(part, start, end):
    """Geser dari satu sisi ke sisi lain."""
    side = (np.linspace(start, end, len(part)) + 1) * np.pi / 4
    return np.stack([np.cos(side), np.sin(side)]) * part


def chord(tool, names, length, power=0.8, gap=0.0):
    mix = s.Mix(length + 1.6 + gap * 8, loop=False)
    for i, name in enumerate(names.split("+")):
        mix.put(tool(pitch(name), length, power), i * gap)
    return mix.dry


# ---------------------------------------------------------------- tombol dan layar
@sound(-24, 2)
def pick():
    f = s.rng.uniform(1130, 1190)
    return ping(0.09, [(f, 1, 75), (f * 2.02, 0.4, 120)]) # tok lampu penyeberangan


@sound(-20)
def confirm():
    return layers(0.6, (s.bell(76, 0.35, 0.8), 0, 0.7, -0.1, 0.3), (s.bell(83, 0.45, 0.9), 0.06, 0.8, 0.1, 0.3), (puff(0.03, s.band(1500, 7000), 90), 0, 0.12))


@sound(-22)
def back():
    return layers(0.5, (s.bell(76, 0.25, 0.7), 0, 0.6, 0, 0.2), (s.bell(69, 0.35, 0.8), 0.06, 0.7, 0, 0.2))


@sound(-21)
def refuse():
    t = s.clock(0.075)
    buzz = s.fade(s.table_wave(np.full(len(t), 138.0), np.full(len(t), 900.0), s.SAW), 0.003, 0.02)
    return layers(0.3, (buzz, 0, 0.6), (buzz, 0.10, 0.6))


@sound(-21)
def wipe():
    return moving(whoosh(0.55, [(0, 350), (0.45, 3000), (1, 700)], 0.42), -0.7, 0.7)


@sound(-15)
def start():
    return layers(2.4, (moving(whoosh(0.9, [(0, 300), (0.6, 4200), (1, 900)], 0.55), -0.5, 0.5), 0, 0.7), (thump(0.7, 150, 42, 24, 7), 0.05, 0.6),
                  (chord(s.bell, "a4+e5+g5+b5+e6", 1.2, 0.8, 0.05), 0.04, 0.5, 0, 0.5), (chord(s.epiano, CHORDS["F"], 1.2, 0.8), 0.04, 0.5, 0, 0.4), hall=(1.8, 0.8))


# ---------------------------------------------------------------- jalan
@sound(-26, 4)
def step():
    late, tone = s.rng.uniform(0.045, 0.060), s.rng.uniform(0.9, 1.1)
    return layers(0.20, (thump(0.08, 130 * tone, 70, 60, 45), 0, 0.5), (puff(0.09, s.band(450 * tone, 3000 * tone), 50), 0, 0.9), (puff(0.08, s.band(900, 5200 * tone), 55, 0.012), late, 0.5))


@sound(-19, 2)
def swing():
    lift = s.rng.uniform(0.9, 1.12)
    return moving(whoosh(0.30, [(0, 480 * lift), (0.5, 2700 * lift), (1, 800 * lift)], 0.48, 0.5), 0.4, -0.4)


@sound(-17)
def seen():
    return layers(1.0, (chord(s.staccato, "e5+f5", 0.08, 1.0), 0, 0.9, 0, 0.4), (chord(s.staccato, "b5+c6", 0.22, 1.0), 0.09, 0.9, 0, 0.5),
                  (s.crash()[:int(0.35 * s.RATE)][::-1] * np.linspace(0, 1, int(0.35 * s.RATE)) ** 2, 0, 0.12), hall=(1.0, 0.8))


@sound(-10)
def clash():
    glass = [(s.bell(int(note), 0.3, 1.0), at, 0.16, pan, 0.4) for note, at, pan in zip(s.rng.integers(88, 108, 14), np.sort(s.rng.uniform(0.01, 0.35, 14)), s.rng.uniform(-0.8, 0.8, 14))]
    return layers(1.5, (thump(0.9, 210, 40, 26, 6, 2.4), 0, 0.9), (puff(0.25, s.band(1200, 9000), 22), 0, 0.5), (s.crash(), 0.0, 0.40, 0, 0.3),
                  (moving(whoosh(0.8, [(0, 3500), (1, 200)], 0.08, 0.9), -0.6, 0.6), 0.03, 0.5), *glass, hall=(1.2, 0.6))


@sound(-18)
def pickup():
    return layers(1.0, *[(s.bell(note, 0.45, 0.9), i * 0.055, 0.5, -0.3 + i * 0.2, 0.4) for i, note in enumerate((79, 83, 86, 91))], hall=(1.0, 0.7))


@sound(-18)
def coffee():
    clink = ping(0.35, [(2850, 1, 18), (4630, 0.6, 24), (7120, 0.3, 34)])
    steam = puff(1.2, s.band(2500, 8000), 3, 0.25)
    return layers(2.6, (clink, 0, 0.30, 0.2, 0.3), (clink * 0.6, 0.12, 0.25, 0.1, 0.3), (steam, 0.1, 0.06), (chord(s.epiano, "f3+a3+c4+e4+g4", 1.3, 0.7, 0.03), 0.18, 0.8, 0, 0.4), hall=(1.6, 0.7))


@sound(-21)
def flicker():
    """Mengikuti kedipan flickerOn di game: nyala, redup, nyala, redup, lalu terang."""
    t = s.clock(1.35)
    hum = s.table_wave(np.full(len(t), 100.0), np.full(len(t), 2600.0), lambda k: (k % 2) / k ** 0.7)
    level = np.interp(t, (0, 0.01, 0.10, 0.11, 0.24, 0.25, 0.32, 0.33, 0.50, 0.51, 0.7, 1.35), (0, 1, 1, 0.08, 0.08, 0.8, 0.8, 0.12, 0.12, 1, 0.55, 0))
    tick = ping(0.10, [(3900, 1, 60), (5700, 0.6, 80), (1450, 0.4, 70)])
    return layers(1.5, (s.fade(hum * level), 0, 0.30), *[(tick, at, gain, 0, 0.3) for at, gain in ((0, 0.5), (0.24, 0.4), (0.50, 0.6))], hall=(0.8, 0.6))


@sound(-17)
def gate():
    t = s.clock(1.25)
    grind = s.fade(s.noise(1.25, s.band(90, 900)) * (0.55 + 0.45 * np.abs(np.sin(2 * np.pi * 6.5 * t))) * np.sin(np.pi * np.clip(t / 1.2, 0, 1)) ** 0.6, 0.05, 0.1)
    rattle = [(ping(0.12, [(f, 1, 45), (f * 2.7, 0.5, 60)]), at, 0.14, pan) for f, at, pan in zip(s.rng.uniform(420, 900, 13), np.linspace(0.05, 1.1, 13) + s.rng.uniform(-0.03, 0.03, 13), s.rng.uniform(-0.7, 0.7, 13))]
    return layers(1.9, (moving(grind, -0.3, 0.3), 0, 0.5), *rattle, (thump(0.4, 160, 65, 40, 14), 1.13, 0.7, 0, 0.3), (ping(0.3, [(510, 1, 16), (1240, 0.5, 24)]), 1.13, 0.3, 0, 0.4))


@sound(-13)
def wake():
    """Simpang bangun: relai lampunya berdetak, lalu klakson berat."""
    clack = layers(0.12, (s.rim(), 0, 0.8), (thump(0.08, 300, 120, 60, 50), 0, 0.5))
    horn = chord(s.brass, "d#2+a2+d3+g#3", 1.0, 1.0) + 0
    return layers(3.0, (clack, 0, 0.9, -0.2, 0.4), (clack, 0.24, 0.8, 0.2, 0.4), (clack, 0.5, 1.0, 0, 0.4), (horn, 0.72, 0.8, 0, 0.5), (s.growl(27, 1.1, 0.9), 0.72, 0.6), hall=(1.8, 0.8))


@sound(-13)
def slam():
    return layers(1.3, (thump(0.9, 170, 38, 26, 7, 2.2), 0, 1.0), (puff(0.5, s.band(250, 2600), 11), 0, 1.0), (puff(0.7, s.band(1200, 6000), 8, 0.05), 0.05, 0.22, 0, 0.3))


# ---------------------------------------------------------------- bertarung
@sound(-14, 3)
def hit():
    f = s.rng.uniform(1700, 2100)
    ring = ping(0.35, [(f, 1, 22), (f * 1.53, 0.7, 28), (f * 2.31, 0.5, 36), (f * 3.4, 0.3, 50)])
    return layers(0.6, (puff(0.10, s.band(1800, 11000), 45), 0, 0.9), (ring, 0.004, 0.30, 0, 0.4), (thump(0.28, 260, 85, 45, 20, 2.2), 0, 0.9), hall=(0.7, 0.6))


@sound(-10)
def crit():
    ring = ping(1.0, [(1480, 1, 7), (2230, 0.7, 9), (3390, 0.5, 13), (5210, 0.3, 20)])
    return layers(1.5, (hit(), 0, 1.0), (thump(0.9, 230, 42, 28, 7, 2.6), 0.01, 1.0), (ring, 0.01, 0.30, 0, 0.5), (s.crash(), 0.01, 0.35, 0, 0.3), (whoosh(0.5, [(0, 5000), (1, 500)], 0.05), 0.02, 0.4), hall=(1.2, 0.7))


@sound(-17)
def resist():
    return layers(0.5, (ping(0.3, [(330, 1, 22), (545, 0.8, 26), (905, 0.6, 34), (1490, 0.3, 45)]), 0, 0.6, 0, 0.2), (puff(0.07, s.low(1600), 50), 0, 0.5))


@sound(-13, 2)
def hurt():
    drop = s.rng.uniform(0.92, 1.08)
    return layers(0.6, (thump(0.35, 240 * drop, 62, 32, 14, 2.6), 0, 1.0), (puff(0.18, s.band(350, 3400), 24), 0, 1.3), (puff(0.05, s.band(2000, 8000), 70), 0, 0.6), hall=(0.6, 0.5))


@sound(-15)
def block():
    ring = ping(0.8, [(880, 1, 9), (1437, 0.8, 11), (2391, 0.6, 15), (3702, 0.35, 22)])
    return layers(1.1, (ring, 0, 0.5, 0, 0.4), (thump(0.25, 200, 90, 40, 20), 0, 0.8), (puff(0.05, s.band(2500, 10000), 80), 0, 0.5), hall=(1.0, 0.7))


@sound(-11)
def down():
    return layers(1.3, (thump(0.8, 200, 40, 30, 8, 2.6), 0, 1.0), (puff(0.35, s.band(300, 3000), 13), 0, 1.3), (puff(0.25, s.band(300, 2200), 16), 0.17, 0.8), (thump(0.4, 120, 50, 30, 13), 0.17, 0.6), hall=(0.9, 0.6))


@sound(-13)
def charge():
    rise = whoosh(0.85, [(0, 350), (0.8, 5200), (1, 6500)], 0.82, 0.5)
    t = s.clock(0.85)
    swell = s.fade(np.sin(2 * np.pi * np.cumsum(60 + 80 * t) / s.RATE) * (t / 0.85) ** 2, 0.01, 0.06)
    return layers(1.5, (moving(rise, -0.5, 0.3), 0, 0.6), (swell, 0, 0.6), *[(s.bell(note, 0.5, 0.8), 0.10 + i * 0.085, 0.22 + i * 0.03, (-1) ** i * 0.5, 0.5) for i, note in enumerate((69, 72, 76, 79, 83, 88))], hall=(1.3, 0.7))


@sound(-11)
def fire():
    t = s.clock(1.3)
    roar = s.noise(1.3, s.band(110, 1500)) * (0.6 + 0.4 * np.clip(s.shape(s.noise(1.3), s.low(14)) * 25, -1, 1)) * np.exp(-t * 3.2) * np.clip(t / 0.05, 0, 1)
    crackle = [(puff(0.02, s.band(1500, 9000), 220), at, s.rng.uniform(0.2, 0.7), s.rng.uniform(-0.8, 0.8)) for at in s.rng.beta(1.2, 2.6, 46) * 1.25]
    return layers(1.8, (s.fade(roar, 0.01, 0.2), 0, 1.0, 0, 0.2), (thump(0.6, 190, 48, 26, 9, 2.4), 0, 0.9), (whoosh(0.7, [(0, 2600), (1, 400)], 0.12, 0.8), 0, 0.7), *crackle)


@sound(-9)
def thunder():
    t = s.clock(1.6)
    crack = s.noise(0.5, s.band(500, 12000)) * sum(np.where(s.clock(0.5) >= at, np.exp(-np.maximum(s.clock(0.5) - at, 0) * speed), 0) * loud for at, speed, loud in ((0, 38, 1), (0.055, 50, 0.7), (0.12, 30, 0.8), (0.20, 16, 0.3)))
    buzz = s.table_wave(np.full(len(s.clock(0.4)), 92.0), np.full(len(s.clock(0.4)), 5200.0), lambda k: 1 / k ** 0.4) * np.exp(-s.clock(0.4) * 9) * (s.shape(s.noise(0.4), s.low(60)) > 0)
    rumble = s.noise(1.6, s.band(38, 210)) * np.exp(-t * 3) * np.clip(t / 0.03, 0, 1)
    return layers(2.0, (s.fade(crack, 0.0005), 0, 1.1, 0, 0.3), (s.fade(buzz), 0.01, 0.28), (s.fade(rumble, 0.005, 0.3), 0.02, 1.1), (thump(0.5, 260, 45, 34, 10, 2.8), 0, 0.8), hall=(1.4, 0.6))


@sound(-14)
def rain():
    t = s.clock(1.3)
    pour = s.noise(1.3, s.band(1700, 9500)) * np.interp(t, (0, 0.28, 0.55, 1.3), (0, 1, 0.75, 0)) ** 1.3
    drops = []
    for at in s.rng.uniform(0.2, 1.1, 38):
        d, f = s.clock(0.06), s.rng.uniform(800, 2400)
        drops.append((s.fade(np.sin(2 * np.pi * np.cumsum(f * (1 + 6 * d)) / s.RATE) * np.exp(-d * 70), 0.001), at, 0.20, s.rng.uniform(-0.9, 0.9), 0.3))
    return layers(1.8, (np.stack([pour, np.roll(pour, 900)]), 0, 0.55), (puff(0.6, s.band(300, 2600), 8, 0.02), 0.30, 0.7, 0, 0.2), (thump(0.4, 150, 60, 30, 13), 0.30, 0.6), *drops)


@sound(-17)
def heal():
    return layers(2.2, *[(s.bell(note, 0.7, 0.8), i * 0.07, 0.36, (-1) ** i * 0.35, 0.5) for i, note in enumerate((72, 76, 79, 83, 88))],
                  (chord(s.strings, "f4+a4+c5+e5", 0.8, 0.6), 0, 0.5, 0, 0.4), hall=(1.8, 0.8))


@sound(-17)
def guard():
    shine = ping(0.6, [(2210, 1, 9), (3320, 0.6, 12), (4980, 0.4, 16)])
    return layers(1.0, (whoosh(0.28, [(0, 700), (1, 5200)], 0.8, 0.5), 0, 0.5), (shine, 0.16, 0.20, 0, 0.5), (thump(0.3, 170, 80, 36, 16), 0.14, 0.6))


@sound(-17)
def warn():
    """Lonceng perlintasan: teng, teng."""
    bell = ping(0.6, [(845, 1, 8), (1138, 0.8, 9), (2060, 0.5, 14), (3375, 0.35, 20)])
    return layers(1.0, (bell, 0, 0.6, -0.15, 0.3), (bell, 0.17, 0.6, 0.15, 0.3), hall=(0.8, 0.6))


@sound(-19)
def lamp():
    """Lampu Simpang berganti: relai lalu bip."""
    t = s.clock(0.11)
    return layers(0.5, (s.rim(), 0, 0.7, 0, 0.2), (s.fade(np.sin(2 * np.pi * 988 * t) + 0.3 * np.sin(2 * np.pi * 1976 * t), 0.004, 0.02), 0.06, 0.35, 0, 0.2))


@sound(-14)
def whistle():
    """Peluit polisi, untuk "Tilang!"."""
    def blow(seconds):
        t = s.clock(seconds)
        trill = 0.5 + 0.5 * np.sin(2 * np.pi * 34 * t)
        tone = sum(level * np.sin(2 * np.pi * np.cumsum(f * (1 + 0.022 * trill)) / s.RATE) for f, level in ((2750, 1), (3140, 0.6)))
        return s.fade((tone * (0.55 + 0.45 * trill) + s.noise(seconds, s.band(2300, 7000)) * 0.25), 0.012, 0.03)
    return layers(0.9, (blow(0.11), 0, 0.5, 0, 0.2), (blow(0.42), 0.16, 0.6, 0, 0.3), hall=(0.9, 0.6))


@sound(-11)
def again():
    return layers(1.9, (s.crash()[:int(0.16 * s.RATE)][::-1] * np.linspace(0, 1, int(0.16 * s.RATE)) ** 2, 0, 0.5), (chord(s.brass, "e4+b4+e5+g#5", 0.55, 1.0), 0.14, 0.8, 0, 0.4),
                  (s.kick(), 0.14, 0.9), (s.clap(), 0.14, 0.6, 0, 0.3), (s.crash(), 0.14, 0.35, 0, 0.2), (chord(s.bell, "e5+b5+e6", 0.8, 0.9, 0.04), 0.16, 0.4, 0, 0.5), hall=(1.3, 0.8))


@sound(-9)
def finish():
    return layers(2.4, (thump(1.2, 260, 36, 22, 5, 2.8), 0, 1.0), (chord(s.brass, "c3+g3+c4+eb4+g4", 0.9, 1.0), 0, 0.7, 0, 0.4), (s.crash(0, 1.8), 0, 0.6, 0, 0.3),
                  (ping(1.2, [(1710, 1, 5), (2590, 0.7, 7), (4110, 0.5, 10)]), 0, 0.22, 0, 0.5), (puff(0.3, s.band(900, 9000), 16), 0, 0.6), hall=(1.8, 0.8))


@sound(-15)
def scatter():
    """Monster buyar: kaca halus berjatuhan, lalu udaranya naik."""
    shards = [(s.bell(int(note), 0.5, 0.9), at, 0.20 * (1.2 - at), pan, 0.5) for note, at, pan in zip(s.rng.choice((84, 86, 88, 91, 93, 96, 98, 100), 34), np.sort(s.rng.beta(1.0, 2.2, 34)) * 1.1, s.rng.uniform(-0.9, 0.9, 34))]
    return layers(2.4, (puff(0.18, s.band(2500, 12000), 24), 0, 0.5), (moving(whoosh(1.2, [(0, 500), (1, 5200)], 0.3, 0.7), -0.4, 0.4), 0, 0.4), (thump(0.5, 180, 60, 30, 11), 0, 0.6), *shards, hall=(1.8, 0.8))


@sound(-17)
def level():
    notes = [(s.bell(note, 0.6, 1.0), i * 0.075, 0.45, -0.3 + i * 0.12, 0.4) for i, note in enumerate((72, 76, 79, 84, 88))]
    return layers(2.2, *notes, (chord(s.brass, "c4+g4+c5+e5", 0.7, 0.8), 0.30, 0.45, 0, 0.4), hall=(1.6, 0.8))


# ---------------------------------------------------------------- penutup pertarungan
@sound(-14)
def win():
    """Tiga akor naik ke mayor, lalu ditahan."""
    song = Song(5400, 4, loop=False)
    song.play("lead", s.brass, "g4+c5+e5:2 -:1 g4+c5+e5:1 c5+e5+g5:4 a4+d5+f#5:2 -:1 a4+d5+f#5:1 d5+f#5+a5:4 | b4+e5+g#5:2 -:2 b4+e5+b5:10 -:2", 1, 0.32, 0.9, hall=0.35)
    song.play("bass", s.slap, "c3:3 c3:1 g2:2 c3:2 d3:3 d3:1 a2:2 d3:2 | e3:2 -:2 e2:8 -:4", 1, 0.5, 0.9)
    song.play("keys", s.epiano, "c4+e4+g4+b4:8 d4+f#4+a4+c5:8 | e4+g#4+b4+f#5:14 -:2", 1, 0.32, 0.8, hall=0.3)
    song.play("lead", s.bell, "-:16 | -:4 g#5:2 b5:2 e6:8", 1, 0.22, 0.9, hall=0.5)
    song.beat(lambda v: s.kick(), "x..x..x.x..x..x. x...x...........", (1, 2), 0.8)
    song.beat(lambda v: s.snare(v), "....x.......x.xx x...............", (1, 2), 0.6, hall=0.2)
    song.beat(lambda v: s.hat(v), "x.o.x.o.x.o.x.o.", (1,), 0.3, 0.3)
    song.beat(lambda v: s.crash(), "....x...........", (2,), 0.5, hall=0.2)
    return song.finish((-16, -21, -21, -16), hall=(1.6, 0.8))


@sound(-17)
def lose():
    """Akor turun pelan, lalu nadanya merosot seperti listrik yang padam."""
    song = Song(8192, 3, loop=False)
    song.play("keys", s.epiano, "a3+c4+e4+b4:4 g3+c4+e4+a4:4 f3+a3+c4+g4:4 e3+a3+b3+f4:4 | d3+g#3+b3+e4:10 -:6", 1, 0.4, 0.7, hall=0.4)
    song.play("keys", s.strings, "a3+e4:8 f3+c4:8 | e3+b3:12 -:4", 1, 0.3, 0.5, hall=0.4)
    song.play("bass", s.bass, "a2:8 f2:8 | e2:12 -:4", 1, 0.5, 0.7)
    song.groups["drum"].put(thump(1.4, 120, 36, 14, 4), 16 * song.step, 0.3)
    tape = song.finish((-26, -21, -18, -40), hall=(2.2, 0.9))
    speed = np.interp(np.arange(tape.shape[1]) / s.RATE, (0, 3.4, 5.4, 9), (1, 1, 0.35, 0.2))
    place = np.cumsum(speed)
    place = place[place < tape.shape[1] - 1]
    out = np.stack([np.interp(place, np.arange(tape.shape[1]), side) for side in tape])[:, :int(5.4 * s.RATE)]
    return s.fade(out, 0.002, 1.6)


# ---------------------------------------------------------------- satu berkas untuk semuanya
def heard(part):
    """Keras 0,1 detik paling keras, dinilai di rentang yang bisa dibunyikan speaker HP."""
    window = np.ones(int(0.1 * s.RATE))
    power = (s.shape(np.pad(part, ((0, 0), (0, len(window)))), s.band(250, 9000, 1)) ** 2).mean(0)
    total = np.cumsum(np.concatenate([[0], power]))
    return 10 * np.log10((total[len(window):] - total[:-len(window)]).max() / len(window) + 1e-12)


def build():
    """Semua bunyi berjejer di satu pita, dan letaknya: {nama: [[mulai, lama], ...]} dalam detik."""
    tape, places, at = [np.zeros((2, int(0.1 * s.RATE)))], {}, int(0.1 * s.RATE)
    for name, (loud, takes, make) in SOUNDS.items():
        places[name] = []
        for _ in range(takes):
            part = make()
            part = np.stack([part, part]) * 0.7071 if part.ndim == 1 else part
            part = part * 10 ** ((loud - heard(part)) / 20)
            top = np.abs(part).max()
            if top > 0.95: # puncak yang terlalu tinggi dibulatkan, bukan dipotong
                part = np.tanh(part * 1.2 / 0.95) * 0.95 / np.tanh(max(top / 0.95 * 1.2, 1.2))
            loudest = np.nonzero(np.abs(part).max(0) > 0.0012)[0]
            part = s.fade(part[:, :loudest[-1] + 1], 0.0004, 0.02)
            places[name].append([round(at / s.RATE, 4), round(part.shape[1] / s.RATE, 4)])
            gap = np.zeros((2, int(0.08 * s.RATE)))
            tape += [part, gap]
            at += part.shape[1] + gap.shape[1]
    return np.concatenate(tape, 1), places
