// Nyala: memuat data di balik layar pembuka, lalu berpindah antara judul, jelajah, pertarungan, menu, dan tamat.
import { Director, sweep, tall } from "./engine/camera.js";
import { Clock } from "./engine/clock.js";
import { flatDistance } from "./engine/math.js";
import { Renderer } from "./engine/renderer.js";
import { sound } from "./engine/sound.js";
import { Battle } from "./game/battle.js";
import { Effects, flickerOn } from "./game/effects.js";
import { Explore } from "./game/explore.js";
import { isGasping, newHero, restore } from "./game/rules.js";
import { Sky } from "./game/sky.js";
import { Tutorial } from "./game/tutorial.js";
import { BattleUi } from "./ui/battle-ui.js";
import { Controls } from "./ui/controls.js";
import { quit } from "./ui/dom.js";
import { Hud } from "./ui/hud.js";
import { Menu } from "./ui/menu.js";
import { Opening } from "./ui/opening.js";
import { Screen } from "./ui/screen.js";
import { Wipe } from "./ui/wipe.js";
import { loadCast, loadJson } from "./world/cast.js";
import { loadStage } from "./world/stage.js";

const STAGES = ["data/stages/1-perempatan.json"]; // stage berikutnya cukup ditambah di sini

class Game {
  constructor({ cast, rules, renderer }) {
    Object.assign(this, { cast, rules, renderer });
    this.clock = new Clock();
    this.effects = new Effects();
    this.director = new Director();
    this.wipe = new Wipe(renderer);
    this.hero = cast.create(rules.hero.id);
    this.hero.tread = () => sound.play("step", { volume: this.hero.clip === "Walk" ? 0.6 : 1 });
    this.mode = null; // yang sedang jalan: punya update(detik dunia)
    this.seconds = 0; // lama bermain di stage ini
    const world = { clock: this.clock, effects: this.effects, director: this.director, renderer, wipe: this.wipe };
    this.sky = new Sky({ cast, rules, ...world });
    this.menu = new Menu({ rules, sky: this.sky, ...world });
    this.screen = new Screen();
    this.battleUi = new BattleUi();
    this.world = { ...world, ui: this.battleUi };
    this.hud = new Hud({
      attack: () => this.swing(), act: () => this.rest(), menu: () => this.openMenu(),
      skip: () => { if (this.tutorial.dismiss()) this.tellGoal(); },
    });
    this.tutorial = new Tutorial((step, done) => this.hud.teach(step, done));
    this.controls = new Controls(renderer.canvas, {
      look: (dx, dy) => {
        this.explore.turnCamera(dx, dy);
        this.tutorial.did("kamera", Math.abs(dx));
      },
      press: (event) => this.press(event),
    });
    renderer.update = (dt) => {
      const step = this.clock.update(dt);
      this.effects.update(step);
      this.mode?.update(step);
      renderer.view = this.director.update(dt);
      this.wipe.update(dt);
    };
  }

  /** Muat satu stage; hero baru hanya kalau mulai dari awal. */
  async load(index, state = newHero(this.rules)) {
    const old = this.stage?.scene;
    this.index = index;
    this.stage = await loadStage(STAGES[index]);
    for (const foe of this.stage.foes) {
      foe.actor = this.cast.create(foe.id);
      foe.actor.tread = () => { // berat, dan makin pelan kalau jauh dari Hossei
        const near = 1 - flatDistance(foe.actor.at, this.hero.at) / 14;
        if (near > 0) sound.play("step", { volume: 2.2 * near, rate: 0.55 });
      };
    }
    this.stage.scene.effects = this.effects.list;
    this.renderer.scene = this.stage.scene;
    if (old) this.renderer.forget(old); // baru sekarang, karena selama memuat yang lama masih digambar
    this.state = state;
    this.seconds = 0;
    this.hud.open(this.stage);
    this.explore = new Explore({
      stage: this.stage, hero: this.hero, director: this.director, effects: this.effects,
      on: {
        fight: (foe, opening) => this.fight(foe, opening),
        pick: (prop) => this.pick(prop),
        near: (place) => this.near(place),
        seen: (foe) => {
          sound.play("seen");
          this.hud.say(`${foe.actor.cast.name} melihatmu!`);
        },
        asleep: (foe) => this.hud.say(`${foe.actor.cast.name} masih tidur. Kalahkan yang lain dulu.`),
      },
    });
  }

