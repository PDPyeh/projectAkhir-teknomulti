// Mengubah daftar potongan kit jadi mesh siap gambar, lampu, dan benda padat.
import { emptyMesh, mergeMeshes } from "../engine/glb.js";
import { linear, radians, seeded } from "../engine/math.js";

const CHUNK = 16;                 // kota digambar per petak 16 m, jadi yang di luar layar bisa dilewati
const LAMP = 11;                  // angka per lampu di extras: x y z, r g b, jangkauan, kuat, pendar, sorot, kedip
const UNLIT = -1;                 // kanal cahaya khusus langit: tidak kena lampu dan kabut
const LOW = 0.30, HIGH = 1.50;    // bagian mesh setinggi ini menghalangi jalan
const GAP = 0.25;                 // bagian yang lebih rapat dari ini dianggap satu benda padat
const RINGS = [0, 8, 18, 30, 45, 64, 90]; // jari-jari cincin tanah sampai cakrawala; kabutnya dihitung per titik

/** Semua potongan di kit_kota.glb; mesh, lampu, dan tapaknya dihitung saat pertama dipakai. */
export class Kit {
  #pieces = new Map();

  constructor(glb) {
    this.glb = glb;
    this.nodes = new Map(glb.json.nodes.map((node) => [node.name, node]));
  }

  piece(name) {
    if (!this.#pieces.has(name)) {
      const node = this.nodes.get(name);
      if (!node) throw new Error(`Potongan "${name}" tidak ada di kit.`);
      const mesh = mergeMeshes(this.glb, [node]);
      this.#pieces.set(name, { mesh, lamps: lampsOf(node.extras?.lights ?? []), solids: solidsOf(mesh) });
    }
    return this.#pieces.get(name);
  }
}

function lampsOf(data) {
  return Array.from({ length: data.length / LAMP }, (_, i) => {
    const [x, y, z, r, g, b, reach, power, halo, beam, flicker] = data.slice(i * LAMP, (i + 1) * LAMP);
    return { at: [x, y, z], color: [r, g, b], reach, power, halo, beam, flicker: flicker > 0 };
  });
}

/** Tapak benda padat setinggi badan, dari mesh-nya sendiri: potongan baru langsung bisa ditabrak. */
function solidsOf({ position, index }) {
  const parent = new Map();
  const root = (key) => {
    while (parent.get(key) !== key) key = parent.get(key);
    return key;
  };
  const keyOf = (i) => `${position[i * 3].toFixed(3)},${position[i * 3 + 1].toFixed(3)},${position[i * 3 + 2].toFixed(3)}`;
  for (let i = 0; i < index.length; i += 3) {
    const keys = [0, 1, 2].map((k) => keyOf(index[i + k]));
    for (const key of keys) if (!parent.has(key)) parent.set(key, key);
    for (const key of keys) parent.set(root(key), root(keys[0]));
  }
  const islands = new Map();
  for (const key of parent.keys()) {
    const [x, y, z] = key.split(",").map(Number), id = root(key);
    const box = islands.get(id) ?? { x0: x, x1: x, y0: y, y1: y, z0: z, z1: z };
    islands.set(id, { x0: Math.min(box.x0, x), x1: Math.max(box.x1, x), y0: Math.min(box.y0, y), y1: Math.max(box.y1, y), z0: Math.min(box.z0, z), z1: Math.max(box.z1, z) });
  }
  const boxes = [...islands.values()].filter(({ y0, y1 }) => y0 < HIGH && y1 > LOW).map(({ x0, x1, z0, z1 }) => ({ x0, x1, z0, z1 }));
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (a.x0 - GAP > b.x1 || b.x0 - GAP > a.x1 || a.z0 - GAP > b.z1 || b.z0 - GAP > a.z1) continue;
      boxes[i] = { x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), z0: Math.min(a.z0, b.z0), z1: Math.max(a.z1, b.z1) };
      boxes.splice(j, 1);
      j = i; // kotaknya membesar, periksa ulang dari awal
    }
  }
  return boxes;
}

/** Pemindah titik (w = 1) atau arah (w = 0); scale hanya memanjangkan sumbu x potongan. */
export function placer({ x, y, z, turn, scale = 1 }) {
  const cos = Math.cos(radians(turn)), sin = Math.sin(radians(turn));
  return (px, py, pz, w) => {
    const across = w ? px * scale : px;
    return [across * cos + pz * sin + x * w, py + y * w, pz * cos - across * sin + z * w];
  };
}

/** Benda padat dari satu potongan yang sudah diletakkan, sebagai kotak berputar untuk Ground. */
export function solidsAt(kit, spot) {
  const place = placer(spot);
  return kit.piece(spot.piece).solids.map(({ x0, x1, z0, z1 }) => {
    const [x, , z] = place((x0 + x1) / 2, 0, (z0 + z1) / 2, 1);
    return { x, z, cos: Math.cos(radians(spot.turn)), sin: Math.sin(radians(spot.turn)), halfX: (x1 - x0) / 2 * (spot.scale ?? 1), halfZ: (z1 - z0) / 2 };
  });
}

