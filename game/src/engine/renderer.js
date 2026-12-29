// Juru gambar: satu kanvas p5 untuk permainan dan penampil aset. Isinya ditentukan `scene`, sudut pandangnya `view`.
// Yang padat digambar Solids; p5 memegang kanvas, kamera, dan semua yang tembus pandang.
import { Bloom } from "./bloom.js";
import { burstGeometry, haloGeometry, ribbonGeometry, shadowGeometry } from "./geometry.js";
import { DIM } from "./lightmap.js";
import { clamp, linear } from "./math.js";
import { Pace, limitFor } from "./pace.js";
import { BLOBS, CHANNELS, DOTS, createShaders } from "./shaders.js";
import { Solids } from "./solids.js";
import { viewport } from "./viewport.js";

const OWN_LAMPS = 2; // cahaya pemain dan efek yang ikut menerangi sekitarnya, dari yang terkuat

export class Renderer {
  /**
   * scene: { sky, light, dome, floor, chunks, lamps, props, actors, effects }
   *   chunks   [{ mesh, at, radius }] bagian kota yang diam
   *   lamps    [{ at, color, reach, power, ... , of }] semua lampu; `of` = benda pemiliknya kalau bisa padam
   *   props    [{ mesh, at, turn, glow, visible, reach }] benda yang bisa berubah
   * view: { eye, at, up, fov, shift }
   * update(dt) dipanggil sebelum tiap gambar, drawn() sesudahnya, dan paced(pace) tiap detik.
   */
  constructor(parent, label) {
    Object.assign(this, { scene: null, view: null, update() {}, drawn() {}, resized() {}, paced() {} });
    this.clock = 0;
    this.dim = 1;  // terang seluruh lampu kota, 0-1
    this.wash = [0, 0, 0, 0];
    this.sharp = Math.min(devicePixelRatio, 2);
    this.pace = new Pace(this.sharp);
    this.blurred = false; // gambarnya sedang diburamkan CSS
    this.glows = []; // cahaya yang berpindah, diisi ulang tiap gambar
    this.near = [];  // bagian kota yang masuk layar
    this.ready = new Promise((resolve) => {
      window.p5.disableFriendlyErrors = true;
      this.sketch = new window.p5((p) => {
        p.setup = () => {
          this.#setup(p, label);
          resolve();
        };
        p.draw = () => this.#draw(p);
        p.windowResized = () => {
          p.resizeCanvas(viewport.width, viewport.height);
          this.resized();
        };
      }, parent);
    });
  }