  /** Siapkan GPU untuk semua yang akan tampil, selagi layarnya masih tertutup. */
  prepare(step) {
    return this.renderer.prepare([this.hero, this.sky.hero, ...this.stage.foes.map(({ actor }) => actor)], [this.sky.crossing.mesh], step);
  }

  /** Pindah adegan di balik wipe; selesai saat adegan baru sudah terpasang, bukan saat wipe habis. */
  change(setup, options) {
    return new Promise((ready) => {
      this.wipe.play(async () => {
        await setup();
        this.screen.close();
        ready();
      }, options);
    });
  }

  // ---------------------------------------------------------------- judul dan akhir

  /** Kota tersingkap dari gelapnya layar pembuka, lalu sentuhan pertama menjatuhkan Hossei ke jalan. */
  async title(opening) {
    sound.music("kota");
    await this.change(() => {
      this.sky.enter(this.stage);
      this.mode = this.sky;
      // Judulnya di atas saat layar tegak dan di bawah saat mendatar; zebra jangan sampai memecah hurufnya
      this.sky.shoot({
        mood: "asleep", size: [2.8, 2.2], yaw: 200, pitch: 49, roll: 18, fov: 50, from: { size: [9, 9], yaw: 285, pitch: 80, roll: 100 },
        wide: { size: [3.4, 2.3], yaw: 95, pitch: 50, roll: 168, from: { size: [9, 9], yaw: 30, pitch: 78, roll: 100 } },
      }, () => (tall() ? { top: innerWidth * 0.3, bottom: innerHeight * 0.24 } : { right: innerWidth * 0.34, bottom: innerHeight * 0.44 }), 2.2);
    }, { seconds: 0.9 });
    await opening.touch("Touch anywhere to start");
    sound.play("start");
    const { hero } = this.sky;
    this.sky.portrait(); // matanya terbuka dulu, baru jatuh
    await this.clock.wait(0.3);
    hero.feel("spark", 5);
    await this.clock.wait(0.65);
    this.sky.drop();
    this.director.go(() => ({ at: [hero.at[0], hero.at[1] + 1, hero.at[2]], size: [5, 5], yaw: 200, pitch: 82, roll: 60, fov: 62 }), 0.7, sweep);
    await this.clock.wait(0.62);
    await this.change(() => {
      this.sky.leave();
      this.roam(this.stage.start);
      this.controls.enable(false);
      this.hero.play("Rise", 0); // mendarat berlutut, lalu bangkit
      this.effects.slam(this.hero.at, "bara");
      this.director.shake(0.8);
      this.clock.hold(0.2);
    });
    await this.clock.wait(0.35);
    this.controls.enable(true);
    this.tutorial.start();
  }

  tellGoal() {
    this.hud.say(`${this.stage.name}: nyalakan ${this.stage.foes.length} lampu gerbang`);
  }

