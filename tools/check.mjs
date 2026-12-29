// Cocokkan data JSON dengan isi GLB, pastikan tiap stage bisa ditamatkan, dan tiap bunyi yang dipanggil ada. Jalankan setelah mengubah data, model, atau suara: npm run check
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseGlb } from "../game/src/engine/glb.js";
import { POSE } from "../game/src/engine/math.js";
import { Model } from "../game/src/engine/model.js";
import { JOINTS } from "../game/src/engine/shaders.js";
import { Kit } from "../game/src/world/pieces.js";
import { Stage } from "../game/src/world/stage.js";

const GAME = fileURLToPath(new URL("../game", import.meta.url));
const SEAM = 0.02; // beda pose terbesar di sambungan klip yang berulang, dalam radian atau meter
const problems = [];
const expect = (ok, text) => ok || problems.push(text);
const json = async (path) => JSON.parse(await readFile(join(GAME, path), "utf8"));
async function glb(path) {
  const { buffer, byteOffset, length } = await readFile(join(GAME, path));
  return parseGlb(buffer.slice(byteOffset, byteOffset + length));
}

/** Beda pose terbesar antara dua waktu di satu klip: putaran dalam radian, geser dalam meter. */
function apart(model, clip, ...times) {
  const [from, to] = times.map((time) => { const pose = new Float32Array(model.rest); model.sample(pose, clip, time); return pose; });
  let most = 0;
  for (let i = 0; i < from.length; i += POSE) {
    const moved = Math.hypot(...[0, 1, 2].map((k) => from[i + k] - to[i + k])), same = Math.abs([3, 4, 5, 6].reduce((sum, k) => sum + from[i + k] * to[i + k], 0));
    most = Math.max(most, moved, 2 * Math.acos(Math.min(same, 1)));
  }
  return most;
}

const cast = await json("data/cast.json");
for (const [id, { side, model: path, clips = {}, holds = {}, glows = [], shadow, faces = {}, eyes, sway = {} }] of Object.entries(cast)) {
  const file = await glb(path);
  if (side === "prop") continue;
  const model = new Model(file);
  const joint = (name, use) => expect(model.joints.includes(name), `${id}: tulang "${name}" (${use}) tidak ada di ${path}`);
  expect(model.joints.length <= JOINTS, `${id}: ${model.joints.length} tulang, batasnya ${JOINTS}`);
  expect(model.parents.every((parent, i) => parent < i), `${id}: urutan tulang harus induk dulu`);
  expect("Idle" in clips && "Idle" in model.clips, `${id}: butuh klip Idle`);
  for (const [clip, { label, impact = 0, face = [], loop, hold, speed, steps = [], loopFrom = 0 }] of Object.entries(clips)) {
    expect(label, `${id}: klip "${clip}" belum punya label`);
    expect(clip in model.clips, `${id}: klip "${clip}" tidak ada di ${path}`);
    if (!(clip in model.clips)) continue;
    const { duration } = model.clips[clip];
    expect(impact <= duration, `${id}: impact "${clip}" lebih lama dari klipnya`);
    expect(!speed || loop, `${id}: klip "${clip}" punya speed, jadi harus loop`);
    expect(steps.every((at) => at >= 0 && at < 1), `${id}: steps "${clip}" adalah bagian klip, dari 0 sampai sebelum 1`);
    expect(!loopFrom || (hold && loopFrom < duration), `${id}: loopFrom "${clip}" hanya untuk klip hold, dan harus di dalam klipnya`);
    expect(!(loop || loopFrom) || apart(model, clip, loopFrom, duration) < SEAM, `${id}: klip "${clip}" tersentak saat berulang, awal dan akhirnya belum sama`);
    for (const [i, [start, name]] of face.entries()) {
      expect(name in faces, `${id}: ekspresi "${name}" pada klip "${clip}" tidak ada di faces`);
      expect(start < duration && (!i || start > face[i - 1][0]), `${id}: waktu ekspresi "${name}" pada klip "${clip}" harus urut dan di dalam klipnya`);
    }
  }
  for (const name of Object.keys(sway)) {
    const lengths = model.lengths.filter((_, i) => model.joints[i].replace(/\.[LR]$/, "") === name);
    expect(lengths.length && lengths.every(Boolean), `${id}: tulang ayun "${name}" tidak ada di ${path}, atau panjangnya tidak ikut diekspor`);
  }
  if (model.face) {
    joint("Head", "wajah");
    expect("calm" in faces, `${id}: butuh ekspresi calm`);
    expect(eyes?.length === 3, `${id}: butuh "eyes", letak matanya di model`);
  }
  for (const [name, { label, shapes = {} }] of Object.entries(faces)) {
    expect(label, `${id}: ekspresi "${name}" belum punya label`);
    const total = {}; // alis, mata, dan mulut masing-masing paling banyak 1, supaya bentuknya tidak bertumpuk
    for (const [shape, weight] of Object.entries(shapes)) {
      expect(shape in (model.face?.shapes ?? {}), `${id}: bentuk "${shape}" pada ekspresi "${name}" tidak ada di ${path}`);
      const [part] = shape.split("_");
      total[part] = (total[part] ?? 0) + weight;
    }
    for (const [part, sum] of Object.entries(total)) expect(sum <= 1, `${id}: jumlah bobot ${part} pada ekspresi "${name}" lebih dari 1`);
  }
  for (const [name, [prop, part]] of Object.entries(holds)) {
    joint(name, "holds");
    expect(cast[prop] && (await glb(cast[prop].model)).json.nodes.some((node) => node.name === part), `${id}: "${part}" tidak ada di ${prop}`);
  }
  for (const { joint: name } of glows) joint(name, "glows");
  joint(shadow?.joint, "shadow");
}

