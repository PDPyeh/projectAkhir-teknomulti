// Tanah yang bisa diinjak: batas jalan, benda padat, garis pandang, dan jalan pintas untuk monster.
import { WALK } from "./city.js";

const NODE = 1;          // jarak titik jalur monster, dalam meter
const BODY = 0.45;       // ruang yang dibutuhkan sebuah titik jalur
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export class Ground {
  /** kind: dari planCity; solids: kotak berputar { x, z, cos, sin, halfX, halfZ }, `off` = boleh dilewati. */
  constructor({ kind, bounds }, solids) {
    this.kind = kind;
    this.solids = solids;
    this.from = [bounds.x[0] - 2, bounds.z[0] - 2];
    this.size = [bounds.x, bounds.z].map(([low, high]) => Math.ceil((high - low + 4) / NODE) + 1);
    this.half = new Map(); // jenis tiap setengah petak, supaya petanya cukup dibaca sekali
    this.refresh();
  }

  /** Hitung ulang titik jalur; panggil setelah ada benda padat yang dibuka atau ditutup. */
  refresh() {
    const [width, depth] = this.size;
    this.open = new Uint8Array(width * depth);
    for (let i = 0; i < this.open.length; i++) {
      const [x, z] = this.#point(i), [px, pz] = this.push(x, z, BODY);
      this.open[i] = Math.hypot(px - x, pz - z) < 0.02 ? 1 : 0;
    }
  }

  #kindAt(x, z) {
    const key = Math.floor(x / 2) * 4096 + Math.floor(z / 2);
    if (!this.half.has(key)) this.half.set(key, this.kind(x, z));
    return this.half.get(key);
  }

  isOpen(x, z) {
    const kind = this.#kindAt(x, z);
    return kind === "road" || kind === "walk";
  }

  heightAt(x, z) {
    return this.#kindAt(x, z) === "walk" ? WALK : 0;
  }

  /** Dorong lingkaran keluar dari bangunan dan benda padat. */
  push(x, z, radius) {
    for (let round = 0; round < 3; round++) {
      const cx = 2 * Math.floor(x / 2) + 1, cz = 2 * Math.floor(z / 2) + 1;
      for (let dx = -2; dx <= 2; dx += 2) {
        for (let dz = -2; dz <= 2; dz += 2) {
          if (!this.isOpen(cx + dx, cz + dz)) [x, z] = pushOut(x, z, radius, { x: cx + dx, z: cz + dz, cos: 1, sin: 0, halfX: 1, halfZ: 1 });
        }
      }
      for (const solid of this.solids) {
        if (!solid.off && Math.abs(solid.x - x) + Math.abs(solid.z - z) < 6) [x, z] = pushOut(x, z, radius, solid);
      }
    }
    return [x, z];
  }

  /** Bagian garis a-b (0-1) yang bebas dari bangunan. */
  sight([ax, , az], [bx, , bz]) {
    const count = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2);
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      if (this.#kindAt(ax + (bx - ax) * t, az + (bz - az) * t) === "block") return (i - 1) / count;
    }
    return 1;
  }

  /** Garis a-b bebas dari bangunan dan juga dari benda di jalan, selebar `radius`. */
  clear([ax, , az], [bx, , bz], radius = 0.3) {
    const count = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.3);
    for (let i = 1; i <= count; i++) {
      const x = ax + (bx - ax) * i / count, z = az + (bz - az) * i / count, [px, pz] = this.push(x, z, radius);
      if (Math.hypot(px - x, pz - z) > 0.01) return false;
    }
    return true;
  }

  #point(i) {
    return [this.from[0] + (i % this.size[0]) * NODE, this.from[1] + Math.floor(i / this.size[0]) * NODE];
  }

  #node(x, z) {
    const c = Math.round((x - this.from[0]) / NODE), r = Math.round((z - this.from[1]) / NODE);
    return c < 0 || r < 0 || c >= this.size[0] || r >= this.size[1] ? -1 : r * this.size[0] + c;
  }

  /** Titik jalur terbuka yang paling dekat. */
  nearest(x, z) {
    let best = -1, distance = Infinity;
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const node = this.#node(x + dx * NODE, z + dz * NODE);
        if (node < 0 || !this.open[node]) continue;
        const [px, pz] = this.#point(node), far = Math.hypot(px - x, pz - z);
        if (far < distance) [best, distance] = [node, far];
      }
    }
    return best;
  }

  /** Jarak tempuh dari semua titik menuju satu tujuan; dipakai `next` untuk melangkah. */
  flowTo(x, z) {
    const goal = this.nearest(x, z), flow = new Float32Array(this.open.length).fill(Infinity);
    if (goal < 0) return flow;
    flow[goal] = 0;
    const width = this.size[0], queue = [goal];
    for (let head = 0; head < queue.length; head++) {
      const node = queue[head];
      for (const [dc, dr] of STEPS) {
        const other = node + dc + dr * width, column = node % width + dc;
        if (column < 0 || column >= width || !this.open[other]) continue;
        if (dc && dr && !(this.open[node + dc] && this.open[node + dr * width])) continue; // jangan memotong sudut
        const cost = flow[node] + (dc && dr ? 1.42 : 1);
        if (cost >= flow[other] - 1e-3) continue;
        flow[other] = cost;
        queue.push(other);
      }
    }
    return flow;
  }

  /** Titik berikutnya dari (x, z) menurut `flow`; null kalau sudah sampai atau tidak ada jalan. */
  next(flow, x, z) {
    const node = this.nearest(x, z);
    if (node < 0 || flow[node] === Infinity || flow[node] === 0) return null;
    let best = node;
    for (const [dc, dr] of STEPS) {
      const other = node + dc + dr * this.size[0];
      if (dc && dr && !(this.open[node + dc] && this.open[node + dr * this.size[0]])) continue;
      if (flow[other] < flow[best]) best = other;
    }
    return this.#point(best);
  }

  /** Jarak tempuh dari (x, z) menurut `flow`. */
  distance(flow, x, z) {
    const node = this.nearest(x, z);
    return node < 0 ? Infinity : flow[node];
  }
}

function pushOut(x, z, radius, { x: cx, z: cz, cos, sin, halfX, halfZ }) {
  const dx = x - cx, dz = z - cz;
  const u = dx * cos - dz * sin, v = dx * sin + dz * cos; // ke sumbu kotak
  if (Math.abs(u) >= halfX + radius || Math.abs(v) >= halfZ + radius) return [x, z];
  let pu = Math.min(Math.max(u, -halfX), halfX), pv = Math.min(Math.max(v, -halfZ), halfZ);
  let nu = u - pu, nv = v - pv;
  const far = Math.hypot(nu, nv);
  if (far >= radius) return [x, z];
  if (far > 1e-6) {
    pu += nu / far * radius;
    pv += nv / far * radius;
  } else if (halfX - Math.abs(u) < halfZ - Math.abs(v)) { // di dalam kotak: keluar lewat sisi terdekat
    pu = Math.sign(u || 1) * (halfX + radius);
    pv = v;
  } else {
    pu = u;
    pv = Math.sign(v || 1) * (halfZ + radius);
  }
  return [cx + pu * cos + pv * sin, cz - pu * sin + pv * cos];
}