  async finish() {
    if (this.leaving) return;
    this.leaving = true;
    const { hero, director, stage, state, rules, renderer, clock } = this, [x, , z] = stage.gate.at;
    this.controls.enable(false);
    this.hud.show(false);
    hero.play("Run", 0.2);
    this.mode = { update: (dt) => hero.update(dt) };
    director.block = null;
    director.go(() => ({ at: [hero.at[0], 1.3, hero.at[2]], size: tall() ? [3.4, 4] : [6, 3.6], yaw: 14, pitch: 3, roll: -5, fov: 48 }), 0.6);
    await hero.moveTo([x, z - 9], 1.9, { start: 0.12, stop: 0 });
    await this.change(() => {
      this.sky.enter(stage, [0, 0, 0, 0]); // tanpa celupan, supaya lampu kota yang menyala lagi terlihat
      this.mode = this.sky;
      this.sky.hero.mood = "grin";
      this.sky.portrait();
    });
    await clock.wait(1.1);
    await this.sky.shoot({ mood: "smile", size: [4.4, 3.8], yaw: 95, pitch: 52, roll: 166, fov: 50 }, undefined, 1.4);
    await clock.wait(0.5); // kotanya terlihat menyala sebentar sebelum diburamkan
    const next = this.index + 1, played = Math.floor(this.seconds);
    let open = true;
    clock.wait(0.8).then(() => { renderer.blurred = open; }); // blurnya sudah penuh
    sound.muffle(true);
    const choice = await this.screen.ask(STAGES[next] ? {
      kind: "clear", title: "Menyala lagi", lines: [`Stage ${stage.data.number}, ${stage.name}, selesai.`],
      facts: { Waktu: `${Math.floor(played / 60)}:${String(played % 60).padStart(2, "0")}`, Level: state.level, Barang: Object.values(state.items).reduce((sum, amount) => sum + amount, 0) },
      actions: { next: "Lanjut" },
    } : { kind: "clear", title: "Terima kasih telah bermain", lines: ["Nantikan update berikutnya"], actions: { again: "Main lagi", ...(quit && { quit: "Keluar" }) } });
    if (choice === "quit") return quit();
    open = renderer.blurred = false;
    this.leaving = false;
    restore(rules, state, { hp: Infinity, bara: Infinity });
    await this.restart(choice === "next" ? next : 0, choice === "next" ? state : undefined);
  }

  /** Mulai sebuah stage dari titik awalnya. */
  restart(index = this.index, state) {
    return this.change(async () => {
      if (this.mode === this.menu) this.menu.close();
      else if (this.mode === this.sky) this.sky.leave();
      this.mode = null; // kalau tidak, langitnya terus mencelup kota selagi stage dimuat
      this.clock.clear();
      this.renderer.relight();
      await this.load(index, state);
      await this.prepare(() => new Promise(requestAnimationFrame));
      this.roam(this.stage.start);
      this.tellGoal();
    });
  }

  // ---------------------------------------------------------------- jelajah

  /** Kembali berkeliling dari `spot`; dengan `seconds` kamera meluncur ke belakang Hossei, tanpa itu langsung pindah. */
  roam(spot, seconds = 0) {
    sound.muffle(false);
    sound.music("kota");
    this.explore.enter(spot);
    this.mode = {
      update: (dt) => {
        this.seconds += dt;
        this.explore.stick = this.controls.direction;
        this.hero.mood = isGasping(this.rules, this.state) ? "weary" : this.explore.chased ? "ready" : "calm";
        this.explore.update(dt);
        this.hud.track(this.hero, this.stage.foes, this.renderer);
        this.tutorial.did("jalan", this.explore.speed * dt);
        this.tutorial.update(dt);
      },
    };
    this.director.frame();
    if (seconds) this.director.go(() => this.explore.shot(), seconds);
    else this.director.cut(() => this.explore.shot());
    this.hud.refresh(this.rules, this.state);
    this.hud.show(true);
    this.hud.quiet(false);
    this.controls.enable(true);
  }

  get here() {
    return { at: [...this.hero.at], turn: this.hero.facing, yaw: this.explore.look.yaw };
  }

  /** Hentikan jelajah untuk sebuah adegan; hanya Hossei yang masih bergerak. */
  pause() {
    this.controls.enable(false);
    this.hud.quiet(true);
    this.hero.play(this.hero.rest, 0.4);
    this.mode = { update: (dt) => { this.hero.update(dt); } };
  }

  swing() {
    this.explore.swing();
    this.tutorial.did("tebas");
  }