const heroes = Object.values(cast).filter(({ side }) => side === "hero").length;
const enemies = Object.values(cast).filter(({ side }) => side === "enemy").length;
for (const name of await readdir(join(GAME, "data/arenas"))) {
  const arena = await json(`data/arenas/${name}`);
  const kit = new Set((await glb(arena.kit)).json.nodes.map((node) => node.name));
  for (const { piece } of arena.pieces) expect(kit.has(piece), `${name}: potongan "${piece}" tidak ada di ${arena.kit}`);
  expect(arena.slots.hero.length >= heroes && arena.slots.enemy.length >= enemies, `${name}: slot kurang untuk ${heroes} hero dan ${enemies} monster`);
}

const rules = await json("data/rules.json");
for (const [id, { clips, signs, weak, resist }] of Object.entries(rules.foes)) {
  for (const clip of [...Object.values(clips), ...Object.values(signs).map((sign) => sign.clip)]) expect(clip in (cast[id]?.clips ?? {}), `rules: ${id} butuh klip "${clip}"`);
  for (const element of [weak, resist]) expect(!element || element in rules.elements, `rules: elemen "${element}" pada ${id} tidak dikenal`);
}

for (const name of await readdir(join(GAME, "data/stages"))) {
  const data = await json(`data/stages/${name}`), { map, marks } = data, letters = new Set(map.join(""));
  expect(new Set(map.map((row) => row.length)).size === 1, `${name}: panjang baris peta tidak sama`);
  for (const letter of letters) expect("#.-|=zX:,".includes(letter) || letter in marks, `${name}: huruf "${letter}" di peta belum dijelaskan di marks`);
  for (const [letter, { foe, item }] of Object.entries(marks)) {
    expect(letters.has(letter), `${name}: penanda "${letter}" tidak dipakai di peta`);
    expect(!foe || foe in rules.foes, `${name}: monster "${foe}" tidak ada di rules.json`);
    expect(!item || item in rules.items, `${name}: barang "${item}" tidak ada di rules.json`);
  }
  try {
    const stage = new Stage(data, new Kit(await glb(data.kit))), { ground, start, gate } = stage;
    const reach = ([x, , z]) => ground.distance(ground.flowTo(start.at[0], start.at[2]), x, z) < Infinity;
    const places = [...stage.foes.map(({ id, at }) => [id, at]), ...stage.pickups.map(({ item, at }) => [item, at]), ["depan gerbang", gate.front], ...(stage.rest ? [["warung", stage.rest.at]] : [])];
    for (const [what, at] of places) expect(reach(at), `${name}: ${what} tidak bisa dicapai dari titik mulai`);
    expect(!reach(gate.exit), `${name}: jalan keluar sudah terbuka sebelum monster kalah`);
    stage.unlock();
    expect(reach(gate.exit), `${name}: jalan keluar tetap tertutup setelah gerbang dibuka`);
  } catch (error) {
    problems.push(`${name}: ${error.message}`);
  }
}

const sounds = await json("audio/sounds.json");
for (const name of await readdir(join(GAME, "src"), { recursive: true })) {
  if (!name.endsWith(".js")) continue;
  const code = await readFile(join(GAME, "src", name), "utf8");
  for (const [, kind, first] of code.matchAll(/sound\.(play|music)\(([^,)]*)/g)) { // semua teks di argumen pertama, kecuali yang cuma dibandingkan
    for (const [, id] of first.matchAll(/(?<!=== )"(\w+)"/g)) expect(id in sounds[kind === "play" ? "effects" : "music"], `${name}: bunyi "${id}" tidak ada di audio/sounds.json`);
  }
}

console.log(problems.length ? problems.join("\n") : "Semua data cocok dengan modelnya.");
process.exitCode = problems.length ? 1 : 0;
