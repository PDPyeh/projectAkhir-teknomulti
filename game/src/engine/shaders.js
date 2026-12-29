// Semua GLSL. Dunia dihitung dengan sumbu Y ke atas.
export const JOINTS = 52;   // batas tulang per model; tiap tulang memakai 3 dari sedikitnya 256 vec4 yang dijamin ada di HP
export const LAMPS = 8;     // cahaya yang masih dihitung langsung: milik pemain, efek, dan lampu yang sedang menyala atau padam
export const GLOW = 4;      // nyala terkuat sebuah titik
export const CHANNELS = 32; // kanal pendar: tetap, rusak, lalu satu untuk tiap lampu milik benda
export const DOTS = 12;     // pendar yang berpindah-pindah
export const BLOBS = 6;     // bayangan di tanah

// ---------------------------------------------------------------- benda padat: kota, pemain, langit

const SOLID_VERTEX = `#version 300 es
layout(location = 0) in vec3 aPosition; // 0-1 di dalam kotak bentuknya
layout(location = 1) in float aGlow;
layout(location = 2) in vec3 aNormal;
layout(location = 3) in vec4 aColor;    // akar warnanya, supaya warna gelap tetap teliti; a = kanal cahaya
uniform mat4 uView;    // dunia ke layar
uniform vec3 uBox[2];  // sudut dan ukuran kotak bentuknya
uniform vec4 uPlace;   // letak dan ukuran
uniform vec2 uTurn;    // kosinus dan sinus hadapnya
uniform vec3 uGlow;    // terang tiga kanal cahaya

vec3 turn(vec3 v) { return vec3(v.x * uTurn.x + v.z * uTurn.y, v.y, v.z * uTurn.x - v.x * uTurn.y); }
vec3 place(vec3 v) { return turn(v) * uPlace.w + uPlace.xyz; }
float glow() { return aGlow * ${GLOW.toFixed(1)} * uGlow[int(aColor.a * 255.0 + 0.5)]; }
`;

// Kebanyakan hitungan warna cukup 16 bit, yang di GPU HP dua kali lebih cepat; hanya letak yang perlu 32 bit
const SOLID_FRAGMENT = `#version 300 es
precision mediump float;
precision mediump sampler3D;
uniform vec4 uWash; // celup seluruh gambar ke satu warna: rgb (sRGB) dan kadarnya
out vec4 color;

/** Redam yang terlalu terang tanpa menggeser warnanya, lalu ke sRGB. */
vec3 tone(vec3 shade) {
  float peak = max(max(shade.r, shade.g), max(shade.b, 0.001));
  float soft = peak < 0.45 ? peak : 1.0 - 0.55 * exp((0.45 - peak) / 0.55);
  shade = mix(shade * (soft / peak), vec3(soft), clamp((peak - 2.5) * 0.06, 0.0, 0.25));
  return pow(max(shade, 0.0), vec3(1.0 / 2.2));
}

/** Celupan, bintik halus supaya gradasi malam tidak bergaris, dan alfa = kadar nyala untuk Bloom. */
vec4 finish(vec3 shade, float shine) {
  if (uWash.a > 0.0) shade = mix(shade, uWash.rgb * (0.30 + 1.25 * dot(shade, vec3(0.35, 0.50, 0.15))), uWash.a);
  highp float grain = fract(52.982919 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  return vec4(shade + grain / 200.0, min(shine, 1.0));
}
`;

const LIGHTS = `
in highp vec3 vWorld;
uniform sampler3D uBaked; // lampu yang di-bake, lihat LightMap
uniform highp vec3 uBakedFrom, uBakedScale;
uniform vec3 uLamp;       // warna dan kuat lampu kota
uniform int uLamps;       // cahaya langsung yang sampai ke benda ini
uniform highp vec4 uLampAt[${LAMPS}]; // letak dan 1 / jangkauan
uniform vec3 uLampColor[${LAMPS}];

vec3 lamps(vec3 normal) {
  vec4 baked = texture(uBaked, (vWorld - uBakedFrom) * uBakedScale);
  vec3 light = uLamp * (baked.a * max(0.85 * dot(normal, baked.xyz * 2.0 - 1.0) + 0.15 * baked.a, 0.0));
  for (int i = 0; i < uLamps; i++) {
    vec3 ray = (uLampAt[i].xyz - vWorld) * uLampAt[i].w;
    float far = dot(ray, ray) + 0.0001, near = max(1.0 - far, 0.0);
    light += uLampColor[i] * (near * near * max(dot(normal, ray) * inversesqrt(far) * 0.85 + 0.15, 0.0));
  }
  return light;
}
`;

