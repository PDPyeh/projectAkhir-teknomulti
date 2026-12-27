// Satu stage yang bisa dijelajahi: kota dari peta, monster dan barang di tempatnya, gerbang, dan lampu yang menunggu dinyalakan.
import { loadGlb } from "../engine/glb.js";
import { radians } from "../engine/math.js";
import { loadJson } from "./cast.js";
import { WALK, planCity } from "./city.js";
import { Ground } from "./ground.js";
import { Kit, buildChunks, buildSky, placer, solidsAt } from "./pieces.js";

const DEN = 13;                             // lampu jalan sedekat ini dari sarang monster ikut padam, dalam meter
const INSIDE = /^(ruko|tembok|latar)/;      // berdiri di luar jalan, jadi tidak perlu dihitung sebagai benda padat
const SIDE = { N: [0, -1, 180], E: [1, 0, 90], S: [0, 1, 0], W: [-1, 0, 270] }; // arah dari petak, dan hadap keluar
const kits = new Map();

export async function loadStage(file) {
  const data = await loadJson(file);
  if (!kits.has(data.kit)) kits.set(data.kit, new Kit(await loadGlb(data.kit)));
  return new Stage(data, kits.get(data.kit));
}

export class Stage {
  constructor(data, kit) {
    Object.assign(this, { data, kit, name: data.name });
    const { pieces, marks, kind, bounds } = planCity(data);
    this.bounds = bounds;
    this.props = [];
    // Yang `asleep` tidur dengan lampu mati sampai semua monster lain kalah
    this.foes = marks.filter(({ foe }) => foe).map(({ foe, range, asleep = false, x, z }) => ({ id: foe, range, asleep, at: [x, 0, z], beaten: false }));
    const start = marks.find((mark) => mark.start), rest = marks.find((mark) => mark.rest), gate = marks.find((mark) => mark.gate);
    this.start = { at: [start.x, 0, start.z], turn: radians(SIDE[start.face][2]) };

    // Benda dari berkas stage, dan warung di tepi petaknya
    for (const { piece, y = 0, at } of data.props ?? []) for (const [x, z, turn = 0] of at) pieces.push({ piece, x, y, z, turn });
    if (rest) {
      const [dx, dz, turn] = SIDE[rest.side];
      pieces.push({ piece: rest.piece, x: rest.x + dx * 3.1, y: WALK, z: rest.z + dz * 3.1, turn: turn + 180 });
      this.rest = { at: [rest.x + dx * 1.2, 0, rest.z + dz * 1.2] };
    }

    // Lampu jalan di sekitar sarang padam sampai monsternya kalah
    const still = pieces.filter((spot) => {
      const foe = spot.lamp && this.#nearestFoe(spot.x, spot.z);
      if (foe) this.#addProp(spot, { glow: [0, 0, 0], foe: foe.id });
      return !foe;
    });

    // Gerbang: satu lampu per monster, dan pembatas yang menutup jalannya
    const [dx, dz, turn] = SIDE[gate.side], gx = gate.x + dx * 1.4, gz = gate.z + dz * 1.4;
    this.gate = this.#addProp({ piece: "gerbang", x: gx, y: WALK, z: gz, turn }, { glow: [0, 0, 0], channels: true });
    this.gate.exit = [gate.x - dx * 0.6, 0, gate.z - dz * 0.6];
    this.gate.front = [gx + dx * 3, 0, gz + dz * 3];
    this.barrier = [-1, 1].map((side) => this.#addProp({ piece: "pembatas", x: gx + dz * side * 1.03, y: 0, z: gz + dx * side * 1.03, turn }, { glow: [1, 1, 1] }));
    this.pickups = marks.filter(({ item }) => item).map(({ item, x, z }) =>
      this.#addProp({ piece: "bohlam", x, y: 0.55, z, turn: 0 }, { glow: [1.4, 1, 1], item, moves: true }));

    const solids = (spot) => (INSIDE.test(spot.piece) ? [] : solidsAt(kit, spot));
    this.barrier.forEach((prop) => { prop.solids = solids(prop.spot); });
    this.ground = new Ground({ kind, bounds }, [...still, ...this.props.filter(({ item }) => !item).map(({ spot }) => spot)].flatMap(solids));
    const barred = new Set(this.barrier.map(({ spot }) => `${spot.x},${spot.z}`));
    this.gate.solids = this.ground.solids.filter(({ x, z }) => barred.has(`${x},${z}`));

    const { chunks, lamps } = buildChunks(kit, still);
    this.scene = {
      sky: data.sky, light: data.light, ...buildSky(data.sky), chunks, props: this.props, actors: [], effects: [],
      lamps: [...lamps, ...this.props.flatMap((prop) => prop.lamps.map((lamp) => ({ ...lamp, at: placer(prop.spot)(...lamp.at, 1), of: prop })))],
    };
  }

  #nearestFoe(x, z) {
    const far = (foe) => Math.hypot(foe.at[0] - x, foe.at[2] - z);
    const [foe] = [...this.foes].sort((a, b) => far(a) - far(b));
    return foe && far(foe) < DEN ? foe : null;
  }

  /** Benda yang bisa berubah, jadi digambar sendiri dan tidak digabung ke kota. */
  #addProp(spot, more) {
    const { mesh, lamps } = this.kit.piece(spot.piece);
    const prop = {
      mesh, spot, at: [spot.x, spot.y, spot.z], turn: radians(spot.turn), visible: true, reach: 5,
      lamps: lamps.map((lamp, i) => ({ ...lamp, channel: more.channels ? i : 0 })), ...more,
    };
    this.props.push(prop);
    return prop;
  }

  get beaten() {
    return this.foes.filter((foe) => foe.beaten).length;
  }

  get open() {
    return this.beaten === this.foes.length;
  }

  /** Buka jalan di bawah gerbang. */
  unlock() {
    for (const solid of this.gate.solids) solid.off = true;
    for (const prop of this.barrier) prop.visible = false;
    this.gate.opened = true;
    this.ground.refresh();
  }
}