/** Gabungkan potongan diam per petak. */
export function buildChunks(kit, pieces) {
  const chunks = new Map(), lamps = [];
  for (const spot of pieces) {
    const { mesh, lamps: own } = kit.piece(spot.piece), place = placer(spot);
    const key = `${Math.floor(spot.x / CHUNK)},${Math.floor(spot.z / CHUNK)}`;
    if (!chunks.has(key)) chunks.set(key, emptyMesh());
    append(chunks.get(key), mesh, place);
    for (const lamp of own) lamps.push({ ...lamp, at: place(...lamp.at, 1) });
  }
  return { chunks: [...chunks.values()].map((mesh) => ({ mesh, ...sphereOf(mesh.position) })), lamps };
}

function append(mesh, shape, place) {
  const start = mesh.position.length / 3;
  for (let i = 0; i < shape.position.length; i += 3) {
    mesh.position.push(...place(shape.position[i], shape.position[i + 1], shape.position[i + 2], 1));
    mesh.normal.push(...place(shape.normal[i], shape.normal[i + 1], shape.normal[i + 2], 0));
  }
  for (const value of shape.color) mesh.color.push(value);
  for (const value of shape.glow) mesh.glow.push(value);
  for (const value of shape.index) mesh.index.push(start + value);
}

/** Bola pembungkus, untuk tahu apakah sebuah petak masuk layar. */
function sphereOf(position) {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < position.length; i++) {
    low[i % 3] = Math.min(low[i % 3], position[i]);
    high[i % 3] = Math.max(high[i % 3], position[i]);
  }
  return { at: low.map((value, axis) => (value + high[axis]) / 2), radius: Math.hypot(...low.map((value, axis) => (high[axis] - value) / 2)) };
}

/** Zebra cross raksasa yang melayang di langit, latar menu. */
export function buildCrossing(color, { stripes = 7, width = 0.62, gap = 0.55, length = 5.2 } = {}) {
  const mesh = emptyMesh(), tint = linear(color);
  for (let i = 0; i < stripes; i++) {
    const x = (i - (stripes - 1) / 2) * (width + gap), start = mesh.position.length / 3;
    for (const [dx, z] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
      mesh.position.push(x + dx * width / 2, 0, z * length / 2);
      mesh.normal.push(0, 1, 0);
      mesh.color.push(...tint, 1);
      mesh.glow.push(0, UNLIT);
    }
    mesh.index.push(start, start + 1, start + 2, start, start + 2, start + 3, start + 2, start + 1, start, start + 3, start + 2, start); // dua sisi
  }
  return mesh;
}

/** Kubah langit (dengan bintang dan bulan) dan tanah sampai cakrawala; keduanya digambar mengikuti kamera. */
export function buildSky({ top, horizon, ground, moon }) {
  const dome = emptyMesh(), floor = emptyMesh(), radius = 90, sides = 24;
  const point = (turn, height, r = radius) => [Math.sin(turn) * Math.cos(height) * r, Math.sin(height) * r, Math.cos(turn) * Math.cos(height) * r];
  const colors = { top: linear(top), horizon: linear(horizon), ground: linear(ground), moon: linear(moon.color) };
  const blend = (t) => colors.horizon.map((value, i) => value + (colors.top[i] - value) * t);
  const add = (corners, tints, channel = UNLIT, mesh = dome, glow = 0) => {
    const start = mesh.position.length / 3;
    corners.forEach((corner, i) => {
      mesh.position.push(...corner);
      mesh.normal.push(0, 1, 0);
      mesh.color.push(...tints[i], 1);
      mesh.glow.push(glow, channel);
    });
    for (let i = 2; i < corners.length; i++) mesh.index.push(start, start + i - 1, start + i);
  };

  const bands = [-1.2, 0.05, 0.16, 0.36, 0.75, Math.PI / 2];
  const tints = [0, 0, 0.30, 0.62, 0.9, 1].map(blend);
  for (let side = 0; side < sides; side++) {
    const a = side / sides * Math.PI * 2, b = (side + 1) / sides * Math.PI * 2;
    for (let band = 0; band < bands.length - 1; band++) {
      add([point(b, bands[band]), point(a, bands[band]), point(a, bands[band + 1]), point(b, bands[band + 1])],
        [tints[band], tints[band], tints[band + 1], tints[band + 1]]);
    }
    const spot = (turn, far) => [Math.sin(turn) * far, -0.06, Math.cos(turn) * far];
    RINGS.slice(1).forEach((far, i) => add([spot(a, RINGS[i]), spot(a, far), spot(b, far), spot(b, RINGS[i])], Array(4).fill(colors.ground), 0, floor));
  }

  const random = seeded(7); // bintang tetap di tempat yang sama tiap kali dibuka
  for (let i = 0; i < 90; i++) {
    const turn = random() * Math.PI * 2, height = 0.30 + random() * 1.0, size = 0.0011 + random() * 0.0016;
    const tint = blend(0.5).map((value) => value + 0.10 + random() * 0.45);
    add([[0, -1], [1, 0], [0, 1], [-1, 0]].map(([u, v]) => point(turn - u * size / Math.cos(height), height + v * size, radius * 0.98)), Array(4).fill(tint));
  }
  const disc = Array.from({ length: 14 }, (_, i) => i / 14 * Math.PI * 2);
  const [turn, height] = [radians(moon.turn), radians(moon.height)];
  add(disc.map((a) => point(turn - Math.cos(a) * moon.size / Math.cos(height), height + Math.sin(a) * moon.size, radius * 0.97)), disc.map(() => colors.moon), UNLIT, dome, 1);
  return { dome, floor };
}
