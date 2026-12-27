"""Gabungkan hasil clip_sheet.py: tile.py folder awalan hasil.png kolom Klip_sudut ..."""
import glob, sys
from PIL import Image, ImageDraw
folder, prefix, out, cols, *rows = sys.argv[1:]
cells = [(r, sorted(glob.glob(f"{folder}/{prefix}_{r}_*.png"))) for r in rows]
w, h = Image.open(cells[0][1][0]).size
cols = int(cols)
lines = [(r, files[i:i + cols]) for r, files in cells for i in range(0, len(files), cols)]
sheet = Image.new("RGB", (w * cols, h * len(lines)), "white")
for y, (label, files) in enumerate(lines):
    for x, f in enumerate(files):
        sheet.paste(Image.open(f).convert("RGB"), (x * w, y * h))
    ImageDraw.Draw(sheet).text((6, y * h + 4), label, fill="white")
sheet.save(out)
print(out, sheet.size)