/** Kota dan benda: mukanya rata, jadi cahaya langit, kabut, dan nyalanya cukup dihitung per titik. */
export const CITY = [`${SOLID_VERTEX}
uniform vec3 uEye, uSkyLight, uGroundLight, uMoonLight, uMoonAt;
uniform float uFog;
out vec3 vWorld, vNormal, vColor, vBase;
out vec2 vAir; // kabut dan nyala

void main() {
  vWorld = place(uBox[0] + aPosition * uBox[1]);
  vNormal = turn(aNormal);
  vColor = aColor.rgb * aColor.rgb;
  float shine = glow(), clear = exp(-length(uEye - vWorld) * uFog);
  vBase = vColor * (mix(uGroundLight, uSkyLight, vNormal.y * 0.5 + 0.5) + uMoonLight * max(dot(vNormal, uMoonAt), 0.0) + shine);
  vAir = vec2(1.0 - clear, shine * 0.7 * clear);
  gl_Position = uView * vec4(vWorld, 1.0);
}`, `${SOLID_FRAGMENT}${LIGHTS}
in vec3 vNormal, vColor, vBase;
in vec2 vAir;
uniform vec3 uFogColor;

void main() {
  color = finish(tone(mix(vBase + vColor * lamps(vNormal), uFogColor, vAir.x)), vAir.y);
}`];

/** Pemain dan yang dipegangnya: bertulang, dengan cahaya tepi, kilatan kena pukul, dan gaya poster. */
export const BODY = [`${SOLID_VERTEX}
layout(location = 4) in vec4 aJoints;
layout(location = 5) in vec4 aWeights;
uniform vec4 uJoints[${JOINTS * 3}]; // tiga baris matriks tiap tulang
out vec3 vWorld, vNormal, vColor;
out float vGlow;

mat3x4 joint(float index) { // tiap kolomnya satu baris matriks, jadi mengalikannya dari kanan: titik * joint
  int i = int(index) * 3;
  return mat3x4(uJoints[i], uJoints[i + 1], uJoints[i + 2]);
}

void main() {
  mat3x4 skin = joint(aJoints.x) * aWeights.x + joint(aJoints.y) * aWeights.y + joint(aJoints.z) * aWeights.z + joint(aJoints.w) * aWeights.w;
  vWorld = place(vec4(uBox[0] + aPosition * uBox[1], 1.0) * skin);
  vNormal = turn(vec4(aNormal, 0.0) * skin);
  vColor = aColor.rgb * aColor.rgb;
  vGlow = glow();
  gl_Position = uView * vec4(vWorld, 1.0);
}`, `${SOLID_FRAGMENT}${LIGHTS}
in vec3 vNormal, vColor;
in float vGlow;
uniform highp vec3 uEye;
uniform highp float uFog;
uniform vec3 uSkyLight, uGroundLight, uMoonLight, uMoonAt, uFogColor;
uniform float uFlash;     // 0-1: memutih saat kena pukul
uniform float uPoster;    // 0-1: gaya poster, empat warna rata
uniform vec3 uTones[4];   // warna poster dari yang tergelap (sRGB)
uniform vec3 uFire;       // warna poster untuk bagian yang menyala
uniform vec3 uKey;        // arah cahaya poster

vec3 poster(vec3 normal) {
  float bright = pow(dot(vColor, vec3(0.30, 0.59, 0.11)), 1.0 / 2.2);
  float value = bright * (0.52 + 0.68 * (dot(normal, uKey) * 0.5 + 0.5));
  vec3 ink = value > 0.60 ? uTones[3] : value > 0.35 ? uTones[2] : value > 0.175 ? uTones[1] : uTones[0];
  float high = max(max(vColor.r, vColor.g), max(vColor.b, 0.001)), low = min(min(vColor.r, vColor.g), vColor.b);
  float vivid = smoothstep(0.55, 0.80, (high - low) / high) * step(0.05, high); // yang warnanya kuat tetap dikenali
  ink = mix(ink, pow(vColor / high, vec3(1.0 / 2.2)) * mix(0.55, 0.95, step(0.35, value)), vivid * 0.75);
  return mix(ink, uFire, step(0.3, vGlow));
}

void main() {
  highp vec3 toEye = uEye - vWorld;
  highp float far = length(toEye);
  vec3 normal = normalize(vNormal);
  vec3 light = mix(uGroundLight, uSkyLight, normal.y * 0.5 + 0.5) + uMoonLight * max(dot(normal, uMoonAt), 0.0) + lamps(normal);
  float edge = 1.0 - max(dot(normal, toEye / far), 0.0), clear = exp(-far * uFog);
  edge *= edge * edge;
  vec3 shade = vColor * (light + vGlow) + uSkyLight * edge + uFlash * vec3(1.0, 0.86, 0.66) * (0.5 + edge);
  shade = tone(mix(uFogColor, shade, clear));
  if (uPoster > 0.0) shade = mix(shade, poster(normal), uPoster);
  color = finish(shade, (vGlow * 0.7 + uFlash * 0.1) * clear);
}`];