  press(event) {
    if (!this.controls.active) return;
    if (event.code === "Space" || event.code === "KeyJ") {
      event.preventDefault();
      this.swing();
    }
    if (event.code === "KeyE") this.rest();
    if (event.code === "Escape" || event.code === "KeyM") {
      event.preventDefault(); // tanda untuk tombol Kembali di Android bahwa game yang menanganinya
      this.openMenu();
    }
  }

  pick(prop) {
    const { items } = this.state;
    items[prop.item] = (items[prop.item] ?? 0) + 1;
    this.effects.warmth([prop.at[0], 0, prop.at[2]]);
    sound.play("pickup");
    this.hud.say(`Dapat ${this.rules.items[prop.item].name}${this.tutorial.once("barang") ? ". Pakai lewat Menu atau saat bertarung." : ""}`);
  }

  near(place) {
    const { stage } = this, left = stage.foes.length - stage.beaten;
    this.hud.offer(place === "rest" ? "Ngopi dulu" : null);
    if (place === "rest" && this.tutorial.once("warung")) this.hud.say("Warung kopi. Mampir untuk memulihkan HP dan Bara.");
    if (place === "gate") {
      this.hud.say(left ? `Gerbang masih gelap. ${left} lampu lagi.` : "Gerbang terbuka. Jalan terus ke utara.");
      this.hero.feel(left ? "annoyed" : "smile", 1.6);
    }
    if (place === "exit") this.finish();
  }

  /** Mampir di warung: HP dan Bara penuh lagi. */
  async rest() {
    if (!this.controls.active || this.explore.place !== "rest") return;
    const { hero, director, effects, clock, stage, state, rules } = this, { yaw } = this.here, [x, , z] = stage.rest.at;
    this.pause();
    // Berdiri di depan warung menghadap kamera, supaya cahayanya jadi latar
    director.go({ at: [x, 1.2, z - 0.7], size: tall() ? [2.1, 2.7] : [4.4, 2.3], yaw: 180 + 16, pitch: 3, roll: 5, fov: 42 }, 0.8, sweep);
    hero.play("Run", 0.15);
    await hero.moveTo([x, z - 0.7], 0.6, { stop: 0.4 });
    hero.turn = Math.PI + 0.45;
    hero.play(hero.rest, 0.4);
    director.go({ at: [x, 1.25, z - 0.7], size: tall() ? [1.5, 1.95] : [3.1, 1.65], yaw: 180 + 10, pitch: 1, roll: 3, fov: 40 }, 2.2, sweep);
    await clock.wait(0.3);
    await hero.play("Use", 0.3).impact;
    restore(rules, state, { hp: Infinity, bara: Infinity });
    effects.warmth(hero.at);
    sound.play("coffee", { hush: 1.6 });
    this.hud.refresh(rules, state);
    this.hud.say("Kopi hangat. HP dan Bara penuh lagi.");
    hero.mood = "smile";
    await clock.wait(1.3);
    this.roam({ ...this.here, yaw }, 0.7);
  }

  // ---------------------------------------------------------------- pertarungan

  async fight(foe, opening) {
    if (!this.controls.active) return;
    const { hero, director, clock, effects } = this, { here } = this;
    this.controls.enable(false);
    this.hud.show(false);
    this.mode = { update: (dt) => { hero.update(dt); foe.actor.update(dt); } };
    // Tabrakan: dunia berhenti sekejap, kamera menyambar ke tengah keduanya
    const middle = hero.at.map((value, i) => (value + foe.actor.at[i]) / 2 + [0, 1.1, 0][i]);
    effects.sparks(middle, "bara", [0, 1, 0], 1.6);
    sound.play("clash");
    sound.music(null, { fade: 0.15 });
    const behind = opening === "ambushed", front = hero.facing * 180 / Math.PI;
    if (hero.clip !== "Slash") hero.play("Idle", 0.2); // langkahnya terhenti dan ia bersiaga
    (behind ? hero : foe.actor).flash = behind ? 0.6 : 1;
    hero.feel(behind ? "shock" : "fierce", 2);
    director.shake(0.7);
    clock.hold(0.16);
    if (behind) { // disergap dari belakang: lihat wajah kagetnya, dengan monster di balik punggungnya
      const view = (size, yaw) => ({ at: [hero.at[0], 1.25, hero.at[2]], size: [size, size], yaw: front + yaw, pitch: 4, roll: -13, fov: 44 });
      director.cut(view(1.5, -34));
      await director.go(view(1.15, -22), 0.6);
    } else {
      await director.go({ at: middle, size: [2.4, 1.9], yaw: this.explore.look.yaw * 180 / Math.PI + 24, pitch: 5, roll: -13, fov: 40 }, 0.34);
    }
    const saved = structuredClone(this.state);
    await this.battle(foe, opening, here, saved);
  }

