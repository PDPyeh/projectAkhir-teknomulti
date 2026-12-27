// Uji ekspresi wajah dengan model dan data Hossei yang asli. Jalankan: npm test
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Actor } from "../game/src/engine/actor.js";
import { parseGlb } from "../game/src/engine/glb.js";
import { Model } from "../game/src/engine/model.js";

const cast = JSON.parse(await readFile(new URL("../game/data/cast.json", import.meta.url), "utf8")).hossei;
const { buffer, byteOffset, length } = await readFile(new URL(`../game/${cast.model}`, import.meta.url));
const model = new Model(parseGlb(buffer.slice(byteOffset, byteOffset + length)));

function hossei() {
  const actor = new Actor("hossei", cast, model);
  actor.watch = () => actor.toWorld([0, 1.4, 5]); // menatap lurus, jadi tidak ada lirikan acak
  return actor;
}
function run(actor, seconds, each) {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    actor.visage.nextBlink = Infinity;
    actor.update(1 / 60);
    each?.();
  }
}
/** Pergeseran terjauh dari wajah diam, dalam meter. */
const shift = ({ visage: { mesh, rest } }) => mesh.position.reduce((far, value, i) => Math.max(far, Math.abs(value - rest[i])), 0);

test("tiap ekspresi mengubah wajah, dan sesudahnya kembali persis ke wajah tenang", () => {
  const actor = hossei();
  for (const name of Object.keys(cast.faces).filter((name) => name !== "calm")) {
    actor.mood = name;
    run(actor, 1);
    assert.ok(shift(actor) > 0.001, `${name} tidak terlihat`);
    assert.ok(shift(actor) < 0.05, `${name} menggeser wajah terlalu jauh`);
    actor.mood = "calm";
    run(actor, 3);
    Object.assign(actor.visage, { look: [0, 0] });
    actor.visage.update(0, [0, 0]);
    assert.ok(shift(actor) < 1e-4, `${name} meninggalkan bekas`);
  }
});

test("reaksi sesaat menang atas wajah klip, lalu habis", () => {
  const actor = hossei();
  actor.play("Guard");
  assert.equal(actor.expression, "brace");
  actor.feel("shock", 0.5);
  run(actor, 0.4);
  assert.equal(actor.expression, "shock");
  run(actor, 0.2);
  assert.equal(actor.expression, "brace");
});

test("reaksi yang menyusul tidak menghapus reaksi sekarang", () => {
  const actor = hossei();
  actor.feel("shock", 5);
  actor.feel("smirk", 0.5, 0.3);
  run(actor, 0.2);
  assert.equal(actor.expression, "shock");
  run(actor, 0.2);
  assert.equal(actor.expression, "smirk");
  run(actor, 0.6);
  assert.equal(actor.expression, "calm");
});

test("klip yang punya wajah menghapus reaksi, mengikuti waktunya, lalu kembali ke suasana hati", () => {
  const actor = hossei(), seen = [];
  actor.mood = "weary";
  actor.feel("smirk", 9);
  actor.play("Hit", 0.05);
  run(actor, 2, () => { if (seen.at(-1) !== actor.expression) seen.push(actor.expression); });
  assert.deepEqual(seen, ["hurt", "brace", "weary"]);
});

test("wajah langsung jadi saat pukulan kena, tanpa peralihan", () => {
  const actor = hossei();
  actor.play("Hit", 0.05);
  assert.equal(actor.visage.weights.eyes_squeeze, 1);
});

test("mata yang membelalak tidak berkedip, yang lain berkedip", () => {
  const actor = hossei(), shut = (mood) => {
    let most = 0;
    actor.mood = mood;
    for (let i = 0; i < 900; i++) {
      actor.update(1 / 60);
      if (i > 60) most = Math.max(most, actor.visage.drawn.eyes_shut);
    }
    return most;
  };
  assert.ok(shut("shock") < 0.01);
  assert.ok(shut("calm") > 0.9);
});

test("mata duluan melihat ke samping, lalu kepalanya menyusul", () => {
  const actor = hossei(), aside = () => Math.atan2(actor.skin[actor.model.joints.indexOf("Head") * 16 + 8], actor.skin[actor.model.joints.indexOf("Head") * 16 + 10]) * 180 / Math.PI;
  run(actor, 1);
  const before = aside();
  actor.watch = () => actor.toWorld([3, 1.4, 5]);
  run(actor, 0.12);
  const { look_left: eyes } = actor.visage.drawn;
  assert.ok(eyes > 0.5 && !actor.visage.drawn.look_right, `mata baru melirik ${eyes}`);
  assert.ok(aside() - before < 12, "kepala tidak boleh menyentak");
  run(actor, 1);
  assert.ok(aside() - before > 15, `kepala baru menoleh ${aside() - before} derajat`);
  assert.ok(actor.visage.drawn.look_left < eyes);
});

test("ekspresi yang tidak dikenal langsung ketahuan", () => {
  assert.throws(() => hossei().visage.show("bingung"), /tidak ada/);
});
