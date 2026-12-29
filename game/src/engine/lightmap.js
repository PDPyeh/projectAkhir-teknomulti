// Lampu kota yang di-bake: cahayanya dihitung sekali ke kisi 3D, lalu shader cukup membaca satu titik di kisi itu.
// Tanpa ini setiap piksel menghitung lampunya satu per satu, 60 kali per detik.
//
// Tiap sel menyimpan s = akar kuat cahayanya, dan arah datangnya cahaya dikali s. Terang permukaan yang menghadap n:
// s * (0.85 * n.arah + 0.15 * s), rumus yang sama dengan lampu yang dihitung langsung di shader.

const CELL = 0.5;       // jarak antar titik kisi, dalam meter
const MOST = 250;       // titik per sumbu; semua HP sanggup sampai 256
const TOP = 9;          // lebih tinggi dari ini tidak ada dinding yang kena lampu
const SPARE = 1.3;      // ruang untuk beberapa lampu yang cahayanya bertumpuk
const SETTLED = 20;     // gambar; lampu yang terangnya diam selama ini ikut di-bake
export const DIM = 0.12; // terang lampu rusak saat meredup

/** Terang sebuah lampu sekarang; milik benda yang bisa padam mengikuti bendanya. */
const now = ({ of, channel = 0 }) => (of ? of.glow[channel] : 1);

/** Tuangkan cahaya satu lampu ke `sum`, empat angka per titik: arah dikali kuat, lalu kuatnya. low dan size: bagian kisi yang diisi. */
export function pour(sum, { from, cell }, low, size, { at, reach, power }) {
  const first = at.map((value, i) => Math.max(Math.ceil((value - reach - from[i]) / cell), low[i]));
  const last = at.map((value, i) => Math.min(Math.floor((value + reach - from[i]) / cell), low[i] + size[i] - 1));
  for (let k = first[2]; k <= last[2]; k++) {
    const z = at[2] - from[2] - k * cell;
    for (let j = first[1]; j <= last[1]; j++) {
      const y = at[1] - from[1] - j * cell;
      let o = ((k - low[2]) * size[1] + j - low[1]) * size[0] * 4 + (first[0] - low[0]) * 4;
      for (let i = first[0]; i <= last[0]; i++, o += 4) {
        const x = at[0] - from[0] - i * cell, far = x * x + y * y + z * z, near = 1 - far / (reach * reach);
        if (near <= 0) continue;
        const strong = power * near * near, pull = strong / Math.sqrt(far + 1e-6);
        sum[o] += x * pull;
        sum[o + 1] += y * pull;
        sum[o + 2] += z * pull;
        sum[o + 3] += strong;
      }
    }
  }
}