  async battle(foe, opening, here, saved) {
    const { rules, stage, hero, world } = this;
    let battle;
    await this.change(() => {
      this.effects.list.length = 0;
      this.renderer.relight();
      battle = new Battle({ rules, state: this.state, stage, hero, foe, opening, world, lesson: this.tutorial.once("tarung") });
      this.mode = { update: (dt) => { this.seconds += dt; battle.update(dt); } };
      battle.setup();
      sound.music(rules.foes[foe.id].boss ? "bos" : "tarung");
    });
    const result = await battle.run();
    if (result === "lose") return this.lost(foe, here, saved);
    if (result === "win") {
      foe.beaten = true;
      await this.lightGate();
    }
    await this.change(() => {
      this.roam(here);
      this.explore.calm(result === "flee" ? 6 : undefined);
    });
    if (result === "flee") {
      this.hud.say("Berhasil kabur");
      hero.feel("relief", 1.8);
    }
    if (result === "win" && stage.open) this.hud.say("Gerbang terbuka. Pergi ke utara.");
  }

  async lost(foe, here, saved) {
    const { elements, foes } = this.rules, { name } = foe.actor.cast, { weak } = foes[foe.id], { known } = this.state;
    const choice = await this.screen.ask({
      kind: "lost", title: "Padam",
      lines: ["Hossei tumbang, tapi baranya belum mati.", known[foe.id]?.[weak]
        ? `${name} lemah terhadap ${elements[weak].name}. Kalau ia memberi isyarat, bertahanlah.`
        : `Tiap jurus yang dicoba akan tercatat. Cari yang membuat ${name} jatuh.`],
      actions: { retry: "Coba lagi", back: "Kembali ke awal" },
    });
    this.state = { ...saved, known }; // yang sudah dipelajari tetap diingat
    if (choice === "retry") return this.battle(foe, "plain", here, structuredClone(this.state));
    restore(this.rules, this.state, { hp: Infinity, bara: Infinity });
    await this.change(() => {
      this.renderer.relight();
      this.roam(this.stage.start);
      this.explore.calm();
    });
  }

  /** Adegan pendek di gerbang: satu lampu menyala, dan setelah yang terakhir jalannya terbuka. */
  async lightGate() {
    const { stage, director, clock, hud, effects } = this, { gate } = stage, lit = stage.beaten, index = lit - 1;
    const lamp = gate.lamps[index], [x, , z] = gate.at;
    const view = (size, yaw, pitch) => ({ at: [x + lamp.at[0] * 0.55, 2.7, z], size: tall() ? [size * 0.8, size] : [size * 1.9, size * 0.82], yaw, pitch, roll: 4, fov: 46 });
    await this.change(() => {
      stage.scene.actors = [];
      director.frame();
      director.block = null;
      this.mode = { update() {} };
      hud.show(true);
      hud.quiet(true);
      director.cut(view(6.4, 22, -4));
      director.go(view(4.8, 8, -7), 2.4);
    });
    await clock.wait(0.55);
    flickerOn(clock, (value) => { gate.glow[index] = value; });
    sound.play("flicker");
    await clock.wait(0.5);
    effects.light([x + lamp.at[0], gate.at[1] + lamp.at[1], z + lamp.at[2]], "tiang", { power: 4, reach: 7, size: 2, life: 0.8 });
    hud.refresh(this.rules, this.state);
    hud.say(`Lampu gerbang ${lit} dari ${stage.foes.length}`);
    await clock.wait(1.1);
    const sleeper = stage.foes.find((foe) => foe.asleep);
    if (sleeper && lit === stage.foes.length - 1) await this.wake(sleeper);
    if (!stage.open) return;
    // Pembatas bergeser ke samping, lalu kamera menyelinap lewat
    director.go({ at: [x, 1.5, z - 3], size: tall() ? [4.2, 5] : [8, 4], yaw: 0, pitch: 4, roll: 0, fov: 50 }, 1.5, sweep);
    const from = stage.barrier.map((prop) => prop.at[0]);
    sound.play("gate");
    await clock.tween(1.1, (t) => { stage.barrier.forEach((prop, i) => { prop.at[0] = from[i] + (i ? 2.1 : -2.1) * sweep(t); }); });
    stage.unlock();
    await clock.wait(0.7);
  }

