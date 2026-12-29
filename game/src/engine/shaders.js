// Semua GLSL. Dunia dihitung dengan sumbu Y ke atas; p5 memakai Y ke bawah, jadi `flip` membaliknya.
export const JOINTS = 52; // batas tulang per model; tiap tulang memakai 3 dari sedikitnya 256 vec4 yang dijamin ada di HP
export const LAMPS = 8;   // lampu per piksel: 6 dari kota, 2 dari pemain

const CAMERA = `#version 300 es
precision highp float;
uniform mat4 uModelMatrix, uViewMatrix, uProjectionMatrix;
uniform vec2 uShift; // geser gambar ke area layar yang tidak tertutup tombol
const vec3 flip = vec3(1.0, -1.0, 1.0);
in vec3 aPosition;

vec4 project(vec4 view) {
  vec4 clip = uProjectionMatrix * view;
  clip.xy += uShift * clip.w;
  return clip;
}
`;

const solidVertex = (skinned) => `${CAMERA}
in vec3 aNormal;
in vec4 aVertexColor;
in vec2 aGlow; // kuat cahaya, kanal (0-2, atau -1 untuk langit)
${skinned ? `in vec4 aJoints, aWeights;
uniform vec4 uJoints[${JOINTS * 3}]; // tiga baris matriks tiap tulang

mat3x4 joint(float index) { // tiap kolomnya satu baris matriks, jadi mengalikannya dari kanan: titik * joint
  int i = int(index) * 3;
  return mat3x4(uJoints[i], uJoints[i + 1], uJoints[i + 2]);
}` : ""}
uniform vec3 uGlow;
out vec3 vWorld, vNormal, vColor;
out float vGlow;
flat out float vSky;

void main() {
  vec4 position = vec4(aPosition, 1.0);
  vec3 normal = aNormal;
  ${skinned ? `mat3x4 skin = joint(aJoints.x) * aWeights.x + joint(aJoints.y) * aWeights.y + joint(aJoints.z) * aWeights.z + joint(aJoints.w) * aWeights.w;
  position.xyz = position * skin;
  normal = vec4(normal, 0.0) * skin;` : ""}
  vec4 world = uModelMatrix * position;
  vWorld = world.xyz * flip;
  vNormal = mat3(uModelMatrix) * normal * flip;
  vColor = aVertexColor.rgb;
  vSky = aGlow.y < 0.0 ? 1.0 : 0.0;
  vGlow = aGlow.x * uGlow[int(max(aGlow.y, 0.0))];
  gl_Position = project(uViewMatrix * world);
}`;

const SOLID_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vWorld, vNormal, vColor;
in float vGlow;
flat in float vSky;
uniform vec3 uEye, uSkyLight, uGroundLight, uMoonLight, uMoonAt, uFogColor;
uniform vec4 uLampAt[${LAMPS}]; // letak dan jangkauan
uniform vec3 uLampColor[${LAMPS}];
uniform float uFog, uRim;
uniform float uFlash;     // 0-1: memutih saat kena pukul
uniform float uPoster;    // 0-1: gaya poster, empat warna rata
uniform vec3 uTones[4];   // warna poster dari yang tergelap (sRGB)
uniform vec3 uFire;       // warna poster untuk bagian yang menyala
uniform vec3 uKey;        // arah cahaya poster
uniform vec4 uWash;       // celup seluruh gambar ke satu warna: rgb (sRGB) dan kadarnya
out vec4 color;

vec3 poster(vec3 normal) {
  float bright = pow(dot(vColor, vec3(0.30, 0.59, 0.11)), 1.0 / 2.2);
  float value = bright * (0.52 + 0.68 * (dot(normal, uKey) * 0.5 + 0.5));
  vec3 tone = value > 0.60 ? uTones[3] : value > 0.35 ? uTones[2] : value > 0.175 ? uTones[1] : uTones[0];
  float high = max(max(vColor.r, vColor.g), vColor.b), low = min(min(vColor.r, vColor.g), vColor.b);
  float vivid = smoothstep(0.55, 0.80, (high - low) / max(high, 0.001)) * step(0.05, high); // yang warnanya kuat tetap dikenali
  tone = mix(tone, pow(vColor / high, vec3(1.0 / 2.2)) * mix(0.55, 0.95, step(0.35, value)), vivid * 0.75);
  return mix(tone, uFire, step(0.3, vGlow));
}

