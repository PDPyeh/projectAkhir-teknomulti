// Etalase penampil aset: satu arena kecil dengan semua pemain, atau satu pemain/benda saja di tengah.
import { radians } from "../engine/math.js";
import { Renderer } from "../engine/renderer.js";
import { buildChunks, buildSky } from "../world/pieces.js";
import { Orbit } from "./orbit.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)");

export class Showcase {
  /** layout: isi berkas arena; actors dan props: { id: ... } */
  constructor(parent, { layout, kit, actors, props }) {
    Object.assign(this, { layout, actors, props });
    this.orbit = new Orbit(layout.camera.fov);
    this.insets = { top: 0, right: 0, bottom: 0, left: 0 };
    this.shown = null; // null = seluruh arena, selain itu id pemain atau benda
    this.near = false; // dekat ke wajah
    for (const actor of Object.values(actors)) actor.watch = () => (this.near ? this.renderer.view?.eye : null); // dari dekat, ia menatap kamera
    const pieces = layout.pieces.flatMap(({ piece, at, y = 0, turn = 0 }) => at.map(([x, z, own = turn]) => ({ piece, x, y, z, turn: own })));
    this.city = buildChunks(kit, pieces);
    this.renderer = new Renderer(parent, "Panggung 3D. Geser atau tekan panah untuk memutar, cubit untuk mendekat.");
    this.renderer.scene = { sky: layout.sky, light: layout.light, ...buildSky(layout.sky), ...this.city, props: [], actors: Object.values(actors), effects: [] };
    this.renderer.update = (dt) => this.#update(dt);
    this.ready = this.renderer.ready.then(() => this.orbit.listen(this.renderer.canvas, () => this.#fit()));
  }

  /**
   * Tampilkan seluruh arena (null) atau satu pemain/benda di tengah panggung; `near` = dekat ke wajahnya.
   * Giliran yang sedang jalan ditinggalkan.
   */
  show(id, near = false) {
    Object.assign(this, { shown: id, near });
    const taken = { hero: 0, enemy: 0 };
    for (const actor of Object.values(this.actors)) {
      const slot = this.layout.slots[actor.cast.side][taken[actor.cast.side]++];
      actor.visible = id === null || id === actor.id;
      actor.mood = "calm";
      if (id === null) actor.place([slot.at[0], 0, slot.at[1]], radians(slot.turn));
      else actor.place([0, 0, 0], 0);
    }
    const { cast, parts } = this.props[id] ?? { parts: {} };
    this.renderer.scene.props = Object.values(parts).map((mesh, i, { length }) =>
      ({ mesh, at: [(i - (length - 1) / 2) * cast.gap, cast.height, 0], glow: [1, 1, 1], rim: 1, visible: true }));
    if (!calm.matches && !near) this.renderer.dim = 0; // lampu kota berkedip sekejap saat pemain berganti
    this.frame();
  }

  /** Bidik ulang; panggil juga saat ukuran layar atau tombol berubah. */
  frame() {
    const { camera } = this.layout;
    this.orbit.look(this.shown === null ? camera[innerWidth > innerHeight ? "wide" : "tall"] : this.#portrait());
    this.#fit();
  }

  #fit() {
    this.orbit.fit(innerWidth, innerHeight, this.insets);
  }

  #portrait() {
    if (this.near) return { at: [0, this.actors[this.shown].cast.eyes[1] - 0.02, 0], size: [0.46, 0.54], yaw: -14, pitch: 0 };
    const { min, max } = this.actors[this.shown]?.model.box ?? this.props[this.shown].box;
    const top = max[1] + (this.props[this.shown]?.cast.height ?? 0); // dari tanah, supaya yang terbang tetap terlihat saat jatuh
    return { at: [0, top / 2, 0], size: [Math.max(max[0] - min[0], max[2] - min[2]) * 1.15, top * 1.12], yaw: 24, pitch: 6 };
  }

  #update(dt) {
    const { renderer, orbit } = this;
    renderer.dim = Math.min(renderer.dim + dt * 4, 1);
    for (const actor of Object.values(this.actors)) {
      if (!actor.visible) continue;
      const { speed = 0 } = actor.travel ? {} : actor.cast.clips[actor.clip]; // lari di tempat: anginnya yang datang dari depan
      actor.wind = [0.55 - Math.sin(actor.facing) * speed, 0, 0.35 - Math.cos(actor.facing) * speed];
      actor.update(dt);
    }
    for (const prop of renderer.scene.props) prop.glow[0] = 1.6 + Math.sin(renderer.clock * 1.7) * 0.6;
    const eye = orbit.update(dt), { x, y, z } = orbit.now;
    renderer.view = { eye, at: [x, y, z], up: [0, 1, 0], fov: orbit.fov, shift: orbit.shift };
  }
}
