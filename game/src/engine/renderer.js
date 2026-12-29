// Juru gambar: satu kanvas p5 untuk permainan dan penampil aset. Isinya ditentukan `scene`, sudut pandangnya `view`.
import { Bloom } from "./bloom.js";
import { burstGeometry, glowGeometry, movePoints, ribbonGeometry, shadowGeometry, toGeometry } from "./geometry.js";
import { clamp, linear, radians } from "./math.js";
import { LAMPS, createShaders } from "./shaders.js";

const OWN_LAMPS = 2; // slot lampu untuk cahaya pemain dan efek; sisanya milik kota
const POSTER = { tones: ["10162e", "2c3c66", "93a3c4", "f1ead8"], fire: "ffb15c", key: [-0.42, 0.72, 0.55] };
const rgb = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

export class Renderer {
  /**
   * scene: { sky, light, dome, floor, chunks, lamps, props, actors, effects }
   *   chunks   [{ mesh, at, radius }] bagian kota yang diam
   *   lamps    [{ at, color, reach, power, ... , of }] semua lampu; `of` = benda pemiliknya kalau bisa padam
   *   props    [{ mesh, at, turn, glow, visible, lamps }] benda yang bisa berubah
   * view: { eye, at, up, fov, shift }
   * update(dt) dipanggil sebelum tiap gambar, drawn() sesudahnya.
   */
  constructor(parent, label) {
    Object.assign(this, { scene: null, view: null, update() {}, drawn() {}, resized() {} });
    this.clock = 0;
    this.dim = 1;  // terang seluruh lampu kota, 0-1
    this.wash = [0, 0, 0, 0];
    this.slow = 0;
    this.blurred = false; // gambarnya sedang diburamkan CSS
    this.shapes = new Map();
    this.ready = new Promise((resolve) => {
      window.p5.disableFriendlyErrors = true;
      this.sketch = new window.p5((p) => {
        p.setup = () => {
          this.#setup(p, label);
          resolve();
        };
        p.draw = () => this.#draw(p);
        p.windowResized = () => {
          p.resizeCanvas(innerWidth, innerHeight);
          this.resized();
        };
      }, parent);
    });
  }

  #setup(p, label) {
    this.sharp = Math.min(devicePixelRatio, 2);
    p.pixelDensity(this.sharp);
    p.createCanvas(1, 1, p.WEBGL);
    p.setAttributes({ preserveDrawingBuffer: false, stencil: false }); // hemat satu salinan layar penuh tiap gambar; p5 mengganti kanvasnya di sini
    p.resizeCanvas(innerWidth, innerHeight);
    this.canvas = p.canvas;
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute("role", "img");
    this.canvas.setAttribute("aria-label", label);
    this.gl = p.drawingContext;
    this.#ownBlending();
    this.bloom = new Bloom(this.gl, this.glassy);
    this.shaders = createShaders(p);
    this.camera = p.createCamera();
    p.setCamera(this.camera);
    p.noStroke();
    this.dot = glowGeometry([{ at: [0, 0, 0], color: [1, 1, 1], power: 1, halo: 1 }]);
    this.shadow = shadowGeometry();
    this.effectShapes = { burst: burstGeometry(90), bolt: ribbonGeometry(14, -1, 3), arc: ribbonGeometry(28) };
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

  /** Kirim bentuk ke GPU lebih awal, supaya tidak tersendat saat pertama terlihat. */
  warm(mesh) {
    if (!this.shapes.has(mesh)) this.shapes.set(mesh, toGeometry(mesh));
    return this.shapes.get(mesh);
  }

