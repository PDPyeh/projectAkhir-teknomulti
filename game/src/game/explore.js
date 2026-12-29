// Jelajah kota: Hossei jalan dan lari, kamera di belakangnya, monster berpatroli lalu mengejar, dan barang yang bisa dipungut.
import { tall } from "../engine/camera.js";
import { approach, clamp, flatDistance, heading, mix, radians, settle, smooth, turnBetween } from "../engine/math.js";
import { sound } from "../engine/sound.js";

const PUSH = { least: 0.12, run: 0.6, walk: 0.5 }; // dorongan joystick: mulai bergerak, mulai lari, dan kembali jalan
const PACE = { Walk: [1.0, 1.9], Run: [3.4, 4.5] }; // meter per detik, dari dorongan paling pelan sampai penuh
const TEMPO = { go: 16, stop: 10 };                 // cepatnya laju berubah saat berangkat dan saat berhenti
const CORNER = 0.4;                                 // sisa lajunya saat harus berbalik badan
const START = { Walk: 0.30, Run: 0.14 };            // bagian klip saat kaki kiri menumpu, untuk langkah pertama
const HALT = { Walk: 0.45, Run: 2.6 };              // di bawah laju ini lari jadi jalan, dan jalan jadi diam
const BODY = 0.34;            // jari-jari badan saat menabrak dinding
const SWING = { reach: 2.5, angle: radians(75), lunge: 1.1, step: [0.18, 0.47], free: 0.85 }; // jangkauan tebasan di jalan; step = detik klip saat ia maju, free = sesudah ini boleh langsung lari
const TOUCH = 1.15;           // sedekat ini dari monster, pertarungan mulai
const SIGHT = { far: 11, near: 3.4, angle: radians(75) };      // pandangan monster
const FOES = {                // jalan santai, mengejar, klip jalan dan kecepatan alaminya
  kedip: { roam: 1.3, chase: 4.0, walk: "Idle", stride: 0, size: 0.4 },
  tiang: { roam: 1.1, chase: 3.5, walk: "Walk", stride: 1.38, size: 0.45 },
  simpang: { roam: 0.55, chase: 2.6, walk: "Walk", stride: 0.67, size: 0.75 },
};
const LEASH = 20;             // monster berhenti mengejar kalau sudah sejauh ini dari sarangnya
const NOTICE = 7;             // sedekat ini sesuatu menarik pandangan Hossei
const LOOK = radians(18);     // tunduknya kamera, cukup tinggi supaya monster di depan tidak tertutup Hossei
const CALM_AFTER = 3;         // detik aman setelah pertarungan atau kabur

export class Explore {
  /** on: { fight(foe, opening), pick(prop), near(place), seen(foe), asleep(foe) } dipanggil saat sesuatu terjadi. */
  constructor({ stage, hero, director, effects, on }) {
    Object.assign(this, { stage, hero, director, effects, on });
    this.stick = [0, 0];       // arah jalan dari joystick atau papan ketik, relatif ke kamera
    this.look = { yaw: 0, pitch: LOOK, free: 0 };
    this.pace = [0, 0];        // laju Hossei dan percepatannya
    this.brisk = false;        // lari, bukan jalan
    this.busy = null;          // sedang menebas
    this.safe = 0;
    this.place = null;
    this.clock = 0;
    this.eye = [0, 0, 0];
    this.flow = null;
    this.flowAge = 1;
  }

  /** Mulai dari `spot` { at, turn, yaw }; yaw = arah kamera, kalau kosong tepat di belakang Hossei. */
  enter(spot) {
    const { hero, stage } = this;
    hero.place(spot.at, spot.turn, "Stand");
    hero.visible = true;
    hero.ground = undefined;
    hero.watch = () => this.#nearby();
    this.pace = [0, 0];
    this.busy = null;
    this.look.yaw = spot.yaw ?? spot.turn + Math.PI;
    this.eye = [hero.at[0], 1.25, hero.at[2]];
    this.director.block = (at, eye) => stage.ground.sight(at, eye);
    for (const foe of stage.foes) if (!foe.beaten) this.#settle(foe);
    stage.scene.actors = [hero, ...stage.foes.filter((foe) => !foe.beaten).map(({ actor }) => actor)];
  }