void main() {
  vec3 toEye = uEye - vWorld;
  float far = length(toEye);
  vec3 normal = normalize(vNormal);
  vec3 light = mix(uGroundLight, uSkyLight, normal.y * 0.5 + 0.5) + uMoonLight * max(dot(normal, uMoonAt), 0.0);
  for (int i = 0; i < ${LAMPS}; i++) {
    vec3 ray = uLampAt[i].xyz - vWorld;
    float near = max(1.0 - dot(ray, ray) / (uLampAt[i].w * uLampAt[i].w), 0.0);
    light += uLampColor[i] * near * near * max(dot(normal, normalize(ray)) * 0.85 + 0.15, 0.0);
  }
  float edge = pow(1.0 - max(dot(normal, toEye / far), 0.0), 3.0);
  vec3 shade = vColor * (light + vGlow) + uSkyLight * edge * uRim + uFlash * vec3(1.0, 0.86, 0.66) * (0.5 + edge);
  shade = mix(shade, uFogColor, 1.0 - exp(-far * uFog));
  shade = mix(shade, vColor, vSky);
  // Redam yang terlalu terang tanpa menggeser warnanya, ke sRGB, lalu bintik halus supaya gradasi malam tidak bergaris
  float peak = max(max(shade.r, shade.g), max(shade.b, 0.0001));
  float soft = peak < 0.45 ? peak : 1.0 - 0.55 * exp((0.45 - peak) / 0.55);
  shade = mix(shade * soft / peak, vec3(soft), clamp((peak - 2.5) * 0.06, 0.0, 0.25));
  shade = pow(shade, vec3(1.0 / 2.2));
  if (uPoster > 0.0) shade = mix(shade, poster(normal), uPoster);
  shade = mix(shade, uWash.rgb * (0.30 + 1.25 * dot(shade, vec3(0.35, 0.50, 0.15))), uWash.a);
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  // Alfa = kadar nyala untuk Bloom, makin jauh makin tertelan kabut (kecuali langit)
  float shine = (vGlow * 0.7 + uFlash * 0.1) * exp(-far * uFog * (1.0 - vSky));
  color = vec4(shade + grain / 200.0, min(shine, 1.0));
}`;

// Pendar lampu (tinggi 0) atau sorot ke tanah (tinggi > 0), selalu menghadap kamera
const HALO_VERTEX = `${CAMERA}
in vec4 aCorner; // u, v, lebar, tinggi sorot
in vec4 aTint;   // warna, kanal cahaya
uniform vec3 uGlow, uHue;
uniform float uFog, uSize;
out vec2 vCorner;
out vec4 vTint;

void main() {
  float beam = step(0.001, aCorner.w);
  vec3 anchor = aPosition - vec3(0.0, aCorner.y * aCorner.w * beam, 0.0);
  vec4 view = uViewMatrix * uModelMatrix * vec4(anchor, 1.0);
  float size = aCorner.z * uSize;
  view.xyz *= 1.0 - (1.0 - beam) * min(size * 0.45 / length(view.xyz), 0.5); // maju sedikit supaya tidak tertelan lampunya
  view.xy += mix(aCorner.xy * size, vec2(aCorner.x * mix(0.10, size, aCorner.y), 0.0), beam);
  vCorner = aCorner.xy;
  vTint = vec4(aTint.rgb * uHue * uGlow[int(aTint.a)] * exp(-length(view.xyz) * uFog), beam);
  gl_Position = project(view);
}`;

const HALO_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vCorner;
in vec4 vTint;
out vec4 color;

void main() {
  float ball = pow(max(1.0 - length(vCorner), 0.0), 3.0) * 0.75;
  float beam = pow(max(1.0 - abs(vCorner.x), 0.0), 1.6) * pow(1.0 - vCorner.y, 1.4) * 0.13;
  float power = max(max(vTint.r, vTint.g), max(vTint.b, 0.0001));
  vec3 hue = pow(vTint.rgb / power, vec3(1.0 / 2.2));
  color = vec4(hue * (1.0 - exp(-power * 1.1)) * mix(ball, beam, vTint.a), 0.0);
}`;

