// Memperagakan satu pertarungan: catatan dari Duel diterjemahkan jadi gerak, kamera, efek, dan tulisan.
import { glide, sweep, tall } from "../engine/camera.js";
import { flatDistance, heading, mix } from "../engine/math.js";
import { sound } from "../engine/sound.js";
import { flickerOn } from "./effects.js";
import { Duel, gainExp, isGasping } from "./rules.js";

const GAP = 4.4; // jarak Hossei dan monster saat siaga, dalam meter
/**
 * Tinggi dada, tinggi badan, jarak menyerang, cara mendekat. `blow` = pitch kamera saat pukulan kuatnya kena:
 * dari atas untuk yang mengayun setinggi dada, dari bawah untuk yang terbang, supaya wajah Hossei tidak tertutup.
 */
const BUILD = {
  hossei: { chest: 1.05, height: 1.75, reach: 1.35, walk: "Run" },
  kedip: { chest: 1.0, height: 1.7, reach: 1.25, walk: "Idle", rate: 2.4, blow: -7 },
  tiang: { chest: 1.3, height: 2.6, reach: 2.0, walk: "Walk", rate: 2.6, blow: 6 },
  simpang: { chest: 1.25, height: 2.2, reach: 1.9, walk: "Walk", rate: 3.2, blow: 6 },
};
const MOODS = { jurus: "smirk", barang: "search" }; // wajah Hossei saat pemain memilih isi sebuah daftar
const MAGIC = { api: "fire", setrum: "thunder", hujan: "rain" };
const deg = (angle) => angle * 180 / Math.PI;

export class Battle {
  /** foe: { id, at, actor } dari Stage; `world` memuat clock, director, effects, renderer, dan ui. `lesson` = jelaskan cara bertarung dulu. */
  constructor({ rules, state, stage, hero, foe, opening, world, lesson = false }) {
    Object.assign(this, { rules, state, stage, hero, foe: foe.actor, foeId: foe.id, den: foe.at, lesson, ...world });
    this.duel = new Duel(rules, state, foe.id, { opening });
    this.axis = Math.PI; // Hossei menghadap utara, monster membelakangi latar yang paling ramai
    this.drift = 0;
    this.page = "root";
  }

  update(dt) {
    this.drift += dt;
    this.hero.mood = isGasping(this.rules, this.state) ? "weary" : MOODS[this.page] ?? "ready";
    this.hero.update(dt);
    if (this.foe.visible) this.foe.update(dt);
  }