  #setup(p, label) {
    p.pixelDensity(this.sharp);
    p.createCanvas(1, 1, p.WEBGL);
    p.setAttributes({ preserveDrawingBuffer: false, stencil: false }); // hemat satu salinan layar penuh tiap gambar; p5 mengganti kanvasnya di sini
    p.resizeCanvas(viewport.width, viewport.height);
    this.canvas = p.canvas;
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute("role", "img");
    this.canvas.setAttribute("aria-label", label);
    this.gl = p.drawingContext;
    this.#ownBlending();
    this.bloom = new Bloom(this.gl, this.glassy);
    this.solids = new Solids(this.gl);
    this.shaders = createShaders(p);
    this.camera = p.createCamera();
    p.setCamera(this.camera);
    p.noStroke();
    this.shadow = shadowGeometry();
    this.halo = { glow: Array(CHANNELS).fill(0), at: Array(DOTS * 4).fill(0), hue: Array(DOTS * 3).fill(0) };
    this.blob = { at: Array(BLOBS * 4).fill(0), dark: Array(BLOBS).fill(0) };
    this.effectShapes = { burst: burstGeometry(90), bolt: ribbonGeometry(14, -1, 3), arc: ribbonGeometry(28) };
    const beat = (now) => {
      const hertz = this.pace.tick(now);
      if (hertz) p.frameRate(limitFor(hertz));
      requestAnimationFrame(beat);
    };
    requestAnimationFrame(beat);
  }

  /** p5 menyalakan sendiri blending dan tulis-kedalaman di tengah gambar; di sini keduanya hanya diatur lewat this.glassy. */
  #ownBlending() {
    const { gl } = this, set = { mask: gl.depthMask.bind(gl), on: gl.enable.bind(gl), off: gl.disable.bind(gl) };
    gl.depthMask = () => {};
    gl.enable = (what) => { if (what !== gl.BLEND) set.on(what); };
    gl.disable = (what) => { if (what !== gl.BLEND) set.off(what); };
    this.glassy = (state) => {
      set[state ? "on" : "off"](gl.BLEND);
      set.mask(!state);
    };
  }

  /** Kembalikan terang dan warna kota seperti biasa. */
  relight() {
    this.dim = 1;
    this.wash = [0, 0, 0, 0];
  }

  /**
   * Kirim semua bentuk dan shader ke GPU selagi layarnya masih tertutup, supaya gambar pertama dan serangan pertama tidak tersendat.
   * step(bagian yang sudah, 0-1) ditunggu tiap beberapa milidetik, supaya halaman sempat bergerak. Sesudahnya gambarnya jalan terus.
   */
  async prepare(actors, extras, step) {
    const { sketch: p, gl, scene, shaders, solids } = this, corner = { at: [0, 0, 0], reach: 0, glow: [0, 0, 0] };
    const bodies = actors.map((actor) => () => solids.actor(actor));
    const meshes = [...[...scene.chunks, ...scene.props].map(({ mesh }) => mesh), scene.floor, scene.dome, ...extras].map((mesh) => () => solids.prop({ ...corner, mesh }));
    const glass = [["shadow", this.shadow], ["halo", scene.halos ??= haloGeometry(scene.lamps)], ...Object.entries(this.effectShapes)];
    const solid = (draw) => () => {
      solids.begin({ scene, view: { eye: [0, 0, 0], shift: [0, 0] }, camera: this.camera, dim: 1, flicker: 1, wash: [0, 0, 0, 0] }, []);
      draw();
      solids.end();
    };
    const jobs = [...[...bodies, ...meshes].map(solid), ...glass.map(([kind, shape]) => () => {
      p.shader(shaders[kind]);
      p.model(shape);
    })];
    let rested = performance.now();
    for (const [i, job] of jobs.entries()) {
      job();
      if (performance.now() - rested < 12 && i < jobs.length - 1) continue;
      // Perintahnya baru antre: tunggu sampai GPU benar-benar selesai, supaya persennya jujur dan judulnya terbuka mulus
      const sent = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      do await step((i + 1) / jobs.length); while (gl.clientWaitSync(sent, 0, 0) === gl.TIMEOUT_EXPIRED);
      gl.deleteSync(sent);
      rested = performance.now();
    }
    p.loop();
  }

  /** Lupakan bentuk milik stage lama yang tidak dipakai stage sekarang. */
  forget(old) {
    const meshes = ({ chunks, props, dome, floor }) => [...[...chunks, ...props].map(({ mesh }) => mesh), dome, floor], used = new Set(meshes(this.scene));
    for (const mesh of meshes(old)) if (!used.has(mesh)) this.solids.forget(mesh);
    if (old.halos) this.sketch.freeGeometry(old.halos);
  }

  #draw(p) {
    const { gl, solids, glows, near } = this, began = performance.now();
    const dt = Math.min(p.deltaTime / 1000, 0.1);
    const density = this.blurred ? 0.5 : this.sharp; // di balik blur, resolusi kecil sudah cukup
    if (p.pixelDensity() !== density) p.pixelDensity(density); // sebelum menggambar, karena mengganti resolusi mengosongkan kanvas
    this.clock += dt;
    this.flicker = Math.sin(this.clock * 21) + Math.sin(this.clock * 8.3) + Math.sin(this.clock * 3.1) > 0.2 ? 1 : DIM;
    this.update(dt);
    const { scene, view } = this;
    if (!scene || !view) return;
    const { eye, at, up, fov } = view, lens = lensOf(view);
    this.camera.camera(eye[0], -eye[1], eye[2], at[0], -at[1], at[2], -up[0], up[1], -up[2]);
    this.camera.perspective(fov, p.width / p.height, 0.1, 260);

    p.background(0);
    const actors = scene.actors.filter((actor) => actor.visible && sees(lens, actor.at, 5));
    glows.length = 0;
    for (const actor of actors) glows.push(...glowsOf(actor));
    for (const effect of scene.effects) if (effect.glow) glows.push(...effect.glow());
    glows.sort((a, b) => b.power - a.power);
    near.length = 0;
    for (const chunk of scene.chunks) {
      if (!sees(lens, chunk.at, chunk.radius)) continue;
      chunk.far = Math.hypot(chunk.at[0] - eye[0], chunk.at[2] - eye[2]);
      near.push(chunk);
    }
    near.sort((a, b) => a.far - b.far); // yang dekat dulu, supaya yang tertutup tidak ikut diwarnai

    this.glassy(false);
    gl.enable(gl.CULL_FACE);
    solids.begin(this, glows.filter(({ reach }) => reach).slice(0, OWN_LAMPS));
    for (const actor of actors) solids.actor(actor);
    for (const prop of scene.props) if (prop.visible && sees(lens, prop.at, prop.reach ?? 4)) solids.prop(prop);
    solids.chunks(near);
    solids.prop({ mesh: scene.floor, at: [eye[0], 0, eye[2]], reach: 90 });
    solids.prop({ mesh: scene.dome, at: eye });
    solids.end();

    gl.disable(gl.CULL_FACE);
    p.scale(1, -1, 1); // Y ke atas, seperti Blender dan glTF
    this.glassy(true); // mulai dari sini yang tembus pandang: bayangan, pendar, efek
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); // bayangan tidak mengubah tanda nyala untuk Bloom
    this.#drawShadows(p, actors);
    this.#drawGlows(p, glows);
    if (scene.effects.length) this.#drawEffects(p, scene.effects);
    this.bloom.draw();
    this.glassy(false);
    this.drawn();
    this.#keepSmooth(p.deltaTime, performance.now() - began);
  }

  /** Letak titik dunia di layar dalam piksel CSS, atau null kalau di belakang kamera. */
  project(point) {
    const { eye, forward, side, top, tall, wide, shift } = lensOf(this.view);
    const to = point.map((value, i) => value - eye[i]), depth = dot(to, forward);
    if (depth < 0.1) return null;
    return [(dot(to, side) / (wide * depth) + shift[0] + 1) / 2 * viewport.width, (1 - dot(to, top) / (tall * depth) - shift[1]) / 2 * viewport.height];
  }

  #drawShadows(p, actors) {
    const { blob: { at, dark }, shaders: { shadow } } = this;
    dark.fill(0);
    let count = 0;
    for (const actor of actors) {
      if (actor.ground === null || count === BLOBS) continue; // sedang di langit
      const { joint, size } = actor.cast.shadow, floor = actor.ground ?? 0, [x, y, z] = actor.toWorld(actor.jointMatrix(joint).subarray(12, 15));
      [at[count * 4], at[count * 4 + 1], at[count * 4 + 2], at[count * 4 + 3]] = [x, floor + 0.014, z, size];
      dark[count++] = clamp(0.9 - (y - floor) * 0.4, 0.25, 0.7);
    }
    at.fill(0, count * 4);
    if (!count) return;
    p.shader(shadow);
    shadow.setUniform("uShift", this.view.shift);
    shadow.setUniform("uBlob", at);
    shadow.setUniform("uDark", dark);
    p.model(this.shadow);
  }

  /** Pendar semua lampu dan semua cahaya yang berpindah, sekali gambar. */
  #drawGlows(p, glows) {
    const { gl, scene, halo: { glow, at, hue }, shaders: { halo } } = this;
    glow[0] = this.dim;
    glow[1] = this.flicker * this.dim;
    let channel = 2, count = 0;
    for (const { of, channel: own = 0 } of scene.lamps) if (of) glow[channel++] = of.visible ? of.glow[own] : 0;
    for (const { at: [x, y, z], color, power, size } of glows) {
      if (!size || count === DOTS) continue;
      [at[count * 4], at[count * 4 + 1], at[count * 4 + 2], at[count * 4 + 3]] = [x, y, z, size];
      for (let i = 0; i < 3; i++) hue[count * 3 + i] = color[i] * power * 1.6;
      count++;
    }
    at.fill(0, count * 4);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR); // menambah cahaya tanpa membuat warnanya mentok
    p.shader(halo);
    halo.setUniform("uShift", this.view.shift);
    halo.setUniform("uFog", scene.fog ?? scene.sky.fog);
    halo.setUniform("uGlow", glow);
    halo.setUniform("uDotAt", at);
    halo.setUniform("uDotHue", hue);
    p.model(scene.halos ??= haloGeometry(scene.lamps));
  }

  #drawEffects(p, effects) {
    for (const { kind, uniforms, place } of effects) {
      if (!kind) continue;
      const shader = this.shaders[kind];
      p.push();
      if (place) {
        p.translate(...place.at);
        p.rotateY(place.turn ?? 0);
        p.rotateX(place.pitch ?? 0);
        p.rotateZ(place.roll ?? 0);
      }
      p.shader(shader);
      shader.setUniform("uShift", this.view.shift);
      for (const [name, value] of Object.entries(uniforms)) shader.setUniform(name, value);
      p.model(this.effectShapes[kind]);
      p.pop();
    }
  }

  /** Kalau HP-nya tidak kuat, mutunya yang turun, bukan kelancarannya. */
  #keepSmooth(gap, work) {
    const { pace } = this;
    if (this.blurred) pace.restart();
    else if (pace.frame(gap, work)) {
      this.sharp = pace.quality.sharp;
      this.bloom.on = pace.quality.bloom;
      this.paced(pace);
    }
  }
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function unit(v) {
  const length = Math.hypot(...v) || 1;
  return v.map((value) => value / length);
}

