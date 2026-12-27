// Uji aturan main. Jalankan: npm test
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { seeded } from "../game/src/engine/math.js";
import { Duel, gainExp, healWith, newHero, restore, statsOf, whyNot } from "../game/src/game/rules.js";

const rules = JSON.parse(await readFile(new URL("../game/data/rules.json", import.meta.url), "utf8"));
const middle = () => 0.5; // tanpa kritis, kerusakan tepat di tengah
const duel = (foe, options = {}, hero = newHero(rules)) => new Duel(rules, hero, foe, { random: middle, ...options });

test("kelemahan menjatuhkan lawan, memberi giliran lagi, dan tercatat", () => {
  const fight = duel("kedip");
  const log = fight.act("jurus:api");
  assert.deepEqual(log.hit, { damage: 40, grade: "weak", crit: false, red: false, down: true });
  assert.equal(log.again, true);
  assert.equal(fight.turn, "hero");
  assert.equal(fight.hero.bara, 34);
  assert.equal(fight.hero.known.kedip.api, "weak");
});

test("lawan yang sudah tumbang tidak memberi giliran ketiga", () => {
  const fight = duel("simpang");
  fight.act("jurus:hujan");
  assert.equal(fight.act("jurus:hujan").again, false);
  assert.equal(fight.turn, "foe");
});

test("Nyala Penuh hanya saat lawan tumbang", () => {
  const fight = duel("tiang");
  assert.throws(() => fight.act("penuh"), /tumbang/);
  fight.act("jurus:setrum");
  assert.equal(fight.act("penuh").hit.damage, 40);
});

test("serangan kuat: ditahan aman, tidak ditahan jatuh dan dipukul lagi, dijatuhkan duluan batal", () => {
  const ready = (hero) => {
    const fight = duel("tiang", {}, hero);
    fight.act("bertahan");
    fight.foeAct();
    assert.equal(fight.sign.clip, "Ready");
    return fight;
  };
  const guarded = ready();
  guarded.act("bertahan");
  assert.deepEqual(guarded.foeAct().hits, [{ move: "kuat", damage: 21, guarded: true, down: false }]);
  const open = ready();
  open.act("tebas");
  assert.deepEqual(open.foeAct().hits.map(({ move, damage, down }) => [move, damage, down]), [["kuat", 42, true], ["biasa", 22, false]]);
  const stopped = ready();
  stopped.act("jurus:setrum");
  stopped.act("penuh");
  const log = stopped.foeAct();
  assert.equal(log.rose, true);
  assert.deepEqual(log.hits.map(({ move }) => move), ["biasa"]);
});

test("Simpang: hijau, kuning, merah; menyerang saat merah kena tilang, petasan tetap menjatuhkan", () => {
  const fight = duel("simpang");
  const lights = [];
  for (let i = 0; i < 4; i++) {
    lights.push(fight.sign.clip);
    fight.act("bertahan");
    const { move, hits } = fight.foeAct();
    if (i === 2) assert.deepEqual([move, hits.length], ["diam", 0]);
  }
  assert.deepEqual(lights, ["Green", "Yellow", "Red", "Green"]);
  fight.act("bertahan");
  fight.foeAct(); // sekarang merah
  const { hit, counter, again } = fight.act("jurus:hujan");
  assert.deepEqual([hit.red, hit.down, again, counter.move], [true, false, false, "tilang"]);
  const other = duel("simpang");
  other.step = 2;
  other.hero.items.petasan = 1;
  assert.equal(other.act("barang:petasan").again, true);
});

test("sergapan: hero memukul duluan, monster dari belakang dapat giliran pertama", () => {
  const ambush = duel("kedip", { opening: "ambush" });
  assert.deepEqual([ambush.ambush, ambush.foeHp, ambush.turn], [22, 108, "hero"]);
  assert.equal(duel("kedip", { opening: "ambushed" }).turn, "foe");
});

test("pertarungan selesai saat salah satu habis, dan tidak bisa dilanjutkan", () => {
  const fight = duel("kedip");
  fight.foeHp = 5;
  fight.act("tebas");
  assert.equal(fight.result, "win");
  assert.throws(() => fight.act("tebas"));
  const lost = duel("tiang", { opening: "ambushed" }, { ...newHero(rules), hp: 3 });
  lost.foeAct();
  assert.deepEqual([lost.result, lost.hero.hp], ["lose", 0]);
});

