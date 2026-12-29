// Satu program shader WebGL. Yang digambar puluhan kali per gambar lewat sini, bukan lewat p5, karena di HP tiap perintahnya terasa.
const SENDERS = {
  [0x1406]: "uniform1f", [0x8b50]: "uniform2fv", [0x8b51]: "uniform3fv", [0x8b52]: "uniform4fv", // float, vec2, vec3, vec4
  [0x8b5c]: "uniformMatrix4fv", [0x1404]: "uniform1i", [0x8b5e]: "uniform1i", [0x8b5f]: "uniform1i", // mat4, int, sampler2D, sampler3D
};

export class Program {
  constructor(gl, vertex, fragment) {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`Shader: ${gl.getShaderInfoLog(shader)}`);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`Shader: ${gl.getProgramInfoLog(program)}`);
    Object.assign(this, { gl, program, uniforms: new Map() });
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const { name, type } = gl.getActiveUniform(program, i);
      this.uniforms.set(name.replace("[0]", ""), { spot: gl.getUniformLocation(program, name), send: SENDERS[type] });
    }
  }

  use() {
    this.gl.useProgram(this.program);
    return this;
  }

  /** Isi satu uniform dengan angka atau array; yang tidak dipakai shadernya dan angka yang tidak berubah dilewati. Programnya harus sedang aktif. */
  set(name, value) {
    const uniform = this.uniforms.get(name);
    if (!uniform || uniform.last === value && typeof value === "number") return;
    uniform.last = value;
    if (uniform.send === "uniformMatrix4fv") this.gl.uniformMatrix4fv(uniform.spot, false, value);
    else this.gl[uniform.send](uniform.spot, value);
  }
}
