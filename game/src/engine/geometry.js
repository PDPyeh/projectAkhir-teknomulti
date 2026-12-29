// Bentuk p5 untuk yang tembus pandang: pendar, bayangan, dan efek. Yang padat ada di solids.js.
import { seeded } from "./math.js";
import { BLOBS, CHANNELS, DOTS } from "./shaders.js";

/** Atribut buatan sendiri dikirim per potong, karena p5 menyebarnya jadi argumen fungsi. */
function attach(geometry, name, values, size) {
  const step = size * 1024;
  for (let i = 0; i < values.length; i += step) geometry.vertexProperty(name, values.slice(i, i + step), size);
}

/**
 * Semua pendar jadi satu bentuk: satu segi empat per lampu, satu lagi untuk yang punya sorot ke tanah, dan DOTS untuk yang berpindah.
 * Kanalnya: 0 lampu tetap, 1 lampu rusak, lalu satu untuk tiap lampu milik benda, urut seperti di `lamps`.
 */
export function haloGeometry(lamps) {
  const geometry = new window.p5.Geometry(), corners = [], tints = [];
  let next = 2;
  const quad = ([x, y, z], tint, shape, uv) => {
    const start = geometry.vertices.length;
    for (const [u, v] of uv) {
      geometry.vertices.push({ x, y, z });
      corners.push(u, v, ...shape);
      tints.push(...tint);
    }
    geometry.faces.push([start, start + 1, start + 2], [start, start + 2, start + 3]);
  };
  const ball = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const { at, color, power, halo, beam = 0, flicker = false, of } of lamps) {
    const tint = [...color.map((value) => value * power), of ? next++ : Number(flicker)];
    if (halo) quad(at, tint, [halo, 0], ball);
    if (beam) quad(at, tint, [1.5, beam], [[-1, 0], [1, 0], [1, 1], [-1, 1]]);
  }
  if (next > CHANNELS) throw new Error(`Stage ini punya ${next - 2} lampu milik benda, batasnya ${CHANNELS - 2}.`);
  for (let i = 1; i <= DOTS; i++) quad([0, 0, 0], [0, 0, 0, -i], [1, 0], ball);
  attach(geometry, "aCorner", corners, 4);
  attach(geometry, "aTint", tints, 4);
  return geometry;
}

/** Bayangan bulat di tanah, BLOBS buah; y titiknya = bayangan ke berapa. */
export function shadowGeometry() {
  const geometry = new window.p5.Geometry();
  for (let y = 0; y < BLOBS; y++) {
    geometry.vertices.push(...[[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([x, z]) => ({ x, y, z })));
    geometry.faces.push([y * 4, y * 4 + 1, y * 4 + 2], [y * 4, y * 4 + 2, y * 4 + 3]);
  }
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
