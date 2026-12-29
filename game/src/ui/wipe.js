// Peralihan antaradegan: gambar terakhir dibekukan, lalu dikelupas garis zebra atau lingkaran sementara adegan baru sudah jalan di bawahnya.
// Kanvasnya juga menutupi layar sejak halaman dibuka, jadi peralihan pertama mengelupas gelapnya layar pembuka.
import { sound } from "../engine/sound.js";
import { calm } from "./dom.js";

const NIGHT = "#0d1226";
const PAINT = ["#ece6d6", "#5aa9ac", "#ffc583"]; // cat yang mendahului kelupasan
const ease = (t) => 1 - (1 - t) ** 3;

export class Wipe {
  constructor(renderer) {
    this.renderer = renderer;
    this.canvas = document.querySelector("#wipe");
    this.pen = this.canvas.getContext("2d");
    this.job = null;
    this.dark = true; // belum ada gambar, baru gelapnya layar pembuka
  }

  /**
   * Bekukan layar, jalankan `change` (memindahkan adegan), lalu buka.
   * shape: "zebra" atau { x, y } untuk lingkaran yang membesar dari titik itu.
   */
  async play(change, { shape = "zebra", seconds = 0.6, paint = PAINT } = {}) {
    await this.#freeze();
    await change?.();
    if (calm.matches) {
      this.clear();
      return;
    }
    sound.play("wipe", { rate: 0.6 / seconds });
    await new Promise((done) => { this.job = { shape, seconds, paint, spent: 0, done }; });
  }

  /** Salin gambar tepat setelah p5 selesai menggambarnya. */
  #freeze() {
    return new Promise((done) => {
      const { renderer, canvas, pen } = this, after = renderer.drawn;
      renderer.drawn = () => {
        after();
        renderer.drawn = after;
        this.job?.done();
        this.job = null;
        canvas.width = innerWidth; // ukuran CSS sudah cukup untuk gambar yang lewat sekejap
        canvas.height = innerHeight;
        if (this.dark) {
          pen.fillStyle = NIGHT;
          pen.fillRect(0, 0, canvas.width, canvas.height);
          canvas.style.background = "none";
          this.dark = false;
        } else {
          pen.drawImage(renderer.canvas, 0, 0, canvas.width, canvas.height);
        }
        canvas.hidden = false;
        done();
      };
    });
  }

  clear() {
    this.canvas.hidden = true;
    this.job?.done();
    this.job = null;
  }

  update(dt) {
    const { job, pen, canvas } = this;
    if (!job) return;
    job.spent += dt;
    const t = Math.min(job.spent / job.seconds, 1), { width, height } = canvas;
    const layers = [...job.paint.map((color, i) => [color, i]), [null, job.paint.length]];
    for (const [color, order] of layers) { // cat dulu, baru dihapus sampai tembus
      const late = order * 0.11, at = ease(Math.min(Math.max((t * (1 + job.paint.length * 0.11) - late), 0), 1));
      if (at <= 0) continue;
      pen.globalCompositeOperation = color ? "source-atop" : "destination-out";
      pen.fillStyle = color ?? "#000";
      if (job.shape === "zebra") this.#stripes(at, width, height);
      else this.#circle(at, width, height, job.shape);
    }
    pen.globalCompositeOperation = "source-over";
    if (t === 1) this.clear();
  }

  /** Garis penyeberangan miring; tiap garis mulai sedikit lebih lambat dari sebelumnya. */
  #stripes(t, width, height) {
    const { pen } = this, slant = height * 0.35, count = 7, band = (width + slant) / count;
    for (let i = 0; i < count; i++) {
      const own = Math.min(Math.max(t * 1.7 - (i / count) * 0.7, 0), 1);
      if (!own) continue;
      const x = i * band - 1, grown = (band + 2) * own;
      pen.beginPath();
      pen.moveTo(x, height);
      pen.lineTo(x + grown, height);
      pen.lineTo(x + grown - slant, 0);
      pen.lineTo(x - slant, 0);
      pen.fill();
    }
  }

  #circle(t, width, height, { x, y }) {
    const { pen } = this, far = Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) * 1.05 * t;
    pen.beginPath();
    for (let i = 0; i < 8; i++) { // bersudut delapan seperti hurufnya
      const angle = (i + 0.5) / 8 * Math.PI * 2;
      pen.lineTo(x + Math.cos(angle) * far * 1.09, y + Math.sin(angle) * far * 1.09);
    }
    pen.fill();
  }
}
