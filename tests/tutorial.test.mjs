// Uji tutorial di awal permainan. Jalankan: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { Tutorial } from "../game/src/game/tutorial.js";

/** Tutorial yang sudah mulai; `shown` mencatat semua yang tampil di layar. */
function begin() {
  const shown = [];
  const tutorial = new Tutorial((step, done) => shown.push(step ? `${step.id}${done ? " berhasil" : ""}` : "tutup"));
  const run = (seconds) => { for (let i = 0; i < seconds * 60; i++) tutorial.update(1 / 60); };
  tutorial.start();
  run(1);
  return { tutorial, shown, run };
}

test("belum tampil sebelum dimulai", () => {
  const shown = [], tutorial = new Tutorial((step) => shown.push(step));
  for (let i = 0; i < 600; i++) tutorial.update(1 / 60);
  assert.deepEqual(shown, []);
});

test("petunjuk berganti satu per satu begitu dikerjakan, lalu menutup sendiri", () => {
  const { tutorial, shown, run } = begin();
  assert.deepEqual(shown, ["jalan"]);
  tutorial.did("jalan", 1);
  run(1);
  assert.deepEqual(shown, ["jalan"], "satu meter belum cukup");
  tutorial.did("jalan", 20);
  run(1.5);
  assert.deepEqual(shown, ["jalan", "jalan berhasil", "kamera"]);
  tutorial.did("kamera", 3);
  run(1.5);
  tutorial.did("tebas");
  run(1.5);
  assert.deepEqual(shown.slice(3), ["kamera berhasil", "tebas", "tebas berhasil", "tujuan"]);
  run(20);
  assert.deepEqual(shown.slice(7), ["tutup"]);
});

test("yang sudah dilakukan pemain lebih dulu tidak diajarkan lagi", () => {
  const { tutorial, shown, run } = begin();
  tutorial.did("tebas");
  tutorial.did("kamera", 3);
  tutorial.did("jalan", 20);
  run(1.5);
  assert.deepEqual(shown, ["jalan", "jalan berhasil", "tujuan"]);
});

test("petunjuk yang dibiarkan akhirnya lewat sendiri", () => {
  const { shown, run } = begin();
  run(120);
  assert.deepEqual(shown, ["jalan", "kamera", "tebas", "tujuan", "tutup"]);
});

test("Lewati menutup semuanya, termasuk petunjuk yang muncul di tempatnya", () => {
  const { tutorial, shown, run } = begin();
  assert.equal(tutorial.dismiss(), true);
  tutorial.did("jalan", 20);
  run(30);
  assert.deepEqual(shown, ["jalan", "tutup"]);
  assert.equal(tutorial.once("tarung"), false);
});

test("menutup petunjuk terakhir bukan melewati, jadi pertarungan pertama tetap diajarkan sekali", () => {
  const { tutorial, run } = begin();
  for (const id of ["jalan", "kamera", "tebas"]) tutorial.did(id, 20);
  run(1.5);
  assert.equal(tutorial.dismiss(), false);
  assert.equal(tutorial.once("tarung"), true);
  assert.equal(tutorial.once("tarung"), false);
  assert.equal(tutorial.once("barang"), true);
});

test("ketukan kedua selagi papannya pergi tidak membatalkan Lewati", () => {
  const { tutorial, shown } = begin();
  assert.equal(tutorial.dismiss(), true);
  assert.equal(tutorial.dismiss(), false);
  assert.deepEqual(shown, ["jalan", "tutup"]);
  assert.equal(tutorial.once("tarung"), false);
});
