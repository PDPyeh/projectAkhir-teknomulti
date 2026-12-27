// Wajah satu pemain: mencampur bentuk alis, mata, dan mulut menuju ekspresi yang diminta, lalu menambah kedipan dan lirikan.
import { approach, clamp } from "./math.js";

const RATE = 20;       // cepatnya wajah berganti, per detik; bisa diatur per ekspresi lewat `rate`
const BLINK = 0.16;    // lama satu kedipan, dalam detik
const STARE = 0.8;     // ekspresi yang baru berganti tidak berkedip selama ini, supaya terbaca dulu
const CLOSED = ["eyes_shut", "eyes_happy", "eyes_squeeze"];
const LOOKS = [["look_left", 0, 1], ["look_right", 0, -1], ["look_up", 1, 1], ["look_down", 1, -1]]; // bentuk, sumbu, arah
const between = (low, high) => low + Math.random() * (high - low);

export class Face {
  /**
   * form: { mesh, shapes } dari Model. faces: ekspresi di data/cast.json, tiap ekspresi berisi (semua opsional):
   *   shapes  { bentuk: 0-1 }          look    [kiri, atas] arah lirikan, -1 sampai 1; tanpa ini mata bebas
   *   shine   terang iris              breath  0-1, sejauh mana mulutnya ikut terengah
   *   rate    cepatnya wajah berganti ke ekspresi ini
   */
  constructor({ mesh, shapes }, faces) {
    this.faces = faces;
    this.rest = mesh.position;
    this.mesh = { ...mesh, position: Float32Array.from(mesh.position) }; // salinan sendiri, karena titiknya bergerak
    this.shapes = Object.entries(shapes).map(([name, shift]) => ({ name, shift, spots: Uint16Array.from(shift.keys()).filter((i) => shift[i]) }));
    this.weights = Object.fromEntries(this.shapes.map(({ name }) => [name, 0])); // tanpa kedipan dan lirikan
    this.drawn = {};
    this.look = [0, 0];
    this.glance = [0, 0];
    this.shine = 0;
    this.clock = 0;
    this.nextBlink = between(1, 3);
    this.nextGlance = 0;
    this.moved = false;
    this.show("calm", true);
  }

  /** Minta sebuah ekspresi; `now` = langsung jadi, tanpa peralihan. */
  show(name, now = false) {
    if (!this.faces[name]) throw new Error(`Ekspresi "${name}" tidak ada.`);
    if (name !== this.name) this.nextBlink = Math.max(this.nextBlink, this.clock + STARE);
    this.name = name;
    if (now) this.#settle(1);
  }

  /** Dekatkan semua bobot ke ekspresi yang diminta sebanyak t (0-1). */
  #settle(t) {
    const { shapes = {}, shine = 0 } = this.faces[this.name];
    for (const name in this.weights) this.weights[name] += ((shapes[name] ?? 0) - this.weights[name]) * t;
    this.shine += (shine - this.shine) * t;
  }

  /** sight: arah [kiri, atas] dari benda yang sedang dilihat, atau null kalau matanya bebas. */
  update(dt, sight = null) {
    const { rate = RATE, look, breath = 0 } = this.faces[this.name];
    this.clock += dt;
    this.#settle(1 - Math.exp(-rate * dt));
    if (this.clock > this.nextGlance) { // mata yang bebas sesekali melirik
      this.nextGlance = this.clock + between(0.9, 3.2);
      this.glance = Math.random() < 0.45 ? [0, 0] : [between(-0.45, 0.45), between(-0.25, 0.15)];
    }
    const aim = look ?? sight ?? this.glance;
    this.look = this.look.map((value, axis) => approach(value, clamp(aim[axis], -1, 1), 24, dt));
    this.#shape(this.#blink(), 1 - breath * (0.5 - 0.5 * Math.cos(this.clock * 6.6)));
  }

  /** 0 terbuka, 1 terpejam. */
  #blink() {
    const spent = this.clock - this.nextBlink;
    if (spent > BLINK) this.nextBlink = this.clock + (Math.random() < 0.15 ? 0.08 : between(1.8, 5)); // kadang berkedip dua kali
    return spent > 0 && spent < BLINK ? Math.min(Math.sin(spent / BLINK * Math.PI) * 1.5, 1) : 0;
  }

  /** Hitung letak tiap titik dari semua bobot. */
  #shape(blink, breath) {
    const now = { ...this.weights };
    blink *= 1 - now.eyes_wide; // yang kaget tidak berkedip
    const open = 1 - Math.min(CLOSED.reduce((sum, name) => sum + now[name], 0), 1);
    for (const name in now) {
      if (name.startsWith("eyes_")) now[name] *= 1 - blink;
      if (name.startsWith("mouth_")) now[name] *= breath;
    }
    now.eyes_shut += blink;
    for (const [name, axis, way] of LOOKS) now[name] = Math.max(this.look[axis] * way, 0) * open * (1 - blink);
    if (Object.keys(now).every((name) => Math.abs(now[name] - this.drawn[name]) < 0.002)) return;
    const { position } = this.mesh;
    position.set(this.rest);
    for (const { name, shift, spots } of this.shapes) {
      const weight = now[name];
      if (weight > 0.001) for (const i of spots) position[i] += shift[i] * weight;
    }
    this.drawn = now;
    this.moved = true;
  }
}
