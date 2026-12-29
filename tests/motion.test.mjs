// Uji gerak Hossei dengan model dan data yang asli: perpindahan klip, langkah kaki, condong, dan ayunan kain. Jalankan: npm test
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Actor } from "../game/src/engine/actor.js";
import { parseGlb } from "../game/src/engine/glb.js";
import { Model } from "../game/src/engine/model.js";

const cast = JSON.parse(await readFile(new URL("../game/data/cast.json", import.meta.url), "utf8")).hossei;
const { buffer, byteOffset, length } = await readFile(new URL(`../game/${cast.model}`, import.meta.url));
const model = new Model(parseGlb(buffer.slice(byteOffset, byteOffset + length)));
const DT = 1 / 60;

const hossei = () => new Actor("hossei", cast, model);
const spot = (actor, joint) => actor.toWorld(actor.jointMatrix(joint).subarray(12, 15));
const apart = (a, b) => Math.hypot(...a.map((value, i) => value - b[i]));
const bones = model.joints.filter((name) => /^(Hips|Chest|Head|LowerArm|Hand|LowerLeg|Foot)/.test(name));

/** Jalankan sekian detik; hasilnya perubahan laju terbesar antar frame (meter per detik) dari sendi-sendi besarnya. */
function jolt(actor, seconds, each, dt = DT) {
  let worst = 0, last = null, speeds = null;
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    each?.(i * dt);
    actor.update(dt);
    const now = bones.map((name) => spot(actor, name)), moved = last && now.map((at, k) => at.map((value, axis) => (value - last[k][axis]) / dt));
    if (speeds) worst = Math.max(worst, ...moved.map((speed, k) => apart(speed, speeds[k])));
    [last, speeds] = [now, moved];
  }
  return worst;
}

test("berganti klip tidak menyentak: letak dan lajunya menyambung", () => {
  for (const [from, to] of [["Idle", "Slash"], ["Stand", "Run"], ["Run", "Stand"], ["Slash", "Hop"], ["Down", "Rise"], ["Guard", "Hit"]]) {
    const plain = hossei(), actor = hossei();
    plain.play(to, 0);
    const own = jolt(plain, 0.5); // sentakan yang memang ada di klip tujuannya
    actor.play(from, 0);
    actor.rest = from;
    jolt(actor, 0.4);
    const before = bones.map((name) => spot(actor, name));
    actor.play(to, 0.2);
    actor.update(DT);
    bones.forEach((name, k) => assert.ok(apart(before[k], spot(actor, name)) < 0.12, `${from} ke ${to}: ${name} melompat ${apart(before[k], spot(actor, name))} m`));
    const worst = jolt(actor, 0.5);
    assert.ok(worst < own + 1.5, `${from} ke ${to}: laju tersentak ${worst} m/s, klipnya sendiri ${own}`);
  }
});

test("klip yang selesai menyambung ke klip diamnya", () => {
  const actor = hossei();
  actor.rest = "Stand";
  actor.play("Rise", 0);
  jolt(actor, model.clips.Rise.duration - 0.1);
  assert.equal(actor.clip, "Rise");
  assert.ok(jolt(actor, 0.6) < 1);
  assert.equal(actor.clip, "Stand");
});

test("kaki yang menapak tidak meluncur, secepat apa pun badannya bergerak", () => {
  for (const [clip, speed] of [["Walk", 0.8], ["Walk", 1.7], ["Run", 3.2], ["Run", 4.5], ["Run", 6]]) {
    const actor = hossei(), slips = [];
    actor.play(clip, 0);
    jolt(actor, 0.6, () => { actor.at[2] += speed * DT; });
    const low = Math.min(...["Foot.L", "Foot.R"].map((foot) => spot(actor, foot)[1]));
    let last = {};
    jolt(actor, 2, () => {
      for (const foot of ["Foot.L", "Foot.R"]) {
        const now = spot(actor, foot);
        if (last[foot] && Math.abs(now[1] - 0.085) < 0.006 && Math.abs(last[foot][1] - 0.085) < 0.006) slips.push(Math.abs(now[2] - last[foot][2]) / DT);
        last[foot] = now;
      }
      actor.at[2] += speed * DT;
    });
    slips.sort((a, b) => a - b);
    assert.ok(low < 0.5 && slips.length > 4, `${clip} ${speed}: tidak ada kaki yang menapak`);
    assert.ok(slips[slips.length >> 1] < speed * 0.12, `${clip} ${speed} m/s: telapak meluncur ${slips[slips.length >> 1]} m/s`);
  }
});

