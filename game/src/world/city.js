// Menyusun kota dari peta teks di data/stages/*.json. Satu huruf = satu petak 4 x 4 m, baris pertama = utara.
//   #  bangunan          .  aspal                         -  |  garis putus searah timur-barat / utara-selatan
//   =  zebra di jalan timur-barat                         z     zebra di jalan utara-selatan
//   X  kotak kuning      :  jalan di luar batas main, ditutup pembatas        ,  sama, tanpa pembatas
// Huruf lain adalah penanda di atas aspal; artinya ditulis di "marks" berkas stage.
// Trotoar, ruko, tembok, lampu jalan, pernik, dan latar kota mengikuti bentuk jalannya secara otomatis.
import { seeded } from "../engine/math.js";

const TILE = 4;
const WALK = 0.16;   // tinggi trotoar
const WIDE = 8;      // jalan selebar ini (meter) dapat ruko; yang lebih sempit jadi gang bertembok
const SIDES = [[0, 1, 0], [1, 0, 90], [0, -1, 180], [-1, 0, 270]]; // arah x, z, dan putaran potongan yang mukanya ke arah itu
const BEYOND = ":,";
const PAINTED = { "-": ["aspal_garis", 0], "|": ["aspal_garis", 90], "=": ["zebra", 90], z: ["zebra", 0] };
const SHOPS = ["ruko_krem", "ruko_merah", "ruko_tosca", "ruko_merah", "ruko_krem"];
const CLUTTER = [["pot", 0], ["sampah", 0], ["bangku", 20], ["skuter", 68], ["pot", 0], ["skuter", 112], ["kerucut", 0]];

