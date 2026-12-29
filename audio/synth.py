"""Alat musik, drum, ruang, dan mixer untuk build_music.py dan build_effects.py. Cukup numpy; ffmpeg hanya untuk menulis .ogg."""
import subprocess
from functools import lru_cache

import numpy as np

RATE = 48000
TABLE = 4096          # titik per putaran gelombang
FRAME = 240           # filter alat musik bergerak tiap 5 ms
rng = np.random.default_rng(7)


def hz(note):
    return 440 * 2 ** ((note - 69) / 12)


def clock(seconds):
    return np.arange(max(int(seconds * RATE), 1)) / RATE


def fade(sound, start=0.002, end=0.01):
    """Naik dan turun halus di ujung, supaya tidak ada bunyi klik."""
    sound = np.array(sound, dtype=float)
    a, b = (min(max(int(length * RATE), 1), sound.shape[-1]) for length in (start, end))
    sound[..., :a] *= np.linspace(0, 1, a)
    sound[..., -b:] *= np.linspace(1, 0, b)
    return sound


def shape(sound, curve):
    """Saring lewat spektrum: curve(frekuensi) memberi kerasnya, 0-1."""
    size = sound.shape[-1]
    return np.fft.irfft(np.fft.rfft(sound) * curve(np.fft.rfftfreq(size, 1 / RATE)), size)


def low(cut, steep=2):
    return lambda f: 1 / np.sqrt(1 + (f / cut) ** (2 * steep))


def high(cut, steep=2):
    return lambda f: 1 / np.sqrt(1 + (cut / np.maximum(f, 1)) ** (2 * steep))


def band(bottom, top, steep=2):
    return lambda f: high(bottom, steep)(f) * low(top, steep)(f)


def noise(seconds, curve=None):
    sound = rng.standard_normal(len(clock(seconds)))
    return sound if curve is None else shape(sound, curve)


