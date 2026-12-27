// Matematika kecil yang dipakai bersama. Matriks disusun per kolom, seperti glTF dan p5.
export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
export const mix = (a, b, t) => a + (b - a) * t;
export const radians = (degrees) => degrees * Math.PI / 180;

/** Halus di kedua ujung, untuk t 0-1. */
export const smooth = (t) => t * t * (3 - 2 * t);

/** Dekati tujuan secepat `rate` per detik; hasilnya sama di layar 60 maupun 120 Hz. */
export const approach = (value, goal, rate, dt) => mix(value, goal, 1 - Math.exp(-rate * dt));

/**
 * Satu langkah pegas yang tidak memantul: `spring` = [nilai, laju] mendekati `goal`, berangkat dan berhenti dengan halus.
 * Makin besar `rate` makin cepat; hasilnya sama di layar 60 maupun 120 Hz.
 */
export function settle(spring, goal, rate, dt) {
  const gap = spring[0] - goal, drive = spring[1] + rate * gap, fall = Math.exp(-rate * dt);
  spring[0] = goal + (gap + drive * dt) * fall;
  spring[1] = (spring[1] - rate * drive * dt) * fall;
  return spring[0];
}

/** Bagian perjalanan yang sudah ditempuh (0-1) pada waktu t (0-1): lajunya naik selama `start`, lalu turun selama `stop`. */
export function trip(t, start, stop) {
  const top = 1 / (1 - (start + stop) / 2);
  if (t < start) return top * t * t / (2 * start);
  if (t > 1 - stop) return 1 - top * (1 - t) ** 2 / (2 * stop);
  return top * (t - start / 2);
}

/** Selisih sudut lewat arah putar terdekat. */
export const turnBetween = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Jarak mendatar dua titik [x, y, z]. */
export const flatDistance = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** Arah hadap dari titik a ke titik b. */
export const heading = (a, b) => Math.atan2(b[0] - a[0], b[2] - a[2]);

/** Deretan acak yang selalu sama untuk bibit yang sama. */
export function seeded(seed) {
  let state = seed * 7919 % 2147483647 || 1;
  return () => (state = state * 16807 % 2147483647) / 2147483647;
}

/** Warna hex sRGB jadi [r, g, b] linear 0-1. */
export const linear = (hex) => [0, 2, 4].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);

/** Angka per tulang di sebuah pose: geser (3), putar (4), skala (3). */
export const POSE = 10;

/** Campur dua pose sebanyak t; `out` boleh sama dengan `a` atau `b`. */
export function blendPoses(out, a, aStart, b, bStart, t) {
  for (let o = 0, i = aStart, j = bStart; o < out.length; o += POSE, i += POSE, j += POSE) {
    const dot = a[i + 3] * b[j + 3] + a[i + 4] * b[j + 4] + a[i + 5] * b[j + 5] + a[i + 6] * b[j + 6];
    const side = dot < 0 ? -1 : 1;
    let length = 0;
    for (let k = 0; k < POSE; k++) {
      const isTurn = k > 2 && k < 7;
      const value = mix(a[i + k], isTurn ? b[j + k] * side : b[j + k], t);
      out[o + k] = value;
      if (isTurn) length += value * value;
    }
    length = Math.sqrt(length);
    for (let k = 3; k < 7; k++) out[o + k] /= length;
  }
}

/** Matriks 4x4 dari satu tulang di `pose`. */
export function compose(out, pose, at) {
  const x = pose[at + 3], y = pose[at + 4], z = pose[at + 5], w = pose[at + 6];
  const sx = pose[at + 7], sy = pose[at + 8], sz = pose[at + 9];
  out[0] = (1 - 2 * (y * y + z * z)) * sx; out[1] = 2 * (x * y + z * w) * sx; out[2] = 2 * (x * z - y * w) * sx; out[3] = 0;
  out[4] = 2 * (x * y - z * w) * sy; out[5] = (1 - 2 * (x * x + z * z)) * sy; out[6] = 2 * (y * z + x * w) * sy; out[7] = 0;
  out[8] = 2 * (x * z + y * w) * sz; out[9] = 2 * (y * z - x * w) * sz; out[10] = (1 - 2 * (x * x + y * y)) * sz; out[11] = 0;
  out[12] = pose[at]; out[13] = pose[at + 1]; out[14] = pose[at + 2]; out[15] = 1;
}

/** out = a x b; tiap matriks dibaca mulai dari posisinya di dalam array. */
export function multiply(out, o, a, i, b, j) {
  for (let column = 0; column < 4; column++) {
    const x = b[j + column * 4], y = b[j + column * 4 + 1], z = b[j + column * 4 + 2], w = b[j + column * 4 + 3];
    for (let row = 0; row < 4; row++) {
      out[o + column * 4 + row] = a[i + row] * x + a[i + 4 + row] * y + a[i + 8 + row] * z + a[i + 12 + row] * w;
    }
  }
}

/** Putar matriks yang mulai di posisi i dengan sumbu x sudut (x, y, z). columns: 3 = di tempatnya, 4 = mengitari titik asal. */
export function turnMatrix(m, i, x, y, z, columns = 3) {
  const angle = Math.hypot(x, y, z);
  if (angle < 1e-7) return;
  const c = Math.cos(angle), s = Math.sin(angle);
  x /= angle;
  y /= angle;
  z /= angle;
  for (let o = i; o < i + columns * 4; o += 4) {
    const a = m[o], b = m[o + 1], d = m[o + 2], along = (x * a + y * b + z * d) * (1 - c);
    m[o] = a * c + (y * d - z * b) * s + x * along;
    m[o + 1] = b * c + (z * a - x * d) * s + y * along;
    m[o + 2] = d * c + (x * b - y * a) * s + z * along;
  }
}

/** Titik (x, y, z) dikali matriks yang mulai di posisi i. */
export function transformPoint(m, i, [x, y, z]) {
  return [0, 1, 2].map((row) => m[i + row] * x + m[i + 4 + row] * y + m[i + 8 + row] * z + m[i + 12 + row]);
}
