// Sutradara kamera. Tiap bidikan ditulis sebagai "apa yang harus terlihat"; jaraknya menyesuaikan layar tegak maupun mendatar.
import { clamp, mix, radians, turnBetween } from "./math.js";
import { viewport } from "./viewport.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)");
export const glide = (t) => 1 - (1 - t) ** 3;                              // cepat lalu mengendap
export const sweep = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2); // mengayun
export const tall = () => viewport.height > viewport.width;                // layar tegak

export class Director {
  #travel = null;

  constructor() {
    this.now = { x: 0, y: 1, z: 0, yaw: 0, pitch: 0.1, distance: 5, roll: 0, fov: 0.8, right: 0, up: 0 };
    this.shot = { at: [0, 1, 0], size: [3, 3], yaw: 0, pitch: 6 };
    this.block = null; // (at, eye) => 0-1, sejauh mana kamera boleh mundur sebelum menembus bangunan
    this.steady = false; // pemain mematikan getaran lewat menu Sistem
    this.trauma = 0;
    this.clock = 0;
    this.frame();
    addEventListener("resize", () => this.frame(this.measure));
  }

  /** Bagian layar yang tertutup tombol, dalam piksel. `measure` dipanggil lagi tiap ukuran layar berubah, misalnya saat HP diputar. */
  frame(measure = () => ({})) {
    this.measure = measure;
    this.insets = { top: 0, right: 0, bottom: 0, left: 0, ...measure() };
  }

  /**
   * shot, atau fungsi yang menghasilkannya tiap frame supaya mengikuti pemain yang bergerak:
   *   at     titik yang dibidik            size   [lebar, tinggi] yang harus muat, dalam meter
   *   yaw    arah kamera dari titik itu    pitch  derajat dari atas    roll  miring    fov  derajat
   */
  cut(shot) {
    this.shot = shot;
    this.#travel?.done();
    this.#travel = null;
    this.now = this.#solve(this.#aim(0)); // langsung pindah, supaya go() sesudahnya berangkat dari sini
  }

  /** `lift`: seberapa tinggi kamera melompat di tengah jalan, dalam meter, untuk melewati atap. */
  go(shot, seconds = 0.7, ease = glide, lift = 0) {
    this.#travel?.done();
    this.shot = shot;
    return new Promise((done) => { this.#travel = { from: { ...this.now }, spent: 0, seconds: calm.matches ? 0.01 : seconds, ease, lift, done }; });
  }

  /** Jarak kamera untuk sebuah bidikan, dalam meter. */
  distanceFor(shot) {
    return this.#solve(shot).distance;
  }

  shake(power) {
    if (!calm.matches && !this.steady) this.trauma = Math.min(this.trauma + power, 1);
  }

  #aim(dt) {
    return typeof this.shot === "function" ? this.shot(dt) : this.shot;
  }

  /** Hitung jarak dan geseran supaya bidikan muat di bagian layar yang bebas. */
  #solve({ at, size, yaw = 0, pitch = 0, roll = 0, fov = 42, distance }) {
    const { top, right, bottom, left } = this.insets, { width, height } = viewport;
    const angle = radians(tall() ? Math.min(fov * 1.22, 74) : fov), reach = Math.tan(angle / 2);
    const forHeight = size && size[1] / 2 / reach * height / Math.max(height - top - bottom, 80);
    const forWidth = size && size[0] / 2 / (reach * width / height) * width / Math.max(width - left - right, 80);
    return {
      x: at[0], y: at[1], z: at[2], yaw: radians(yaw), pitch: radians(pitch), roll: radians(roll), fov: angle,
      distance: distance ?? Math.max(forHeight, forWidth), right: (left - right) / width, up: (bottom - top) / height,
    };
  }

  /** Maju satu frame; hasilnya `view` untuk Renderer. */
  update(dt) {
    this.clock += dt;
    this.trauma = Math.max(this.trauma - dt * 1.9, 0);
    const goal = this.#solve(this.#aim(dt));
    if (this.#travel) {
      const { from, seconds, ease, lift, done } = this.#travel;
      const spent = this.#travel.spent += dt, t = ease(clamp(spent / seconds, 0, 1));
      for (const key in goal) this.now[key] = mix(from[key], goal[key], t);
      this.now.yaw = from.yaw + turnBetween(from.yaw, goal.yaw) * t;
      this.now.distance = Math.exp(mix(Math.log(from.distance), Math.log(goal.distance), t));
      const hop = Math.sin(Math.PI * t);
      this.now.y += lift * hop;
      if (lift) this.now.pitch += 0.6 * hop;
      if (spent >= seconds) {
        this.#travel = null;
        done();
      }
    } else {
      this.now = goal;
    }
    return this.#view();
  }

  #view() {
    const { x, y, z, fov, right, up } = this.now, jolt = this.trauma ** 2, t = this.clock;
    const noise = (speed, seed) => Math.sin(t * speed + seed) * 0.6 + Math.sin(t * speed * 2.3 + seed * 5) * 0.4;
    const alive = calm.matches ? 0 : 0.0045; // goyangan tangan yang nyaris tak terasa, supaya gambar diam tetap hidup
    const yaw = this.now.yaw + noise(0.7, 1) * alive + noise(47, 2) * jolt * 0.035;
    const pitch = this.now.pitch + noise(0.9, 3) * alive + noise(53, 4) * jolt * 0.035;
    const roll = this.now.roll + noise(41, 5) * jolt * 0.05;
    const arm = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    const at = [x, y, z], place = (distance) => at.map((value, i) => value + arm[i] * distance);
    let eye = place(this.now.distance);
    if (this.block) eye = place(Math.max(this.now.distance * this.block(at, eye) - 0.25, 0.6));
    eye[1] = Math.max(eye[1], 0.22);
    // Atas layar: tegak lurus arah pandang, lalu diputar sebesar roll
    const side = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const top = [-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch)];
    const upward = top.map((value, i) => value * Math.cos(roll) + side[i] * Math.sin(roll));
    return { eye, at, up: upward, fov, shift: [right, up] };
  }
}
