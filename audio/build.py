"""Buat semua suara game ke game/audio/: python audio/build.py. Perlu numpy dan ffmpeg."""
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

import effects
import music
import synth as s

OUT = Path(__file__).resolve().parent.parent / "game" / "audio"
LEAD = 0.5 # detik pengantar dan penutup di kedua ujung lagu, supaya putarannya tetap mulus walau pemutar menggeser awalnya sedikit


def write_song(name):
    song, loop = music.SONGS[name]()
    edge = int(LEAD * s.RATE)
    s.save(OUT / f"{name}.ogg", np.concatenate([loop[:, -edge:], loop, loop[:, :edge]], 1), 96, -17)
    return name, loop.shape[1] / s.RATE


def write_effects():
    tape, places = effects.build()
    s.save(OUT / "effects.ogg", tape, 96)
    return places


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    with ProcessPoolExecutor(4) as pool:
        places, songs = pool.submit(write_effects), pool.map(write_song, music.SONGS)
        data = {"lead": LEAD, "music": dict(songs), "effects": places.result()}
    (OUT / "sounds.json").write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    for file in sorted(OUT.iterdir()):
        print(f"{file.name:14}{file.stat().st_size / 1024:7.0f} KB")
