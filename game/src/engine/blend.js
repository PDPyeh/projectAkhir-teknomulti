// Perpindahan antar klip tanpa sentakan: selisih pose dan sisa kecepatannya dibawa ke klip baru, lalu habis seperti pegas.
import { POSE } from "./math.js";

const PART = 9;       // selisih tiap tulang: geser (3), putar sebagai sumbu x sudut (3), skala (3)
const TIGHT = 4.6;    // dengan nilai ini selisihnya tinggal sekitar 5% saat `fade` lewat
const FAR = [0.12, 0.35, 0.2]; // sisa ayunan paling jauh: meter, radian, skala; supaya gerakan yang sangat cepat tidak memelintir badan

export class Blend {
  constructor(joints) {
    this.gap = new Float32Array(joints * PART);  // selisih saat berganti
    this.push = new Float32Array(joints * PART); // lajunya, per detik
    this.rate = 0;                               // 0 = tidak ada yang sedang berpindah
    this.spent = 0;
  }

  /**
   * now, before: dua pose terakhir yang terlihat, berjarak `step` detik.
   * goal, next: klip baru di awalnya, dan `ahead` detik sesudahnya.
   */
  start(now, before, step, goal, next, ahead, fade) {
    const { gap, push } = this;
    this.spent = 0;
    this.rate = fade > 0 ? TIGHT / fade : 0;
    if (!this.rate) return;
    const most = FAR.map((far) => far * Math.E * this.rate);
    for (let joint = 0; joint < gap.length / PART; joint++) {
      const o = joint * PART, i = joint * POSE;
      between(gap, o, now, goal, i);
      between(HERE, 0, now, before, i);
      between(THERE, 0, next, goal, i);
      for (let part = 0; part < 3; part++) {
        let size = 0;
        for (let k = part * 3; k < part * 3 + 3; k++) {
          const value = push[o + k] = (step > 1e-5 ? HERE[k] / step : 0) - THERE[k] / ahead;
          size += value * value;
        }
        const tame = Math.min(most[part] / Math.sqrt(size || 1), 1);
        for (let k = part * 3; k < part * 3 + 3; k++) push[o + k] *= tame;
      }
    }
  }

  /** Tambahkan sisa selisihnya ke `pose`. */
  apply(pose, dt) {
    const { gap, push, rate } = this;
    if (!rate) return;
    this.spent += dt;
    const { spent } = this, fall = Math.exp(-rate * spent);
    if (rate * spent > 11) this.rate = 0;
    for (let joint = 0; joint < gap.length / PART; joint++) {
      const o = joint * PART, i = joint * POSE;
      for (let k = 0; k < PART; k++) HERE[k] = (gap[o + k] + (push[o + k] + rate * gap[o + k]) * spent) * fall;
      for (let k = 0; k < 3; k++) {
        pose[i + k] += HERE[k];
        pose[i + 7 + k] += HERE[6 + k];
      }
      turnBy(pose, i + 3, HERE[3], HERE[4], HERE[5]);
    }
  }
}

const HERE = new Float64Array(PART), THERE = new Float64Array(PART);

/** Selisih satu tulang dari pose b ke pose a. */
function between(out, o, a, b, i) {
  for (let k = 0; k < 3; k++) {
    out[o + k] = a[i + k] - b[i + k];
    out[o + 6 + k] = a[i + 7 + k] - b[i + 7 + k];
  }
  // a x kebalikan b, lewat putaran terdekat
  const ax = a[i + 3], ay = a[i + 4], az = a[i + 5], aw = a[i + 6], bx = -b[i + 3], by = -b[i + 4], bz = -b[i + 5], bw = b[i + 6];
  let x = aw * bx + ax * bw + ay * bz - az * by, y = aw * by - ax * bz + ay * bw + az * bx, z = aw * bz + ax * by - ay * bx + az * bw, w = aw * bw - ax * bx - ay * by - az * bz;
  if (w < 0) [x, y, z, w] = [-x, -y, -z, -w];
  const size = Math.hypot(x, y, z), scale = size > 1e-7 ? 2 * Math.atan2(size, w) / size : 2;
  out[o + 3] = x * scale;
  out[o + 4] = y * scale;
  out[o + 5] = z * scale;
}

/** Putar quaternion di posisi i dengan sumbu x sudut (x, y, z). */
function turnBy(q, i, x, y, z) {
  const angle = Math.hypot(x, y, z), scale = angle > 1e-7 ? Math.sin(angle / 2) / angle : 0.5;
  const ax = x * scale, ay = y * scale, az = z * scale, aw = Math.cos(angle / 2), bx = q[i], by = q[i + 1], bz = q[i + 2], bw = q[i + 3];
  q[i] = aw * bx + ax * bw + ay * bz - az * by;
  q[i + 1] = aw * by - ax * bz + ay * bw + az * bx;
  q[i + 2] = aw * bz + ax * by - ay * bx + az * bw;
  q[i + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
