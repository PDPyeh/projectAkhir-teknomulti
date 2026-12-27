// Penampil aset Nyala: memuat data, menyalakan panggung, lalu menghubungkan tombol.
import { loadGlb } from "../engine/glb.js";
import { loadCast, loadJson } from "../world/cast.js";
import { Kit } from "../world/pieces.js";
import { enemyTurn, heroTurn } from "./acts.js";
import { Showcase } from "./showcase.js";
import { createUi } from "./ui.js";

const ARENA = "data/arenas/perempatan.json";
const ACTS = { hero: ["Giliran Hossei", heroTurn], enemy: ["Giliran monster", enemyTurn] };

const labels = (list) => Object.entries(list).map(([id, { label }]) => [id, label]);

function viewsOf({ layout, city, actors, props }) {
  const triangles = (meshes) => meshes.reduce((sum, { index }) => sum + index.length / 3, 0);
  return [
    {
      id: null, name: layout.name, about: layout.about,
      facts: [[triangles(city.chunks.map(({ mesh }) => mesh)), "segitiga"], [layout.pieces.reduce((sum, { at }) => sum + at.length, 0), "potongan"], [city.lamps.length, "lampu"]],
      moves: Object.entries(ACTS).map(([id, [label]]) => [id, label]),
    },
    ...Object.entries({ ...actors, ...props }).map(([id, { cast, model, parts }]) => ({
      id, name: cast.name, about: cast.about,
      facts: model
        ? [
          [triangles([model.mesh, ...(model.face ? [model.face.mesh] : [])]), "segitiga"], [model.joints.length, "tulang"], [Object.keys(cast.clips).length, "gerakan"],
          ...(cast.faces ? [[Object.keys(cast.faces).length, "ekspresi"]] : []),
        ]
        : [[triangles(Object.values(parts)), "segitiga"]],
      moves: labels(cast.clips ?? {}),
      faces: cast.faces && labels(cast.faces),
    })),
  ];
}

async function start() {
  const [cast, layout] = await Promise.all([loadCast(), loadJson(ARENA)]);
  const kit = new Kit(await loadGlb(layout.kit)), { props } = cast;
  const actors = Object.fromEntries(Object.keys(cast.models).map((id) => [id, cast.create(id)]));
  const stage = new Showcase(document.querySelector("#stage"), { layout, kit, actors, props });
  await stage.ready;

  const open = (id, sheet = "moves") => {
    ui.show(id, sheet);
    stage.insets = ui.insets();
    stage.show(id, sheet === "faces");
  };
  const ui = createUi({
    views: viewsOf(stage),
    onShow: (id) => open(id),
    onSheet: (sheet) => open(stage.shown, sheet),
    async onMove(move) {
      if (stage.near) {
        actors[stage.shown].mood = move; // bertahan sampai ekspresi lain dipilih
        return;
      }
      if (stage.shown !== null) return actors[stage.shown].play(move);
      ui.busy(true);
      await ACTS[move][1](stage); // kalau tampilan berganti di tengah jalan, ini tidak pernah selesai dan tombolnya sudah baru
      ui.busy(false);
    },
  });
  stage.renderer.resized = () => {
    ui.hang();
    stage.insets = ui.insets();
    stage.frame();
  };
  stage.renderer.drawn = () => {
    const actor = actors[stage.shown];
    if (actor) ui.playing(...(stage.near ? [actor.mood, 0] : [actor.clip, actor.progress]));
  };
  window.nyala = stage; // untuk dicoba dari konsol, misalnya nyala.actors.tiang.play("Attack")
  ui.hang();
  open(null);
  ui.say("");
}

start().catch((error) => {
  console.error(error);
  document.querySelector("#status").textContent = `Aset gagal dimuat. ${error.message}`;
});