  /** Titik yang sedang menarik pandangan Hossei: monster, barang, atau warung terdekat; null kalau tidak ada. */
  #nearby() {
    const { stage, hero } = this;
    const things = [
      ...stage.foes.filter((foe) => !foe.beaten).map(({ actor }) => [actor.at, actor.model.box.max[1] * 0.6]),
      ...stage.pickups.filter((prop) => prop.visible).map(({ at }) => [at, 0]),
      ...(stage.rest ? [[stage.rest.at, 1.2]] : []),
    ].map(([at, height]) => ({ at: [at[0], at[1] + height, at[2]], far: flatDistance(at, hero.at) }));
    const nearest = things.reduce((best, thing) => (thing.far < best.far ? thing : best), { at: null, far: NOTICE });
    return nearest.at;
  }

  get speed() {
    return this.pace[0];
  }

  /** Ada monster yang sedang mengejar. */
  get chased() {
    return this.stage.foes.some(({ mood, beaten }) => !beaten && (mood === "alert" || mood === "chase"));
  }

  /** Siapkan monster saat jelajah dimulai atau dilanjutkan. */
  #settle(foe) {
    const { actor } = foe;
    actor.visible = true;
    foe.home = [...foe.at];
    if (foe.asleep) { // teronggok dengan lampu mati, menghadap jalan masuk
      actor.place([...foe.at], 0);
      actor.play("Down", 0);
      actor.time = actor.model.clips.Down.duration;
      actor.lit = 0;
      foe.mood = "asleep";
    } else if (foe.mood === "asleep" || !foe.mood) {
      if (!foe.mood) actor.place([...foe.at], Math.random() * 6.28);
      Object.assign(foe, { mood: "idle", rest: 1 + Math.random() * 2, goal: null });
    } else {
      actor.play("Idle");
    }
  }

  /** Beri jeda aman, supaya tidak langsung diserang lagi. */
  calm(seconds = CALM_AFTER) {
    this.safe = seconds;
    for (const foe of this.stage.foes) if (!foe.beaten && !foe.asleep) foe.mood = "return";
  }

  turnCamera(dx, dy) {
    this.look.yaw -= dx;
    this.look.pitch = clamp(this.look.pitch + dy, radians(-4), radians(48));
    this.look.free = 1.6; // jangan langsung ditarik kembali ke belakang Hossei
  }

  /** Tebas di jalan; kalau kena monster, pertarungan dimulai dengan keunggulan. */
  async swing() {
    if (this.busy) return;
    const { hero, effects } = this;
    const near = this.stage.foes.filter((foe) => !foe.beaten).sort((a, b) => flatDistance(a.actor.at, hero.at) - flatDistance(b.actor.at, hero.at))[0];
    if (near && flatDistance(near.actor.at, hero.at) < SWING.reach + 1.2) hero.face(near.actor); // bantu bidik
    const { impact, end } = hero.play("Slash", 0.12);
    hero.rate = 1.5;
    sound.play("swing", { after: 0.17 }); // desirnya memuncak saat bilahnya di depan
    const busy = this.busy = { gone: 0 };
    impact.then(() => {
      if (!this.busy) return;
      effects.slash(hero);
      const foe = this.stage.foes.find((foe) => !foe.beaten && this.#canHit(foe));
      if (foe?.asleep) {
        effects.sparks([foe.actor.at[0], 1, foe.actor.at[2]], "marka", [0, 1, 0], 0.7);
        sound.play("resist");
        hero.feel("worried", 1.8);
        this.on.asleep(foe);
      } else if (foe) {
        this.busy = null;
        this.on.fight(foe, "ambush");
      }
    });
    end.then(() => { if (this.busy === busy) this.busy = null; });
  }

  #canHit({ id, actor }) {
    const { at, facing } = this.hero;
    return flatDistance(actor.at, at) < SWING.reach + FOES[id].size && Math.abs(turnBetween(facing, heading(at, actor.at))) < SWING.angle;
  }

  update(dt) {
    this.clock += dt;
    this.safe = Math.max(this.safe - dt, 0);
    this.#moveHero(dt);
    this.#moveCamera(dt);
    this.flowAge += dt;
    if (this.flowAge > 0.25) {
      this.flowAge = 0;
      this.flow = this.stage.ground.flowTo(this.hero.at[0], this.hero.at[2]);
    }
    for (const foe of this.stage.foes) if (!foe.beaten) this.#moveFoe(foe, dt);
    this.#lookAround(dt);
  }

  #moveHero(dt) {
    const { hero, stage: { ground } } = this, push = Math.min(Math.hypot(...this.stick), 1);
    if (this.busy && push > PUSH.least && hero.time > SWING.free) this.busy = null;
    const going = push > PUSH.least && !this.busy;
    this.brisk = push > (this.brisk ? PUSH.walk : PUSH.run);
    const gait = this.brisk ? "Run" : "Walk", [slow, fast] = PACE[gait];
    if (going) hero.turn = this.look.yaw + Math.PI + Math.atan2(-this.stick[0], -this.stick[1]);
    const straight = (1 + Math.cos(turnBetween(hero.facing, hero.turn))) / 2;
    const goal = mix(slow, fast, this.brisk ? (push - PUSH.walk) / (1 - PUSH.walk) : push / PUSH.run) * mix(CORNER, 1, straight);
    settle(this.pace, going ? goal : 0, going ? TEMPO.go : TEMPO.stop, dt);
    let step = this.speed * dt;
    if (this.busy) { // selangkah maju saat menebas, selagi kaki kanannya melayang
      const [from, to] = SWING.step, gone = smooth(clamp((hero.time - from) / (to - from), 0, 1));
      step = Math.max(step, SWING.lunge * (gone - this.busy.gone));
      this.busy.gone = gone;
    }
    const facing = this.busy ? hero.turn : hero.facing;
    const [x, z] = this.#around(...ground.push(hero.at[0] + Math.sin(facing) * step, hero.at[2] + Math.cos(facing) * step, BODY));
    hero.at = [x, approach(hero.at[1], ground.heightAt(x, z), 18, dt), z];
    hero.ground = hero.at[1];
    hero.rest = this.chased ? "Idle" : "Stand"; // yang dikejar bersiaga, selebihnya santai
    if (!this.busy) this.#step(going ? gait : null);
    hero.update(dt);
  }

  /**
   * Pilih klip kakinya. wanted: yang diminta pemain, null kalau joystick dilepas; langkah terakhirnya dihabiskan dulu,
   * jadi lari melambat ke jalan lalu diam. Cepatnya klip mengikuti jarak yang ditempuh, lihat Actor.
   */
  #step(wanted) {
    const { hero, speed } = this, now = PACE[hero.clip] ? hero.clip : null;
    let gait = wanted ?? (now && speed > HALT.Walk ? "Walk" : null);
    if (now === "Run" && speed > HALT.Run) gait = "Run";
    if (gait && gait !== now) { // jalan dan lari berganti di langkah yang sama
      hero.play(gait, now ? 0.3 : 0.22, (now ? hero.progress : START[gait]) * hero.model.clips[gait].duration);
    } else if (!gait && hero.clip !== hero.rest && (now || hero.clip === "Idle" || hero.clip === "Stand")) {
      hero.play(hero.rest, 0.45);
    }
  }

  /** Monster yang tidur jadi benda padat. */
  #around(x, z) {
    for (const { asleep, actor: { at }, id } of this.stage.foes) {
      const far = Math.hypot(x - at[0], z - at[2]), room = FOES[id].size + BODY + 0.2;
      if (asleep && far < room) [x, z] = [at[0] + (x - at[0]) / far * room, at[2] + (z - at[2]) / far * room];
    }
    return [x, z];
  }

  #moveCamera(dt) {
    const { hero, look } = this;
    look.free = Math.max(look.free - dt, 0);
    if (this.speed > 1 && !look.free) { // melayang pelan ke belakang arah lari
      const behind = turnBetween(look.yaw, hero.turn + Math.PI);
      const pull = Math.abs(behind) > 2.5 ? 0 : behind; // lari ke arah kamera: biarkan
      look.yaw += pull * (1 - Math.exp(-dt * 1.15));
      look.pitch = approach(look.pitch, LOOK, 0.8, dt);
    }
    this.eye = this.eye.map((value, i) => approach(value, hero.at[i] + [0, 1.45, 0][i], i === 1 ? 5 : 11, dt));
  }

  /** Bidikan untuk Director: di belakang Hossei, sedikit lebih jauh saat lari. */
  shot() {
    const { look, eye } = this;
    return { at: eye, yaw: look.yaw * 180 / Math.PI, pitch: look.pitch * 180 / Math.PI, distance: (tall() ? 5.3 : 4.6) + this.speed * 0.09, fov: 50 };
  }

  // ---------------------------------------------------------------- monster

  #sees({ actor }) {
    const { hero, stage: { ground } } = this, far = flatDistance(actor.at, hero.at);
    if (this.safe || far > SIGHT.far) return false;
    if (far > SIGHT.near && Math.abs(turnBetween(actor.facing, heading(actor.at, hero.at))) > SIGHT.angle) return false;
    return ground.sight(actor.at, hero.at) === 1;
  }

  #moveFoe(foe, dt) {
    const { hero, stage: { ground } } = this, { actor } = foe, habit = FOES[foe.id];
    const far = flatDistance(actor.at, hero.at), strayed = flatDistance(actor.at, foe.home);
    let speed = 0, goal = null;
    if (foe.asleep) {
      actor.update(dt);
      if (far > 5) foe.told = false;
      if (far < 3.4 && !foe.told) { // cukup sekali tiap kali didekati
        foe.told = true;
        hero.feel("worried", 1.8);
        this.on.asleep(foe);
      }
      return;
    }

    if (foe.mood === "idle" || foe.mood === "roam" || foe.mood === "return") {
      if (this.#sees(foe)) {
        Object.assign(foe, { mood: "alert", rest: 0.55 });
        actor.face(hero);
        actor.play(actor.model.clips.Ready ? "Ready" : "Yellow", 0.1);
        hero.feel("shock", 0.8);
        this.on.seen(foe);
      } else if (foe.mood === "return") {
        goal = this.#pathTo(foe, foe.home);
        speed = habit.roam * 1.6;
        if (strayed < 1.5 || !goal) Object.assign(foe, { mood: "idle", rest: 1 });
      } else if (foe.mood === "idle") {
        foe.rest -= dt;
        if (foe.rest <= 0) {
          const angle = Math.random() * Math.PI * 2, distance = 1.5 + Math.random() * (foe.range - 1.5);
          const spot = [foe.home[0] + Math.sin(angle) * distance, 0, foe.home[2] + Math.cos(angle) * distance];
          const [x, z] = ground.push(spot[0], spot[2], habit.size + 0.2);
          if (Math.hypot(x - spot[0], z - spot[2]) < 0.05 && ground.sight(actor.at, spot) === 1) Object.assign(foe, { mood: "roam", goal: spot, rest: 8 });
        }
      } else {
        goal = foe.goal;
        speed = habit.roam;
        foe.rest -= dt;
        if (flatDistance(actor.at, goal) < 0.4 || foe.rest <= 0) Object.assign(foe, { mood: "idle", rest: 1.2 + Math.random() * 2.6 });
      }
    } else if (foe.mood === "alert") {
      actor.face(hero);
      foe.rest -= dt;
      if (foe.rest <= 0) foe.mood = "chase";
    } else if (foe.mood === "chase") {
      speed = habit.chase;
      const next = ground.sight(actor.at, hero.at) === 1 ? hero.at : this.flow && ground.next(this.flow, actor.at[0], actor.at[2]);
      goal = Array.isArray(next) && next.length === 2 ? [next[0], 0, next[1]] : next;
      if (this.safe || far > 15 || strayed > LEASH) foe.mood = "return";
    }

    foe.speed = approach(foe.speed ?? 0, goal ? speed : 0, 6, dt);
    if (goal) actor.turn = heading(actor.at, goal);
    if (foe.speed > 0.02) {
      const step = foe.speed * dt, [x, z] = ground.push(actor.at[0] + Math.sin(actor.facing) * step, actor.at[2] + Math.cos(actor.facing) * step, habit.size);
      actor.at = [x, approach(actor.at[1], ground.heightAt(x, z), 12, dt), z];
      actor.ground = ground.heightAt(x, z);
    }
    if (foe.mood !== "alert") {
      const clip = foe.speed > 0.15 ? habit.walk : "Idle";
      if (actor.clip !== clip) actor.play(clip, 0.2);
      actor.rate = habit.stride && clip === habit.walk ? Math.max(foe.speed / habit.stride, 0.5) : foe.mood === "chase" ? 1.7 : 1;
    }
    actor.update(dt);

    if (!this.safe && !this.busy && far < TOUCH + habit.size) {
      const behind = Math.abs(turnBetween(hero.facing, heading(hero.at, actor.at))) > radians(115);
      this.on.fight(foe, behind && foe.mood === "chase" ? "ambushed" : "plain");
    }
  }

  #pathTo(foe, home) {
    const { ground } = this.stage, { at } = foe.actor;
    foe.wayHome ??= ground.flowTo(home[0], home[2]);
    if (ground.sight(at, home) === 1) return home;
    const next = ground.next(foe.wayHome, at[0], at[2]);
    return next && [next[0], 0, next[1]];
  }

  // ---------------------------------------------------------------- barang dan tempat

  #lookAround(dt) {
    const { hero, stage } = this;
    for (const prop of stage.pickups) {
      if (!prop.visible) continue;
      prop.turn += dt * 1.6;
      prop.at[1] = 0.55 + Math.sin(this.clock * 2.2 + prop.at[0]) * 0.07;
      if (flatDistance(prop.at, hero.at) < 1.1) {
        prop.visible = false;
        hero.feel("grin", 1.4);
        this.on.pick(prop);
      }
    }
    const place = stage.rest && flatDistance(stage.rest.at, hero.at) < 3.2 ? "rest"
      : flatDistance(stage.gate.front, hero.at) < 3.2 ? "gate" : null;
    if (place !== this.place) {
      this.place = place;
      this.on.near(place);
    }
    if (stage.gate.opened && flatDistance(stage.gate.exit, hero.at) < 1.6) this.on.near("exit");
  }
}