test("napas saat tumbang, pingsan, dan menang terus berulang tanpa sentakan", () => {
  for (const clip of ["Down", "Faint", "Win"]) {
    const actor = hossei();
    actor.play(clip, 0);
    jolt(actor, cast.clips[clip].loopFrom + 0.1);
    const at = spot(actor, "Head");
    let far = 0;
    const worst = jolt(actor, 2 * model.clips[clip].duration, () => { far = Math.max(far, apart(at, spot(actor, "Head"))); });
    assert.equal(actor.clip, clip);
    assert.ok(far > 0.006, `${clip} membeku`);
    assert.ok(worst < 0.15, `${clip} tersentak ${worst} m/s`);
  }
});

test("badan condong ke depan saat berangkat, ke belakang saat berhenti, dan tegak lagi sesudahnya", () => {
  const actor = hossei(), forward = () => actor.lean[0][0] * 180 / Math.PI;
  actor.play("Run", 0);
  jolt(actor, 0.3);
  let most = 0, least = 0;
  jolt(actor, 0.4, () => { actor.at[2] += 4.5 * DT; most = Math.max(most, forward()); });
  assert.ok(most > 4 && most < 15, `condong ${most} derajat saat berangkat`);
  jolt(actor, 1, () => { actor.at[2] += 4.5 * DT; });
  assert.ok(Math.abs(forward()) < 1, "lari lurus tidak menambah condong");
  jolt(actor, 0.4, () => { least = Math.min(least, forward()); });
  assert.ok(least < -4, `condong ${least} derajat saat berhenti`);
  jolt(actor, 1.5);
  assert.ok(Math.abs(forward()) < 0.3);
});

test("pindah seketika tidak menggoyang badan maupun kain", () => {
  const actor = hossei();
  jolt(actor, 1);
  actor.put([50, 0, -30], 2);
  actor.update(DT);
  assert.deepEqual(actor.at, [50, 0, -30]);
  assert.equal(actor.facing, 2);
  assert.ok(Math.abs(actor.lean[0][0]) + Math.abs(actor.lean[1][0]) < 1e-6);
  assert.ok(swayed(actor) < 0.5, "kain harus diam di pose klipnya");
});

/** Simpangan terjauh sebuah ruas dari pose klipnya, dalam derajat. */
function swayed(actor, wanted = /./) {
  let most = 0;
  actor.sway.strands.forEach((strand, joint) => {
    if (!strand || !wanted.test(model.joints[joint])) return;
    const { base, goal, tip } = strand, [a, b] = [goal, tip].map((end) => end.map((value, i) => value - base[i]));
    most = Math.max(most, Math.acos(Math.min(a.reduce((sum, value, i) => sum + value * b[i], 0) / (Math.hypot(...a) * Math.hypot(...b)), 1)) * 180 / Math.PI);
  });
  return most;
}

test("kain berkibar ke belakang saat lari, tetap di batasnya, lalu tenang lagi", () => {
  const actor = hossei();
  actor.play("Run", 0);
  jolt(actor, 1.5, () => { actor.at[2] += 4.5 * DT; });
  assert.ok(swayed(actor, /^PonchoBack|^HairBack/) > 12, "kain belakang harus terangkat angin");
  actor.play("Stand", 0.3);
  jolt(actor, 0.12);
  jolt(actor, 4);
  assert.ok(swayed(actor) < 9, `masih berayun ${swayed(actor)} derajat`);
  actor.sway.strands.forEach((strand, joint) => {
    if (strand) assert.ok(Math.abs(apart(strand.base, strand.tip) - strand.length) < 1e-3, `${model.joints[joint]} melar`);
  });
});

test("ayunan kain tidak meledak di layar yang tersendat", () => {
  for (const dt of [1 / 120, 1 / 24, 0.1]) {
    const actor = hossei();
    let at = 0;
    for (const clip of ["Run", "Slash", "Hit", "Down", "Rise", "Hop"]) {
      actor.play(clip, 0.1);
      for (let i = 0; i < 0.8 / dt; i++) {
        actor.at = [Math.sin(at += dt * 3) * 3, 0, at];
        actor.turn = at * 2;
        actor.update(dt);
        assert.ok(actor.world.every(Number.isFinite), `${clip} pada ${dt} detik per frame`);
      }
    }
    actor.sway.strands.forEach((strand) => { if (strand) assert.ok(apart(strand.base, strand.tip) < strand.length * 1.01); });
  }
});

test("tiap kaki menapak berbunyi sekali per putaran klip, juga saat klipnya berulang", () => {
  for (const clip of ["Walk", "Run"]) {
    const actor = hossei();
    let treads = 0;
    actor.tread = () => { treads++; };
    actor.play(clip, 0);
    for (let i = 0; i < Math.round(model.clips[clip].duration * 10 / DT); i++) actor.update(DT);
    assert.equal(treads, 20, clip);
  }
});
