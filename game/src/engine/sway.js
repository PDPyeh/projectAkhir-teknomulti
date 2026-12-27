// Kain dan rambut yang berayun. Tiap ruas tulangnya satu pegas: ujungnya ditarik ke pose klip, tapi punya berat sendiri.
// Dihitung di dunia, jadi ia tertinggal saat badan berangkat, lewat saat badan berhenti, dan berkibar tertiup angin.
import { clamp, radians, turnMatrix } from "./math.js";

const STEP = 1 / 60;   // langkah hitung terpanjang, supaya pegasnya tetap tenang saat layar tersendat
const LEAP = 1;        // tujuan yang melompat sejauh ini (meter) dianggap pindah tempat, bukan bergerak
const FLUTTER = 0.55;  // kuat kibaran dibanding kuat anginnya

export class Sway {
  /**
   * strands: isi "sway" di data/cast.json, per nama tulang tanpa sisi .L/.R:
   *   hertz    ayunan per detik                damping  0 terus berayun, 1 langsung diam
   *   air      seberapa mudah terbawa angin    follow   ikut tolehan kepala, 0-1
   *   out, in, side   batas simpangan dari pose klip dalam derajat: menjauhi badan, ke badan, ke samping
   */
  constructor({ joints, lengths }, strands) {
    this.strands = joints.map((name, joint) => {
      const kind = strands[name.replace(/\.[LR]$/, "")];
      if (!kind) return null;
      const pull = (Math.PI * 2 * kind.hertz) ** 2;
      return {
        pull, drag: 2 * kind.damping * Math.sqrt(pull), air: kind.air, follow: kind.follow ?? 0, length: lengths[joint], phase: joint * 1.7,
        far: [-radians(kind.in), radians(kind.out)], wide: radians(kind.side),
        base: [0, 0, 0], goal: [0, 0, 0], tip: [0, 0, 0], speed: [0, 0, 0],
      };
    });
    this.clock = 0;
    this.still = true;
  }

  /** Diamkan semuanya di pose klip; dipakai saat pemain pindah tempat. */
  reset() {
    this.still = true;
  }

  /** Awal satu frame: letak dan hadap badan di dunia, dan angin [x, y, z] dalam meter per detik. */
  begin(at, facing, wind, dt) {
    this.clock += dt;
    Object.assign(this, { at, wind, dt, cos: Math.cos(facing), sin: Math.sin(facing), calm: this.still });
    this.still = false;
  }

  /** Belokkan satu ruas di `world`. Panggil sesudah matriksnya dihitung dari induknya dan sebelum anaknya. */
  bend(joint, world) {
    const strand = this.strands[joint], m = joint * 16;
    const { length, base, goal, tip, speed } = strand, { at, dt } = this;
    this.#toWorld(SIDE, world, m);
    this.#toWorld(ALONG, world, m + 4);
    this.#toWorld(OUT, world, m + 8);
    this.#toWorld(ROOT, world, m + 12);
    let leap = 0;
    for (let k = 0; k < 3; k++) {
      ROOT[k] += at[k];
      END[k] = ROOT[k] + ALONG[k] * length;
      leap += (END[k] - goal[k]) ** 2;
    }
    if (this.calm || leap > LEAP * LEAP) {
      for (let k = 0; k < 3; k++) [base[k], goal[k], tip[k], speed[k]] = [ROOT[k], END[k], END[k], 0];
      return;
    }
    if (dt > 0) this.#swing(strand);
    for (let k = 0; k < 3; k++) [base[k], goal[k]] = [ROOT[k], END[k]];
    this.#hold(strand);

    // Putar ruasnya dari arah klip ke arah ujungnya sekarang, di ruang model
    const dx = tip[0] - ROOT[0], dy = tip[1] - ROOT[1], dz = tip[2] - ROOT[2], x = dx * this.cos - dz * this.sin, z = dx * this.sin + dz * this.cos;
    const ax = world[m + 4], ay = world[m + 5], az = world[m + 6];
    const tx = ay * z - az * dy, ty = az * x - ax * z, tz = ax * dy - ay * x, size = Math.hypot(tx, ty, tz);
    if (size < 1e-6) return;
    const angle = Math.atan2(size, ax * x + ay * dy + az * z) / size;
    turnMatrix(world, m, tx * angle, ty * angle, tz * angle);
  }

  /** Arah dari ruang model ke dunia. */
  #toWorld(out, world, m) {
    const x = world[m], z = world[m + 2];
    out[0] = x * this.cos + z * this.sin;
    out[1] = world[m + 1];
    out[2] = z * this.cos - x * this.sin;
  }

  /** Jalankan pegasnya selama satu frame. */
  #swing({ pull, drag, air, length, phase, base, goal, tip, speed }) {
    const { dt, wind, clock } = this, steps = Math.ceil(dt / STEP - 1e-6), h = dt / steps;
    let breeze = 0;
    for (let k = 0; k < 3; k++) {
      DRIVE[k] = (END[k] - goal[k]) / dt;
      CARRY[k] = (ROOT[k] - base[k]) / dt;
      breeze += (wind[k] - DRIVE[k]) ** 2;
    }
    const wave = Math.sin(clock * 15.5 + phase) * 0.6 + Math.sin(clock * 9.1 + phase * 2.3) * 0.4;
    const flap = air * Math.min(Math.sqrt(breeze), 7) * FLUTTER * wave;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      let far = 0, along = 0;
      for (let k = 0; k < 3; k++) {
        const target = goal[k] + (END[k] - goal[k]) * t;
        speed[k] += (pull * (target - tip[k]) + drag * (DRIVE[k] - speed[k]) + air * (wind[k] - speed[k]) + flap * OUT[k]) * h;
        tip[k] += speed[k] * h;
        LINE[k] = tip[k] - base[k] - (ROOT[k] - base[k]) * t;
        far += LINE[k] ** 2;
      }
      far = Math.sqrt(far) || 1;
      for (let k = 0; k < 3; k++) along += (speed[k] - CARRY[k]) * LINE[k] / far;
      for (let k = 0; k < 3; k++) { // panjangnya tetap, dan laju yang searah ruasnya hilang
        tip[k] += LINE[k] * (length / far - 1);
        speed[k] -= along * LINE[k] / far;
      }
    }
  }

  /** Tahan ujungnya di dalam batas; di situ badannya sendiri yang menghalangi. */
  #hold({ length, tip, speed, far: [near, most], wide }) {
    let along = 0, out = 0, side = 0;
    for (let k = 0; k < 3; k++) {
      const d = tip[k] - ROOT[k];
      along += d * ALONG[k];
      out += d * OUT[k];
      side += d * SIDE[k];
    }
    const lifted = Math.atan2(out, along), aside = Math.atan2(side, along), a = clamp(lifted, near, most), b = clamp(aside, -wide, wide);
    if (a === lifted && b === aside) return;
    const up = Math.tan(a), over = Math.tan(b), scale = length / Math.hypot(1, up, over);
    for (const [axis, was, now] of [[OUT, lifted, a], [SIDE, aside, b]]) {
      if (was === now) continue;
      let push = 0;
      for (let k = 0; k < 3; k++) push += (speed[k] - DRIVE[k]) * axis[k];
      if (push * (was - now) > 0) for (let k = 0; k < 3; k++) speed[k] -= push * axis[k];
    }
    for (let k = 0; k < 3; k++) tip[k] = ROOT[k] + (ALONG[k] + OUT[k] * up + SIDE[k] * over) * scale;
  }
}

const [SIDE, ALONG, OUT, ROOT, END, DRIVE, CARRY, LINE] = Array.from({ length: 8 }, () => [0, 0, 0]);