  /** Bos terbangun: lampunya berkedip lalu menyala, dan ia berdiri menghadang gerbang. */
  async wake(foe) {
    const { stage, director, clock, hud, effects } = this, { actor } = foe, height = actor.model.box.max[1];
    const front = (yaw, zoom, more) => ({ at: [actor.at[0], height * 0.5, actor.at[2]], size: [height * zoom, height * zoom], yaw, pitch: -6, roll: -9, fov: 44, ...more });
    await this.change(() => {
      stage.scene.actors = [actor];
      this.mode = { update: (dt) => actor.update(dt) };
      director.cut(front(38, 0.95, { roll: -14 }));
      director.go(front(24, 0.75), 2);
    });
    foe.asleep = false;
    sound.music(null);
    await clock.wait(0.45);
    sound.play("wake");
    await flickerOn(clock, (value) => { actor.lit = value; });
    actor.play("Red", 0.45);
    director.go(front(-14, 1.35, { roll: 5, pitch: -9 }), 0.55);
    await clock.wait(0.3);
    director.shake(0.7);
    effects.slam(actor.at, foe.id);
    hud.say(`${actor.cast.name} bangun dan menghadang gerbang!`);
    await clock.wait(1.5);
  }

  // ---------------------------------------------------------------- menu

  openMenu() {
    if (!this.controls.active) return;
    const { here } = this;
    this.controls.enable(false);
    const button = this.hud.node.querySelector(".open").getBoundingClientRect();
    const shape = { x: button.left + button.width / 2, y: button.top + button.height / 2 };
    sound.play("confirm");
    sound.muffle(true);
    this.change(() => {
      this.hud.show(false);
      this.mode = this.menu;
      this.menu.open({
        stage: this.stage, state: this.state,
        on: {
          close: () => this.change(() => { this.menu.close(); this.roam(here); }, { shape, seconds: 0.4 }),
          restart: () => this.restart(),
        },
      });
    }, { shape, seconds: 0.55 });
  }
}

const opening = new Opening();

/** Bobot tiap bagian muatan mengikuti lamanya di HP: model seperempat, kota seperempat, dan kirim ke GPU separuhnya. */
async function start() {
  const renderer = new Renderer(document.querySelector("#stage"), "Kota malam hari, dilihat dari belakang Hossei.");
  const [cast, rules] = await Promise.all([loadCast((part) => opening.set(part / 4)), loadJson("data/rules.json"), document.fonts.load("20px Marka"), renderer.ready,
    sound.load().catch((error) => console.error("Suara tidak bisa dimuat.", error))]);
  renderer.sketch.noLoop(); // adegannya baru digambar kalau semuanya sudah siap
  const game = window.nyala = new Game({ cast, rules, renderer }); // untuk dicoba dari konsol
  await game.load(0);
  await opening.set(0.5);
  await game.prepare((part) => opening.set((1 + part) / 2));
  await opening.full();
  await game.title(opening);
}

start().catch((error) => {
  console.error(error);
  opening.fail("Game gagal dimuat. Tutup lalu buka lagi.");
});
