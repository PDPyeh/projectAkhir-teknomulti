// Bloom: cahaya yang meluber dari bagian yang menyala. Shader dunia menandai kadar nyalanya (0-1) di alfa kanvas; bagian itu
// diperkecil jadi seperempat, diburamkan bertingkat di gambar yang makin kecil, lalu ditambahkan ke layar.
// Ditulis langsung dengan WebGL karena lewat p5 tiap langkahnya jauh lebih mahal untuk HP.
const LEVELS = 4;     // ukuran gambar buramnya: 1/4, 1/8, 1/16, 1/32
const SPREAD = 0.85;  // terang tiap tingkat yang lebih lebar dibanding tingkat di bawahnya
const POWER = 1.35;

const COVER = `#version 300 es
out vec2 at;
void main() {
  at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0; // satu segitiga yang menutupi seluruh gambar
  gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0);
}`;
const pass = (body) => `#version 300 es
precision mediump float;
uniform mediump sampler2D uFrom;
uniform highp vec2 uPixel; // ukuran satu piksel gambar asal
in highp vec2 at;
out vec4 color;
${body}`;
const PASSES = {
  // Rata-rata 4 x 4 piksel, hanya yang ditandai menyala
  bright: pass(`void main() {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec4 spot = texture(uFrom, at + (vec2(i & 1, i >> 1) * 2.0 - 1.0) * uPixel);
    sum += spot.rgb * spot.rgb * spot.a; // dikuadratkan, supaya luberannya sewarna lampunya, tidak pucat
  }
  color = vec4(sum * 0.25, 1.0);
}`),
  shrink: pass(`void main() {
  vec3 sum = texture(uFrom, at).rgb * 4.0;
  for (int i = 0; i < 4; i++) sum += texture(uFrom, at + (vec2(i & 1, i >> 1) * 2.0 - 1.0) * uPixel).rgb;
  color = vec4(sum / 8.0, 1.0);
}`),
  grow: pass(`void main() {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    highp vec2 corner = vec2(i & 1, i >> 1) * 2.0 - 1.0;
    sum += texture(uFrom, at + corner * 0.5 * uPixel).rgb * 2.0;
    sum += texture(uFrom, at + (i < 2 ? vec2(corner.x, 0.0) : vec2(0.0, corner.x)) * uPixel).rgb;
  }
  color = vec4(sum / 12.0 * ${SPREAD}, 1.0);
}`),
  add: pass(`void main() {
  color = vec4(texture(uFrom, at).rgb * ${POWER}, 1.0);
}`),
};

export class Bloom {
  /** glassy(state) menyalakan dan mematikan blending, lihat Renderer. */
  constructor(gl, glassy) {
    Object.assign(this, { gl, glassy, on: true, width: 0, height: 0, levels: [] });
    this.shape = gl.createVertexArray(); // kosong: titiknya dihitung dari gl_VertexID
    this.programs = Object.fromEntries(Object.entries(PASSES).map(([name, source]) => [name, this.#program(source)]));
  }

  #program(source) {
    const { gl } = this, program = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, COVER], [gl.FRAGMENT_SHADER, source]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`Shader bloom: ${gl.getProgramInfoLog(program)}`);
    return { program, pixel: gl.getUniformLocation(program, "uPixel") };
  }

  #texture(format, width, height) {
    const { gl } = this, texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    for (const edge of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, edge, gl.CLAMP_TO_EDGE);
    return { texture, width, height };
  }

  #resize(width, height) {
    const { gl } = this;
    for (const { texture, frame } of [this.full, ...this.levels].filter(Boolean)) {
      gl.deleteTexture(texture);
      if (frame) gl.deleteFramebuffer(frame);
    }
    Object.assign(this, { width, height, full: this.#texture(gl.RGBA8, width, height) });
    this.levels = Array.from({ length: LEVELS }, (_, i) => {
      const size = (length) => Math.max(Math.round(length / 4 / 2 ** i), 1);
      const level = this.#texture(gl.RGB10_A2, size(width), size(height)), frame = gl.createFramebuffer(); // 10 bit, supaya cahaya redupnya tidak bergaris
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, level.texture, 0);
      return { ...level, frame };
    });
  }

  #run(name, from, to = this) {
    const { gl, programs: { [name]: { program, pixel } } } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame ?? null);
    gl.viewport(0, 0, to.width, to.height);
    gl.useProgram(program);
    gl.bindTexture(gl.TEXTURE_2D, from.texture);
    gl.uniform2f(pixel, 1 / from.width, 1 / from.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Dipanggil setelah semua digambar. Alfa kanvas selalu kembali 1, juga saat bloom mati, supaya kanvasnya tidak tembus pandang. */
  draw() {
    const { gl, glassy, levels: { length } } = this, { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
    if (!this.on) {
      gl.colorMask(false, false, false, true);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.colorMask(true, true, true, true);
      return;
    }
    const program = gl.getParameter(gl.CURRENT_PROGRAM); // p5 mengingat shader terakhirnya, jadi harus dikembalikan
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(this.shape);
    if (!length || width !== this.width || height !== this.height) this.#resize(width, height);
    gl.disable(gl.DEPTH_TEST);
    glassy(false);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH]); // sudah tidak dipakai, jadi GPU HP tidak perlu menyimpannya
    gl.bindTexture(gl.TEXTURE_2D, this.full.texture);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, width, height);
    const { levels } = this;
    this.#run("bright", this.full, levels[0]);
    for (let i = 1; i < LEVELS; i++) this.#run("shrink", levels[i - 1], levels[i]);
    glassy(true);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = LEVELS - 1; i > 0; i--) this.#run("grow", levels[i], levels[i - 1]);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ONE, gl.ZERO); // menambah cahaya tanpa membuat warnanya mentok
    this.#run("add", levels[0]);
    glassy(false);
    gl.enable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
    gl.useProgram(program);
  }
}