  /**
   * Kirim semua bentuk dan shader ke GPU selagi layarnya masih tertutup, supaya gambar pertama dan serangan pertama tidak tersendat.
   * step(bagian yang sudah, 0-1) ditunggu tiap beberapa milidetik, supaya halaman sempat bergerak. Sesudahnya gambarnya jalan terus.
   */
  async prepare(actors, extras, step) {
    const { sketch: p, gl, scene, shaders } = this;
    const skinned = actors.flatMap(({ model, visage }) => (visage ? [model.mesh, visage.mesh] : [model.mesh]));
    const still = [...actors.flatMap(({ holds }) => Object.values(holds)), ...[...scene.chunks, ...scene.props].map(({ mesh }) => mesh), scene.floor, scene.dome, ...extras];
    const jobs = [
      ...[...new Set(skinned)].map((mesh) => ["skinned", () => this.warm(mesh)]),
      ...[...new Set(still)].map((mesh) => ["still", () => this.warm(mesh)]),
      ["shadow", () => this.shadow], ["halo", () => this.dot], ...Object.entries(this.effectShapes).map(([kind, shape]) => [kind, () => shape]),
    ];
    let rested = performance.now();
    for (const [i, [shader, shape]] of jobs.entries()) {
      p.shader(shaders[shader]);
      p.model(shape());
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

  /** Lupakan bentuk milik stage lama. */
  forget(meshes) {
    for (const mesh of meshes) {
      const shape = this.shapes.get(mesh);
      if (shape) this.sketch.freeGeometry(shape);
      this.shapes.delete(mesh);
    }
  }

  #draw(p) {
    const { gl, shaders } = this;
    const dt = Math.min(p.deltaTime / 1000, 0.1);
    this.#keepSmooth(p, dt); // sebelum menggambar, karena mengganti resolusi mengosongkan kanvas
    this.clock += dt;
    this.flicker = Math.sin(this.clock * 21) + Math.sin(this.clock * 8.3) + Math.sin(this.clock * 3.1) > 0.2 ? 1 : 0.12;
    this.update(dt);
    const { scene, view } = this;
    if (!scene || !view) return;
    const { eye, at, up, fov } = view;
    this.camera.camera(eye[0], -eye[1], eye[2], at[0], -at[1], at[2], -up[0], up[1], -up[2]);
    this.camera.perspective(fov, p.width / p.height, 0.1, 260);

    p.background(0);
    p.scale(1, -1, 1); // Y ke atas, seperti Blender dan glTF
    const actors = scene.actors.filter((actor) => actor.visible && this.#sees(actor.at, 5)), props = scene.props.filter((prop) => prop.visible && this.#sees(prop.at, prop.reach ?? 4));
    const glows = [...actors.flatMap(glowsOf), ...scene.effects.flatMap((effect) => effect.glow?.() ?? [])].sort((a, b) => b.power - a.power);
    this.own = glows.filter(({ reach }) => reach).slice(0, OWN_LAMPS);
    for (const shader of [shaders.skinned, shaders.still]) this.#air(shader);

    this.glassy(false);
    gl.enable(gl.CULL_FACE);
    for (const actor of actors) this.#drawActor(p, actor);
    for (const prop of props) this.#drawProp(p, prop);
    p.shader(shaders.still);
    this.#surface(shaders.still, { glow: [this.dim, this.flicker * this.dim, this.dim] });
    const near = scene.chunks.filter(({ at, radius }) => this.#sees(at, radius))
      .sort((a, b) => Math.hypot(a.at[0] - eye[0], a.at[2] - eye[2]) - Math.hypot(b.at[0] - eye[0], b.at[2] - eye[2]));
    this.drawnChunks = near.length;
    for (const chunk of near) {
      this.#lamps(shaders.still, chunk.lamps ??= this.#lampsNear(chunk.at, chunk.radius * 0.7));
      p.model(this.warm(chunk.mesh));
    }
    for (const [mesh, y] of [[scene.floor, 0], [scene.dome, eye[1]]]) {
      p.push();
      p.translate(eye[0], y, eye[2]);
      p.model(this.warm(mesh));
      p.pop();
    }

    gl.disable(gl.CULL_FACE);
    this.glassy(true); // mulai dari sini yang tembus pandang: bayangan, pendar, efek
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); // bayangan tidak mengubah tanda nyala untuk Bloom
    this.#drawShadows(p, actors);
    this.#drawGlows(p, glows, props);
    if (scene.effects.length) this.#drawEffects(p, scene.effects);
    this.bloom.draw();
    this.glassy(false);
    this.drawn();
  }

  /** Letak titik dunia di layar dalam piksel CSS, atau null kalau di belakang kamera. */
  project(point) {
    const { eye, at, up, fov, shift } = this.view;
    const forward = unit(at.map((value, i) => value - eye[i])), side = unit(cross(forward, up)), top = cross(side, forward);
    const to = point.map((value, i) => value - eye[i]), depth = dot(to, forward), tall = Math.tan(fov / 2) * depth;
    if (depth < 0.1) return null;
    return [(dot(to, side) / (tall * innerWidth / innerHeight) + shift[0] + 1) / 2 * innerWidth, (1 - dot(to, top) / tall - shift[1]) / 2 * innerHeight];
  }

  /** Apakah bola ini masuk layar. */
  #sees([x, y, z], radius) {
    const { eye, at, up, fov, shift } = this.view;
    const forward = unit(at.map((value, i) => value - eye[i])), side = unit(cross(forward, up)), top = cross(side, forward);
    const to = [x - eye[0], y - eye[1], z - eye[2]], depth = dot(to, forward);
    if (depth < -radius) return false;
    const tall = Math.tan(fov / 2), wide = tall * innerWidth / innerHeight;
    return [[side, wide, shift[0]], [top, tall, shift[1]]].every(([axis, slope, moved]) =>
      Math.abs(dot(to, axis)) - radius * Math.hypot(1, slope) < Math.max(depth, 0) * slope * (1 + Math.abs(moved)));
  }

  #lampsNear(at, room = 0) {
    const weight = (lamp) => {
      const far = Math.max(Math.hypot(lamp.at[0] - at[0], lamp.at[1] - at[1], lamp.at[2] - at[2]) - room, 0);
      return lamp.power * lamp.reach * Math.max(1 - far / lamp.reach, 0);
    };
    return this.scene.lamps.map((lamp) => [weight(lamp), lamp]).filter(([value]) => value > 0)
      .sort((a, b) => b[0] - a[0]).slice(0, LAMPS - OWN_LAMPS).map(([, lamp]) => lamp);
  }

