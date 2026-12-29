"""Tiga lagu Nyala, ditulis sebagai not. Tiap fungsi mengembalikan satu putaran utuh yang bisa diulang tanpa sambungan.

Cara menulis not: "c5:2" = do oktaf 5 sepanjang 2 langkah (16 langkah per birama), "-:4" = diam, "a3+c4+e4:6" = beberapa nada
sekaligus, huruf besar = akor dari CHORDS. Garis | wajib tiap birama; panjangnya diperiksa.
Pola drum: satu huruf per langkah, x keras, o sedang, - pelan, . diam.
"""
import numpy as np

import synth as s

STEPS = 16
LETTERS = dict(c=0, d=2, e=4, f=5, g=7, a=9, b=11)
LOUD = {"x": 1.0, "o": 0.62, "-": 0.28}
GROUPS = ("drum", "bass", "keys", "lead")
CHORDS = dict(
    # kota
    F="a3+c4+e4+g4", E="g#3+b3+d4+g4", A="g3+b3+c4+e4", G="f3+a3+bb3+d4", C="e3+a3+bb3+d4",
    D="f3+a3+c4+e4", H="f3+a3+b3+e4", M="e3+g3+b3+d4", N="e3+g3+a3+c4", B="d3+f3+a3+b3", Q="d3+f3+g#3+b3", R="e3+g3+b3+c4",
    # tarung
    S="g3+d4+g4+b4", T="a3+e4+a4+c5", U="b3+f#4+b4+d5", EM="g3+b3+d4+f#4", CM="g3+b3+c4+e4", DM="f#3+a3+c4+e4", BA="d#3+a3+d4+f#4",
    AM="g3+b3+c4+e4", DT="f#3+b3+c4+e4", GM="f#3+a3+b3+d4", CJ="e3+g3+b3+d4", FD="e3+a3+c4+f#4", BN="d#3+a3+c4+f#4", XD="f#3+a3+c4+d#4",
    # bos
    CN="c3+g3+c4+eb4", AB="c3+ab3+c4+eb4", GS="b2+g3+b3+f4", DB="db3+ab3+db4+f4", FN="c3+ab3+c4+f4", BD="d3+ab3+b3+f4", BB="d3+bb3+d4+f4",
)


def pitch(name):
    flat = name[1:].count("b") - name.count("#")
    return 12 * (int(name[-1]) + 1) + LETTERS[name[0]] - flat


def read(text):
    """Ubah tulisan not jadi [(langkah, [nada], panjang)] dan panjang totalnya."""
    notes, step = [], 0
    for number, bar in enumerate(text.replace("\n", " ").split("|"), 1):
        start = step
        for token in bar.split():
            name, length = token.split(":")
            if name != "-":
                notes.append((step, [pitch(n) for n in CHORDS.get(name, name).split("+")], float(length)))
            step += float(length)
        if step - start != STEPS:
            raise ValueError(f"Birama {number} panjangnya {step - start:g}, bukan {STEPS}: {bar.strip()}")
    return notes, step


