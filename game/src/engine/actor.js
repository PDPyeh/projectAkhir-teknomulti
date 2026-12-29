// Satu pemain di panggung: letaknya, klip yang sedang diputar, dan yang ditambahkan di atasnya supaya geraknya mengalir,
// yaitu perpindahan antar klip, badan yang condong, kepala yang menoleh, serta kain dan rambut yang berayun.
import { Blend } from "./blend.js";
import { Face } from "./face.js";
import { POSE, clamp, compose, mix, multiply, radians, settle, transformPoint, trip, turnBetween, turnMatrix } from "./math.js";
import { Sway } from "./sway.js";

const SUDDEN = 0.06;  // klip yang mulai lebih cepat dari ini langsung memasang wajahnya
const GLANCE = 1.6;   // lirikan penuh tercapai saat sasarannya kira-kira 32 derajat dari depan wajah
const AHEAD = 1 / 30; // jarak waktu untuk mengukur laju awal sebuah klip
const STEER = 15;     // cepatnya badan berputar ke arah hadapnya
const LEAN = { gain: radians(2.7), most: radians(14), rate: 6, soft: 13 }; // condong per meter per detik perubahan laju
const HEED = { yaw: radians(48), pitch: radians(16), share: 0.8, rate: 7, joints: { Neck: 0.4, Head: 0.6 } }; // tolehan kepala
const UNWIND = 0.45;  // lama kembali ke klip diam sesudah klip lain selesai
const SLOWEST = 0.35; // kaki yang melangkah tidak pernah lebih pelan dari ini, misalnya saat tertahan dinding
const BREEZE = [0.55, 0, 0.35]; // angin kota, meter per detik

export class Actor {
  constructor(id, cast, model) {
    const { joints } = model;
    Object.assign(this, { id, cast, model, visible: true, flash: 0, poster: 0, lit: 1 });
    [this.pose, this.before, this.goal, this.next] = Array.from({ length: 4 }, () => new Float32Array(model.rest)); // dua pose terakhir yang terlihat, dan dua untuk hitungan
    this.world = new Float32Array(joints.length * 16);
    this.skin = new Float32Array(joints.length * 16);
    this.rows = new Float32Array(joints.length * 12); // isi `skin` per baris, untuk shader
    this.glow = [1, 1, 1];
    this.blend = new Blend(joints.length);
    this.sway = cast.sway && new Sway(model, cast.sway);
    this.wind = BREEZE;
    this.visage = model.face && new Face(model.face, cast.faces); // hanya untuk model yang punya bentuk ekspresi
    this.mood = "calm";    // ekspresi saat klipnya tidak meminta wajah tertentu
    this.reaction = null;  // ekspresi sesaat dan yang menyusul sesudahnya, lihat feel()
    this.coming = null;
    this.watch = null;     // fungsi yang memberi titik dunia [x, y, z] yang sedang dilihat
    this.rest = "Idle";    // klip yang diputar sesudah klip lain selesai
    this.tread = () => {}; // dipanggil tiap kali kakinya menapak, menurut `steps` di data klipnya
    this.step = 0;
    this.put([0, 0, 0], 0);
    this.play(this.rest, 0);
    this.update(0);
  }

  /** Taruh di tempat awal, mulai dari klip diam `rest`. Giliran yang sedang menunggu pemain ini berhenti di situ. */
  place(at, turn, rest = "Idle") {
    this.home = { at: [...at], turn };
    this.put(at, turn);
    Object.assign(this, { strike: null, finish: null, reaction: null, coming: null, rest });
    this.play(this.rest, 0);
  }

  /** Pindah seketika, misalnya saat kamera berganti: tidak berlari, tidak berputar, dan kainnya tidak tersentak. */
  put(at, turn) {
    Object.assign(this, { at: [...at], was: [...at], turn, facing: turn, spin: 0, travel: null, flow: [0, 0] });
    Object.assign(this, { lean: [[0, 0], [0, 0]], heed: [[0, 0], [0, 0]], free: 0 }); // condong dan tolehan: [nilai, laju] per sumbu
    this.sway?.reset();
  }

  /**
   * Mulai klip dari detik ke-`from`, menyambung dari gerakan sekarang selama kira-kira `fade` detik; 0 = langsung.
   * Hasilnya dua janji: saat pukulan kena, dan saat klip selesai.
   */
  play(clip, fade = 0.12, from = 0) {
    if (!this.model.clips[clip]) throw new Error(`${this.id} tidak punya klip "${clip}".`);
    this.strike?.();
    this.finish?.();
    Object.assign(this, { clip, time: from, fade, sinceSwitch: 0, rate: 1, fresh: true });
    if (this.cast.clips[clip].face) this.reaction = this.coming = null;
    if (fade < SUDDEN) this.visage?.show(this.expression, true);
    return {
      impact: new Promise((resolve) => { this.strike = resolve; }),
      end: new Promise((resolve) => { this.finish = resolve; }),
    };
  }

