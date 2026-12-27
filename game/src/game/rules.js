// Aturan main tanpa gambar: angka hero, giliran, kelemahan, dan hasil tiap aksi. Semua angkanya ada di data/rules.json.
import { clamp } from "../engine/math.js";

/** Angka hero di sebuah level. */
export function statsOf({ hero }, level) {
  return Object.fromEntries(["hp", "bara", "power"].map((key) => [key, hero[key] + hero.grow[key] * (level - 1)]));
}

export const expToNext = (level) => level * 100;

/** HP yang sudah gawat: batangnya memerah dan Hossei terlihat kepayahan. */
export const isLow = (now, full) => now / full < 0.3;
export const isGasping = (rules, hero) => isLow(hero.hp, statsOf(rules, hero.level).hp);

export function newHero(rules) {
  const { hp, bara } = statsOf(rules, 1);
  return { level: 1, exp: 0, hp, bara, items: { ...rules.hero.items }, known: {} };
}

/** Tambah pengalaman; hasilnya berapa kali naik level. HP dan Bara ikut terisi sebanyak kenaikannya. */
export function gainExp(rules, hero, amount) {
  const before = hero.level;
  hero.exp += amount;
  while (hero.exp >= expToNext(hero.level)) {
    hero.exp -= expToNext(hero.level);
    const old = statsOf(rules, hero.level), now = statsOf(rules, ++hero.level);
    hero.hp += now.hp - old.hp;
    hero.bara += now.bara - old.bara;
  }
  return hero.level - before;
}

/** Pulihkan hero sampai batasnya; hasilnya yang benar-benar bertambah. */
export function restore(rules, hero, { hp = 0, bara = 0 }) {
  const full = statsOf(rules, hero.level), before = { hp: hero.hp, bara: hero.bara };
  hero.hp = Math.min(hero.hp + hp, full.hp);
  hero.bara = Math.min(hero.bara + bara, full.bara);
  return { hp: hero.hp - before.hp, bara: hero.bara - before.bara };
}

/** Alasan sebuah perintah tidak bisa dipakai, atau null kalau bisa. `duel` kosong berarti di luar pertarungan. */
export function whyNot(rules, hero, command, duel) {
  const [kind, id] = command.split(":"), full = statsOf(rules, hero.level);
  if (kind === "jurus") {
    const { cost, heal } = rules.skills[id];
    if (hero.bara < cost) return "Bara tidak cukup";
    if (!heal && !duel) return "Hanya saat bertarung";
    if (heal && hero.hp >= full.hp) return "HP masih penuh";
  }
  if (kind === "barang") {
    const { hp, bara, damage } = rules.items[id];
    if (!hero.items[id]) return "Habis";
    if (damage && !duel) return "Hanya saat bertarung";
    if (hp && hero.hp >= full.hp) return "HP masih penuh";
    if (bara && hero.bara >= full.bara) return "Bara masih penuh";
  }
  if (kind === "penuh" && !duel?.down) return "Lawan harus tumbang dulu";
  return null;
}

/** Pakai jurus penyembuh atau barang; dipakai di menu maupun di pertarungan. */
export function healWith(rules, hero, command) {
  const [kind, id] = command.split(":");
  if (kind === "jurus") {
    hero.bara -= rules.skills[id].cost;
    return restore(rules, hero, { hp: Math.round(statsOf(rules, hero.level).hp * rules.skills[id].heal) });
  }
  hero.items[id]--;
  return restore(rules, hero, rules.items[id]);
}

/**
 * Satu lawan satu. `hero` diubah langsung; tiap giliran menghasilkan satu catatan kejadian yang lalu diperagakan battle.js.
 * opening: "plain", "ambush" (hero menebas duluan di jalan), atau "ambushed" (monster menyergap dari belakang).
 */
export class Duel {
  constructor(rules, hero, foeId, { opening = "plain", random = Math.random } = {}) {
    Object.assign(this, { rules, hero, foeId, foe: rules.foes[foeId], random, opening });
    this.foeHp = this.foe.hp;
    this.step = 0;       // langkah pola serangan monster
    this.down = false;   // monster sedang tumbang
    this.extra = false;  // hero sedang memakai giliran tambahan
    this.guard = false;
    this.result = null;  // "win", "lose", atau "flee"
    this.turn = opening === "ambushed" ? "foe" : "hero";
    this.ambush = opening === "ambush" ? this.#hurtFoe(statsOf(rules, hero.level).power) : 0;
  }