const SHADOW_VERTEX = `${CAMERA}
out vec2 vCorner;

void main() {
  vCorner = aPosition.xz;
  gl_Position = project(uViewMatrix * uModelMatrix * vec4(aPosition, 1.0));
}`;

const SHADOW_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vCorner;
uniform float uDark;
out vec4 color;

void main() {
  color = vec4(0.0, 0.0, 0.0, uDark * smoothstep(1.0, 0.25, length(vCorner)));
}`;

// Semburan: serpihan wajik yang gerakannya dihitung penuh di sini, jadi JavaScript cukup mengirim umurnya
const BURST_VERTEX = `${CAMERA}
in vec4 aSeed;
uniform vec3 uFrom, uAim;
uniform vec4 uMotion; // cepat, sebar (0 searah - 1 segala arah), gravitasi, hambatan udara
uniform vec4 uShape;  // ukuran awal, ukuran akhir, panjang coretan, lama hidup
uniform vec4 uSpawn;  // umur, jeda muncul, jari-jari tempat muncul, bagian yang dipakai (0-1)
out vec2 vCorner;
out float vLife;

void main() {
  float life = uShape.w * (0.55 + 0.45 * aSeed.z);
  float t = (uSpawn.x - aSeed.w * uSpawn.y) / life;
  vCorner = aPosition.xy;
  vLife = t;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (t <= 0.0 || t >= 1.0 || fract(aSeed.w * 7.13) > uSpawn.w) return;
  float turn = aSeed.x * 6.2832, height = aSeed.y * 2.0 - 1.0;
  vec3 ball = vec3(cos(turn) * sqrt(1.0 - height * height), height, sin(turn) * sqrt(1.0 - height * height));
  vec3 aim = normalize(mix(uAim, ball, uMotion.y) + 0.0001) * uMotion.x * (0.35 + 0.65 * fract(aSeed.z * 5.7));
  float time = t * life, drag = max(uMotion.w, 0.001), slow = exp(-drag * time);
  vec3 at = uFrom + ball * uSpawn.z + aim * (1.0 - slow) / drag;
  at.y = max(at.y - 0.5 * uMotion.z * time * time, 0.03);
  vec3 speed = aim * slow - vec3(0.0, uMotion.z * time, 0.0);
  vec4 view = uViewMatrix * uModelMatrix * vec4(at, 1.0);
  vec2 pull = (uViewMatrix * uModelMatrix * vec4(speed, 0.0)).xy;
  vec2 along = length(pull) > 0.001 ? normalize(pull) : vec2(0.0, 1.0);
  float size = mix(uShape.x, uShape.y, t);
  view.xy += vec2(-along.y, along.x) * aPosition.x * size + along * aPosition.y * (size + uShape.z * length(pull));
  gl_Position = project(view);
}`;

const BURST_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vCorner;
in float vLife;
uniform vec3 uHueA, uHueB;
uniform float uPower;
out vec4 color;

void main() {
  float shape = smoothstep(1.0, 0.55, abs(vCorner.x) + abs(vCorner.y));
  color = vec4(mix(uHueA, uHueB, vLife) * shape * uPower * (1.0 - vLife * vLife), shape * (1.0 - vLife) * 0.45);
}`;