class Song:
    def __init__(self, step, bars, swing=0.5, loop=True):
        """step = sampel per langkah, dipilih yang mudah dibagi supaya hitungannya cepat; tempo = 720000 / step."""
        self.step, self.swing = step / s.RATE, swing
        self.seconds = bars * STEPS * self.step
        self.groups = {name: s.Mix(self.seconds, loop) for name in GROUPS}
        self.random = np.random.default_rng(11)
        self.kicks = []

    def when(self, step):
        late = (self.swing - 0.5) * 2 if int(step) % 2 else 0 # langkah genap-ganjil tidak sama panjang: ayunannya
        return (step + late) * self.step

    def play(self, group, tool, text, bar, gain, power=0.75, pan=0.0, up=0, tight=0.94, **sends):
        """Mainkan tulisan not mulai birama `bar` (dari 1); up = geser sekian setengah nada."""
        for step, notes, length in read(text)[0]:
            hard = round(min(max(power + (0.06 if step % 4 == 0 else 0) + self.random.normal(0, 0.03), 0.1), 1), 1)
            at = self.when((bar - 1) * STEPS + step) + self.random.normal(0, 0.0025)
            for i, note in enumerate(notes):
                self.groups[group].put(tool(note + up, round(length * self.step * tight, 3), hard), at + i * 0.004, gain, pan, **sends)

    def beat(self, make, pattern, bars, gain, pan=0.0, **sends):
        """Pola drum untuk birama-birama ini; pola panjang (dipisah spasi) berganti tiap birama."""
        patterns = pattern.split()
        for i, bar in enumerate(bars):
            for step, mark in enumerate(patterns[i % len(patterns)]):
                if mark == ".":
                    continue
                at = self.when((bar - 1) * STEPS + step) + abs(self.random.normal(0, 0.0015))
                self.groups["drum"].put(make(int(self.random.integers(4))), at, gain * LOUD[mark] * self.random.uniform(0.92, 1.04), pan, **sends)
                if make is KICK and mark != "-":
                    self.kicks.append(at)

    def finish(self, balance, duck=0.3, **rooms):
        """Jumlahkan drum, bas, isian, dan melodi sekeras `balance` (dB); bas dan isian menunduk sebentar tiap kali kick berbunyi."""
        dip, size = s.Mix(self.seconds), int(0.16 * s.RATE)
        for at in self.kicks:
            dip.put(np.stack([(1 - np.linspace(0, 1, size)) ** 1.5] * 2), at)
        space = 1 - duck * np.minimum(dip.dry[0], 1)
        self.parts = {}
        for (name, mix), level in zip(self.groups.items(), balance):
            part = mix.spaces(**rooms) * (space if name in ("bass", "keys") else 1)
            self.parts[name] = part * 10 ** (level / 20) / max(np.sqrt((part ** 2).mean()), 1e-6)
        return s.master(sum(self.parts.values()))


KICK = lambda variant: s.kick()
SNARE = lambda variant: s.snare(variant)
SOFT = lambda variant: s.snare(variant, 205, 24.0)
FAT = lambda variant: s.snare(variant, 168, 13.0)
HAT = lambda variant: s.hat(variant)
OPEN = lambda variant: s.hat(variant + 8, 11.0)
RIM = lambda variant: s.rim(variant)
CLAP = lambda variant: s.clap(variant)
SHAKER = lambda variant: s.shaker(variant)
CRASH = lambda variant: s.crash()
RIDE = lambda variant: s.ride()
HIGH_TOM, MID_TOM, LOW_TOM = (lambda variant, note=note: s.tom(note) for note in (52, 47, 41))


def bars(first, last):
    return range(first, last + 1)


