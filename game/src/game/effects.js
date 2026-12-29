// Efek: percikan, petir, tebasan, gelombang, dan kilatan cahaya. Di sini hanya angkanya; geraknya dihitung shader.
import { linear, mix } from "../engine/math.js";
import { sound } from "../engine/sound.js";

const rgb = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const HUES = {
  bara: ["FFD08A", "E0472B"], api: ["FF9A3C", "D22A12"], setrum: ["FFF6C4", "FFC23A"], hujan: ["D6F1FF", "4C9BD6"],
  hangat: ["FFE2B0", "FF9A4A"], marka: ["FFFFFF", "ECE6D6"], debu: ["6E6A78", "2C3044"],
  kedip: ["C8FFE8", "39C79A"], tiang: ["FFE0A0", "E0902B"], simpang: ["FFC4A0", "E03A2B"],
};

export class Effects {
  constructor() {
    this.list = [];
  }

  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const effect = this.list[i];
      effect.age += dt;
      if (effect.age >= effect.life) this.list.splice(i, 1);
      else effect.tick(effect.age, effect.age / effect.life);
    }
  }

  #add(effect) {
    this.list.push({ age: 0, tick() {}, ...effect });
    this.list.at(-1).tick(0, 0);
  }

  /** Serpihan wajik yang menyembur dari satu titik. spread 0 = searah `aim`, 1 = segala arah. */
  burst(from, hue, { aim = [0, 1, 0], speed = 4, spread = 1, gravity = 6, drag = 2, size = [0.07, 0.01], streak = 0.02, life = 0.6, delay = 0.05, radius = 0.1, part = 1, power = 1 } = {}) {
    const [a, b] = HUES[hue].map(rgb), spawn = [0, delay, radius, part];
    this.#add({
      kind: "burst", life: life + delay, tick: (age) => { spawn[0] = age; },
      uniforms: { uFrom: from, uAim: aim, uMotion: [speed, spread, gravity, drag], uShape: [...size, streak, life], uSpawn: spawn, uHueA: a, uHueB: b, uPower: power },
    });
  }

  /** Kilatan cahaya yang ikut menerangi sekitarnya. */
  light(at, hue, { power = 4, reach = 7, size = 2, life = 0.35 } = {}) {
    const color = linear(HUES[hue][0]);
    let left = 1;
    this.#add({ life, tick: (_, t) => { left = (1 - t) ** 2; }, glow: () => [{ at, reach, size, color, power: power * left }] });
  }

  bolt(from, to, hue, { width = 0.09, loose = 0.5, life = 0.22, power = 1.3 } = {}) {
    const [a, b] = HUES[hue].map(rgb), spawn = [Math.random() * 9, 0, 0, 0], start = spawn[0], uniforms = { uFrom: from, uAim: to, uShape: [width, loose, 0, 0], uSpawn: spawn, uHueA: a, uHueB: b, uPower: power };
    this.#add({ kind: "bolt", life, uniforms, tick: (age, t) => { spawn[0] = start + age; uniforms.uPower = power * (1 - t * t); } });
  }

  /** Sapuan dari sudut `from` ke `to`, minus = kanan pemain; `lead` = bagian yang sudah tersapu saat efeknya muncul. */
  arc(place, hue, { inner = 0.7, outer = 1.9, from = -1.5, to = 1.5, lead = 0, life = 0.26, power = 1.2 } = {}) {
    const [a, b] = HUES[hue].map(rgb), spawn = [0, 0, 0, 0];
    this.#add({ kind: "arc", place, life, tick: (_, t) => { spawn[0] = mix(lead, 1, t); }, uniforms: { uShape: [inner, outer, from, to], uSpawn: spawn, uHueA: a, uHueB: b, uPower: power } });
  }

  /** Gelombang melebar di tanah. */
  ring([x, y, z], hue, { size = 3, life = 0.5, power = 0.9 } = {}) {
    const [a, b] = HUES[hue].map(rgb), shape = [0, 0.1, 0, Math.PI * 2], spawn = [0, 1, 0, 0];
    this.#add({
      kind: "arc", place: { at: [x, y + 0.04, z] }, life, uniforms: { uShape: shape, uSpawn: spawn, uHueA: a, uHueB: b, uPower: power },
      tick: (_, t) => { shape[1] = 0.1 + size * (1 - (1 - t) ** 3); shape[0] = shape[1] * 0.55; spawn[0] = t; },
    });
  }

  // ---------------------------------------------------------------- rangkaian siap pakai

  /** Sapuan pedang di depan pemain, mengikuti ayunan klip Slash: dari atas bahu kanan ke bawah kiri. Saat pukulannya kena, bilahnya persis di depan. */
  slash({ at, facing }, { roll = -0.76, pitch = -0.28, height = 1.0, size = 1.75, power = 2 } = {}) {
    this.arc({ at: [at[0], at[1] + height, at[2]], turn: facing, roll, pitch }, "bara", { inner: size * 0.35, outer: size, from: -1.7, to: 1.3, lead: 0.28, power });
  }

  sparks(at, hue, aim, strong = 1) {
    this.burst(at, hue, { aim, speed: 7 * strong, spread: 0.55, gravity: 9, drag: 3, size: [0.05 * strong, 0.01], streak: 0.09, life: 0.42, part: Math.min(0.5 * strong, 1), power: 1.4 });
    this.light(at, hue, { power: 3 * strong, reach: 6, size: 1.3 * strong, life: 0.22 });
  }

  fire([x, y, z]) {
    sound.play("fire");
    this.burst([x, y + 0.7, z], "api", { speed: 5.5, spread: 0.85, gravity: -3, drag: 3.2, size: [0.20, 0.02], life: 0.75, delay: 0.12, radius: 0.35, power: 1.1 });
    this.burst([x, y + 0.4, z], "api", { aim: [0, 1, 0], speed: 6.5, spread: 0.3, gravity: 1, drag: 1.6, size: [0.05, 0.01], streak: 0.05, life: 1.1, delay: 0.25, radius: 0.5, part: 0.7, power: 1.3 });
    this.light([x, y + 1.1, z], "api", { power: 7, reach: 9, size: 3.2, life: 0.8 });
    this.ring([x, y, z], "api", { size: 3.2 });
  }

  thunder([x, y, z]) {
    sound.play("thunder");
    this.bolt([x + 1.2, y + 8, z - 0.6], [x, y + 0.6, z], "setrum", { width: 0.13, loose: 0.38, life: 0.34 });
    this.bolt([x - 1.6, y + 8, z + 0.4], [x, y + 0.9, z], "setrum", { width: 0.06, loose: 0.5, life: 0.26 });
    this.sparks([x, y + 0.9, z], "setrum", [0, 1, 0], 1.1);
    this.light([x, y + 1.4, z], "setrum", { power: 9, reach: 11, size: 3, life: 0.35 });
    this.ring([x, y, z], "setrum", { size: 2.6, life: 0.4 });
  }

  rain([x, y, z]) {
    sound.play("rain");
    for (let i = 0; i < 3; i++) {
      this.burst([x + (i - 1) * 0.5, y + 6.5, z + (i % 2) * 0.5], "hujan", { aim: [0.04, -1, 0.02], speed: 26, spread: 0.02, gravity: 10, drag: 0.6, size: [0.022, 0.022], streak: 0.035, life: 0.5, delay: 0.55, radius: 1.2, power: 0.9 });
    }
    this.burst([x, y + 0.08, z], "hujan", { aim: [0, 1, 0], speed: 3.4, spread: 0.35, gravity: 12, drag: 0.5, size: [0.035, 0.01], life: 0.4, delay: 0.7, radius: 1.1, power: 0.9 });
    this.light([x, y + 1.5, z], "hujan", { power: 3.5, reach: 8, size: 2.2, life: 0.9 });
    for (const size of [2.0, 3.0]) this.ring([x, y, z], "hujan", { size, life: 0.35 + size * 0.15, power: 0.6 });
  }

  /** Bara hangat naik di sekitar pemain, untuk pemulihan. */
  warmth([x, y, z], hue = "hangat") {
    this.burst([x, y + 0.2, z], hue, { aim: [0, 1, 0], speed: 2.4, spread: 0.12, gravity: -0.6, drag: 0.8, size: [0.05, 0.012], life: 1.1, delay: 0.5, radius: 0.62, power: 1.1 });
    this.light([x, y + 1, z], hue, { power: 2.6, reach: 5, size: 1.8, life: 1.1 });
  }

  slam([x, y, z], hue) {
    sound.play("slam");
    this.ring([x, y, z], hue, { size: 3.6, life: 0.45 });
    this.burst([x, y + 0.1, z], "debu", { aim: [0, 0.4, 0], speed: 5, spread: 0.75, gravity: 5, drag: 3.5, size: [0.16, 0.05], life: 0.6, radius: 0.5, power: 0.7 });
  }

  /** Monster buyar jadi serpihan cahaya yang naik. */
  scatter([x, y, z], hue, height = 1.2) {
    sound.play("scatter");
    this.burst([x, y + height * 0.6, z], hue, { speed: 3.2, spread: 0.9, gravity: -2.4, drag: 1.8, size: [0.13, 0.01], life: 1.5, delay: 0.35, radius: height * 0.45, power: 1.2 });
    this.burst([x, y + height * 0.5, z], "marka", { speed: 6, spread: 1, gravity: 3, drag: 3, size: [0.04, 0.01], streak: 0.05, life: 0.7, radius: 0.3, part: 0.6 });
    this.light([x, y + height * 0.7, z], hue, { power: 8, reach: 10, size: 3.4, life: 1.2 });
    this.ring([x, y, z], hue, { size: 4, life: 0.7 });
  }
}

/** Lampu tua dinyalakan: berkedip dua kali, baru terang. set(0-1) dipanggil tiap frame. */
export function flickerOn(clock, set, delay = 0) {
  const total = delay + 0.7;
  return clock.tween(total, (t) => {
    const age = t * total - delay;
    set(age < 0 ? 0 : age < 0.10 ? 1 : age < 0.24 ? 0.1 : age < 0.32 ? 0.8 : age < 0.5 ? 0.2 : 1);
  });
}