def sweep(seconds, path, width=0.5):
    """Desis yang nadanya bergerak: path = [(bagian waktu 0-1, frekuensi)], width = lebar desisnya dalam oktaf."""
    t, size = clock(seconds), 1024
    centre = np.interp(t / seconds, *zip(*[(at, np.log2(f)) for at, f in path]))
    window, hop = np.hanning(size), size // 4
    padded = np.concatenate([np.zeros(size), rng.standard_normal(len(t)), np.zeros(size)])
    out, f = np.zeros(len(padded)), np.log2(np.maximum(np.fft.rfftfreq(size, 1 / RATE), 1))
    for i in range(0, len(padded) - size, hop):
        c = centre[min(max(i - size // 2, 0), len(t) - 1)]
        out[i:i + size] += np.fft.irfft(np.fft.rfft(padded[i:i + size] * window) * np.exp(-((f - c) / width) ** 2), size) * window
    return out[size:size + len(t)]


def drive(sound, amount):
    """Sedikit jenuh: menambah nada atas, supaya bas terdengar juga di speaker HP."""
    return np.tanh(sound * amount) / np.tanh(amount)


# ---------------------------------------------------------------- alat musik; semuanya (nada MIDI, lama detik, keras 0-1)
def table_wave(freq, cutoff, harmonics, resonance=0.8, poles=2):
    """Gelombang yang kaya nada atas dan disaring, tanpa alias. freq dan cutoff: angka tiap sampel."""
    k = np.arange(1, TABLE // 2)
    steps = np.arange(0, len(freq) + FRAME, FRAME)
    marks = np.minimum(steps, len(freq) - 1)
    ratio = k[None, :] * freq[marks, None] / cutoff[marks, None]
    gain = (1 / np.sqrt((1 - ratio ** 2) ** 2 + (ratio / resonance) ** 2)) ** (poles / 2)
    spectrum = np.zeros((len(marks), TABLE // 2 + 1), complex)
    spectrum[:, 1:-1] = -1j * harmonics(k) * gain * (k * freq[marks, None] < 17000)
    tables = np.fft.irfft(spectrum, TABLE) * TABLE / 2
    place = (np.cumsum(freq) / RATE + rng.random()) % 1 * TABLE
    left, frame = place.astype(int), np.arange(len(freq)) / FRAME
    row, mix, slide = frame.astype(int), frame % 1, place % 1
    right = (left + 1) % TABLE
    read = lambda r: tables[r, left] * (1 - slide) + tables[r, right] * slide
    return read(row) * (1 - mix) + read(row + 1) * mix


def hold(t, length, attack, release, sag=0.0):
    """Naik, bertahan (boleh melemah pelan), lalu lepas setelah `length` detik."""
    body = np.clip(t / attack, 0, 1) ** 0.7 * np.exp(-t * sag)
    return body * np.clip(1 - (t - length) / release, 0, 1) ** 2


@lru_cache(None)
def epiano(note, length, power):
    """Piano listrik: dua pasang FM, badan dan dentingnya."""
    t, f = clock(length + 0.25), hz(note)
    turn = 2 * np.pi * f * t
    body = np.sin(turn + (0.35 + 1.5 * power) * np.exp(-t * 3.2) * np.sin(turn) + 0.12 * np.sin(2 * turn))
    tine = np.sin(turn + 0.9 * power * np.exp(-t * 14) * np.sin(14 * turn)) - np.sin(turn)
    sound = (body + 0.5 * tine) * np.exp(-t * (0.9 + note / 90)) * hold(t, length, 0.003, 0.22) * (0.35 + 0.65 * power)
    sway = 0.22 * np.sin(2 * np.pi * 4.6 * t + note)
    return fade(np.stack([sound * (1 + sway), sound * (1 - sway)]) * 0.5)


@lru_cache(None)
def vibes(note, length, power):
    """Vibrafon, untuk melodi malam."""
    t, f = clock(length + 1.4), hz(note)
    sound = sum(level * np.sin(2 * np.pi * f * ratio * t) * np.exp(-t * decay) for ratio, level, decay in ((1, 1, 1.5), (3.93, 0.30 * power, 6), (9.2, 0.10 * power, 24)))
    return fade(sound * (1 + 0.22 * np.sin(2 * np.pi * 5.4 * t)) * hold(t, length + 0.5, 0.003, 0.9) * 0.5 * (0.4 + 0.6 * power))


def string(note, length, power, spot, soft, damp, fuzz=0.0, release=0.05):
    """Senar dipetik: spot = tempat memetik (0-1), soft = makin besar makin gelap, damp = seberapa cepat nada atasnya habis."""
    t, f = clock(length + release), hz(note)
    k = np.arange(1, int(min(9000 / f, 60)) + 1)
    level = np.abs(np.sin(np.pi * k * spot)) / k ** (soft - 0.5 * power)
    pitch = f * k * np.sqrt(1 + 0.00012 * k ** 2) # senar asli sedikit fals di nada atas
    sound = (level[:, None] * np.exp(-t[None] * (0.8 + damp * k[:, None] ** 1.1)) * np.sin(2 * np.pi * pitch[:, None] * t[None])).sum(0)
    sound /= np.abs(sound).max() + 1e-9
    return fade((drive(sound, 1 + fuzz) if fuzz else sound) * hold(t, length, 0.002, release) * (0.45 + 0.55 * power), 0.0015)


@lru_cache(None)
def bass(note, length, power):
    """Bas jari: hangat, sedikit jenuh."""
    sound = string(note, length, power, 0.17, 1.35, 0.55, 1.2)
    tick = noise(0.02, band(500, 2500)) * np.linspace(1, 0, int(0.02 * RATE)) ** 2 * 0.06
    sound[:len(tick)] += tick * power
    return sound


@lru_cache(None)
def slap(note, length, power):
    """Bas slap: nada rendah ditampar, nada tinggi dicabik."""
    sound = string(note, length, power, 0.09, 1.02, 0.38 if note < 48 else 0.5, 1.6, 0.03)
    tick = noise(0.012, band(1800, 7000)) * np.linspace(1, 0, int(0.012 * RATE)) ** 2 * (0.10 if note < 48 else 0.22)
    sound[:len(tick)] += tick * power
    return sound


@lru_cache(None)
def guitar(note, length, power):
    return string(note, length, power, 0.22, 1.25, 0.42, 0.6, 0.06)


@lru_cache(None)
def clav(note, length, power):
    """Clavinet lewat wah: petikan pendek yang vokalnya membuka lalu menutup."""
    t = clock(length + 0.04)
    centre = 500 + 1700 * power * np.minimum(t / 0.03, 1) * np.exp(-t * 9)
    sound = table_wave(np.full(len(t), hz(note)), centre, lambda k: np.abs(np.sin(np.pi * k * 0.11)) / k ** 0.6, 2.6, 2)
    return fade(sound * np.exp(-t * 7) * hold(t, length, 0.002, 0.04) * 0.16 * (0.4 + 0.6 * power))


def choir_of(note, length, power, spread, cutoff, attack, release, harmonics, vibrato=0.0, scoop=0.0, resonance=0.8, poles=2, tail=0.05):
    """Beberapa suara yang sedikit beda nada, ditebar kiri-kanan: dasar tiup, gesek, dan lead."""
    t = clock(length + release + tail)
    bend = scoop * np.exp(-t * 40) + vibrato * np.clip((t - 0.18) / 0.25, 0, 1) * np.sin(2 * np.pi * 5.3 * t)
    out = np.zeros((2, len(t)))
    for i, cents in enumerate(spread):
        side = 0.5 if len(spread) == 1 else i / (len(spread) - 1)
        voice = table_wave(hz(note + cents / 100 + bend), np.broadcast_to(cutoff(t), t.shape), harmonics, resonance, poles)
        out += np.array([np.cos(side * np.pi / 2), np.sin(side * np.pi / 2)])[:, None] * voice
    return fade(out * hold(t, length, attack, release) / len(spread) ** 0.7 * (0.35 + 0.65 * power))


SAW = lambda k: 1 / k
PULSE = lambda k: np.sin(np.pi * k * 0.28) / k * 1.3


@lru_cache(None)
def brass(note, length, power):
    bloom = lambda t: 420 + (900 + 3400 * power) * np.clip(t / 0.045, 0, 1) * (0.45 + 0.55 * np.exp(-t * 5))
    return choir_of(note, length, power, (-7, 0, 6), bloom, 0.018, 0.07, SAW, 0.10, -0.25) * 0.34


@lru_cache(None)
def strings(note, length, power):
    return choir_of(note, length, power, (-11, -4, 3, 10), lambda t: 900 + 2300 * power * np.clip(t / 0.5, 0.25, 1), 0.16, 0.40, SAW, 0.05) * 0.22


@lru_cache(None)
def staccato(note, length, power):
    """Gesek pendek, untuk pola tegang di musik bos."""
    return choir_of(note, length, power, (-9, 0, 8), lambda t: 700 + 3600 * power * np.exp(-t * 14), 0.010, 0.07, SAW) * 0.30


@lru_cache(None)
def lead(note, length, power):
    return choir_of(note, length, power, (-6, 6), lambda t: 900 + 3300 * power * (0.55 + 0.45 * np.exp(-t * 4)), 0.012, 0.09, PULSE, 0.16, -0.25, 1.1) * 0.30


@lru_cache(None)
def flute(note, length, power):
    """Lead lembut bernapas, untuk bagian tengah musik kota."""
    t = clock(length + 0.18)
    turn = 2 * np.pi * np.cumsum(hz(note + 0.14 * np.clip((t - 0.2) / 0.3, 0, 1) * np.sin(2 * np.pi * 5 * t) - 0.3 * np.exp(-t * 30))) / RATE
    tone = np.sin(turn) + 0.22 * np.sin(2 * turn) + 0.10 * np.sin(3 * turn) + 0.03 * np.sin(4 * turn)
    breath = noise(length + 0.18, band(hz(note) * 1.5, 6000)) * (0.05 + 0.20 * np.exp(-t * 22))
    return fade((tone + breath) * hold(t, length, 0.045, 0.16) * 0.34 * (0.4 + 0.6 * power))


@lru_cache(None)
def growl(note, length, power):
    """Bas synth kasar untuk bos."""
    t = clock(length + 0.05)
    freq = np.full(len(t), hz(note))
    sound = table_wave(freq, 260 + 1900 * power * np.exp(-t * 11), SAW, 1.6, 4) + 0.6 * np.sin(2 * np.pi * freq * t)
    return fade(drive(sound * 0.8, 2.2) * hold(t, length, 0.003, 0.04) * 0.55 * (0.5 + 0.5 * power))


@lru_cache(None)
def bell(note, length, power):
    t, f = clock(length), hz(note)
    sound = sum(level * np.sin(2 * np.pi * f * ratio * t) * np.exp(-t * decay) for ratio, level, decay in ((1, 1, 4), (2.01, 0.5, 6), (3.01, 0.25, 9), (5.4, 0.16 * power, 16)))
    return fade(sound * 0.4 * power, 0.001, length * 0.4)


# ---------------------------------------------------------------- drum
def metal(seconds, freqs, bottom):
    """Logam: beberapa gelombang kotak yang tidak selaras, hanya bagian atasnya."""
    t = clock(seconds)
    sound = sum(np.sign(np.sin(2 * np.pi * f * t + rng.random() * 6)) for f in freqs) / len(freqs)
    return shape(sound + 0.7 * rng.standard_normal(len(t)), band(bottom, 15000, 3))


@lru_cache(None)
def kick(deep=48, punch=170, tail=9.0):
    t = clock(0.42)
    turn = 2 * np.pi * np.cumsum(deep + punch * np.exp(-t * 34)) / RATE
    click = noise(0.42, band(900, 6000)) * np.exp(-t * 260) * 0.7
    knock = np.sin(2 * np.pi * 330 * t) * np.exp(-t * 60) * 0.35 # yang ini yang terdengar di speaker HP
    return fade(drive(np.sin(turn) * np.exp(-t * tail) + knock + click, 1.7), 0.0008, 0.05)


@lru_cache(None)
def snare(variant=0, tone=190, tail=17.0):
    t = clock(0.34)
    body = np.sin(2 * np.pi * np.cumsum(tone + 70 * np.exp(-t * 60)) / RATE) * np.exp(-t * 24) + 0.5 * np.sin(2 * np.pi * tone * 1.78 * t) * np.exp(-t * 34)
    wires = noise(0.34, band(1300, 11000)) * np.exp(-t * tail)
    return fade(drive(body * 0.8 + wires * 0.62, 1.4), 0.0008, 0.05) * 0.8


@lru_cache(None)
def rim(variant=0):
    t = clock(0.10)
    return fade(sum(np.sin(2 * np.pi * f * t) * np.exp(-t * d) for f, d in ((820, 70), (1730, 95), (2550, 120))) * 0.42, 0.0005)


@lru_cache(None)
def clap(variant=0):
    t = clock(0.30)
    hits = sum(np.where(t >= at, np.exp(-np.maximum(t - at, 0) * d), 0) for at, d in ((0, 190), (0.011, 190), (0.023, 26)))
    return fade(noise(0.30, band(900, 6500)) * hits * 0.55, 0.0005)


@lru_cache(None)
def hat(variant=0, tail=70.0):
    t = clock(min(5 / tail, 0.5))
    return fade(metal(len(t) / RATE, (2070, 3110, 3650, 4280, 5390, 6230), 7200) * np.exp(-t * tail) * 0.8, 0.0005)


@lru_cache(None)
def shaker(variant=0):
    t = clock(0.11)
    return fade(noise(0.11, band(5200, 12000)) * np.sin(np.pi * np.clip(t / 0.10, 0, 1)) ** 1.6 * 0.6)


@lru_cache(None)
def crash(variant=0, tail=2.6):
    t = clock(2.2)
    return fade(metal(2.2, (1310, 1970, 2690, 3370, 4170, 5230, 6110, 7450), 2600) * np.exp(-t * tail) * 0.6, 0.001, 0.4)


@lru_cache(None)
def ride(variant=0):
    t = clock(0.6)
    ping = np.sin(2 * np.pi * 3380 * t) * np.exp(-t * 16) * 0.22
    return fade(metal(0.6, (1870, 2590, 3380, 4610, 5930), 4500) * np.exp(-t * 8) * 0.4 + ping, 0.0005, 0.1)


@lru_cache(None)
def tom(note=45):
    t = clock(0.45)
    return fade(drive(np.sin(2 * np.pi * np.cumsum(hz(note) * (1 + 0.9 * np.exp(-t * 30))) / RATE) * np.exp(-t * 9) + noise(0.45, band(400, 3000)) * np.exp(-t * 60) * 0.15, 1.5), 0.001, 0.06)


# ---------------------------------------------------------------- ruang dan mixer
@lru_cache(None)
def room(seconds, dark=4500):
    """Gema buatan: desis kiri-kanan yang meluruh, nada tingginya lebih cepat habis."""
    t = clock(seconds)
    out = np.zeros((2, len(t)))
    for bottom, top, last in ((90, 400, 1.0), (400, 1600, 0.9), (1600, dark, 0.65), (dark, 12000, 0.35)):
        out += np.stack([noise(seconds, band(bottom, top)) for _ in range(2)]) * np.exp(-6.9 * t / (seconds * last))
    out *= np.clip(t / 0.012, 0, 1)
    return out / np.sqrt((out ** 2).sum(1, keepdims=True))


class Mix:
    """Pita stereo. Untuk lagu yang berulang, ekor nada di ujung akhir menyambung ke awal, jadi ulangannya tanpa sambungan."""

    def __init__(self, seconds, loop=True):
        self.size, self.loop = int(round(seconds * RATE)), loop
        self.dry, self.wet = np.zeros((2, self.size)), {}

    def put(self, sound, at, gain=1.0, pan=0.0, **sends):
        """Taruh bunyi mulai detik `at`; sends: hall=0.3, echo=0.2, ... = seberapa banyak yang masuk ke ruang itu."""
        start = int(round(at * RATE))
        if sound.ndim == 1:
            sound = np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)])[:, None] * sound
        elif pan:
            sound = sound * np.array([min(1 - pan, 1), min(1 + pan, 1)])[:, None]
        if start < 0 and not self.loop:
            sound, start = sound[:, -start:], 0
        spots = np.arange(start, start + sound.shape[1])
        if self.loop:
            spots %= self.size
        else:
            spots = spots[spots < self.size]
        sound = sound[:, :len(spots)] * gain
        self.dry[:, spots] += sound
        for name, level in sends.items():
            self.wet.setdefault(name, np.zeros((2, self.size)))[:, spots] += sound * level

    def spaces(self, **rooms):
        """Tambahkan ruangnya: hall=(detik, keras) atau echo=(jeda, ulang, keras)."""
        for name, setup in rooms.items():
            if name not in self.wet:
                continue
            sent = shape(self.wet[name], high(180, 2))
            if name == "echo":
                gap, repeat, level = setup
                for i in range(1, 7):
                    self.dry += np.roll(sent if i % 2 else sent[::-1], int(gap * RATE) * i, 1) * repeat ** i * level * np.array([[1.0], [0.55]] if i % 2 else [[0.55], [1.0]])
                continue
            seconds, level = setup
            tail = np.zeros((2, self.size))
            impulse = room(seconds)[:, :self.size]
            tail[:, :impulse.shape[1]] = impulse
            self.dry += np.fft.irfft(np.fft.rfft(sent) * np.fft.rfft(tail), self.size) * level
        return self.dry


def follow(sound, seconds):
    """Keras rata-rata yang mengikuti waktu, menyambung di ujungnya."""
    size = sound.shape[-1]
    kernel = np.exp(-np.arange(size) / (seconds * RATE))
    return np.sqrt(np.maximum(np.fft.irfft(np.fft.rfft((sound ** 2).mean(0)) * np.fft.rfft(kernel / kernel.sum()), size), 0))


def master(sound, ratio=2.2, peak=0.89):
    """Rapatkan kerasnya seperti kompresor bus, lalu tahan puncaknya. Semuanya melingkar, jadi ulangan lagu tetap mulus."""
    level = follow(sound, 0.12)
    limit = np.sqrt((level ** 2).mean()) * 0.9
    sound = sound * (np.maximum(level, limit) / limit) ** (1 / ratio - 1)
    sound = shape(sound, high(38, 3))
    sound = sound / np.quantile(np.abs(sound), 0.9995) * peak
    # Puncak tertinggi di sekitar tiap sampel, lalu dihaluskan: suaranya sudah mengecil sebelum puncaknya datang
    tall = np.abs(sound).max(0)
    for reach in (1, 2, 4, 8, 16, 32, 64, 128):
        tall = np.maximum(tall, np.roll(tall, reach))
    kernel = np.zeros(len(tall))
    kernel[:256] = np.hanning(256) / np.hanning(256).sum()
    need = np.fft.irfft(np.fft.rfft(np.minimum(peak / np.maximum(tall, 1e-9), 1)) * np.fft.rfft(kernel), len(tall))
    return sound * np.roll(need, -255)


def save(path, sound, kbps, loudness=None):
    """Tulis .ogg (Opus). loudness = keras rata-rata yang dituju dalam LUFS, diukur ffmpeg."""
    raw = lambda s: np.ascontiguousarray(s.T, dtype="<f4").tobytes()
    head = ["ffmpeg", "-hide_banner", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "2", "-i", "-"]
    if loudness is not None:
        report = subprocess.run([*head, "-af", "ebur128", "-f", "null", "-"], input=raw(sound), capture_output=True, check=True).stderr.decode()
        measured = float(report.rsplit("I:", 1)[1].split("LUFS")[0])
        sound = np.clip(sound * 10 ** ((loudness - measured) / 20), -0.98, 0.98)
    subprocess.run([*head, "-map_metadata", "-1", "-c:a", "libopus", "-b:a", f"{kbps}k", str(path)], input=raw(sound), capture_output=True, check=True)
    return sound
