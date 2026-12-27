// Kamera orbit: memutari satu titik, menyusul tujuannya dengan halus, bisa diputar jari, mouse, atau panah.
import { clamp, mix, radians } from "../engine/math.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)");

export class Orbit {
  constructor(fov) {
    this.fov = radians(fov);
    this.now = { x: 0, y: 1, z: 0, yaw: 0, pitch: 0, distance: 8 };
    this.goal = { ...this.now };
    this.shift = [0, 0];
    this.zoom = 1;
  }

  /** Bidik `shot`: { at: [x, y, z], size: [lebar, tinggi], yaw, pitch, swing } dalam meter dan derajat. */
  look(shot) {
    this.shot = shot;
    this.zoom = 1;
    const [x, y, z] = shot.at;
    const turns = Math.round((this.now.yaw - radians(shot.yaw)) / (Math.PI * 2)); // lewat arah putar terdekat
    Object.assign(this.goal, { x, y, z, yaw: radians(shot.yaw) + turns * Math.PI * 2, pitch: radians(shot.pitch) });
    this.middle = this.goal.yaw;
  }

  /** Atur jarak supaya bidikan muat di bagian layar yang tidak tertutup tombol. */
  fit(width, height, { top, right, bottom, left }) {
    const reach = Math.tan(this.fov / 2);
    const [w, h] = this.shot.size;
    const forHeight = h / 2 / reach * height / (height - top - bottom);
    const forWidth = w / 2 / (reach * width / height) * width / (width - left - right);
    this.goal.distance = Math.max(forHeight, forWidth) * this.zoom;
    this.shiftGoal = [(left - right) / width, (bottom - top) / height];
  }

  /** Maju satu frame; hasilnya letak mata kamera. */
  update(dt) {
    const t = calm.matches ? 1 : 1 - Math.exp(-dt * 7);
    for (const key in this.now) this.now[key] = mix(this.now[key], this.goal[key], t);
    this.shift = this.shift.map((value, i) => mix(value, this.shiftGoal[i], t));
    const { x, y, z, yaw, pitch, distance } = this.now;
    return [
      x + Math.sin(yaw) * Math.cos(pitch) * distance,
      Math.max(y + Math.sin(pitch) * distance, 0.25),
      z + Math.cos(yaw) * Math.cos(pitch) * distance,
    ];
  }

  turn(yaw, pitch) {
    const swing = radians(this.shot.swing ?? 1e4);
    this.goal.yaw = clamp(this.goal.yaw + yaw, this.middle - swing, this.middle + swing);
    this.goal.pitch = clamp(this.goal.pitch + pitch, -0.12, 1.1);
  }

  /** Hubungkan ke elemen; `changed` dipanggil saat zoom berubah. */
  listen(element, changed) {
    const fingers = new Map();
    const spread = () => {
      const [a, b] = [...fingers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const zoomBy = (ratio) => {
      this.zoom = clamp(this.zoom * ratio, 0.4, 1.5);
      changed();
    };
    element.addEventListener("pointerdown", (event) => {
      element.setPointerCapture(event.pointerId);
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    });
    element.addEventListener("pointermove", (event) => {
      const finger = fingers.get(event.pointerId);
      if (!finger) return;
      const before = fingers.size === 2 ? spread() : 0;
      const dx = event.clientX - finger.x, dy = event.clientY - finger.y;
      Object.assign(finger, { x: event.clientX, y: event.clientY });
      if (fingers.size === 1) this.turn(-dx * 0.008, dy * 0.006);
      if (fingers.size === 2) zoomBy(before / spread());
    });
    for (const type of ["pointerup", "pointercancel"]) element.addEventListener(type, (event) => fingers.delete(event.pointerId));
    element.addEventListener("wheel", (event) => {
      event.preventDefault();
      zoomBy(Math.exp(event.deltaY * 0.001));
    }, { passive: false });
    element.addEventListener("keydown", (event) => {
      const step = { ArrowLeft: [0.15, 0], ArrowRight: [-0.15, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[event.key];
      if (!step) return;
      event.preventDefault();
      this.turn(...step);
    });
  }
}
