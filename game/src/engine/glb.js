// Pembaca GLB kecil untuk berkas yang diekspor skrip di folder blender/.
const ARRAYS = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export async function loadGlb(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} tidak bisa dibuka (${response.status}).`);
  return parseGlb(await response.arrayBuffer());
}

export function parseGlb(buffer) {
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== 0x46546c67) throw new Error("Berkas ini bukan GLB.");
  const jsonSize = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonSize)));
  const binary = 20 + jsonSize + 8;

  function numbers({ bufferView, byteOffset = 0, componentType }, length) {
    const chunk = json.bufferViews[bufferView];
    if (chunk.byteStride) throw new Error("GLB dengan data berselang belum didukung; ekspor lewat blender/rigging.py.");
    const Values = ARRAYS[componentType];
    const start = binary + (chunk.byteOffset ?? 0) + byteOffset;
    return new Values(buffer.slice(start, start + length * Values.BYTES_PER_ELEMENT));
  }

  function read(index) {
    const accessor = json.accessors[index], { bufferView, componentType, type, count, sparse } = accessor, width = WIDTH[type];
    const values = bufferView === undefined ? new ARRAYS[componentType](count * width) : numbers(accessor, count * width);
    if (sparse) { // bentuk ekspresi hanya menyimpan titik yang bergerak
      const spots = numbers(sparse.indices, sparse.count), moved = numbers({ ...sparse.values, componentType }, sparse.count * width);
      spots.forEach((spot, i) => values.set(moved.subarray(i * width, (i + 1) * width), spot * width));
    }
    return values;
  }
  return { json, read };
}

export const emptyMesh = () => ({ position: [], normal: [], color: [], glow: [], joints: [], weights: [], index: [] });

/** Gabungkan mesh dari beberapa node; warna dan cahaya material pindah ke tiap titik. */
export function mergeMeshes({ json, read }, nodes) {
  const mesh = emptyMesh();
  for (const node of nodes) {
    for (const { attributes, indices, material } of json.meshes[node.mesh].primitives) {
      const { pbrMetallicRoughness, emissiveFactor = [0, 0, 0], extensions, extras } = json.materials[material];
      const [r, g, b] = pbrMetallicRoughness.baseColorFactor;
      const emission = extras?.shine ?? Math.max(...emissiveFactor) * (extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1);
      const start = mesh.position.length / 3;
      const position = read(attributes.POSITION);
      for (const value of position) mesh.position.push(value);
      for (const value of read(attributes.NORMAL)) mesh.normal.push(value);
      for (let i = 0; i < position.length; i += 3) {
        mesh.color.push(r, g, b, 1);
        mesh.glow.push(emission / Math.max(r, g, b), extras?.glow ?? 0);
      }
      if ("JOINTS_0" in attributes) {
        for (const value of read(attributes.JOINTS_0)) mesh.joints.push(value);
        for (const value of read(attributes.WEIGHTS_0)) mesh.weights.push(value);
      }
      for (const value of read(indices)) mesh.index.push(start + value);
    }
  }
  return mesh;
}

/** Bentuk ekspresi sebuah node: { nama: geseran tiap titik }, urutan titiknya sama dengan mergeMeshes([node]). */
export function readShapes({ json, read }, { mesh }) {
  const { primitives, extras } = json.meshes[mesh];
  return Object.fromEntries(extras.targetNames.map((name, i) => [name, Float32Array.from(primitives.flatMap(({ targets }) => [...read(targets[i].POSITION)]))]));
}