/** Arah dan bukaan kamera, untuk tahu apa yang masuk layar dan di mana letaknya. */
function lensOf({ eye, at, up, fov, shift }) {
  const forward = unit(at.map((value, i) => value - eye[i])), side = unit(cross(forward, up)), tall = Math.tan(fov / 2);
  return { eye, shift, forward, side, top: cross(side, forward), tall, wide: tall * viewport.width / viewport.height };
}

/** Apakah bola ini masuk layar. */
function sees({ eye, shift, forward, side, top, tall, wide }, [x, y, z], radius) {
  const dx = x - eye[0], dy = y - eye[1], dz = z - eye[2], depth = dx * forward[0] + dy * forward[1] + dz * forward[2];
  if (depth < -radius) return false;
  const inside = (axis, slope, moved) => Math.abs(dx * axis[0] + dy * axis[1] + dz * axis[2]) - radius * Math.sqrt(1 + slope * slope) < Math.max(depth, 0) * slope * (1 + Math.abs(moved));
  return inside(side, wide, shift[0]) && inside(top, tall, shift[1]);
}

/** Cahaya yang sedang keluar dari satu pemain, di koordinat dunia; objeknya dipakai ulang tiap gambar. */
function glowsOf(actor) {
  const { glows = [] } = actor.cast;
  actor.glows ??= glows.map(({ size, reach, color }) => ({ size, reach, color: linear(color) }));
  glows.forEach(({ joint, at, power, channel = 0 }, i) => {
    actor.glows[i].at = actor.locate(joint, at);
    actor.glows[i].power = power * clamp(actor.glow[channel], 0, 5);
  });
  return actor.glows;
}