export class LightMap {
  /** lamps: lihat Renderer. Yang di-bake hanya yang warnanya sama dengan lampu pertama; sisanya tetap dihitung langsung. */
  constructor(gl, lamps) {
    this.gl = gl;
    this.color = lamps[0]?.color ?? [0, 0, 0];
    const same = ({ color }) => color.every((value, i) => value === this.color[i]);
    this.lamps = lamps.filter(same).map((lamp) => ({ lamp, share: now(lamp), last: now(lamp), still: 0 })); // share: bagian terangnya yang sudah di-bake
    this.moody = this.lamps.filter(({ lamp }) => lamp.of);
    this.others = lamps.filter((lamp) => !same(lamp));
    const edge = (way, pick) => [0, 1, 2].map((i) => pick(0, ...this.lamps.map(({ lamp }) => lamp.at[i] + way * lamp.reach)));
    const low = edge(-1, Math.min), high = edge(1, Math.max);
    [low[1], high[1]] = [0, TOP];
    this.cell = Math.max(CELL, ...low.map((value, i) => (high[i] - value) / (MOST - 3)));
    this.from = low.map((value, i) => (i === 1 ? value : value - this.cell)); // tepinya satu sel gelap, karena di luar kisi yang terbaca tepinya
    this.size = low.map((value, i) => Math.ceil((high[i] - this.from[i]) / this.cell) + 2);
    this.range = Math.sqrt(SPARE * Math.max(0.01, ...this.lamps.map(({ lamp }) => lamp.power)));
    this.maps = [1, DIM].map((flicker, i) => { // sekali saat lampu rusak terang, sekali saat meredup
      const texture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE1 + i); // unit 0 dipakai p5 dan Bloom
      gl.bindTexture(gl.TEXTURE_3D, texture);
      gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, ...this.size);
      for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, filter, gl.LINEAR);
      for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, side, gl.CLAMP_TO_EDGE);
      return { texture, flicker };
    });
    gl.activeTexture(gl.TEXTURE0);
    this.#bake([0, 0, 0], this.size);
  }

  free() {
    for (const { texture } of this.maps) this.gl.deleteTexture(texture);
  }

  /** Hitung ulang satu bagian kisi dan kirim ke GPU. */
  #bake(low, size) {
    const { gl, range } = this, length = size[0] * size[1] * size[2] * 4, steady = new Float32Array(length), broken = new Float32Array(length), bytes = new Uint8Array(length);
    for (const { lamp, share } of this.lamps) if (share) pour(lamp.flicker && !lamp.of ? broken : steady, this, low, size, { ...lamp, power: lamp.power * share });
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); // p5 menyalakannya, padahal tekstur 3D menolaknya
    this.maps.forEach(({ texture, flicker }, map) => {
      for (let o = 0; o < length; o += 4) {
        const s = Math.sqrt(steady[o + 3] + broken[o + 3] * flicker), scale = s && 127.5 / (s * range);
        for (let i = o; i < o + 3; i++) bytes[i] = 127.5 + Math.max(-127.5, Math.min(127.5, (steady[i] + broken[i] * flicker) * scale)) + 0.5;
        bytes[o + 3] = Math.min(s / range, 1) * 255 + 0.5;
      }
      gl.activeTexture(gl.TEXTURE1 + map);
      gl.bindTexture(gl.TEXTURE_3D, texture);
      gl.texSubImage3D(gl.TEXTURE_3D, 0, ...low, ...size, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    });
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.activeTexture(gl.TEXTURE0);
  }

  /**
   * Panggil sekali per gambar: add(letak, jangkauan, warna, kuat) untuk tiap cahaya yang belum ada di kisi. Lampu yang sedang menyala
   * atau padam dihitung langsung dulu, lalu di-bake begitu terangnya menetap.
   */
  loose(add) {
    let baked = false;
    for (const entry of this.moody) {
      const { lamp, share } = entry, power = now(lamp);
      entry.still = power === entry.last ? entry.still + 1 : 0;
      entry.last = power;
      if (power === share) continue;
      if (entry.still > SETTLED && !baked) { // satu lampu per gambar, supaya tidak tersendat
        baked = true;
        entry.share = power;
        const low = lamp.at.map((value, i) => Math.max(Math.floor((value - lamp.reach - this.from[i]) / this.cell), 0));
        const high = lamp.at.map((value, i) => Math.min(Math.ceil((value + lamp.reach - this.from[i]) / this.cell) + 1, this.size[i]));
        this.#bake(low, high.map((value, i) => value - low[i]));
      } else {
        add(lamp.at, lamp.reach, lamp.color, lamp.power * (power - share));
      }
    }
    for (const lamp of this.others) add(lamp.at, lamp.reach, lamp.color, lamp.power * now(lamp));
  }

  /** Isi uniform untuk membaca kisinya; `flicker` 1 atau DIM. */
  bind(program, flicker) {
    const { from, size, cell } = this;
    program.set("uBaked", 1 + this.maps.findIndex((map) => map.flicker === flicker));
    program.set("uBakedFrom", from.map((value) => value - cell / 2));
    program.set("uBakedScale", size.map((count) => 1 / (count * cell)));
  }
}
