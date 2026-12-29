// Uji hitungan di balik penggambarnya: bentuk yang dipadatkan, lampu yang di-bake, dan penjaga kelancaran. Jalankan: npm test
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { parseGlb } from "../game/src/engine/glb.js";
import { LightMap, pour } from "../game/src/engine/lightmap.js";
import { Model } from "../game/src/engine/model.js";
import { Pace, limitFor } from "../game/src/engine/pace.js";
import { GLOW } from "../game/src/engine/shaders.js";
import { pack } from "../game/src/engine/solids.js";

const { buffer, byteOffset, length } = await readFile(new URL("../game/models/hossei.glb", import.meta.url));
const { mesh } = new Model(parseGlb(buffer.slice(byteOffset, byteOffset + length)));

test("bentuk yang dipadatkan tetap sama dengan aslinya", () => {
  const { bytes, stride, box } = pack(mesh), view = new DataView(bytes.buffer), worst = { letak: 0, arah: 0, warna: 0, nyala: 0, bobot: 0 };
  const note = (name, off) => { worst[name] = Math.max(worst[name], Math.abs(off)); };
  assert.equal(stride, 24);
  assert.equal(bytes.length, mesh.position.length / 3 * stride);
  for (let i = 0; i < mesh.position.length / 3; i++) {
    const at = i * stride;
    for (let k = 0; k < 3; k++) {
      note("letak", box[k] + view.getUint16(at + k * 2, true) / 65535 * box[k + 3] - mesh.position[i * 3 + k]);
      note("arah", view.getInt8(at + 8 + k) / 127 - mesh.normal[i * 3 + k]);
      note("warna", bytes[at + 12 + k] / 255 - Math.sqrt(mesh.color[i * 4 + k]));
    }
    note("nyala", view.getUint16(at + 6, true) / 65535 * GLOW - mesh.glow[i * 2]);
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      assert.equal(bytes[at + 16 + k], mesh.joints[i * 4 + k]);
      note("bobot", bytes[at + 20 + k] / 255 - mesh.weights[i * 4 + k]);
      sum += bytes[at + 20 + k];
    }
    assert.equal(sum, 255, `bobot titik ${i} tidak berjumlah 1`);
  }
  assert.ok(worst.letak < 0.00005, `letak meleset ${worst.letak} m`);
  assert.ok(worst.arah < 0.005 && worst.warna < 0.0021 && worst.nyala < 0.0001 && worst.bobot < 0.01, JSON.stringify(worst));
});

const LAMPS = [{ at: [2, 3, 1], reach: 5, power: 1.4 }, { at: [-1, 2.5, 3], reach: 4, power: 0.8 }];

test("cahaya di kisi sama dengan yang dihitung langsung", () => {
  const grid = { from: [-6, 0, -5], cell: 0.5 }, size = [27, 18, 27], sum = new Float32Array(size[0] * size[1] * size[2] * 4), normal = [0.6, 0, 0.8];
  for (const lamp of LAMPS) pour(sum, grid, [0, 0, 0], size, lamp);
  for (const [i, j, k] of [[14, 4, 12], [11, 5, 16], [16, 6, 13], [12, 0, 14], [0, 0, 0]]) {
    const point = [i, j, k].map((value, axis) => grid.from[axis] + value * grid.cell), o = (k * size[1] + j) * size[0] * 4 + i * 4;
    const direct = LAMPS.reduce((total, { at, reach, power }) => {
      const ray = at.map((value, axis) => value - point[axis]), far = Math.hypot(...ray), near = Math.max(1 - far ** 2 / reach ** 2, 0);
      return total + power * near ** 2 * (0.85 * ray.reduce((dot, value, axis) => dot + value * normal[axis], 0) / far + 0.15);
    }, 0);
    const baked = 0.85 * (sum[o] * normal[0] + sum[o + 1] * normal[1] + sum[o + 2] * normal[2]) + 0.15 * sum[o + 3];
    assert.ok(Math.abs(baked - direct) < 0.001, `di ${point}: ${baked}, seharusnya ${direct}`);
  }
  // Menghitung ulang satu bagian harus menghasilkan isi yang sama
  const low = [9, 2, 8], part = [6, 5, 7], again = new Float32Array(part[0] * part[1] * part[2] * 4);
  for (const lamp of LAMPS) pour(again, grid, low, part, lamp);
  for (let k = 0; k < part[2]; k++) for (let j = 0; j < part[1]; j++) for (let i = 0; i < part[0]; i++) {
    const o = ((k * part[1] + j) * part[0] + i) * 4, whole = (((k + low[2]) * size[1] + j + low[1]) * size[0] + i + low[0]) * 4;
    assert.deepEqual([...again.subarray(o, o + 4)], [...sum.subarray(whole, whole + 4)]);
  }
});

test("lampu yang baru menyala dihitung langsung dulu, lalu ikut di-bake", () => {
  let sent = 0;
  const gl = new Proxy({}, { get: (_, name) => (name === "texSubImage3D" ? () => { sent++; } : () => ({})) });
  const post = { glow: [0] }, color = [1, 0.56, 0.23], map = new LightMap(gl, [{ ...LAMPS[0], color }, { ...LAMPS[1], color, of: post }]);
  const loose = () => {
    const list = [];
    map.loose((at, reach, tint, power) => list.push(power));
    return list;
  };
  assert.equal(sent, 2, "dua kisi: saat lampu rusak terang dan saat meredup");
  assert.deepEqual(loose(), []);
  post.glow[0] = 0.5;
  assert.deepEqual(loose(), [0.4]);
  post.glow[0] = 1;
  for (let i = 0; i < 20; i++) assert.deepEqual(loose(), [0.8]);
  for (let i = 0; i < 3; i++) loose();
  assert.equal(sent, 4);
  assert.deepEqual(loose(), [], "sudah ada di kisi, jangan dihitung dua kali");
  post.glow[0] = 0;
  assert.deepEqual(loose(), [-0.8], "yang padam dikurangi dari kisi");
});

