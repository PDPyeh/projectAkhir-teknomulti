// Kendali jelajah: joystick muncul di bawah jempol kiri, geser di tempat lain memutar kamera, dan papan ketik di komputer.
import { clamp } from "../engine/math.js";
import { el } from "./dom.js";

const REACH = 56; // jarak penuh joystick dalam piksel
const KEYS = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };

export class Controls {
  /** surface: elemen yang disentuh; on: { look(dx, dy), press(tombol) } */
  constructor(surface, on) {
    this.on = on;
    this.active = false;
    this.held = new Set();
    this.stick = [0, 0];
    this.knob = el("i");
    this.pad = el("div.stick", { aria: { hidden: "true" } }, [this.knob]);
    document.querySelector("#hud").append(this.pad);
    this.thumb = null;
    this.eye = null;

    surface.addEventListener("pointerdown", (event) => {
      if (!this.active) return;
      const left = event.clientX < innerWidth * 0.45 && event.clientY > innerHeight * 0.3;
      surface.setPointerCapture(event.pointerId);
      if (left && !this.thumb) this.#hold(event);
      else if (!this.eye) this.eye = { id: event.pointerId, x: event.clientX, y: event.clientY };
    });
    surface.addEventListener("pointermove", (event) => {
      if (event.pointerId === this.thumb?.id) this.#steer(event);
      if (event.pointerId !== this.eye?.id) return;
      this.on.look((event.clientX - this.eye.x) * 0.0062, (event.clientY - this.eye.y) * 0.0045);
      Object.assign(this.eye, { x: event.clientX, y: event.clientY });
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
      surface.addEventListener(type, (event) => {
        if (event.pointerId === this.thumb?.id) this.#letGo();
        if (event.pointerId === this.eye?.id) this.eye = null;
      });
    }
    addEventListener("keydown", (event) => {
      if (event.code in KEYS && this.active) {
        event.preventDefault();
        this.held.add(event.code);
      }
      if (!event.repeat) this.on.press(event);
    });
    addEventListener("keyup", (event) => this.held.delete(event.code));
    addEventListener("blur", () => this.held.clear());
  }

  #hold({ pointerId, clientX, clientY }) {
    this.thumb = { id: pointerId, x: clientX, y: clientY };
    this.pad.classList.add("held");
    this.pad.style.setProperty("--x", `${clientX}px`);
    this.pad.style.setProperty("--y", `${clientY}px`);
  }

  #steer({ clientX, clientY }) {
    const dx = clientX - this.thumb.x, dy = clientY - this.thumb.y, far = Math.hypot(dx, dy) || 1, pull = Math.min(far, REACH) / far;
    this.stick = [dx * pull / REACH, dy * pull / REACH];
    this.knob.style.transform = `translate(${dx * pull}px, ${dy * pull}px)`;
  }

  #letGo() {
    this.thumb = null;
    this.stick = [0, 0];
    this.pad.classList.remove("held");
    for (const name of ["--x", "--y"]) this.pad.style.removeProperty(name);
    this.knob.style.transform = "";
  }

  /** Lepaskan semua, misalnya saat masuk pertarungan atau menu. */
  enable(state) {
    this.active = state;
    this.held.clear();
    this.eye = null;
    this.#letGo();
  }

  /** Arah jalan: kanan positif, bawah positif. */
  get direction() {
    const keys = [...this.held].map((code) => KEYS[code]);
    const x = clamp(keys.reduce((sum, [dx]) => sum + dx, 0), -1, 1), y = clamp(keys.reduce((sum, [, dy]) => sum + dy, 0), -1, 1);
    if (!x && !y) return this.stick;
    const far = Math.hypot(x, y);
    return [x / far, y / far];
  }
}
