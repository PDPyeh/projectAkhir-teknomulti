// Peta kecil: terisi sendiri sejauh yang sudah dilihat Hossei. Utara selalu di atas.
import { flatDistance } from "../engine/math.js";
import { el } from "./dom.js";

const SCALE = 4;       // piksel gambar peta per meter
const VIEW = 40;       // lebar yang terlihat, dalam meter
const SIGHT = 15;
const PAUSE = 45;      // milidetik antar gambar peta; lebih sering dari ini gerakannya tidak kelihatan bedanya
const COLORS = { road: "#46506f", walk: "#8a93ad", out: "#2c3450" };
const DOTS = { kedip: "#74f0bf", tiang: "#ffb53a", simpang: "#ff5a40" };

export class Minimap {
  constructor() {
    this.canvas = el("canvas.map", { aria: { role: "img", label: "Peta sekitar" } });
    this.pen = this.canvas.getContext("2d");
    this.side = 0;
    this.drawn = 0;
    new ResizeObserver(([{ contentRect }]) => { this.side = contentRect.width; }).observe(this.canvas);
  }

  open(stage) {
    this.stage = stage;
    this.sheet = document.createElement("canvas");
    this.from = [stage.bounds.x[0] - 4, stage.bounds.z[0] - 4];
    this.sheet.width = (stage.bounds.x[1] + 4 - this.from[0]) * SCALE;
    this.sheet.height = (stage.bounds.z[1] + 4 - this.from[1]) * SCALE;
    this.ink = this.sheet.getContext("2d");
    this.seen = new Set();
    this.last = "";
  }

  #reveal([x, , z]) {
    const here = `${Math.floor(x / 2)},${Math.floor(z / 2)}`;
    if (here === this.last) return;
    this.last = here;
    const { ground } = this.stage;
    for (let cx = 2 * Math.floor((x - SIGHT) / 2) + 1; cx < x + SIGHT; cx += 2) {
      for (let cz = 2 * Math.floor((z - SIGHT) / 2) + 1; cz < z + SIGHT; cz += 2) {
        const key = `${cx},${cz}`;
        if (this.seen.has(key) || Math.hypot(cx - x, cz - z) > SIGHT || ground.sight([x, 0, z], [cx, 0, cz]) < 1) continue;
        this.seen.add(key);
        this.ink.fillStyle = COLORS[ground.kind(cx, cz)] ?? "transparent";
        this.ink.fillRect((cx - 1 - this.from[0]) * SCALE, (cz - 1 - this.from[1]) * SCALE, 2 * SCALE + 0.5, 2 * SCALE + 0.5);
      }
    }
  }

  #knows([x, , z]) {
    return this.seen.has(`${2 * Math.floor(x / 2) + 1},${2 * Math.floor(z / 2) + 1}`);
  }

  draw(hero) {
    const { pen, canvas, stage, side } = this, now = performance.now();
    if (!side || now - this.drawn < PAUSE) return;
    this.drawn = now;
    this.#reveal(hero.at);
    const sharp = Math.min(devicePixelRatio, 2), size = Math.round(side * sharp);
    if (canvas.width !== size) canvas.width = canvas.height = size;
    const zoom = size / VIEW, [x, , z] = hero.at;
    const place = (at) => [size / 2 + (at[0] - x) * zoom, size / 2 + (at[2] - z) * zoom];
    const dot = (at, color, radius) => {
      pen.fillStyle = color;
      pen.beginPath();
      pen.arc(...place(at), radius * sharp, 0, 7);
      pen.fill();
    };
    pen.clearRect(0, 0, size, size);
    pen.imageSmoothingEnabled = false;
    pen.drawImage(this.sheet, size / 2 + (this.from[0] - x) * zoom, size / 2 + (this.from[1] - z) * zoom, this.sheet.width / SCALE * zoom, this.sheet.height / SCALE * zoom);
    for (const prop of stage.pickups) if (prop.visible && this.#knows(prop.at)) dot(prop.at, "#ffc583", 2.5);
    if (stage.rest && this.#knows(stage.rest.at)) dot(stage.rest.at, "#5aa9ac", 4);
    for (const foe of stage.foes) if (!foe.beaten && this.#knows(foe.actor.at) && flatDistance(foe.actor.at, hero.at) < 18) dot(foe.actor.at, DOTS[foe.id], 4);

    // Gerbang selalu ditunjukkan, menempel di tepi kalau masih jauh
    const pull = Math.min(1, (VIEW / 2 - 3.5) / flatDistance(stage.gate.at, hero.at));
    const [gx, gz] = place([x + (stage.gate.at[0] - x) * pull, 0, z + (stage.gate.at[2] - z) * pull]);
    pen.fillStyle = "#ece6d6";
    pen.fillRect(gx - 5 * sharp, gz - 3.5 * sharp, 10 * sharp, 2.5 * sharp);
    pen.fillRect(gx - 4.5 * sharp, gz - 3 * sharp, 2.5 * sharp, 7 * sharp);
    pen.fillRect(gx + 2 * sharp, gz - 3 * sharp, 2.5 * sharp, 7 * sharp);

    pen.save();
    pen.translate(size / 2, size / 2);
    pen.rotate(Math.PI - hero.facing);
    pen.scale(sharp, sharp);
    pen.beginPath();
    pen.moveTo(0, -7);
    pen.lineTo(5, 5.500);
    pen.lineTo(0, 2.500);
    pen.lineTo(-5, 5.500);
    pen.closePath();
    pen.fillStyle = "#e0662b";
    pen.strokeStyle = "#ece6d6";
    pen.lineWidth = 1.5;
    pen.stroke();
    pen.fill();
    pen.restore();
  }
}