# ---------------------------------------------------------------- kota: judul, jalan, dan menu
def kota():
    song = Song(8192, 32, swing=0.57) # 88 ketukan per menit
    keys = "F:5 -:2 F:3 F:6 | E:3 E:4 -:3 E:2 E:4 | A:5 -:2 A:3 A:6 | G:5 -:2 G:1 C:3 C:5"
    walk = """f2:3 -:4 f2:1 c3:3 a2:2 -:1 f2:2 | e2:3 -:3 e2:1 -:1 b2:2 g#2:3 -:1 g#2:2
        | a2:3 a2:1 -:2 e3:2 g2:3 a2:2 -:1 ab2:2 | g2:3 -:3 d3:2 c3:3 c3:1 g2:2 e2:2"""
    for bar in (1, 5, 9, 13, 25, 29):
        song.play("keys", s.epiano, keys, bar, 0.30, 0.6, hall=0.25)
        song.play("bass", s.bass, walk, bar, 0.52, 0.7)
    # Bagian tengah: akornya berputar turun, melodinya pindah ke lead lembut dengan gesek di belakang
    turn = "D:7 D:1 -:2 D:6 | H:7 H:1 -:2 H:6 | M:7 M:1 -:2 M:6 | N:7 N:1 -:2 N:6 | B:7 B:1 -:2 B:6 | Q:7 Q:1 -:2 Q:6 | R:7 R:1 -:2 R:6 | G:7 G:1 C:3 C:5"
    song.play("keys", s.epiano, turn, 17, 0.28, 0.55, hall=0.25)
    song.play("keys", s.strings, "D:16 | H:16 | M:16 | N:16 | B:16 | Q:16 | R:16 | G:8 C:8", 17, 0.26, 0.5, up=12, tight=1.02, hall=0.35)
    song.play("bass", s.bass, """d3:3 -:3 d3:2 a2:3 c3:2 -:1 ab2:2 | g2:3 -:3 g2:2 d3:3 b2:2 -:1 db3:2 | c3:3 -:3 c3:2 g2:3 e2:2 -:1 gb2:2
        | f2:3 -:3 f2:2 c3:3 a2:2 -:1 c3:2 | b2:3 -:3 b2:2 f3:3 d3:2 -:1 f2:2 | e2:3 -:3 e2:2 g#2:3 b2:2 -:1 g#2:2
        | a2:3 -:3 a2:2 e3:3 g2:2 -:1 ab2:2 | g2:3 -:3 d3:2 c3:3 c3:1 g2:2 e2:2""", 17, 0.52, 0.7)
    song.play("lead", s.flute, """-:4 a5:4 g5:2 f5:2 e5:4 | -:2 e5:2 d5:2 e5:2 b5:6 -:2 | -:4 g5:4 e5:2 d5:2 b4:4 | -:2 c5:2 d5:2 e5:2 a5:6 g5:2
        | f5:6 e5:2 d5:4 a4:4 | b4:2 d5:2 f5:2 g#5:6 -:4 | e5:6 d5:2 c5:2 b4:2 g4:4 | a4:4 bb4:4 d5:4 e5:4""", 17, 0.38, 0.7, hall=0.4, echo=0.22)
    answer = "-:2 c5:2 e5:2 a5:4 g5:2 e5:4 | f5:2 d5:2 b4:2 g#4:4 -:2 b4:4 | e5:8 -:2 d5:2 c5:2 b4:2 | bb4:4 a4:4 g4:6 -:2"
    song.play("lead", s.vibes, "-:2 c5:2 e5:2 g5:3 -:1 e5:6 | d5:2 b4:2 g#4:4 -:2 b4:2 d5:2 e5:2 | c5:6 -:2 b4:2 a4:2 g4:4 | a4:3 bb4:3 d5:2 e5:6 -:2 |" + answer, 1, 0.40, 0.7, hall=0.35, echo=0.18)
    second = """a4:2 c5:2 e5:2 g5:1 a5:5 g5:2 e5:2 | g5:3 f5:3 e5:2 d5:2 b4:2 g#4:4 | a4:2 b4:2 c5:2 e5:4 -:2 g5:2 e5:2 | f5:3 d5:3 bb4:2 a4:2 c5:2 e5:4
        | -:2 e5:2 g5:2 c6:4 b5:2 a5:2 g5:2 | g#5:4 e5:2 d5:2 -:2 b4:2 d5:4 | c5:2 d5:2 e5:4 -:2 a4:2 b4:2 c5:2 | d5:4 bb4:2 a4:2 g4:4 -:4"""
    song.play("lead", s.vibes, second, 9, 0.34, 0.7, hall=0.35, echo=0.18)
    song.play("lead", s.guitar, second, 9, 0.17, 0.6, pan=-0.35, up=-12, hall=0.3)
    song.play("lead", s.vibes, "-:8 g5:2 e5:2 c5:4 | -:8 d5:2 b4:2 g#4:4 | -:8 e5:2 c5:2 b4:4 | -:4 d5:4 -:2 e5:6 |" + answer, 25, 0.38, 0.65, pan=0.15, hall=0.45, echo=0.3)
    song.play("keys", s.strings, "F:16 | E:16 | A:16 | G:8 C:8", 29, 0.22, 0.45, up=12, tight=1.02, hall=0.35)
    # Drum: santai, dan di birama 25-28 hanya tersisa hi-hat dan rim
    full = [*bars(1, 24), *bars(29, 32)]
    song.beat(KICK, "x......o..x..... x..-......x..o..", full, 0.62)
    song.beat(KICK, "x...............", bars(25, 28), 0.5)
    song.beat(SOFT, "....x.......x... ....x....-..x..-", full, 0.50, hall=0.12)
    song.beat(RIM, "....x..-....x..o", bars(25, 28), 0.42, 0.2, hall=0.25)
    song.beat(HAT, "x-o-x-o-x-o-x-o- x-o-x-oox-o-x-o-", bars(1, 32), 0.19, 0.25)
    song.beat(OPEN, "................ ................ ................ ..............x.", bars(1, 32), 0.10, 0.25)
    song.beat(SHAKER, "o-x-o-x-o-x-o-x-", bars(9, 24), 0.12, -0.4)
    song.beat(SOFT, ".............-ox", (8, 16, 24, 28), 0.30, hall=0.1)
    song.beat(RIDE, "x...............", (1, 9, 17, 29), 0.22, -0.3, hall=0.2)
    return song, song.finish((-20, -21, -21.5, -20), hall=(2.0, 0.9), echo=(song.step * 3, 0.42, 0.5))