  /**
   * Reaksi sesaat di wajah: menang atas wajah klip sampai `seconds` habis atau klip lain meminta wajahnya sendiri.
   * `after`: baru muncul sekian detik lagi, sampai saat itu wajahnya tetap seperti sekarang.
   */
  feel(face, seconds = 1, after = 0) {
    this.coming = after ? { face, seconds, after } : null;
    if (after) return;
    this.reaction = { face, left: seconds };
    if (!this.sinceSwitch && this.fade < SUDDEN) this.visage?.show(face, true);
  }

  /** Ekspresi saat ini: reaksi sesaat, lalu wajah klipnya, lalu suasana hati. */
  get expression() {
    const { face = [] } = this.cast.clips[this.clip];
    return this.reaction?.face ?? face.findLast(([start]) => this.time >= start)?.[1] ?? this.mood;
  }

  /** Hadapkan ke pemain lain atau titik [x, y, z]. */
  face({ at }) {
    this.turn = Math.atan2(at[0] - this.at[0], at[2] - this.at[2]);
  }

  /**
   * Geser lurus ke [x, z] dalam sekian detik. start dan stop: bagian waktu untuk menambah laju dan untuk melambat.
   * turn: menghadap arah jalannya.
   */
  moveTo([x, z], seconds, { start = 0.25, stop = 0.25, turn = true } = {}) {
    if (turn) this.face({ at: [x, 0, z] });
    return new Promise((arrive) => { this.travel = { from: [...this.at], to: [x, this.at[1], z], seconds, start, stop, spent: 0, arrive }; });
  }

  get progress() {
    return this.time / this.model.clips[this.clip].duration;
  }

  update(dt) {
    this.#travel(dt);
    this.#steer(dt);
    const walked = this.#carry(dt);
    this.flash = Math.max(this.flash - dt * 5, 0);
    if (this.fresh) this.#enter();
    this.#advance(dt, walked);
    [this.pose, this.before] = [this.before, this.pose];
    this.step = dt;
    this.model.sample(this.pose, this.clip, this.time);
    this.blend.apply(this.pose, dt);
    this.#heedWatch(dt);
    this.#solve(dt);
    if (this.visage) this.#emote(dt);
  }

  // ---------------------------------------------------------------- waktu klip

