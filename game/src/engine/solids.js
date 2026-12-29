// Benda padat di GPU: kota, benda, dan pemain. Digambar langsung dengan WebGL, karena lewat p5 tiap benda butuh puluhan perintah.
// Bentuknya dipadatkan dulu (mesh quantization): titik kota cukup 16 byte dan titik bertulang 24 byte, bukan 48 dan 80.
import { LightMap } from "./lightmap.js";
import { linear, multiply, radians } from "./math.js";
import { boundsOf } from "./model.js";
import { Program } from "./program.js";
import { BODY, CITY, GLOW, LAMPS, SKY } from "./shaders.js";

const POSTER = { tones: ["10162e", "2c3c66", "93a3c4", "f1ead8"], fire: "ffb15c", key: [-0.42, 0.72, 0.55] };
const SPAN = 3;             // meter; cahaya sedekat ini dari kaki pemain ikut menerangi badannya
const PLAIN = [0, 0, 0, 0]; // tanpa celupan
const STILL = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const FLIP = new Float32Array([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); // sumbu Y dunia ke atas, sumbu Y p5 ke bawah
const rgb = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/**
 * Susun satu bentuk jadi byte: letak 3 x 16 bit di dalam kotaknya, nyala 16 bit, arah muka 3 x 8 bit, akar warna 3 x 8 bit, kanal cahaya,
 * lalu untuk yang bertulang 4 tulang dan 4 bobot, masing-masing 8 bit.
 */
export function pack({ position, normal, color, glow, joints, weights }) {
  const count = position.length / 3, stride = joints.length ? 24 : 16, { min, max } = boundsOf(position), span = max.map((value, i) => value - min[i] || 1);
  const bytes = new Uint8Array(count * stride), signed = new Int8Array(bytes.buffer), words = new Uint16Array(bytes.buffer);
  for (let i = 0; i < count; i++) {
    const at = i * stride;
    for (let k = 0; k < 3; k++) {
      words[at / 2 + k] = Math.round((position[i * 3 + k] - min[k]) / span[k] * 65535);
      signed[at + 8 + k] = Math.round(normal[i * 3 + k] * 127);
      bytes[at + 12 + k] = Math.round(Math.sqrt(Math.min(color[i * 4 + k], 1)) * 255);
    }
    words[at / 2 + 3] = Math.round(Math.min(glow[i * 2] / GLOW, 1) * 65535);
    bytes[at + 15] = Math.max(glow[i * 2 + 1], 0);
    if (stride === 16) continue;
    let left = 255, heavy = 0;
    for (let k = 0; k < 4; k++) {
      bytes[at + 16 + k] = joints[i * 4 + k];
      left -= bytes[at + 20 + k] = Math.round(weights[i * 4 + k] * 255);
      if (weights[i * 4 + k] > weights[i * 4 + heavy]) heavy = k;
    }
    bytes[at + 20 + heavy] += left; // jumlah bobotnya harus tetap 1
  }
  return { bytes, stride, box: [...min, ...span] };
}

export class Solids {
  constructor(gl) {
    Object.assign(this, { gl, shapes: new Map(), scene: null, light: null, count: 0 });
    this.city = new Program(gl, ...CITY);
    this.body = new Program(gl, ...BODY);
    this.sky = new Program(gl, ...SKY);
    // Dipakai ulang tiap gambar, supaya tidak ada sampah memori yang harus dibersihkan di tengah permainan
    this.matrix = new Float32Array(16);
    this.flipped = new Float32Array(16);
    this.place = new Float32Array(4);
    this.turn = new Float32Array(2);
    this.grip = new Float32Array(12);
    this.lampAt = new Float32Array(LAMPS * 4);
    this.lampColor = new Float32Array(LAMPS * 3);
    this.lamp = [0, 0, 0];
    this.glow = [0, 0, 0];
    this.add = this.add.bind(this);
  }

  // ---------------------------------------------------------------- bentuk

  /** Bentuk di GPU, dikirim saat pertama diminta. Yang punya `moved` titiknya bergerak (wajah), jadi letaknya disimpan terpisah. */
  shape(mesh) {
    let shape = this.shapes.get(mesh);
    if (shape) return shape;
    const { gl } = this, { bytes, stride, box } = pack(mesh), moving = "moved" in mesh, buffers = [];
    const fill = (target, data, usage = gl.STATIC_DRAW) => {
      buffers.push(gl.createBuffer());
      gl.bindBuffer(target, buffers.at(-1));
      gl.bufferData(target, data, usage);
    };
    const attribute = (spot, size, type, normalized, offset, step = stride) => {
      gl.enableVertexAttribArray(spot);
      gl.vertexAttribPointer(spot, size, type, normalized, step, offset);
    };
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    fill(gl.ARRAY_BUFFER, bytes);
    if (!moving) attribute(0, 3, gl.UNSIGNED_SHORT, true, 0);
    attribute(1, 1, gl.UNSIGNED_SHORT, true, 6);
    attribute(2, 3, gl.BYTE, true, 8);
    attribute(3, 4, gl.UNSIGNED_BYTE, true, 12);
    if (stride > 16) {
      attribute(4, 4, gl.UNSIGNED_BYTE, false, 16);
      attribute(5, 4, gl.UNSIGNED_BYTE, true, 20);
    }
    if (moving) {
      fill(gl.ARRAY_BUFFER, mesh.position, gl.DYNAMIC_DRAW);
      attribute(0, 3, gl.FLOAT, false, 0, 0);
    }
    const wide = mesh.position.length / 3 > 65535;
    fill(gl.ELEMENT_ARRAY_BUFFER, wide ? Uint32Array.from(mesh.index) : Uint16Array.from(mesh.index));
    gl.bindVertexArray(null);
    shape = { vao, buffers, box: moving ? [0, 0, 0, 1, 1, 1] : box, count: mesh.index.length, type: wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, flat: mesh.glow[1] < 0 };
    this.shapes.set(mesh, shape);
    return shape;
  }

  forget(mesh) {
    const { gl, shapes } = this, shape = shapes.get(mesh);
    if (!shape) return;
    gl.deleteVertexArray(shape.vao);
    for (const buffer of shape.buffers) gl.deleteBuffer(buffer);
    shapes.delete(mesh);
  }

  #draw(program, mesh) {
    const { gl } = this, { vao, box, count, type } = this.shape(mesh);
    program.set("uBox", box);
    gl.bindVertexArray(vao);
    gl.drawElements(gl.TRIANGLES, count, type, 0);
  }

  // ---------------------------------------------------------------- satu gambar

  /** Isi yang sama untuk semua benda di satu gambar. camera: milik p5; own: [{ at, reach, color, power }] cahaya pemain dan efek. */
  begin({ scene, view: { eye, shift }, camera, dim, flicker, wash }, own) {
    const { gl, matrix, flipped, city, body, sky } = this, fog = scene.fog ?? scene.sky.fog;
    this.last = gl.getParameter(gl.CURRENT_PROGRAM); // p5 mengingat shader terakhirnya, jadi harus dikembalikan
    this.#enter(scene);
    multiply(flipped, 0, camera.cameraMatrix.mat4, 0, FLIP, 0);
    multiply(matrix, 0, camera.projMatrix.mat4, 0, flipped, 0);
    for (let i = 0; i < 16; i += 4) for (let axis = 0; axis < 2; axis++) matrix[i + axis] += shift[axis] * matrix[i + 3];
    this.count = 0;
    for (const { at, reach, color, power } of own) this.add(at, reach, color, power);
    const strong = this.strong = scene.light.lamps * dim, { light, lamp } = this;
    light.loose(this.addLamp ??= (at, reach, color, power) => this.add(at, reach, color, power * this.strong));
    for (let i = 0; i < 3; i++) lamp[i] = light.color[i] * strong * light.range ** 2;
    this.glow[0] = this.glow[2] = dim;
    this.glow[1] = flicker * dim;
    this.wash = wash;
    for (const program of [city, body, sky]) {
      program.use();
      program.set("uView", matrix);
      program.set("uEye", eye);
      program.set("uFog", fog);
      program.set("uLamp", lamp);
      if (this.count) {
        program.set("uLampAt", this.lampAt);
        program.set("uLampColor", this.lampColor);
      }
      light.bind(program, flicker);
    }
  }

  end() {
    this.gl.bindVertexArray(null);
    this.gl.useProgram(this.last);
  }

  /** Stage baru: bake lampunya, dan isi warna langitnya sekali saja. */
  #enter(scene) {
    if (this.scene === scene) return;
    const { sky, light } = scene, turn = radians(sky.moon.turn), height = radians(sky.moon.height);
    const scaled = (hex, power) => linear(hex).map((value) => value * power), length = Math.hypot(...POSTER.key);
    this.light?.free();
    this.light = new LightMap(this.gl, scene.lamps);
    this.scene = scene;
    const uniforms = {
      uSkyLight: scaled(light.sky, light.power), uGroundLight: scaled(light.ground, light.power), uMoonLight: scaled(sky.moon.color, light.moon),
      uMoonAt: [Math.sin(turn) * Math.cos(height), Math.sin(height), Math.cos(turn) * Math.cos(height)], uFogColor: linear(sky.horizon),
      uTones: POSTER.tones.flatMap(rgb), uFire: rgb(POSTER.fire), uKey: POSTER.key.map((value) => value / length),
    };
    for (const program of [this.city, this.body]) {
      program.use();
      for (const [name, value] of Object.entries(uniforms)) program.set(name, value);
    }
  }

  /** Satu cahaya langsung lagi; yang tidak kebagian tempat dilewati. */
  add(at, reach, color, power) {
    const { lampAt, lampColor, count } = this;
    if (count === LAMPS || !power) return;
    for (let i = 0; i < 3; i++) {
      lampAt[count * 4 + i] = at[i];
      lampColor[count * 3 + i] = color[i] * power;
    }
    lampAt[count * 4 + 3] = 1 / reach;
    this.count++;
  }

  /** Banyaknya cahaya langsung yang harus dihitung untuk benda di dalam bola ini: semua, atau tidak sama sekali. */
  #reached([x, y, z], radius) {
    const { lampAt, count } = this;
    for (let i = 0; i < count * 4; i += 4) {
      const room = radius + 1 / lampAt[i + 3];
      if ((lampAt[i] - x) ** 2 + (lampAt[i + 1] - y) ** 2 + (lampAt[i + 2] - z) ** 2 < room * room) return count;
    }
    return 0;
  }

  #put(program, [x, y, z], turn = 0, size = 1) {
    const { place, turn: way } = this;
    [place[0], place[1], place[2], place[3], way[0], way[1]] = [x, y, z, size, Math.cos(turn), Math.sin(turn)];
    program.set("uPlace", place);
    program.set("uTurn", way);
  }

  // ---------------------------------------------------------------- isi dunia

  /** Bagian kota yang diam: [{ mesh, at, radius }], sudah di letak dunianya. */
  chunks(list) {
    const program = this.city.use();
    this.#put(program, [0, 0, 0]);
    program.set("uGlow", this.glow);
    program.set("uWash", this.wash);
    for (const { mesh, at, radius } of list) {
      program.set("uLamps", this.#reached(at, radius));
      this.#draw(program, mesh);
    }
  }

  /** Satu benda: { mesh, at, turn, size, glow, plain, rim }; plain = tidak ikut tercelup, rim = bercahaya tepi seperti pemain. */
  prop({ mesh, at, turn, size, glow = this.glow, plain, rim, reach = 4 }) {
    const program = (this.shape(mesh).flat ? this.sky : rim ? this.body : this.city).use();
    this.#put(program, at, turn, size);
    program.set("uGlow", glow);
    program.set("uWash", plain ? PLAIN : this.wash);
    program.set("uLamps", this.#reached(at, reach));
    program.set("uFlash", 0);
    program.set("uPoster", 0);
    if (rim) this.#held(program, mesh, STILL);
    else this.#draw(program, mesh);
  }

  actor(actor) {
    const program = this.body.use(), { at, facing, glow, flash, poster, rows, visage, holds, model } = actor;
    this.#put(program, at, facing);
    program.set("uGlow", glow);
    program.set("uFlash", flash);
    program.set("uPoster", poster);
    program.set("uWash", poster ? PLAIN : this.wash); // yang bergaya poster tidak ikut tercelup
    program.set("uLamps", this.#reached(at, SPAN));
    program.set("uJoints", rows);
    this.#draw(program, model.mesh);
    if (visage) {
      this.#move(visage.mesh);
      this.#draw(program, visage.mesh);
    }
    for (const joint in holds) this.#held(program, holds[joint], actor.jointMatrix(joint));
  }

  /** Benda yang dipegang: bentuk tanpa tulang yang seluruhnya ikut satu matriks. */
  #held(program, mesh, matrix) {
    const { gl, grip } = this;
    for (let row = 0; row < 3; row++) for (let column = 0; column < 4; column++) grip[row * 4 + column] = matrix[column * 4 + row];
    program.set("uJoints", grip);
    gl.vertexAttrib4f(4, 0, 0, 0, 0);
    gl.vertexAttrib4f(5, 1, 0, 0, 0);
    this.#draw(program, mesh);
  }

  /** Kirim letak titik wajah yang baru berubah. */
  #move(mesh) {
    const { gl } = this, { buffers } = this.shape(mesh);
    if (!mesh.moved) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[1]);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.position);
    mesh.moved = false;
  }
}