// Petir: pita bergerigi dari uFrom ke uAim, bentuknya berganti tiap uSpawn.x berubah
const BOLT_VERTEX = `${CAMERA}
in vec4 aSeed; // helai ke berapa
uniform vec3 uFrom, uAim;
uniform vec4 uShape; // tebal, goyangan, -, -
uniform vec4 uSpawn; // umur, -, -, -
out vec2 vCorner;
out float vLife;

float hash(float n) { return fract(sin(n * 91.3458) * 47453.5453) * 2.0 - 1.0; }

vec3 point(float t) {
  float salt = floor(uSpawn.x * 24.0) * 3.7 + aSeed.x * 17.0, knot = floor(t * 14.0 + 0.5);
  float loose = sin(clamp(t, 0.0, 1.0) * 3.1416) * uShape.y * (1.0 + 0.6 * aSeed.x);
  return mix(uFrom, uAim, t) + vec3(hash(knot + salt), hash(knot * 1.7 + salt + 5.0) * 0.6, hash(knot * 2.3 + salt + 9.0)) * loose;
}

void main() {
  vec4 view = uViewMatrix * uModelMatrix * vec4(point(aPosition.x), 1.0);
  vec4 ahead = uViewMatrix * uModelMatrix * vec4(point(aPosition.x + 0.0715), 1.0);
  vec2 along = normalize(ahead.xy - view.xy + 0.0001);
  view.xy += vec2(-along.y, along.x) * aPosition.y * uShape.x / (1.0 + aSeed.x * 1.4);
  vCorner = aPosition.xy;
  vLife = aSeed.x;
  gl_Position = project(view);
}`;

const BOLT_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vCorner;
in float vLife;
uniform vec3 uHueA, uHueB;
uniform float uPower;
out vec4 color;

void main() {
  float core = 1.0 - abs(vCorner.y);
  color = vec4((uHueB * core + uHueA * smoothstep(0.55, 0.9, core)) * uPower, core * 0.5) / (1.0 + vLife);
}`;

// Tebasan (busur) dan gelombang (cincin di tanah); aPosition: x sepanjang busur 0-1, y dari dalam ke luar 0-1
const ARC_VERTEX = `${CAMERA}
uniform vec4 uShape; // jari-jari dalam, jari-jari luar, sudut awal, sudut akhir
out vec2 vCorner;

void main() {
  float turn = mix(uShape.z, uShape.w, aPosition.x), radius = mix(uShape.x, uShape.y, aPosition.y);
  vCorner = aPosition.xy;
  gl_Position = project(uViewMatrix * uModelMatrix * vec4(sin(turn) * radius, 0.0, cos(turn) * radius, 1.0));
}`;

const ARC_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vCorner;
uniform vec3 uHueA, uHueB;
uniform vec4 uSpawn; // umur 0-1, 1 = cincin penuh
uniform float uPower;
out vec4 color;

void main() {
  float shape;
  if (uSpawn.y > 0.5) {
    shape = pow(vCorner.y, 2.0) * smoothstep(1.0, 0.86, vCorner.y) * (1.0 - uSpawn.x);
  } else {
    float head = uSpawn.x * 2.1, behind = head - vCorner.x; // sapuan melewati busur, ekornya memudar
    float taper = sin(clamp(vCorner.x, 0.0, 1.0) * 3.1416);
    shape = step(0.0, behind) * exp(-behind * 1.8) * smoothstep(1.0 - 0.95 * taper, 1.0, vCorner.y) * smoothstep(1.0, 0.94, vCorner.y);
  }
  color = vec4(mix(uHueB, uHueA, pow(vCorner.y, 3.0)) * shape * uPower, shape * 0.4);
}`;

export const createShaders = (p) => ({
  still: p.createShader(solidVertex(false), SOLID_FRAGMENT),
  skinned: p.createShader(solidVertex(true), SOLID_FRAGMENT),
  halo: p.createShader(HALO_VERTEX, HALO_FRAGMENT),
  shadow: p.createShader(SHADOW_VERTEX, SHADOW_FRAGMENT),
  burst: p.createShader(BURST_VERTEX, BURST_FRAGMENT),
  bolt: p.createShader(BOLT_VERTEX, BOLT_FRAGMENT),
  arc: p.createShader(ARC_VERTEX, ARC_FRAGMENT),
});
