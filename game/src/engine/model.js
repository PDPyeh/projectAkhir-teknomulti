// Model bertulang: isi satu GLB. Pemainnya di panggung ada di actor.js.
import { mergeMeshes, readShapes } from "./glb.js";
import { POSE, blendPoses, clamp, mix } from "./math.js";

const FPS = 30;
const PARTS = { translation: [0, 3], rotation: [3, 4], scale: [7, 3] };

/** Data satu GLB: mesh, tulang, dan klip. Bisa dipakai banyak Actor sekaligus. */
export class Model {
  constructor(glb) {
    const { json, read } = glb;
    const skin = json.skins[0];
    const parentOf = new Map(json.nodes.flatMap((node, index) => (node.children ?? []).map((child) => [child, index])));
    this.joints = skin.joints.map((index) => json.nodes[index].name);
    this.parents = skin.joints.map((index) => skin.joints.indexOf(parentOf.get(index)));
    this.lengths = skin.joints.map((index) => json.nodes[index].extras?.length ?? 0); // hanya diisi untuk tulang yang berayun
    this.inverseBind = read(skin.inverseBindMatrices);
    this.rest = new Float32Array(skin.joints.flatMap((index) => {
      const { translation = [0, 0, 0], rotation = [0, 0, 0, 1], scale = [1, 1, 1] } = json.nodes[index];
      return [...translation, ...rotation, ...scale];
    }));
    const nodes = json.nodes.filter((node) => "mesh" in node), face = nodes.find((node) => json.meshes[node.mesh].primitives[0].targets);
    this.mesh = mergeMeshes(glb, nodes.filter((node) => node !== face));
    this.face = face && { mesh: mergeMeshes(glb, [face]), shapes: readShapes(glb, face) }; // dipisah karena titiknya bergerak
    this.box = boundsOf(this.mesh.position); // [x, y, z] terkecil dan terbesar
    this.clips = Object.fromEntries(json.animations.map((animation) => [animation.name, this.#bake(animation, skin, read)]));
  }

  /** Simpan klip sebagai deretan pose 30 fps supaya memutarnya cukup membaca array. */
  #bake({ channels, samplers }, skin, read) {
    const tracks = channels.map(({ target, sampler }) => ({
      joint: skin.joints.indexOf(target.node),
      part: PARTS[target.path],
      times: read(samplers[sampler].input),
      values: read(samplers[sampler].output),
      stepped: samplers[sampler].interpolation === "STEP",
    }));
    const duration = Math.max(...tracks.map(({ times }) => times.at(-1)));
    const frames = Math.round(duration * FPS) + 1;
    const poses = new Float32Array(frames * this.rest.length);
    for (let frame = 0; frame < frames; frame++) poses.set(this.rest, frame * this.rest.length);
    for (const { joint, part: [offset, width], times, values, stepped } of tracks) {
      for (let frame = 0, key = 0; frame < frames; frame++) {
        const time = frame / FPS;
        while (key < times.length - 2 && times[key + 1] <= time + 1e-4) key++;
        const next = Math.min(key + 1, times.length - 1);
        const between = clamp((time - times[key]) / (times[next] - times[key] || 1), 0, 1);
        const t = stepped ? Math.floor(between + 1e-3) : between;
        for (let k = 0; k < width; k++) {
          poses[frame * this.rest.length + joint * POSE + offset + k] = mix(values[key * width + k], values[next * width + k], t);
        }
      }
    }
    return { poses, frames, duration };
  }

  sample(out, clip, time) {
    const { poses, frames } = this.clips[clip];
    const at = clamp(time * FPS, 0, frames - 1);
    const frame = Math.min(Math.floor(at), Math.max(frames - 2, 0));
    const stride = this.rest.length;
    blendPoses(out, poses, frame * stride, poses, Math.min(frame + 1, frames - 1) * stride, at - frame);
  }
}

export function boundsOf(position) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  position.forEach((value, i) => {
    min[i % 3] = Math.min(min[i % 3], value);
    max[i % 3] = Math.max(max[i % 3], value);
  });
  return { min, max };
}