test("naik level, barang, dan penyembuhan tidak melewati batas", () => {
  const hero = newHero(rules);
  hero.hp = 50;
  assert.equal(gainExp(rules, hero, 320), 2);
  assert.deepEqual([hero.level, hero.exp, hero.hp, statsOf(rules, 3).hp], [3, 20, 86, 156]);
  assert.deepEqual(healWith(rules, hero, "barang:kopi"), { hp: 60, bara: 0 });
  assert.equal(whyNot(rules, hero, "barang:kopi"), "Habis");
  assert.equal(whyNot(rules, hero, "jurus:api"), "Hanya saat bertarung");
  assert.equal(whyNot(rules, hero, "jurus:hangat"), null);
  restore(rules, hero, { hp: 999, bara: 999 });
  assert.equal(whyNot(rules, hero, "jurus:hangat"), "HP masih penuh");
  hero.bara = 7;
  assert.equal(whyNot(rules, hero, "jurus:hangat"), "Bara tidak cukup");
});

// ---------------------------------------------------------------- keseimbangan: ribuan pertarungan oleh tiga macam pemain

/** Pemain yang mencoba-coba elemen, membaca isyarat, dan menyembuhkan diri. */
function curious({ rules, hero, foeId, foe, down, sign, extra }) {
  const can = (command) => !whyNot(rules, hero, command, { down });
  if (extra) return "penuh";
  const known = hero.known[foeId] ?? {}, full = statsOf(rules, hero.level);
  if (hero.hp < full.hp * 0.4) for (const command of ["barang:kopi", "jurus:hangat"]) if (can(command)) return command;
  if (hero.bara < 6 && can("barang:baterai")) return "barang:baterai";
  if (sign === foe.signs.diam && sign) return "bertahan";
  const weak = Object.keys(known).find((element) => known[element] === "weak");
  if (weak && can(`jurus:${weak}`)) return `jurus:${weak}`;
  if (sign === foe.signs.kuat && sign) return "bertahan";
  const untried = ["setrum", "hujan", "api"].find((element) => !known[element] && can(`jurus:${element}`));
  return !weak && untried ? `jurus:${untried}` : "tebas";
}
/** Pemain yang hanya menebas dan minum kopi. */
function blunt({ rules, hero, extra }) {
  if (extra) return "penuh";
  return hero.hp < 45 && !whyNot(rules, hero, "barang:kopi", {}) ? "barang:kopi" : "tebas";
}

function run(player, foes, random, items = {}) {
  const hero = newHero(rules), turns = [];
  for (const [id, amount] of Object.entries(items)) hero.items[id] = (hero.items[id] ?? 0) + amount;
  for (const foe of foes) {
    if (foe === "warung") {
      restore(rules, hero, { hp: 999, bara: 999 });
      continue;
    }
    const fight = new Duel(rules, hero, foe, { random });
    let count = 0;
    while (!fight.result) {
      if (fight.turn === "foe") {
        fight.foeAct();
      } else {
        if (!fight.extra) count++;
        fight.act(player(fight));
      }
    }
    turns.push(count);
    if (fight.result === "lose") return { won: false, turns };
    gainExp(rules, hero, rules.foes[foe].exp);
  }
  return { won: true, turns, hp: hero.hp / statsOf(rules, hero.level).hp };
}

function rate(player, foes, items) {
  const random = seeded(3), runs = Array.from({ length: 3000 }, () => run(player, foes, random, items));
  const wins = runs.filter(({ won }) => won);
  const turns = foes.filter((foe) => foe !== "warung").map((_, i) => wins.reduce((sum, { turns }) => sum + turns[i], 0) / wins.length);
  return { wins: wins.length / runs.length, turns, hp: wins.reduce((sum, { hp }) => sum + hp, 0) / wins.length };
}

const found = { kopi: 2, baterai: 2, petasan: 1 };
test("seimbang: yang membaca isyarat hampir selalu menang, yang asal tebas tidak", (t) => {
  const show = (name, { wins, turns, hp }) => t.diagnostic(`${name}: menang ${(wins * 100).toFixed(1)}%, giliran ${turns.map((n) => n.toFixed(1)).join(" / ")}, sisa HP ${(hp * 100).toFixed(0)}%`);
  const story = ["kedip", "tiang", "warung", "simpang"];
  const good = rate(curious, story, found), swapped = rate(curious, ["tiang", "kedip", "warung", "simpang"], found);
  const hasty = rate(curious, ["kedip", "tiang", "simpang"], found), rushed = rate(curious, ["simpang"], {});
  const dull = rate(blunt, story, found), first = rate(blunt, ["kedip"], {});
  for (const [name, result] of Object.entries({ good, swapped, hasty, rushed, dull, first })) show(name, result);
  assert.ok(good.wins > 0.96, "alur wajar harus hampir selalu bisa dimenangkan");
  assert.ok(swapped.wins > 0.93, "Tiang duluan juga harus bisa");
  assert.ok(dull.wins < 0.5, "asal tebas tidak boleh cukup untuk tamat");
  assert.ok(rushed.wins < 0.3, "bos di level 1 harus terlalu kuat");
  assert.ok(first.wins > 0.9, "monster pertama harus ramah");
  assert.ok(good.turns[2] >= 5 && good.turns[2] <= 11, "bos harus terasa panjang tapi tidak bertele-tele");
});