# ---------------------------------------------------------------- tarung: funk yang mendorong
def tarung():
    song = Song(5400, 32, swing=0.52) # 133
    riff = "e2:2 -:1 e3:1 -:2 d3:1 e3:1 e2:1 -:1 g2:2 a2:1 bb2:1 b2:2 | e2:2 -:1 e3:1 -:2 d3:1 e3:1 -:2 g3:1 e3:1 d3:1 -:1 b2:1 a2:1"
    lift = """c3:2 -:1 c3:1 -:2 g2:1 bb2:1 c3:1 -:1 c3:2 e3:1 g3:1 e3:2 | d3:2 -:1 d3:1 -:2 c3:1 d3:1 -:2 d3:1 f#3:1 a3:1 -:1 f#3:1 d3:1
        | e2:2 -:1 e3:1 -:2 d3:1 e3:1 e2:1 -:1 g2:2 a2:1 bb2:1 b2:2 | b2:2 -:2 b2:2 -:2 d#3:2 f#3:2 a3:2 b2:1 d#2:1"""
    for bar in (1, 9):
        song.play("bass", s.slap, f"{riff} | {riff} | {lift}", bar, 0.46, 0.8, tight=0.85)
        song.play("lead", s.brass, "-:6 S:1 -:9 | -:6 S:1 -:3 S:2 T:2 U:2 | -:6 S:1 -:9 | -:6 S:1 -:3 S:2 T:2 U:2 | -:6 CM:1 -:7 CM:2 | -:6 DM:1 -:5 DM:2 DM:2 | -:6 S:1 -:3 S:2 T:2 U:2 | BA:3 -:1 BA:2 -:2 BA:6 -:2", bar, 0.15, 0.8, tight=0.8, hall=0.3)
        for i, chord in enumerate(("EM", "EM", "EM", "EM", "CM", "DM", "EM", "BA")):
            song.play("keys", s.clav, f"{chord}:1 -:1 {chord}:1 {chord}:1 -:2 {chord}:1 -:1 {chord}:1 {chord}:1 -:1 {chord}:1 -:1 {chord}:1 {chord}:1 -:1", bar + i, 0.24, 0.6, pan=-0.45, hall=0.12)
    tune = """b4:3 d5:3 e5:2 g5:3 f#5:3 d5:2 | e5:6 -:4 b4:2 a4:2 b4:2 | b4:3 d5:3 e5:2 g5:3 a5:3 g5:2 | b5:6 a5:2 g5:4 e5:4
        | e5:3 g5:3 c6:2 b5:4 g5:4 | a5:3 f#5:3 d5:2 a5:4 b5:4 | b5:3 a5:3 g5:2 e5:4 d5:2 e5:2 | d#5:4 f#5:4 a5:4 b5:4"""
    song.play("lead", s.lead, tune, 9, 0.30, 0.8, hall=0.25, echo=0.2)
    song.play("lead", s.brass, tune, 9, 0.17, 0.7, pan=0.3, up=-12, hall=0.25)
    # Bagian tengah: akor berputar, gesek dan lead melambung
    song.play("bass", s.slap, """a2:3 a2:1 -:2 a3:1 a2:1 -:2 g2:2 a2:2 c3:2 | d3:3 d3:1 -:2 d3:1 c3:1 -:2 a2:2 f#2:2 a2:2 | g2:3 g2:1 -:2 g3:1 g2:1 -:2 f#2:2 g2:2 b2:2
        | c3:3 c3:1 -:2 g3:1 c3:1 -:2 e3:2 d3:2 c3:2 | f#2:3 f#2:1 -:2 f#3:1 e3:1 -:2 c3:2 a2:2 f#2:2 | b2:3 b2:1 -:2 a3:1 b2:1 -:2 d#3:2 f#3:2 b2:2
        | e2:3 e2:1 -:2 e3:1 d3:1 -:2 b2:2 g2:2 e2:2 | e2:2 e3:2 d3:2 b2:2 a2:2 g2:2 f#2:2 g#2:2""", 17, 0.46, 0.8, tight=0.9)
    pads = "AM:16 | DT:16 | GM:16 | CJ:16 | FD:16 | BN:16 | EM:16 | EM:16"
    song.play("keys", s.strings, pads, 17, 0.32, 0.65, up=12, tight=1.02, hall=0.3)
    for i, chord in enumerate(("AM", "DT", "GM", "CJ", "FD", "BN", "EM", "EM")):
        song.play("keys", s.epiano, f"{chord}:3 -:3 {chord}:2 -:4 {chord}:4", 17 + i, 0.22, 0.75, hall=0.2)
    song.play("lead", s.lead, """e5:6 c5:2 b4:4 e5:4 | f#5:6 e5:2 d5:4 a5:4 | b5:6 a5:2 f#5:4 d5:4 | g5:8 -:4 b4:4
        | c5:4 e5:4 a5:6 g5:2 | f#5:4 d#5:4 c6:4 a5:4 | b5:12 -:4 | -:4 e5:2 g5:2 a5:2 bb5:2 b5:2 d6:2""", 17, 0.32, 0.8, hall=0.3, echo=0.25)
    # Turun sebentar, lalu naik lagi ke awal
    song.play("bass", s.slap, """e2:8 -:4 b2:2 d3:2 | g2:8 -:4 f#2:2 g2:2 | c3:8 -:4 g2:2 bb2:2 | b2:8 -:2 b2:2 a2:2 f#2:2
        | c3:2 c3:1 c3:1 -:2 c3:2 c3:1 c3:1 -:2 g2:2 c3:2 | d3:2 d3:1 d3:1 -:2 d3:2 d3:1 d3:1 -:2 a2:2 d3:2
        | d#3:2 d#3:1 d#3:1 -:2 d#3:2 d#3:1 d#3:1 -:2 a2:2 c3:2 | b2:2 -:2 b2:2 -:2 b2:2 a2:2 f#2:2 d#2:2""", 25, 0.46, 0.8, tight=0.9)
    song.play("keys", s.epiano, "EM:8 -:2 EM:6 | GM:8 -:2 GM:6 | CM:8 -:2 CM:6 | BA:8 -:2 BA:6", 25, 0.30, 0.7, hall=0.35)
    song.play("lead", s.vibes, "-:4 b4:2 d5:2 f#5:6 -:2 | -:4 d5:2 e5:2 g5:6 -:2 | -:4 e5:2 g5:2 bb5:6 -:2 | a5:4 g5:2 f#5:2 d#5:8", 25, 0.36, 0.8, hall=0.4, echo=0.3)
    climb = "{0}:2 {0}:1 {0}:1 -:2 {0}:2 {0}:1 {0}:1 -:2 {0}:2 {0}:2"
    song.play("lead", s.brass, " | ".join([climb.format("CM"), climb.format("DM"), climb.format("XD"), "BA:2 -:2 BA:2 -:2 BA:2 -:2 BA:2 -:2"]), 29, 0.16, 0.8, up=12, tight=0.75, hall=0.3)
    # Drum
    loud = [*bars(1, 24), *bars(29, 31)]
    song.beat(KICK, "x.x...x...x..x.. x..x....x.x.....", loud, 0.70)
    song.beat(SNARE, "....x..-.-..x..- ....x..-.-..x.-o", loud, 0.74, hall=0.14)
    song.beat(KICK, "x.........x.....", bars(25, 28), 0.70)
    song.beat(SNARE, "........x.......", bars(25, 28), 0.74, hall=0.35)
    song.beat(CLAP, "....x.......x...", [*bars(9, 24), *bars(29, 31)], 0.42, 0.1, hall=0.2)
    song.beat(HAT, "x-o-x-o-x-o-x-o- x-o-x-o-x-oox-..", [*bars(1, 16), *bars(29, 31)], 0.30, 0.3)
    song.beat(HAT, "x...o...x...o...", bars(25, 28), 0.18, 0.3)
    song.beat(OPEN, "................ ..............x.", bars(1, 16), 0.16, 0.3)
    song.beat(RIDE, "x.o.x.o.x.o.x.o.", bars(17, 24), 0.36, -0.35)
    song.beat(CRASH, "x...............", (1, 9, 17, 25, 29), 0.34, -0.2, hall=0.2)
    song.beat(SNARE, "..........oo-xox", (8, 24), 0.62, hall=0.1)
    song.beat(HIGH_TOM, "........xx......", (16, 28), 0.46, 0.3)
    song.beat(MID_TOM, "..........xx....", (16, 28), 0.46)
    song.beat(LOW_TOM, "............x.xx", (16, 28), 0.50, -0.3)
    song.beat(KICK, "x...x...x...x...", (32,), 0.70)
    song.beat(SNARE, "-.-.-.o.o-o-oxxx", (32,), 0.70, hall=0.1)
    return song, song.finish((-16, -20, -21, -18.5), hall=(1.3, 0.85), echo=(song.step * 3, 0.38, 0.45))