  setup() {
    const { hero, foe, den, axis, stage, director, ui } = this;
    const [fx, fz] = [Math.sin(axis), Math.cos(axis)];
    this.home = { hero: [den[0] - fx * GAP / 2, 0, den[2] - fz * GAP / 2], foe: [den[0] + fx * GAP / 2, 0, den[2] + fz * GAP / 2] };
    hero.place(this.home.hero, axis);
    foe.place(this.home.foe, axis + Math.PI);
    hero.visible = foe.visible = true;
    hero.ground = foe.ground = 0;
    hero.watch = this.#foeChest;
    stage.scene.actors = [hero, foe];
    ui.open({ rules: this.rules, state: this.state, foeId: this.foeId, foe: foe.cast });
    director.frame();
    director.cut(this.#closeUp(foe, { yaw: -38, pitch: -9, roll: 9, zoom: 0.62 }));
  }

  /** Hasil: "win", "lose", atau "flee". */
  async run() {
    await this.#intro();
    const { duel } = this;
    while (!duel.result) await (duel.turn === "hero" ? this.#heroTurn() : this.#foeTurn());
    if (duel.result === "win") await this.#win();
    if (duel.result === "lose") await this.#lose();
    this.director.block = null;
    this.ui.close();
    return duel.result;
  }

  // ---------------------------------------------------------------- bidikan

  /** Yang dilihat Hossei selama bertarung. */
  #foeChest = () => [this.foe.at[0], BUILD[this.foeId].chest, this.foe.at[2]];

  /** Titik di garis Hossei (0) ke monster (1). */
  #between(t, y) {
    return [mix(this.hero.at[0], this.foe.at[0], t), y, mix(this.hero.at[2], this.foe.at[2], t)];
  }

  /** Dari belakang bahu Hossei; posisi siaga saat memilih perintah. */
  #command = () => ({
    at: this.#between(tall() ? 0.40 : 0.34, tall() ? 1.15 : 1.0), size: tall() ? [2.9, 2.8] : [3.6, 2.45],
    yaw: deg(this.axis) + 180 + (tall() ? 17 : 24) + Math.sin(this.drift * 0.35) * 2.2, pitch: tall() ? 9 : 6, roll: -2.5, fov: 42,
  });

  /** Saat memilih jurus: dekat, dari depan, sedikit miring. */
  #skillView = () => ({
    at: [this.hero.at[0], 1.28, this.hero.at[2]], size: tall() ? [1.35, 1.7] : [2.0, 1.15],
    yaw: deg(this.axis) - 26 + Math.sin(this.drift * 0.4) * 3, pitch: -5, roll: 7, fov: 34,
  });

  /** Saat memilih barang: rendah dari samping. */
  #itemView = () => ({
    at: [this.hero.at[0], 1.2, this.hero.at[2]], size: tall() ? [1.35, 1.75] : [2.2, 1.3],
    yaw: deg(this.axis) - 54 + Math.sin(this.drift * 0.4) * 3, pitch: -9, roll: -8, fov: 36,
  });

  /** Mengikuti yang sedang menyerbu dari samping. */
  #chase(actor, side) {
    return () => ({ at: [actor.at[0], 1.05, actor.at[2]], size: tall() ? [2.6, 2.6] : [4.2, 2.2], yaw: deg(this.axis) + side, pitch: 4, roll: side > 0 ? 6 : -6, fov: 44 });
  }

  /**
   * Dekat ke satu pemain. yaw dihitung dari depan wajahnya: minus = dari kanannya, plus = dari kirinya.
   * Poni Hossei menutupi mata kirinya, jadi ekspresinya paling terbaca dari sisi minus.
   */
  #closeUp(actor, { yaw = 0, pitch = 0, roll = 0, zoom = 1, at = BUILD[actor.id].chest, fov = 38 }) {
    const { height } = BUILD[actor.id];
    return () => ({ at: [actor.at[0], at, actor.at[2]], size: [height * zoom * (tall() ? 0.85 : 1.5), height * zoom * 1.15], yaw: deg(actor.turn) + yaw, pitch, roll, fov });
  }

  /** Dari belakang monster ke arah Hossei. */
  #threat = () => ({
    at: this.#between(tall() ? 0.55 : 0.6, tall() ? 1.2 : 1.05), size: tall() ? [2.7, 3.2] : [4.0, 2.7],
    yaw: deg(this.axis) - (tall() ? 18 : 27), pitch: 5, roll: 3, fov: 44,
  });

  // ---------------------------------------------------------------- babak

  async #intro() {
    const { ui, clock, director, foe, hero, duel, foeId } = this;
    foe.play(this.rules.foes[foeId].signs.kuat.clip, 0);
    director.go(this.#closeUp(foe, { yaw: -16, pitch: -4, roll: 4, zoom: 0.95 }), 1.5, glide);
    await ui.band(foe.cast.name, "name", clock, 1.15, foe.cast.title);
    foe.play("Idle", 0.25);
    if (duel.opening !== "plain") {
      const mine = duel.opening === "ambush";
      if (mine) foe.play("Hit");
      else hero.feel("shock", 4); // terlihat saat monster maju duluan
      ui.band(mine ? "Sergap!" : "Disergap!", mine ? "again" : "danger", clock, 0.8);
      if (mine) this.#pop(foe, duel.ambush, "plain");
      sound.play(mine ? "hit" : "seen");
    }
    hero.play("Idle", 0);
    if (this.lesson) await this.#teach();
    director.frame(ui.insets);
    ui.ready(duel);
    await director.go(this.#command, 0.95, sweep, 1.5); // mundur lewat atas kepala Hossei
  }

  /** Monsternya menunggu di sebelah kartu sampai pemain selesai membaca. */
  async #teach() {
    const { ui, clock, director, foe, duel } = this, { height } = BUILD[foe.id];
    if (duel.opening !== "plain") await clock.wait(0.8); // pita sergapannya selesai dulu
    const read = ui.teach();
    director.frame(ui.beside);
    director.go(() => ({ at: [foe.at[0], height * 0.52, foe.at[2]], size: [height * 1.12, height * 1.15], yaw: deg(foe.turn) - 22 + Math.sin(this.drift * 0.4) * 5, pitch: 1, roll: 4, fov: 40 }), 0.7, glide);
    await read;
  }

  async #heroTurn() {
    const { ui, duel, director, hero } = this;
    if (hero.clip === "Down") hero.play("Rise", 0.15);
    if (!duel.down) this.#showSign();
    const views = { root: this.#command, jurus: this.#skillView, barang: this.#itemView };
    const command = await ui.command(duel, (name) => {
      this.page = name;
      director.frame(ui.insets);
      director.go(views[name], name === "root" ? 0.5 : 0.42, glide);
    });
    const log = duel.act(command);
    this.page = "root";
    ui.sign(null);
    ui.cinema(true);
    director.frame();
    const acts = { tebas: this.#slash, jurus: this.#cast, barang: this.#use, bertahan: this.#guard, kabur: this.#flee, penuh: this.#finisher };
    await acts[log.kind].call(this, log);
    if (log.counter) await this.#counter(log.counter);
    if (duel.result) return;
    if (log.again) await this.#again();
    if (log.kind !== "bertahan" && !log.again) await this.#regroup(hero, this.home.hero);
    ui.refresh(duel);
    ui.cinema(false);
    if (log.again) director.frame(ui.insets);
  }

  #showSign() {
    const { duel, foe, ui } = this, { sign } = duel;
    const clip = sign?.clip ?? "Idle";
    if (foe.clip !== clip) foe.play(clip, 0.3);
    if (sign) sound.play(sign.light === undefined || sign.light === 1 ? "warn" : "lamp");
    ui.sign(sign);
  }

  /** Berlari ke depan sasaran; `stop` = bagian akhir untuk melambat. */
  async #rush(actor, target, seconds, stop) {
    const { walk, rate = 1 } = BUILD[actor.id], { reach } = BUILD[actor.id === "hossei" ? this.foeId : actor.id];
    actor.play(walk, 0.1);
    actor.rate = rate;
    const t = Math.max(1 - reach / flatDistance(actor.at, target.at), 0);
    await actor.moveTo([mix(actor.at[0], target.at[0], t), mix(actor.at[2], target.at[2], t)], seconds, { stop });
  }

  /** Kembali ke tempatnya: Hossei melompat mundur tanpa berpaling dari lawan, monster berbalik dan berjalan. */
  async #regroup(actor, home) {
    const { walk, rate = 1 } = BUILD[actor.id], mine = actor === this.hero;
    if (flatDistance(actor.at, home) > 0.2) {
      if (mine && flatDistance(actor.at, this.foe.at) < flatDistance(home, this.foe.at)) {
        actor.face(this.foe);
        actor.play("Hop", 0.15);
        await this.clock.wait(0.13); // merunduk dulu; kakinya lepas dari tanah di detik ini
        await actor.moveTo([home[0], home[2]], 0.37, { start: 0.1, stop: 0.12, turn: false });
      } else {
        actor.play(walk, 0.12);
        actor.rate = rate;
        await actor.moveTo([home[0], home[2]], mine ? 0.45 : 0.32);
      }
    }
    actor.at = [...home];
    actor.face({ at: mine ? this.home.foe : this.home.hero });
    if (actor.clip !== "Idle" && actor.clip !== "Hop") actor.play("Idle", 0.3); // Hop mendarat sendiri ke Idle
  }

  // ---------------------------------------------------------------- aksi Hossei

  async #slash(log) {
    const { hero, foe, director, effects, clock } = this;
    hero.feel("fierce"); // sambil berlari; saat menebas klipnya punya wajah sendiri
    director.cut(this.#closeUp(hero, { yaw: -42, pitch: -3, roll: 8, zoom: 1.15, at: 1.12, fov: 46 }));
    this.#rush(hero, foe, 0.52, 0.45);
    await clock.wait(0.43); // pedangnya sudah diangkat selagi langkah terakhirnya masih meluncur
    const { impact } = hero.play("Slash", 0.14, 0.09);
    hero.rate = 1.15;
    sound.play("swing", { after: 0.19 });
    director.go(this.#closeUp(hero, { yaw: -36, pitch: -7, roll: 3, zoom: 0.92, at: 1.2, fov: 46 }), 0.3);
    await clock.wait(0.25);
    // Badannya berputar saat menebas dan kepalanya ikut terbawa; dari sisi ini wajahnya menoleh ke kamera
    director.cut(this.#closeUp(hero, { yaw: 40, pitch: -6, roll: -9, zoom: 1.04, at: 1.12, fov: 46 }));
    director.go(this.#closeUp(hero, { yaw: 33, pitch: -7, roll: -4, zoom: 0.9, at: 1.12, fov: 46 }), 0.45);
    await impact;
    effects.slash(hero);
    director.shake(0.25);
    clock.hold(0.05);
    await clock.wait(0.16);
    director.cut(this.#closeUp(foe, { yaw: 128, pitch: 3, roll: -9, zoom: 1.25, fov: 46 }));
    director.go(this.#closeUp(foe, { yaw: 112, pitch: 1, roll: -5, zoom: 1.12, fov: 46 }), 0.7);
    this.#hurtFoe(log.hit, "bara");
    await clock.wait(0.55);
  }

  async #cast(log) {
    const { hero, foe, director, effects, clock, renderer, rules } = this, { element } = rules.skills[log.id];
    if (!element) return this.#heal(log);
    director.cut(this.#closeUp(hero, { yaw: -42, pitch: -9, roll: 6, zoom: 1.2, at: 1.1, fov: 44 }));
    director.go(this.#closeUp(hero, { yaw: -28, pitch: -8, roll: 3, zoom: 0.98, at: 1.15, fov: 42 }), 0.5);
    const { impact } = hero.play("Skill", 0.15);
    hero.rate = 1.3;
    effects.warmth(hero.at, element);
    sound.play("charge", { after: 0.2 });
    clock.tween(0.5, (t) => { renderer.dim = 1 - 0.8 * t; }); // kota meredup, cahayanya tersedot ke pedang
    await clock.wait(0.46);
    // Matanya terbuka dan menyala; dari sisi ini lengannya tidak menutupi wajah
    director.cut(this.#closeUp(hero, { yaw: 32, pitch: -7, roll: -6, zoom: 0.78, at: 1.26, fov: 40 }));
    director.go(this.#closeUp(hero, { yaw: 20, pitch: -5, roll: -2, zoom: 0.62, at: 1.3, fov: 38 }), 0.5);
    await impact;
    await clock.wait(0.16);
    director.cut(() => ({ at: [foe.at[0], 1.5, foe.at[2]], size: tall() ? [3.4, 4.4] : [6.2, 3.9], yaw: deg(this.axis) + 180 - 32, pitch: 7, roll: 4, fov: 48 }));
    if (element === "hujan") effects.rain(foe.at);
    await clock.wait(element === "hujan" ? 0.3 : 0.12);
    if (element !== "hujan") effects[MAGIC[element]](foe.at);
    clock.tween(0.25, (t) => { renderer.dim = 0.2 + 0.8 * t; });
    this.#hurtFoe(log.hit, element);
    await clock.wait(0.75);
  }

  async #heal({ heal }) {
    const { hero, director, effects, clock, ui, duel } = this;
    director.cut(this.#closeUp(hero, { yaw: -32, pitch: -6, roll: 5, zoom: 0.92, at: 1.12, fov: 40 }));
    director.go(this.#closeUp(hero, { yaw: -20, pitch: -5, roll: 2, zoom: 0.8, at: 1.18, fov: 40 }), 1.4);
    const { impact } = hero.play("Use", 0.15);
    await impact;
    effects.warmth(hero.at);
    sound.play("heal");
    if (heal.hp) this.#pop(hero, `+${heal.hp}`, "heal");
    if (heal.bara) this.#pop(hero, `+${heal.bara}`, "bara");
    ui.refresh(duel);
    ui.cinema(false);
    await clock.wait(0.85);
  }

  async #use(log) {
    if (!log.hit) return this.#heal(log);
    const { hero, foe, director, effects, clock } = this;
    director.cut(this.#closeUp(hero, { yaw: -32, pitch: -8, roll: -7, zoom: 0.95, at: 1.15 }));
    const { impact } = hero.play("Slash", 0.1); // melempar
    hero.feel("smirk", 1.2);
    await impact;
    director.cut(this.#closeUp(foe, { yaw: 24, pitch: 2, roll: -6, zoom: 1.5, fov: 48 }));
    const [x, , z] = foe.at;
    for (let i = 0; i < 3; i++) {
      effects.sparks([x + (i - 1) * 0.35, 0.7 + i * 0.35, z + 0.2], i % 2 ? "setrum" : "api", [0, 1, 0], 1.2);
      sound.play("hit", { rate: 1.4 + i * 0.2 });
      this.director.shake(0.3);
      await clock.wait(0.09);
    }
    effects.fire(foe.at);
    this.#hurtFoe(log.hit, "api");
    await clock.wait(0.7);
  }

  async #guard({ heal }) {
    const { hero, director, effects, clock, ui, duel } = this;
    hero.rest = "Guard"; // sampai giliran monster habis
    hero.play("Guard", 0.2);
    sound.play("guard");
    director.go(this.#closeUp(hero, { yaw: -30, pitch: -7, roll: -4, zoom: 1.05 }), 0.35);
    effects.ring(hero.at, "bara", { size: 1.6 });
    if (heal.bara) this.#pop(hero, `+${heal.bara}`, "bara");
    ui.refresh(duel);
    await clock.wait(0.6);
  }

  async #flee() {
    const { hero, director, clock, duel, ui, axis } = this;
    director.go(() => ({ at: [hero.at[0], 1.0, hero.at[2]], size: tall() ? [1.9, 2.3] : [4.0, 2.2], yaw: deg(axis) + 180 - 14, pitch: 4, roll: 5, fov: 46 }), 0.25);
    hero.play("Run", 0.1);
    hero.feel("panic", 1.5);
    const away = [hero.at[0] - Math.sin(axis) * 3.4, hero.at[2] - Math.cos(axis) * 3.4];
    if (duel.result === "flee") return hero.moveTo(away, 0.75, { start: 0.45, stop: 0 });
    await hero.moveTo([mix(hero.at[0], away[0], 0.4), mix(hero.at[2], away[1], 0.4)], 0.35, { start: 0.5, stop: 0.2 });
    hero.play("Hit", 0.08);
    hero.feel("shock", 0.9);
    sound.play("refuse");
    await ui.band("Gagal kabur!", "danger", clock, 0.8);
  }

  /** Nyala Penuh: rentetan tebasan dari segala arah, satu gambar poster, lalu meledak. */
  async #finisher(log) {
    const { hero, foe, director, effects, clock, renderer, ui, axis } = this, chest = BUILD[this.foeId].chest;
    clock.tween(0.2, (t) => { renderer.dim = 1 - 0.92 * t; });
    director.go(this.#closeUp(hero, { yaw: -24, pitch: -10, roll: -10, zoom: 0.55, at: 1.36, fov: 32 }), 0.22);
    hero.play("Guard", 0.08);
    hero.feel("focus"); // terpejam sekejap, lalu matanya terbuka menyala
    await clock.wait(0.14);
    hero.feel("charge");
    await clock.wait(0.26);
    const cuts = [[70, 150, -12, -0.7], [-75, 215, 14, 0.8], [165, 95, -18, -0.2], [10, 265, 10, 1.1]];
    for (const [around, yaw, roll, lean] of cuts) {
      const angle = axis + Math.PI + around * Math.PI / 180;
      const spot = [foe.at[0] + Math.sin(angle) * 1.6, 0, foe.at[2] + Math.cos(angle) * 1.6];
      hero.put(spot, heading(spot, foe.at));
      hero.play("Slash", 0, 0.3);
      hero.rate = 1.8;
      sound.play("swing", { rate: 1.6 });
      director.cut(() => ({ at: [foe.at[0], chest * 0.8, foe.at[2]], size: tall() ? [2.3, 2.6] : [3.9, 2.2], yaw: deg(axis) + yaw, pitch: 6, roll, fov: 50 }));
      await clock.wait(0.09);
      effects.slash(hero, { roll: lean, pitch: 0, height: chest * 0.75, size: 2.0, power: 2.4 });
      effects.sparks([foe.at[0], chest * 0.7, foe.at[2]], "bara", [Math.sin(angle), 0.6, Math.cos(angle)], 1.3);
      foe.flash = 1;
      sound.play("hit");
      director.shake(0.35);
      await clock.wait(0.13);
    }
    // Satu gambar beku bergaya poster: Hossei membelakangi monster yang tumbang
    hero.put([foe.at[0] - Math.sin(axis) * 1.7, 0, foe.at[2] - Math.cos(axis) * 1.7], axis + Math.PI);
    hero.play("Guard", 0);
    hero.feel("proud", 1.7);
    hero.poster = foe.poster = 1;
    renderer.wash = [1.0, 0.66, 0.36, 1];
    effects.list.length = 0;
    director.cut(() => ({ at: [mix(hero.at[0], foe.at[0], 0.25), 1.05, mix(hero.at[2], foe.at[2], 0.25)], size: tall() ? [1.9, 2.6] : [4.2, 2.1], yaw: deg(axis) + 180 - 14, pitch: -7, roll: -9, fov: 46 }));
    sound.play("finish", { hush: 1.6 });
    await ui.band("Nyala Penuh", "finish", clock, 0.85);
    hero.poster = foe.poster = 0;
    renderer.wash = [0, 0, 0, 0];
    renderer.dim = 1;
    director.cut(() => ({ at: [foe.at[0], 1.2, foe.at[2]], size: tall() ? [3.6, 4.2] : [6.4, 3.8], yaw: deg(axis) + 180 + 30, pitch: 9, roll: 3, fov: 50 }));
    effects.fire(foe.at);
    effects.slam(foe.at, "api");
    this.#hurtFoe(log.hit, "api", 1.4);
    await clock.wait(0.85);
  }

  /** "Sekali lagi": potongan dekat ke mata Hossei di celah pita, lalu kembali ke perintah. */
  async #again() {
    const { hero, director, clock, ui, effects, renderer } = this;
    hero.put(this.home.hero, this.axis);
    hero.play("Idle", 0);
    hero.feel("focus");
    hero.watch = () => renderer.view.eye; // menatap langsung ke pemain
    effects.list.length = 0;
    const eyes = (yaw, size) => () => ({ at: hero.locate("Head", hero.cast.eyes), size: [size, size * 1.25], yaw: deg(hero.facing) + yaw, pitch: -3, roll: 6, fov: 26 });
    director.cut(eyes(14, 0.36));
    director.go(eyes(4, 0.31), 0.9);
    hero.flash = 0.5;
    sound.play("again", { hush: 0.9 });
    const band = ui.band("Sekali lagi!", "again", clock, 0.8);
    await clock.wait(0.12);
    hero.feel("spark");
    await band;
    hero.watch = this.#foeChest;
    director.cut(this.#closeUp(this.foe, { yaw: 180, pitch: 30, roll: -8, zoom: 1.6 }));
  }

  // ---------------------------------------------------------------- kena pukul

  #pop(actor, text, kind, word) {
    const { height } = BUILD[actor.id];
    this.renderer.view = this.director.update(0); // kameranya sering baru saja pindah untuk pukulan ini, dan gambarnya belum
    this.ui.number(this.renderer.project([actor.at[0], height * (kind === "heal" || kind === "bara" ? 0.95 : 0.7), actor.at[2]]), String(text), kind, word);
  }

  #hurtFoe(hit, hue, strong = 1) {
    const { foe, director, clock, effects, duel, ui, hero } = this, dead = duel.foeHp === 0, kind = hit.crit ? "crit" : hit.grade;
    const big = hit.down || dead, aim = [Math.sin(hero.facing), 0.5, Math.cos(hero.facing)];
    foe.flash = 1;
    sound.play(big || hit.crit ? "crit" : hit.grade === "resist" ? "resist" : "hit");
    if (dead || hit.down) foe.play("Down", 0.08);
    else if (foe.clip !== "Down") foe.play("Hit", 0.05);
    effects.sparks([foe.at[0], BUILD[foe.id].chest, foe.at[2]], hue, aim, (big ? 1.4 : hit.grade === "resist" ? 0.6 : 1) * strong);
    director.shake((big ? 0.75 : 0.45) * strong);
    clock.hold(big ? 0.13 : 0.07);
    if (big) clock.drag(0.35, dead ? 1.1 : 0.6);
    this.#pop(foe, hit.damage, kind, { weak: "Lemah!", crit: "Kritis!", resist: "Tahan" }[kind]);
    ui.refresh(duel);
    if (big) hero.feel("smirk", 1.6, 0.25);
    else if (hit.grade === "resist") hero.feel("annoyed", 1.4, 0.25);
  }

  #hurtHero(hit) {
    const { hero, director, clock, effects, duel, ui, foe } = this, aim = [Math.sin(foe.facing), 0.5, Math.cos(foe.facing)];
    const chest = [hero.at[0] - aim[0] * 0.35, 0.9, hero.at[2] - aim[2] * 0.35]; // di bawah wajah, supaya ekspresinya tidak tertutup percikan
    sound.play(hit.guarded ? "block" : hit.down ? "down" : "hurt");
    if (hit.guarded) {
      effects.sparks(chest, "marka", [-aim[0], 0.6, -aim[2]], 1.1);
      director.shake(0.3);
      hero.play("Block", 0.05);
      if (hit.move === "kuat") hero.moveTo([hero.at[0] + aim[0] * 0.24, hero.at[2] + aim[2] * 0.24], 0.32, { start: 0, stop: 1, turn: false }); // kakinya terseret
    } else {
      hero.flash = 0.6;
      if (hero.clip === "Down") hero.play("Down", 0.1, 0.42); // dipukul lagi selagi berlutut: terhempas lagi ke lututnya
      else hero.play(hit.down || this.state.hp === 0 ? "Down" : "Hit", 0.05);
      effects.sparks(chest, this.foeId, aim, hit.down ? 1.4 : 1);
      director.shake(hit.down ? 0.9 : 0.55);
    }
    clock.hold(hit.down ? 0.14 : 0.08);
    this.#pop(hero, hit.damage, hit.guarded ? "resist" : "hero", hit.guarded ? "Tertahan" : hit.down ? "Jatuh!" : "");
    ui.refresh(duel);
  }

  // ---------------------------------------------------------------- giliran monster

  async #foeTurn() {
    const { duel, foe, hero, director, clock, ui } = this, clips = this.rules.foes[this.foeId].clips;
    const log = duel.foeAct();
    ui.cinema(true);
    director.frame();
    director.go(this.#threat, 0.5, glide);
    if (log.rose) {
      foe.play("Idle", 0.5);
      await clock.wait(0.55);
    }
    if (log.move === "diam") {
      sound.play("lamp");
      await ui.band("Lampu merah, ia menunggu", "calm", clock, 1.0);
    }
    for (const [i, hit] of log.hits.entries()) {
      const heavy = hit.move === "kuat";
      if (heavy) {
        if (!hit.guarded) hero.feel("shock", 4); // sampai pukulannya kena
        director.go(this.#closeUp(foe, { yaw: 20, pitch: -12, roll: 8, zoom: 0.8 }), 0.28);
        await clock.wait(0.5);
      }
      if (!i) {
        director.go(this.#chase(foe, -70), 0.18);
        await this.#rush(foe, hero, heavy ? 0.3 : 0.42);
      }
      const { impact } = foe.play(clips[hit.move], 0.08);
      if (!heavy) foe.rate = 1.15;
      sound.play("swing", { rate: 0.7, after: foe.cast.clips[clips[hit.move]].impact / foe.rate - 0.2 });
      const { blow } = BUILD[this.foeId];
      director.cut(this.#closeUp(hero, { yaw: heavy ? -56 : -44, pitch: heavy ? blow - 2 : 3, roll: heavy ? -11 : 7, zoom: 1.25, fov: 48 }));
      director.go(this.#closeUp(hero, { yaw: heavy ? -32 : -34, pitch: heavy ? blow : 1, roll: heavy ? -5 : 4, zoom: heavy ? 0.92 : 1.05, at: 1.1, fov: 46 }), 0.9);
      await impact;
      this.#hurtHero(hit);
      if (this.foeId !== "kedip") this.effects.slam(hero.at, this.foeId);
      if (heavy && this.state.hp > 0 && !hit.guarded) {
        await clock.wait(0.2); // percikannya lewat dulu, lalu wajah kesakitannya diperlambat
        clock.drag(0.35, 0.6);
      }
      await clock.wait(heavy ? 0.7 : 0.5);
      if (hit.down && log.hits[1]) await ui.band("Kamu jatuh!", "danger", clock, 0.6);
    }
    if (duel.result) return;
    if (hero.clip === "Down") hero.play("Rise", 0.15);
    else if (hero.rest === "Guard") {
      hero.rest = "Idle";
      hero.play("Idle", 0.4);
      hero.moveTo([this.home.hero[0], this.home.hero[2]], 0.4, { turn: false });
    }
    director.frame(ui.insets);
    director.go(this.#command, 0.6, sweep);
    await this.#regroup(foe, this.home.foe);
    ui.refresh(duel);
    ui.cinema(false);
  }

  /** Balasan Simpang kalau diserang saat lampunya merah. */
  async #counter(hit) {
    const { foe, hero, director, clock, ui } = this;
    foe.face(hero);
    foe.play(this.rules.foes[this.foeId].signs.diam.clip, 0.08);
    director.cut(this.#closeUp(foe, { yaw: 30, pitch: -14, roll: 12, zoom: 0.75 }));
    ui.band("Tilang!", "danger", clock, 0.7);
    sound.play("whistle", { hush: 0.6 });
    hero.feel("shock", 4);
    await clock.wait(0.35);
    if (flatDistance(foe.at, hero.at) > 2.6) await this.#rush(foe, hero, 0.22);
    const { impact } = foe.play("Ticket", 0.06);
    director.cut(this.#closeUp(hero, { yaw: -44, pitch: -2, roll: -10, zoom: 1.08, at: 1.1, fov: 48 }));
    await impact;
    this.#hurtHero(hit);
    await clock.wait(0.7);
    if (!this.duel.result) await this.#regroup(foe, this.home.foe);
  }

  // ---------------------------------------------------------------- akhir

  async #win() {
    const { hero, foe, director, clock, effects, stage, ui, rules, state, axis } = this, { exp } = rules.foes[this.foeId];
    ui.cinema(true);
    ui.sign(null);
    sound.music(null);
    director.go(this.#closeUp(foe, { yaw: 40, pitch: 16, roll: 6, zoom: 1.5, at: 0.6, fov: 46 }), 0.45);
    await clock.wait(0.4);
    foe.flash = 1.6;
    effects.scatter(foe.at, this.foeId, BUILD[foe.id].height);
    await clock.wait(0.16);
    foe.visible = false;
    await clock.wait(0.55);
    // Lampu jalan di sekitar sarang menyala lagi, satu per satu
    hero.put(this.home.hero, axis);
    hero.play("Win", 0);
    sound.play("win");
    sound.play("flicker", { after: 0.2 });
    sound.music("kota", { after: 6 });
    if (isGasping(rules, state)) hero.feel("relief", 99, 0.6);
    let turn = 0;
    director.frame(() => (tall() ? { bottom: innerHeight * 0.42 } : { right: innerWidth * 0.4 }));
    director.cut((dt) => {
      turn += dt;
      return { at: [hero.at[0], 1.1, hero.at[2]], size: tall() ? [1.9, 2.3] : [2.6, 2.1], yaw: deg(axis) - 40 + glide(Math.min(turn / 9, 1)) * 48, pitch: -4, roll: 4, fov: 44 };
    });
    for (const prop of stage.props.filter((prop) => prop.foe === this.foeId)) flickerOn(clock, (value) => { prop.glow[0] = value; }, Math.random() * 0.5);
    await clock.wait(0.5);
    const levels = gainExp(rules, state, exp);
    if (levels) {
      hero.feel("grin", 99, 0.4);
      sound.play("level", { after: 1.9 }); // di akor terakhir lagu menangnya
    }
    ui.refresh(this.duel);
    await ui.showResult({ foe: foe.cast, exp, levels, state });
  }

  async #lose() {
    const { hero, foe, director, clock, renderer, ui } = this;
    ui.cinema(true);
    hero.play("Faint", 0.3);
    sound.music(null);
    sound.play("lose", { after: 0.3 });
    this.#regroup(foe, this.home.foe); // mundur, supaya Hossei tidak tertutup
    clock.drag(0.4, 0.9);
    director.frame(() => (tall() ? { top: 40, bottom: innerHeight * 0.44 } : { left: innerWidth * 0.36 }));
    director.go(() => ({ at: [hero.at[0], 0.8, hero.at[2]], size: tall() ? [1.6, 1.7] : [2.7, 1.8], yaw: deg(this.axis) - 14, pitch: -9, roll: -8, fov: 40 }), 1.6, sweep);
    await clock.tween(1.7, (t) => { // lampu kota habis, tinggal bara pedangnya
      renderer.dim = 1 - t;
      renderer.wash = [0.24, 0.31, 0.55, 0.9 * t];
    }, true);
  }
}
