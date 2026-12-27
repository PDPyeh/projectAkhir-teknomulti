// Langit di atas kota: Hossei jatuh melayang di atas zebra cross raksasa. Dipakai layar judul, menu, dan layar tamat.
import { glide, sweep, tall } from "../engine/camera.js";
import { smooth } from "../engine/math.js";
import { buildCrossing } from "../world/pieces.js";
import { calm } from "../ui/dom.js";

const PLACE = [0, 36, 4];
const TINT = [0.22, 0.32, 0.58, 0.42]; // kota di bawah dicelup biru malam, supaya Hossei dan tulisan menonjol

export class Sky {
  constructor({ cast, rules, director, effects, renderer }) {
    Object.assign(this, { director, effects, renderer });
    this.hero = cast.create(rules.hero.id);
    this.hero.ground = null;
    this.hero.poster = 1;
    this.hero.watch = () => renderer.view?.eye; // selalu menatap kamera
    this.hero.wind = [0, 7, 0]; // angin dari bawah, karena ia sedang jatuh
    this.crossing = { mesh: buildCrossing("ECE6D6"), at: [0, 0, 0], turn: 0, visible: true, plain: true, reach: 9, glow: [1, 1, 1] };
  }

  /** tint: warna yang mencelup kota di bawah, [r, g, b, kuat]. */
  enter(stage, tint = TINT) {
    const { scene } = stage;
    Object.assign(this, { stage, tint });
    this.kept = { actors: scene.actors, fog: scene.fog, block: this.director.block };
    this.hero.place([...PLACE], 0);
    this.hero.play("Float", 0);
    Object.assign(scene, { actors: [this.hero], fog: 0.009 });
    scene.props.push(this.crossing);
    this.director.block = null;
    this.effects.list.length = 0;
    Object.assign(this, { clock: 0, ember: 0, speed: 0 });
  }

  leave() {
    const { scene } = this.stage;
    scene.actors = this.kept.actors;
    scene.fog = this.kept.fog;
    scene.props.splice(scene.props.indexOf(this.crossing), 1);
    this.director.block = this.kept.block;
    this.renderer.wash = [0, 0, 0, 0];
    this.effects.list.length = 0;
  }

  update(dt) {
    this.clock += dt;
    this.hero.update(dt);
    this.hero.at[1] -= this.speed * dt;
    if (this.speed) this.speed += 40 * dt;
    this.crossing.at = [PLACE[0], PLACE[1] - 1.2 + Math.sin(this.clock * 0.5) * 0.12, PLACE[2] + 0.2];
    // Makin dekat ke jalan celupannya memudar, dan dari sana langit harus kosong
    const { y } = this.director.now, [r, g, b, power] = this.tint;
    this.renderer.wash = [r, g, b, power * smooth((y - 6) / 24)];
    this.hero.visible = y > 14;
    this.crossing.visible = y > 14 && !this.bare;
    this.ember -= dt;
    if (this.ember > 0 || calm.matches || !this.hero.visible) return;
    this.ember = 0.5; // bara tertinggal ke atas, tanda Hossei sedang jatuh
    this.effects.burst([PLACE[0], PLACE[1] - 4, PLACE[2]], "hangat", { speed: 9, spread: 0.05, gravity: 0, drag: 0.1, size: [0.035, 0.035], streak: 0.03, life: 1.6, delay: 0.5, radius: 3.4, part: 0.22, power: 0.9 });
  }

  /**
   * Bidik Hossei: kamera berangkat dari `from` lalu mengendap, dan sesudah itu tetap berayun pelan.
   * Tanpa `from`, kamera berangkat dari tempatnya sekarang. `mood` = ekspresinya, `shift` = bidikan digeser ke arah
   * kepala dalam meter, `bare` = tanpa zebra, `wide` = yang berbeda di layar mendatar, `measure` = lihat Director.frame.
   */
  shoot({ mood = "calm", wide, ...view }, measure, seconds = 0.75) {
    this.hero.mood = mood;
    const pick = () => ({ ...view, ...(!tall() && wide) }), { from, bare = false } = pick();
    const aim = () => {
      const { size, yaw, pitch, roll, fov, shift = 0 } = pick();
      return { at: [PLACE[0], PLACE[1] + 1, PLACE[2] - shift], size, pitch, fov, yaw: yaw + Math.sin(this.clock * 0.45) * 3.5, roll: roll + Math.sin(this.clock * 0.33) * 2.5 };
    };
    this.bare = bare;
    this.director.frame(measure);
    if (from) this.director.cut({ ...aim(), ...from });
    return this.director.go(aim, seconds, from ? glide : sweep);
  }

  /** Dekat ke wajahnya dari atas, karena ia jatuh telentang. */
  portrait() {
    const { hero, director } = this;
    const face = (size, yaw, roll) => () => ({ at: hero.locate("Head", hero.cast.eyes), size: [size, size], yaw, pitch: 76, roll, fov: 34 });
    director.frame();
    director.cut(face(0.62, 24, -18));
    director.go(face(0.5, 6, -5), 1.2);
  }

  /** Jatuh sungguhan, untuk masuk ke jalan. */
  drop() {
    this.speed = 3;
  }

  /** Pulih: bara hangat naik di sekelilingnya. */
  warmth() {
    this.effects.warmth([...PLACE]);
    this.hero.feel("relief", 1.8);
  }
}