# ---------------------------------------------------------------- bos: tegang, dengan tok-tok lampu penyeberangan
def bos():
    song = Song(4800, 32) # 150
    push = """c2:2 c2:2 c2:1 c2:1 eb2:2 c2:2 c2:2 bb1:2 b1:2 | c2:2 c2:2 c2:1 c2:1 gb2:2 f2:2 eb2:2 c2:2 bb1:2
        | {0} | c2:2 c2:2 c2:1 c2:1 eb2:2 c2:2 c2:2 bb1:2 b1:2 | c2:2 c2:2 c2:1 c2:1 gb2:2 f2:2 eb2:2 c2:2 bb1:2
        | db2:2 db2:2 db2:1 db2:1 f2:2 db2:2 ab1:2 bb1:2 c2:2 | g1:2 g1:2 g1:1 g1:1 ab1:2 g1:2 b1:2 d2:2 f2:2""".format(
        "ab1:2 ab1:2 ab1:1 ab1:1 c2:2 ab1:2 ab1:2 bb1:2 b1:2 | g1:2 g1:2 g1:1 g1:1 b1:2 d2:2 f2:2 g2:2 b1:2")
    song.play("bass", s.growl, push, 1, 0.62, 0.8, tight=0.8)

    def run(chords, bar, gain, power=0.7, order=(0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 3, 2, 1, 0)):
        """Gesek pendek 16 langkah yang berlari di nada-nada akor."""
        for i, chord in enumerate(chords.split()):
            tones = [pitch(name) + 12 for name in CHORDS[chord].split("+")]
            for step, place in enumerate(order):
                loud = round(power + (0.2 if step % 3 == 0 and step < 12 or step == 12 else 0), 1)
                song.groups["keys"].put(s.staccato(tones[place], round(song.step * 0.8, 3), loud), song.when((bar - 1 + i) * STEPS + step), gain, 0.25 if step % 2 else -0.25, hall=0.2)

    run("CN CN AB GS CN CN DB GS", 1, 0.34)
    # Tema Simpang: tiup rendah
    song.play("lead", s.brass, """c4:6 eb4:2 d4:4 g3:4 | ab3:6 c4:2 b3:8 | c4:6 eb4:2 g4:4 f4:4 | eb4:4 d4:4 b3:8
        | ab4:6 g4:2 f4:4 eb4:4 | d4:6 f4:2 ab4:4 g4:4 | f4:4 eb4:4 db4:4 f4:4 | g4:12 -:4""", 9, 0.40, 0.8, hall=0.35)
    song.play("lead", s.brass, """c4:6 eb4:2 d4:4 g3:4 | ab3:6 c4:2 b3:8 | c4:6 eb4:2 g4:4 f4:4 | eb4:4 d4:4 b3:8
        | ab4:6 g4:2 f4:4 eb4:4 | d4:6 f4:2 ab4:4 g4:4 | f4:4 eb4:4 db4:4 f4:4 | g4:12 -:4""", 9, 0.26, 0.7, pan=-0.3, up=-12, hall=0.35)
    pound = lambda root, fifth: f"{root}:2 {root}:2 {root}:1 {root}:1 {root}:2 {root}:2 {root}:2 {fifth}:2 {root}:2"
    song.play("bass", s.growl, " | ".join(pound(*pair) for pair in (("c2", "g2"), ("ab1", "g1"), ("c2", "g2"), ("g1", "d2"), ("f2", "c2"), ("b1", "f2"), ("db2", "ab1"), ("g1", "d2"))), 9, 0.62, 0.8, tight=0.8)
    run("CN AB CN GS FN BD DB GS", 9, 0.22, 0.5)
    # Lawan balik: lead tinggi di atas akor yang naik
    song.play("lead", s.lead, """c5:3 eb5:3 ab5:2 g5:4 eb5:4 | d5:3 f5:3 bb5:2 ab5:4 f5:4 | g5:6 eb5:2 c5:4 d5:4 | eb5:8 bb4:4 c5:4
        | c5:3 eb5:3 ab5:2 c6:4 bb5:4 | bb5:3 ab5:3 f5:2 d5:4 f5:4 | g5:4 b4:4 d5:4 f5:4 | g5:6 ab5:2 b5:8""", 17, 0.36, 0.8, hall=0.3, echo=0.22)
    song.play("keys", s.strings, "AB:16 | BB:16 | CN:16 | CN:16 | AB:16 | BB:16 | GS:16 | GS:16", 17, 0.36, 0.7, up=12, tight=1.02, hall=0.35)
    song.play("bass", s.growl, " | ".join(pound(*pair) for pair in (("ab1", "eb2"), ("bb1", "f2"), ("c2", "g2"), ("eb2", "bb1"), ("ab1", "eb2"), ("bb1", "f2"), ("g1", "d2"), ("g1", "b1"))), 17, 0.62, 0.8, tight=0.8)
    # Jeda yang makin rapat, seperti waktu menyeberang hampir habis
    song.play("bass", s.growl, """c2:3 -:1 c2:1 -:1 eb2:2 -:2 gb2:3 f2:1 eb2:2 | c2:3 -:1 c2:1 -:1 bb1:2 -:2 a1:3 ab1:1 g1:2 | c2:3 -:1 c2:1 -:1 eb2:2 -:2 gb2:3 f2:1 eb2:2 | c2:3 -:1 c2:1 -:1 bb1:2 -:2 b1:3 c2:1 d2:2
        | ab1:2 ab1:2 ab1:2 ab1:2 ab1:2 ab1:2 ab1:2 ab1:2 | bb1:2 bb1:2 bb1:2 bb1:2 bb1:2 bb1:2 bb1:2 bb1:2 | b1:1 b1:1 b1:1 b1:1 b1:1 b1:1 b1:1 b1:1 b1:1 b1:1 b1:1 b1:1 b1:1 b1:1 b1:1 b1:1 | g1:2 -:2 g1:2 -:2 g1:2 ab1:2 bb1:2 b1:2""", 25, 0.62, 0.8, tight=0.85)
    run("AB BB BD GS", 29, 0.34)
    song.play("lead", s.brass, "-:16 | -:10 eb4+gb4:2 d4+f4:4 | -:16 | -:10 eb4+gb4:2 d4+g4:4 | AB:4 -:12 | BB:4 -:12 | BD:4 -:4 BD:4 -:4 | GS:2 -:2 GS:2 -:2 GS:8", 25, 0.22, 0.8, hall=0.4)
    # Tok-tok penyeberangan
    song.beat(RIM, "x...x...x...x...", [*bars(1, 8), *bars(25, 28)], 0.55, 0.4, hall=0.3, echo=0.15)
    song.beat(RIM, "x.x.x.x.x.x.x.x.", bars(29, 30), 0.58, 0.4, hall=0.3)
    song.beat(RIM, "xxxxxxxxxxxxxxxx", (31,), 0.60, 0.4, hall=0.3)
    # Drum
    drive = [*bars(1, 24), *bars(29, 31)]
    song.beat(KICK, "x..x..x.x..x..x. x..x..x.x.x.x...", drive, 0.72)
    song.beat(FAT, "....x.......x...", drive, 0.82, hall=0.2)
    song.beat(HAT, "x.o.x.o.x.o.x.o.", [*bars(1, 8), *bars(29, 31)], 0.30, 0.3)
    song.beat(RIDE, "x.o.x.o.x.o.x.o.", bars(17, 24), 0.36, -0.35)
    song.beat(OPEN, "..x...x...x...x.", bars(9, 16), 0.15, 0.3)
    song.beat(KICK, "x.....x.........", bars(25, 28), 0.72)
    song.beat(LOW_TOM, "x..o..x..o..x.o.", bars(25, 28), 0.42, -0.25, hall=0.2)
    song.beat(HIGH_TOM, "..o...o...o..x.x", bars(27, 28), 0.34, 0.3, hall=0.2)
    song.beat(CRASH, "x...............", (1, 9, 17, 25, 29), 0.38, -0.2, hall=0.2)
    song.beat(FAT, "..........o.oxxx", (8, 16), 0.70, hall=0.1)
    song.beat(HIGH_TOM, "........xx......", (24,), 0.48, 0.3)
    song.beat(LOW_TOM, "..........xxx.xx", (24,), 0.52, -0.3)
    song.beat(KICK, "x...x...x.x.x.x.", (32,), 0.72)
    song.beat(FAT, "....x...x.xxxxxx", (32,), 0.72, hall=0.1)
    return song, song.finish((-16.5, -20, -20, -18), hall=(1.6, 0.85), echo=(song.step * 3, 0.35, 0.4))


SONGS = dict(kota=kota, tarung=tarung, bos=bos)