/** Tiruan pembatas p5 di layar `hertz`: gambar yang jadi per detik kalau HP-nya kuat. */
function drawnBy(limit, hertz) {
  let last = 0, drawn = 0;
  for (let i = 1; i <= hertz * 10; i++) {
    const now = i * 1000 / hertz;
    if (now - last < 1000 / limit - 5) continue;
    last = Math.max(last + 1000 / limit, now);
    drawn++;
  }
  return drawn / 10;
}

test("di layar secepat apa pun gambarnya tidak pernah kurang dari 60 per detik", () => {
  assert.equal(drawnBy(60, 90), 45); // batas bawaan p5
  for (const hertz of [60, 75, 90, 100, 120, 144, 165, 240]) {
    const rate = drawnBy(limitFor(hertz), hertz);
    assert.ok(rate >= 59 && rate <= 100, `layar ${hertz} Hz dapat ${rate}`);
  }
  assert.equal(limitFor(30), 60);
});

test("kecepatan layar terbaca walau banyak segaran terlewat", () => {
  const pace = new Pace(2);
  let now = 0, hertz = 0;
  for (let i = 0; i < 80; i++) hertz = pace.tick(now += 1000 / 90 * (i % 3 ? 1 : 2)) || hertz;
  assert.ok(Math.abs(hertz - 90) < 0.5, `${hertz}`);
});

/** Jalankan penjaganya di HP tiruan. phone(mutu, detik) = lama satu gambar dalam milidetik, js = bagian JavaScript-nya. */
function play(phone, seconds, js = 5) {
  const pace = new Pace(2), log = [];
  for (let t = 0; t < seconds;) {
    const gap = Math.max(phone(pace.quality, t), 1000 / 60);
    pace.frame(gap, js);
    log.push({ t, gap, ...pace.quality });
    t += gap / 1000;
  }
  const share = (test) => log.reduce((sum, frame) => sum + (test(frame) ? frame.gap : 0), 0) / 1000 / seconds;
  return { pace, log, share };
}
const drawing = (fixed, per) => ({ sharp, bloom }) => fixed + per * sharp ** 2 * (bloom ? 1 : 0.75);
const smooth = ({ gap }) => gap < 1000 / 54;

test("HP yang GPU-nya lemah dibuat mulus dalam beberapa detik, dengan mutu yang tidak turun berlebihan", () => {
  for (const [fixed, per, least] of [[3, 3, 2], [3, 4, 1.5], [4, 6, 1.25], [4, 10, 1], [4, 18, 0.75]]) {
    const { log, share, pace } = play(drawing(fixed, per), 240), later = log.filter(({ t }) => t > 9 && t < 40);
    assert.ok(later.every(smooth), `${fixed} + ${per} ms: masih berat sesudah 9 detik, ${JSON.stringify(pace.quality)}`);
    assert.ok(later.every(({ sharp }) => sharp >= least), `${fixed} + ${per} ms: turun sampai ${Math.min(...later.map(({ sharp }) => sharp))}`);
    assert.ok(share(smooth) > 0.95, `${fixed} + ${per} ms: hanya ${share(smooth)} waktunya mulus`);
    assert.ok(log.every(({ sharp, bloom }) => bloom ? sharp >= 1 : sharp <= 1), "bloom dilepas sebelum gambarnya kasar, bukan sesudahnya");
  }
});

test("mutu yang diturunkan tapi tidak menolong dikembalikan", () => {
  const { share } = play(() => 30, 240);
  assert.ok(share(({ sharp, bloom }) => sharp === 2 && bloom) > 0.9);
  assert.ok(play(() => 33, 60, 30).log.every(({ sharp }) => sharp === 2), "JavaScript yang lambat tidak perlu dicoba");
});

test("satu gangguan tidak menurunkan mutu, dan sesudah gangguan panjang mutunya pulih", () => {
  assert.ok(play((_, t) => (t > 5 && t < 6.2 ? 25 : 10), 30).log.every(({ sharp }) => sharp === 2));
  const { log } = play((_, t) => (t > 5 && t < 10 ? 25 : 10), 600);
  assert.ok(log.some(({ sharp }) => sharp < 2));
  assert.equal(log.at(-1).sharp, 2);
  const away = new Pace(2);
  for (let i = 0; i < 500; i++) away.frame(i % 5 ? 16.7 : 400, 5); // gamenya bolak-balik ditinggal
  assert.equal(away.step, 0);
});

test("mutunya naik lagi kalau bebannya sudah ringan, tapi HP yang pas-pasan tidak terus dicoba", () => {
  const weak = drawing(4, 6), { log } = play((quality, t) => (t < 20 ? weak(quality) : 10), 600);
  assert.ok(log.some(({ sharp }) => sharp < 2));
  assert.equal(log.at(-1).sharp, 2);
  const tries = play(weak, 900).log.filter(({ sharp }, i, all) => i && sharp > all[i - 1].sharp).length;
  assert.ok(tries <= 4, `${tries} kali dicoba naik dalam 15 menit`);
});
