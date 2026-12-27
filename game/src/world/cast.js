// Memuat para pemain dari data/cast.json: model, klip, dan senjata yang mereka pegang.
import { Actor } from "../engine/actor.js";
import { loadGlb, mergeMeshes } from "../engine/glb.js";
import { Model, boundsOf } from "../engine/model.js";

export async function loadJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} tidak bisa dibuka (${response.status}).`);
  return response.json();
}

/** Benda tanpa tulang, misalnya senjata: satu mesh per node supaya bisa dipasang terpisah. */
function createProp(cast, glb) {
  const parts = Object.fromEntries(glb.json.nodes.map((node) => [node.name, mergeMeshes(glb, [node])]));
  return { cast, parts, box: boundsOf(Object.values(parts).flatMap(({ position }) => position)) };
}

/**
 * Hasil: `props` per id, dan `create(id)` untuk membuat pemain; modelnya dipakai bersama.
 * step(bagian yang sudah siap, 0-1) ditunggu tiap satu model selesai.
 */
export async function loadCast(step = () => {}) {
  const list = await loadJson("data/cast.json"), entries = Object.entries(list);
  const models = {}, props = {};
  let ready = 0;
  const made = await Promise.all(entries.map(async ([, cast]) => {
    const file = await loadGlb(cast.model), thing = cast.side === "prop" ? createProp(cast, file) : new Model(file);
    await step(++ready / entries.length);
    return thing;
  }));
  entries.forEach(([id, { side }], i) => { (side === "prop" ? props : models)[id] = made[i]; });
  const create = (id) => {
    const actor = new Actor(id, list[id], models[id]);
    actor.holds = Object.fromEntries(Object.entries(list[id].holds ?? {}).map(([joint, [prop, part]]) => [joint, props[prop].parts[part]]));
    return actor;
  };
  return { list, models, props, create };
}