  /** Rencana monster di gilirannya nanti: "biasa", "kuat", atau "diam". */
  get plan() {
    const plan = this.foe.pattern[this.step];
    return this.down && plan === "kuat" ? "biasa" : plan; // yang tumbang batal menyerang kuat
  }

  /** Isyarat yang sedang ditunjukkan monster. */
  get sign() {
    return this.down ? null : this.foe.signs[this.plan] ?? null;
  }

  /** Aksi hero: "tebas", "jurus:api", "barang:kopi", "bertahan", "kabur", atau "penuh". */
  act(command) {
    const { rules, hero, foe } = this, [kind, id] = command.split(":");
    const why = this.turn !== "hero" || this.result ? "Bukan giliranmu" : whyNot(rules, hero, command, this);
    if (why) throw new Error(why);
    const log = { by: "hero", kind, id, hit: null, heal: null, counter: null, again: false };
    const skill = kind === "jurus" ? rules.skills[id] : null, item = kind === "barang" ? rules.items[id] : null;

    if (kind === "tebas") log.hit = this.#strike("tebas", 1, this.random() < rules.hero.crit);
    if (kind === "penuh") log.hit = this.#strike(null, rules.damage.finisher);
    if (skill?.element) {
      hero.bara -= skill.cost;
      log.hit = this.#strike(skill.element, skill.power);
    }
    if (item?.damage) {
      hero.items[id]--;
      log.hit = { damage: this.#hurtFoe(item.damage), grade: "plain", crit: false, red: false, down: !this.down };
    }
    if (skill?.heal || (item && !item.damage)) log.heal = healWith(rules, hero, command);
    if (kind === "bertahan") {
      this.guard = true;
      log.heal = restore(rules, hero, { bara: rules.guardBara });
    }
    if (kind === "kabur" && this.random() < rules.flee[foe.boss ? "boss" : "normal"]) this.result = "flee";

    if (this.foeHp <= 0) {
      this.result = "win";
    } else if (log.hit?.red) {
      log.counter = this.#hurtHero("tilang");
    }
    log.again = !this.result && Boolean(log.hit?.down);
    this.down ||= Boolean(log.hit?.down);
    this.extra = log.again;
    if (!log.again) this.turn = "foe";
    return log;
  }

  /** Giliran monster. Serangan kuat yang tidak ditahan menjatuhkan hero, lalu monster memukul sekali lagi. */
  foeAct() {
    if (this.turn !== "foe" || this.result) throw new Error("Bukan giliran monster");
    const log = { by: "foe", move: this.plan, rose: this.down, hits: [] };
    if (log.move !== "diam") {
      log.hits.push(this.#hurtHero(log.move));
      if (log.hits[0].down && !this.result) log.hits.push(this.#hurtHero("biasa"));
    }
    this.down = this.guard = false;
    this.step = (this.step + 1) % this.foe.pattern.length;
    this.turn = "hero";
    return log;
  }

  #strike(element, power, crit = false) {
    const { rules: { damage }, hero, foe } = this;
    const grade = element && element === foe.weak ? "weak" : element && element === foe.resist ? "resist" : "plain";
    const red = this.plan === "diam" && !this.down;
    if (element) (hero.known[this.foeId] ??= {})[element] = grade;
    const amount = statsOf(this.rules, hero.level).power * power * (damage[grade] ?? 1) * (crit ? damage.crit : 1) * (red ? damage.red : 1);
    return { damage: this.#hurtFoe(this.#spread(amount)), grade, crit, red, down: !red && !this.down && (crit || grade === "weak") };
  }

  #hurtFoe(amount) {
    const damage = Math.round(amount);
    this.foeHp = Math.max(this.foeHp - damage, 0);
    return damage;
  }

  #hurtHero(move) {
    const { rules, hero, guard } = this;
    const damage = Math.round(this.#spread(this.foe.power * rules.moves[move]) * (guard ? rules.damage.guard : 1));
    hero.hp = Math.max(hero.hp - damage, 0);
    if (hero.hp === 0) this.result = "lose";
    return { move, damage, guarded: guard, down: move === "kuat" && !guard };
  }

  #spread(amount) {
    const { spread } = this.rules.damage;
    return amount * clamp(1 - spread + 2 * spread * this.random(), 0, 2);
  }
}