  #lamps(shader, lamps) {
    const at = [], color = [];
    const add = ([x, y, z], reach, tint, power) => {
      at.push(x, y, z, reach);
      color.push(tint[0] * power, tint[1] * power, tint[2] * power);
    };
    for (const lamp of lamps) {
      const on = lamp.of ? lamp.of.glow[lamp.channel ?? 0] : lamp.flicker ? this.flicker : 1;
      add(lamp.at, lamp.reach, lamp.color, lamp.power * this.scene.light.lamps * on * this.dim);
    }
    for (const glow of this.own) add(glow.at, glow.reach, glow.color, glow.power);
    while (at.length < LAMPS * 4) add([0, -50, 0], 1, [0, 0, 0], 0);
    shader.setUniform("uLampAt", at);
    shader.setUniform("uLampColor", color);
  }

  /** Langit, kabut, dan warna poster: sama untuk semua benda di satu gambar. */
  #air(shader) {
    const { sky, light } = this.scene;
    const turn = radians(sky.moon.turn), height = radians(sky.moon.height);
    const scaled = (hex, power) => linear(hex).map((value) => value * power);
    const uniforms = {
      uShift: this.view.shift, uEye: this.view.eye,
      uSkyLight: scaled(light.sky, light.power), uGroundLight: scaled(light.ground, light.power), uMoonLight: scaled(sky.moon.color, light.moon),
      uMoonAt: [Math.sin(turn) * Math.cos(height), Math.sin(height), Math.cos(turn) * Math.cos(height)],
      uFogColor: linear(sky.horizon), uFog: this.scene.fog ?? sky.fog,
      uTones: POSTER.tones.flatMap(rgb), uFire: rgb(POSTER.fire), uKey: unit(POSTER.key),
    };
    for (const [name, value] of Object.entries(uniforms)) shader.setUniform(name, value);
  }

  #surface(shader, { glow = [1, 1, 1], rim = 0, flash = 0, poster = 0, plain = false }) {
    shader.setUniform("uGlow", glow);
    shader.setUniform("uRim", rim);
    shader.setUniform("uFlash", flash);
    shader.setUniform("uPoster", poster);
    shader.setUniform("uWash", poster || plain ? [0, 0, 0, 0] : this.wash); // yang bergaya poster tidak ikut tercelup
  }

  #drawActor(p, actor) {
    const { skinned, still } = this.shaders;
    const look = { glow: actor.glow, rim: 1, flash: actor.flash, poster: actor.poster }, lamps = this.#lampsNear(actor.at);
    p.push();
    p.translate(...actor.at);
    p.rotateY(actor.facing);
    p.shader(skinned);
    skinned.setUniform("uJoints", actor.rows);
    this.#surface(skinned, look);
    this.#lamps(skinned, lamps);
    p.model(this.warm(actor.model.mesh));
    if (actor.visage) {
      const { visage } = actor, shape = this.warm(visage.mesh);
      if (visage.moved) movePoints(shape, visage.mesh.position);
      visage.moved = false;
      p.model(shape);
    }
    if (actor.holds) {
      p.shader(still);
      this.#surface(still, look);
      this.#lamps(still, lamps);
      for (const [joint, mesh] of Object.entries(actor.holds)) {
        p.push();
        p.applyMatrix(...actor.jointMatrix(joint));
        p.model(this.warm(mesh));
        p.pop();
      }
    }
    p.pop();
  }

  #drawProp(p, prop) {
    const { still } = this.shaders;
    p.push();
    p.translate(...prop.at);
    p.rotateY(prop.turn ?? 0);
    if (prop.size) p.scale(prop.size);
    p.shader(still);
    this.#surface(still, { rim: 0, ...prop });
    this.#lamps(still, prop.moves ? this.#lampsNear(prop.at) : prop.near ??= this.#lampsNear(prop.at));
    p.model(this.warm(prop.mesh));
    p.pop();
  }

  #drawShadows(p, actors) {
    const { shadow } = this.shaders;
    p.shader(shadow);
    shadow.setUniform("uShift", this.view.shift);
    for (const actor of actors) {
      if (actor.ground === null) continue; // sedang di langit
      const { joint, size } = actor.cast.shadow, floor = actor.ground ?? 0;
      const [x, y, z] = actor.toWorld(actor.jointMatrix(joint).subarray(12, 15));
      p.push();
      p.translate(x, floor + 0.014, z);
      p.scale(size, 1, size);
      shadow.setUniform("uDark", clamp(0.9 - (y - floor) * 0.4, 0.25, 0.7));
      p.model(this.shadow);
      p.pop();
    }
  }

  #drawGlows(p, glows, props) {
    const { gl, scene, shaders: { halo } } = this;
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR); // menambah cahaya tanpa membuat warnanya mentok
    p.shader(halo);
    halo.setUniform("uShift", this.view.shift);
    halo.setUniform("uFog", scene.fog ?? scene.sky.fog);
    halo.setUniform("uGlow", [this.dim, this.flicker * this.dim, this.dim]);
    halo.setUniform("uSize", 1);
    halo.setUniform("uHue", [1, 1, 1]);
    p.model(scene.halos ??= glowGeometry(scene.lamps.filter((lamp) => !lamp.of)));
    for (const prop of props) {
      if (!prop.lamps?.length) continue;
      p.push();
      p.translate(...prop.at);
      p.rotateY(prop.turn ?? 0);
      halo.setUniform("uGlow", prop.glow);
      p.model(prop.halos ??= glowGeometry(prop.lamps));
      p.pop();
    }
    halo.setUniform("uGlow", [1, 1, 1]);
    for (const { at, color, power, size } of glows) {
      if (!size) continue;
      p.push();
      p.translate(...at);
      halo.setUniform("uSize", size);
      halo.setUniform("uHue", color.map((value) => value * power * 1.6));
      p.model(this.dot);
      p.pop();
    }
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

  /** Turunkan resolusi kalau HP tidak kuat, daripada gambarnya patah-patah; bloom dilepas sebelum gambarnya jadi kasar. Di balik blur, resolusi kecil sudah cukup. */
  #keepSmooth(p, dt) {
    this.slow = this.blurred ? 0 : clamp(this.slow + (dt > 1 / 40 ? dt : -dt / 2), 0, 2);
    if (this.slow >= 1.5 && this.sharp > 0.75) {
      this.slow = 0;
      if (this.sharp <= 1 && this.bloom.on) this.bloom.on = false;
      else this.sharp = Math.max(0.75, this.sharp - 0.25);
    }
    const density = this.blurred ? 0.5 : this.sharp;
    if (p.pixelDensity() !== density) p.pixelDensity(density);
  }
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function unit(v) {
  const length = Math.hypot(...v) || 1;
  return v.map((value) => value / length);
}

/** Cahaya yang sedang keluar dari satu pemain, sudah di koordinat dunia. */
function glowsOf(actor) {
  return (actor.cast.glows ?? []).map(({ joint, at, size, color, power, channel = 0, reach }) => ({
    at: actor.locate(joint, at), size, reach, color: linear(color), power: power * clamp(actor.glow[channel], 0, 5),
  }));
}