/** Letak semua potongan, penanda, dan fungsi `kind(x, z)`: "road", "walk", "out" (di luar batas), atau "block". */
export function planCity({ map, marks = {}, seed = 1 }) {
  const random = seeded(seed);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const left = (Math.max(...map.map((row) => row.length)) - 1) >> 1, top = (map.length - 1) >> 1;
  const letterAt = (x, z) => map[Math.round(z / TILE) + top]?.[Math.round(x / TILE) + left] ?? "#";
  const isRoad = (x, z) => letterAt(x, z) !== "#";
  const kind = (x, z) => {
    const letter = letterAt(x, z);
    if (letter !== "#") return BEYOND.includes(letter) ? "out" : "road";
    // Setengah petak yang menempel ke jalan jadi trotoar
    const cx = 2 * Math.floor(x / 2) + 1, cz = 2 * Math.floor(z / 2) + 1;
    let touches = "";
    for (let dx = -2; dx <= 2; dx += 2) {
      for (let dz = -2; dz <= 2; dz += 2) {
        const other = letterAt(cx + dx, cz + dz);
        if (other !== "#" && touches !== "road") touches = BEYOND.includes(other) ? "out" : "road";
      }
    }
    return touches === "road" ? "walk" : touches || "block";
  };

  const pieces = [], found = [], halves = [];
  const put = (piece, x, y, z, turn = 0, more) => pieces.push({ piece, x, y, z, turn: (turn + 360) % 360, ...more });

  // Aspal, dan daftar setengah petak di sekitarnya
  map.forEach((row, r) => [...row].forEach((letter, c) => {
    const x = (c - left) * TILE, z = (r - top) * TILE;
    if (letter !== "#") {
      const [tile, turn] = PAINTED[letter] ?? [random() < 0.68 ? "aspal" : "aspal_tambal", 90 * Math.floor(random() * 4)];
      put(tile, x, 0, z, turn);
      if (letter === "X") put("kotak_kuning", x, 0, z);
      if (letter in marks) found.push({ ...marks[letter], letter, x, z });
    }
  }));
  for (let r = -1; r <= map.length; r++) {
    for (let c = -1; c <= 2 * left + 2; c++) {
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) halves.push([(c - left) * TILE + dx, (r - top) * TILE + dz]);
    }
  }

  // Trotoar 2 x 2 m: kanstin di sisi yang menempel ke jalan
  const walks = halves.filter(([x, z]) => !isRoad(x, z) && kind(x, z) !== "block").map(([x, z]) => {
    const open = SIDES.filter(([dx, dz]) => isRoad(x + 2 * dx, z + 2 * dz));
    if (open.length === 0) put("trotoar_dalam", x, 0, z);
    if (open.length === 1) put("trotoar_2m", x, 0, z, open[0][2]);
    if (open.length === 2) put("trotoar_sudut", x, 0, z, open.some(([, , turn]) => turn === 0) && open.some(([, , turn]) => turn === 270) ? 0 : Math.max(...open.map(([, , turn]) => turn)));
    return { x, z, open };
  });

  // Tepi luar trotoar, dikelompokkan jadi deretan lurus, lalu diisi ruko atau tembok
  const taken = new Set(), at = (x, z) => `${x},${z}`;
  const roadWidth = (x, z, dx, dz) => {
    let width = 0;
    while (isRoad(x - dx * (2 + width), z - dz * (2 + width))) width += 2;
    return width;
  };
  for (const [dx, dz, turn] of SIDES) {
    const edges = walks.filter(({ x, z }) => kind(x + 2 * dx, z + 2 * dz) === "block").sort((a, b) => (dx ? a.x - b.x || a.z - b.z : a.z - b.z || a.x - b.x));
    const rows = [];
    for (const edge of edges) {
      const last = rows.at(-1)?.at(-1);
      if (last && (dx ? last.x === edge.x && edge.z - last.z === 2 : last.z === edge.z && edge.x - last.x === 2)) rows.at(-1).push(edge);
      else rows.push([edge]);
    }
    let shop = Math.floor(random() * SHOPS.length);
    for (const row of rows) {
      const wall = (x, z, scale) => put("tembok", x + dx * 1.1, 0.10, z + dz * 1.1, turn, { scale });
      if (row.length % 2) {
        const { x, z } = random() < 0.5 ? row.shift() : row.pop();
        wall(x, z, 0.5);
      }
      for (let i = 0; i < row.length; i += 2) {
        const pair = row.slice(i, i + 2), x = (pair[0].x + pair[1].x) / 2, z = (pair[0].z + pair[1].z) / 2;
        const lot = pair.flatMap((half) => [2, 4].map((far) => [half.x + dx * far, half.z + dz * far]));
        const free = lot.every(([hx, hz]) => kind(hx, hz) === "block" && !taken.has(at(hx, hz)));
        const wide = Math.max(...pair.map((half) => roadWidth(half.x, half.z, dx, dz))) >= WIDE;
        if (free && (wide || random() < 0.22)) {
          put(SHOPS[shop++ % SHOPS.length], x + dx * 2.6, WALK, z + dz * 2.6, turn + 180);
          for (const [hx, hz] of lot) taken.add(at(hx, hz));
        } else {
          wall(x, z);
          if (free && random() < 0.4) put("pohon", x + dx * 3.2, 0, z + dz * 3.2, 90 * Math.floor(random() * 4));
        }
      }
    }
  }

  // Lampu jalan berjarak, jalan lebar dulu; lalu pernik menempel ke dinding
  const spots = walks.filter(({ x, z, open }) => open.length === 1 && kind(x, z) === "walk").map((spot) => {
    const [dx, dz, turn] = spot.open[0];
    return { ...spot, dx, dz, turn, wide: roadWidth(spot.x, spot.z, -dx, -dz) >= WIDE };
  });
  const lamps = [], clutter = [];
  const apart = (list, x, z, distance) => list.every((other) => Math.hypot(other.x - x, other.z - z) >= distance);
  for (const wide of [true, false]) {
    for (const spot of spots.filter((spot) => spot.wide === wide)) {
      const x = spot.x + spot.dx * 0.65, z = spot.z + spot.dz * 0.65;
      if (!apart(lamps, x, z, wide ? 14 : 16) || !apart(found.filter(({ gate, piece }) => gate || piece), x, z, 6)) continue;
      lamps.push({ x, z });
      put("lampu_jalan", x, WALK, z, spot.turn, { lamp: true });
    }
  }
  for (const spot of spots) {
    if (random() > 0.30 || !apart(lamps, spot.x, spot.z, 2.6) || !apart(clutter, spot.x, spot.z, 5) || !apart(found.filter(({ gate, piece }) => gate || piece), spot.x, spot.z, 7)) continue;
    const [piece, turn] = pick(CLUTTER);
    clutter.push(spot);
    put(piece, spot.x - spot.dx * 0.42, WALK, spot.z - spot.dz * 0.42, spot.turn + turn);
  }

  // Untaian bohlam melintang di gang, pembatas di ujung jalan, dan siluet kota jauh
  let strings = 0;
  const xs = [], zs = [];
  map.forEach((row, r) => [...row].forEach((letter, c) => {
    if (letter === "#") return;
    const x = (c - left) * TILE, z = (r - top) * TILE;
    xs.push(x);
    zs.push(z);
    const alongZ = !isRoad(x - TILE, z) && !isRoad(x + TILE, z), alongX = !isRoad(x, z - TILE) && !isRoad(x, z + TILE);
    if (alongZ !== alongX && strings++ % 3 === 1) put("lampu_hias", x, 0.3, z, alongZ ? 0 : 90);
    if (letter !== ":") return;
    for (const [dx, dz, turn] of SIDES) {
      if (kind(x + dx * TILE, z + dz * TILE) !== "road") continue;
      for (const side of [-1, 1]) put("pembatas", x + dx * 1.4 + dz * side * 1.02, 0, z + dz * 1.4 + dx * side * 1.02, turn + side * 4);
    }
  }));
  const bounds = { x: [Math.min(...xs) - 2, Math.max(...xs) + 2], z: [Math.min(...zs) - 2, Math.max(...zs) + 2] };
  const far = 16;
  for (const [axis, other] of [["x", "z"], ["z", "x"]]) {
    for (let k = bounds[axis][0] - far + 8; k < bounds[axis][1] + far; k += 16) {
      for (const [end, side] of [[0, -1], [1, 1]]) {
        const edge = bounds[other][end] + side * (far + 2 * random());
        if (axis === "x") put("latar", k, 0, edge, side < 0 ? 0 : 180);
        else put("latar", edge, 0, k, side < 0 ? 90 : 270);
      }
    }
  }
  return { pieces, marks: found, kind, bounds };
}

export { WALK };