  /** Klip baru mulai: catat selisihnya dari gerakan yang terakhir terlihat, lihat Blend. */
  #enter() {
    this.fresh = false;
    this.model.sample(this.goal, this.clip, this.time);
    this.model.sample(this.next, this.clip, this.time + AHEAD * this.rate);
    this.blend.start(this.pose, this.before, this.step, this.goal, this.next, AHEAD, this.fade);
  }

  /** walked = jarak yang ditempuh badannya di frame ini; klip yang punya `speed` melangkah persis sejauh itu. */
  #advance(dt, walked) {
    const { duration } = this.model.clips[this.clip];
    const { loop, hold, speed, steps = [], loopFrom = duration, impact = duration } = this.cast.clips[this.clip];
    const before = this.progress;
    this.time += speed && walked ? Math.max(walked / speed, dt * SLOWEST) : dt * this.rate;
    for (const at of steps) if (Math.floor(this.progress - at) > Math.floor(before - at)) this.tread();
    this.sinceSwitch += dt;
    if (this.time >= impact) this.strike();
    if (hold && this.time >= loopFrom) this.finish();
    if (this.time < duration) return;
    if (loop) {
      this.time %= duration;
    } else if (hold) { // tidak pernah beku: ujung klipnya diulang, misalnya napasnya
      this.time = loopFrom < duration ? loopFrom + (this.time - loopFrom) % (duration - loopFrom) : duration;
    } else {
      this.play(this.rest, UNWIND);
      this.#enter();
    }
  }

  // ---------------------------------------------------------------- badan

  #travel(dt) {
    if (!this.travel) return;
    const { from, to, seconds, start, stop, arrive } = this.travel;
    this.travel.spent += dt;
    const t = clamp(this.travel.spent / seconds, 0, 1), way = trip(t, start, stop);
    this.at = from.map((value, axis) => mix(value, to[axis], way));
    if (t === 1) {
      this.travel = null;
      arrive();
    }
  }

  /** Berputar ke arah `turn` dengan halus. */
  #steer(dt) {
    const way = [turnBetween(this.turn, this.facing), this.spin];
    this.facing = this.turn + settle(way, 0, STEER, dt);
    this.spin = way[1];
  }

  /** Condongkan badan seperti orang yang menjaga keseimbangan: maju saat berangkat, mundur saat berhenti, ke dalam saat berbelok. */
  #carry(dt) {
    const dx = this.at[0] - this.was[0], dz = this.at[2] - this.was[2];
    this.was = [...this.at];
    if (!dt) return 0;
    this.free = mix(this.free, this.cast.clips[this.clip].free ? 1 : 0, 1 - Math.exp(-9 * dt)); // hanya klip yang mengizinkannya
    const cos = Math.cos(this.facing), sin = Math.sin(this.facing), follow = 1 - Math.exp(-LEAN.rate * dt);
    const [x, z] = [dx, dz].map((step, i) => {
      const gap = step / dt - this.flow[i];
      this.flow[i] += gap * follow;
      return gap * LEAN.gain * this.free;
    });
    settle(this.lean[0], clamp(x * sin + z * cos, -LEAN.most, LEAN.most), LEAN.soft, dt);
    settle(this.lean[1], clamp(z * sin - x * cos, -LEAN.most, LEAN.most), LEAN.soft, dt);
    return Math.hypot(dx, dz);
  }

  /** Kepala ikut menoleh ke yang sedang dilihat, sejauh lehernya wajar. */
  #heedWatch(dt) {
    const target = this.free > 0.01 && this.watch?.(), { yaw, pitch, share, rate } = HEED;
    let left = 0, up = 0;
    if (target) {
      const [x, y, z] = this.#fromHead(target), head = this.model.joints.indexOf("Head") * 16, flat = Math.hypot(x, z);
      const front = Math.atan2(this.skin[head + 8], this.skin[head + 10]) - this.heed[0][0]; // arah kepala menurut klipnya
      const aside = Math.atan2(x, z), near = clamp((radians(125) - Math.abs(aside)) / radians(35), 0, 1); // yang di belakang tidak dikejar
      left = clamp((aside - front) * share, -yaw, yaw) * near;
      up = clamp(Math.atan2(y, flat) * share, -pitch, pitch) * near;
    }
    settle(this.heed[0], left * this.free, rate, dt);
    settle(this.heed[1], up * this.free, rate, dt);
  }

  #solve(dt) {
    const { joints, parents, inverseBind } = this.model, { world, skin, rows, sway } = this, [[turned], [raised]] = this.heed;
    sway?.begin(this.at, this.facing, this.wind, dt);
    for (let joint = 0; joint < joints.length; joint++) {
      const at = joint * 16;
      compose(LOCAL, this.pose, joint * POSE);
      if (parents[joint] < 0) {
        world.set(LOCAL, at);
        turnMatrix(world, at, this.lean[0][0], 0, this.lean[1][0], 4);
      } else {
        multiply(world, at, world, parents[joint] * 16, LOCAL, 0);
      }
      const share = HEED.joints[joints[joint]], strand = sway?.strands[joint];
      if (share) turnMatrix(world, at, -raised * share, turned * share, 0);
      if (strand) {
        if (strand.follow) turnMatrix(world, at, 0, turned * strand.follow, 0);
        sway.bend(joint, world);
      }
      multiply(skin, at, world, at, inverseBind, at);
      for (let row = 0; row < 3; row++) for (let column = 0; column < 4; column++) rows[joint * 12 + row * 4 + column] = skin[at + column * 4 + row];
    }
    // Tulang Glow tidak menggerakkan mesh; gesernya adalah terang kanal cahaya 0, 1, 2
    const glow = joints.indexOf("Glow") * POSE;
    this.glow = [0, 1, 2].map((channel) => Math.max(this.pose[glow + channel], 0) * this.lit);
  }

  // ---------------------------------------------------------------- wajah

  #emote(dt) {
    const { visage, reaction, coming } = this, target = this.watch?.();
    if (reaction && (reaction.left -= dt) <= 0) this.reaction = null;
    if (coming && (coming.after -= dt) <= 0) this.feel(coming.face, coming.seconds);
    visage.show(this.expression);
    visage.update(dt, target && this.#sight(target));
    this.glow[2] = visage.shine;
  }

  /** Arah sebuah titik dunia dilihat dari wajah, [kiri, atas]; null kalau titiknya di belakang kepala. */
  #sight(point) {
    const to = this.#fromHead(point), head = this.model.joints.indexOf("Head") * 16;
    const [left, up, front] = [0, 4, 8].map((column) => to.reduce((sum, value, i) => sum + value * this.skin[head + column + i], 0));
    return front > 0 ? [left / front * GLANCE, up / front * GLANCE] : null;
  }

  /** Titik dunia dilihat dari letak matanya, [kiri, atas, depan] menurut hadap badan. */
  #fromHead(point) {
    const eyes = this.locate("Head", this.cast.eyes), [dx, dy, dz] = point.map((value, i) => value - eyes[i]);
    const cos = Math.cos(this.facing), sin = Math.sin(this.facing);
    return [dx * cos - dz * sin, dy, dx * sin + dz * cos];
  }

  // ---------------------------------------------------------------- letak di dunia

  /** Matriks sebuah tulang relatif ke model, untuk memasang senjata. */
  jointMatrix(name) {
    const at = this.model.joints.indexOf(name) * 16;
    return this.world.subarray(at, at + 16);
  }

  /** Letak di dunia dari titik model (pose diam di Blender) yang ikut sebuah tulang. */
  locate(joint, point) {
    return this.toWorld(transformPoint(this.skin, this.model.joints.indexOf(joint) * 16, point));
  }

  toWorld([x, y, z]) {
    const cos = Math.cos(this.facing), sin = Math.sin(this.facing);
    return [this.at[0] + x * cos + z * sin, this.at[1] + y, this.at[2] - x * sin + z * cos];
  }
}

const LOCAL = new Float32Array(16);
