// Ubah kumpulan array jadi p5.Geometry.
import { seeded } from "./math.js";

/** Atribut buatan sendiri dikirim per potong, karena p5 menyebarnya jadi argumen fungsi. */
function attach(geometry, name, values, size) {
  const step = size * 1024;
  for (let i = 0; i < values.length; i += step) geometry.vertexProperty(name, values.slice(i, i + step), size);
}

export function toGeometry(mesh) {
  const geometry = new window.p5.Geometry();
  const points = (values) => Array.from({ length: values.length / 3 }, (_, i) => ({ x: values[i * 3], y: values[i * 3 + 1], z: values[i * 3 + 2] }));
  geometry.vertices = points(mesh.position);
  geometry.vertexNormals = points(mesh.normal);
  geometry.vertexColors = mesh.color;
  for (let i = 0; i < mesh.index.length; i += 3) geometry.faces.push(mesh.index.slice(i, i + 3));
  attach(geometry, "aGlow", mesh.glow, 2);
  if (mesh.joints.length) {
    attach(geometry, "aJoints", mesh.joints, 4);
    attach(geometry, "aWeights", mesh.weights, 4);
  }
  return geometry;
}

/** Pindahkan titik bentuk yang sudah ada; p5 mengirimnya ulang ke GPU di gambar berikutnya. */
export function movePoints(geometry, position) {
  geometry.vertices.forEach((point, i) => { [point.x, point.y, point.z] = position.subarray(i * 3, i * 3 + 3); });
  geometry.dirtyFlags.vertices = true;
}

/** Satu segi empat per pendar, dan satu lagi untuk lampu yang punya sorot ke tanah. */
export function glowGeometry(lamps) {
  const geometry = new window.p5.Geometry();
  const corners = [], tints = [];
  const quad = (at, tint, shape, uv) => {
    const start = geometry.vertices.length;
    for (const [u, v] of uv) {
      geometry.vertices.push({ x: at[0], y: at[1], z: at[2] });
      corners.push(u, v, ...shape);
      tints.push(...tint);
    }
    geometry.faces.push([start, start + 1, start + 2], [start, start + 2, start + 3]);
  };
  for (const { at, color, power, halo, beam = 0, flicker = false, channel = flicker ? 1 : 0 } of lamps) {
    const tint = [...color.map((value) => value * power), channel];
    if (halo) quad(at, tint, [halo, 0], [[-1, -1], [1, -1], [1, 1], [-1, 1]]);
    if (beam) quad(at, tint, [1.5, beam], [[-1, 0], [1, 0], [1, 1], [-1, 1]]);
  }
  attach(geometry, "aCorner", corners, 4);
  attach(geometry, "aTint", tints, 4);
  return geometry;
}

export function shadowGeometry() {
  const geometry = new window.p5.Geometry();
  geometry.vertices = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([x, z]) => ({ x, y: 0, z }));
  geometry.faces = [[0, 1, 2], [0, 2, 3]];
  return geometry;
}

/** Serpihan untuk efek semburan; bibit tiap serpihan ditentukan sekali di sini. */
export function burstGeometry(count) {
  const geometry = new window.p5.Geometry(), seeds = [], random = seeded(11);
  for (let i = 0; i < count; i++) {
    const seed = [random(), random(), random(), random()];
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      geometry.vertices.push({ x, y, z: 0 });
      seeds.push(...seed);
    }
    geometry.faces.push([i * 4, i * 4 + 1, i * 4 + 2], [i * 4, i * 4 + 2, i * 4 + 3]);
  }
  attach(geometry, "aSeed", seeds, 4);
  return geometry;
}

/** Pita rata `length` ruas; x 0-1 sepanjang pita, y dari `low` ke 1. `strands` pita bertumpuk dibedakan lewat aSeed. */
export function ribbonGeometry(length, low = 0, strands = 1) {
  const geometry = new window.p5.Geometry(), seeds = [];
  for (let strand = 0; strand < strands; strand++) {
    for (let i = 0; i <= length; i++) {
      for (const y of [low, 1]) {
        geometry.vertices.push({ x: i / length, y, z: 0 });
        seeds.push(strand, 0, 0, 0);
      }
      const at = geometry.vertices.length - 2;
      if (i < length) geometry.faces.push([at, at + 1, at + 3], [at, at + 3, at + 2]);
    }
  }
  if (strands > 1) attach(geometry, "aSeed", seeds, 4);
  return geometry;
}