/** Langit dan zebra raksasa di menu: warnanya apa adanya, tanpa lampu dan kabut. */
export const SKY = [`${SOLID_VERTEX}
out vec3 vColor;
out float vShine;

void main() {
  vColor = aColor.rgb * aColor.rgb;
  vShine = glow() * 0.7;
  gl_Position = uView * vec4(place(uBox[0] + aPosition * uBox[1]), 1.0);
}`, `${SOLID_FRAGMENT}
in vec3 vColor;
in float vShine;

void main() {
  color = finish(tone(vColor), vShine);
}`];

// ---------------------------------------------------------------- yang tembus pandang, digambar lewat p5

const CAMERA = `#version 300 es
precision highp float;
uniform mat4 uModelMatrix, uViewMatrix, uProjectionMatrix;
uniform vec2 uShift; // geser gambar ke area layar yang tidak tertutup tombol
in vec3 aPosition;

vec4 project(vec4 view) {
  vec4 clip = uProjectionMatrix * view;
  clip.xy += uShift * clip.w;
  return clip;
}
`;

// Pendar lampu (tinggi 0) atau sorot ke tanah (tinggi > 0), selalu menghadap kamera. Semuanya satu bentuk, supaya sekali gambar.
const HALO_VERTEX = `${CAMERA}
in vec4 aCorner; // u, v, lebar, tinggi sorot
in vec4 aTint;   // warna, kanal cahaya; kanal negatif = pendar berpindah nomor -1, -2, ...
uniform float uGlow[${CHANNELS}];
uniform vec4 uDotAt[${DOTS}]; // letak dan ukuran
uniform vec3 uDotHue[${DOTS}];
uniform float uFog;
out vec2 vCorner;
out vec4 vTint;

void main() {
  int channel = max(int(aTint.a), 0), moving = max(int(-aTint.a) - 1, 0);
  vec4 spot = aTint.a < 0.0 ? uDotAt[moving] : vec4(aPosition, 1.0);
  vec3 tint = aTint.a < 0.0 ? uDotHue[moving] : aTint.rgb * uGlow[channel];
  float beam = step(0.001, aCorner.w), size = aCorner.z * spot.w;
  vec4 view = uViewMatrix * uModelMatrix * vec4(spot.xyz - vec3(0.0, aCorner.y * aCorner.w * beam, 0.0), 1.0);
  view.xyz *= 1.0 - (1.0 - beam) * min(size * 0.45 / length(view.xyz), 0.5); // maju sedikit supaya tidak tertelan lampunya
  view.xy += mix(aCorner.xy * size, vec2(aCorner.x * mix(0.10, size, aCorner.y), 0.0), beam);
  vCorner = aCorner.xy;
  tint *= exp(-length(view.xyz) * uFog);
  float power = max(max(tint.r, tint.g), max(tint.b, 0.0001));
  vTint = vec4(pow(tint / power, vec3(1.0 / 2.2)) * (1.0 - exp(-power * 1.1)), beam);
  gl_Position = project(view);
}`;

const HALO_FRAGMENT = `#version 300 es
precision mediump float;
in vec2 vCorner;
in vec4 vTint;
out vec4 color;

void main() {
  float shape = max(1.0 - length(vCorner), 0.0);
  shape = vTint.a < 0.5 ? shape * shape * shape * 0.75 : pow(max(1.0 - abs(vCorner.x), 0.0), 1.6) * pow(max(1.0 - vCorner.y, 0.0), 1.4) * 0.13;
  color = vec4(vTint.rgb * shape, 0.0);
}`;

const SHADOW_VERTEX = `${CAMERA}
uniform vec4 uBlob[${BLOBS}]; // letak dan ukuran; y titiknya = bayangan ke berapa
uniform float uDark[${BLOBS}];
out vec3 vBlob;

void main() {
  int i = int(aPosition.y + 0.5);
  vBlob = vec3(aPosition.xz, uDark[i]);
  gl_Position = project(uViewMatrix * uModelMatrix * vec4(uBlob[i].xyz + vec3(aPosition.x, 0.0, aPosition.z) * uBlob[i].w, 1.0));
}`;

const SHADOW_FRAGMENT = `#version 300 es
precision mediump float;
in vec3 vBlob;
out vec4 color;

void main() {
  color = vec4(0.0, 0.0, 0.0, vBlob.z * smoothstep(1.0, 0.25, length(vBlob.xy)));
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
  halo: p.createShader(HALO_VERTEX, HALO_FRAGMENT),
  shadow: p.createShader(SHADOW_VERTEX, SHADOW_FRAGMENT),
  burst: p.createShader(BURST_VERTEX, BURST_FRAGMENT),
  bolt: p.createShader(BOLT_VERTEX, BOLT_FRAGMENT),
  arc: p.createShader(ARC_VERTEX, ARC_FRAGMENT),
});
