// Tampilan saat berkeliling: HP, peta, lampu gerbang, tombol tebas, pesan singkat, dan papan tutorial.
import { bulbRow } from "./bulb.js";
import { el, replay, tap } from "./dom.js";
import { Minimap } from "./minimap.js";
import { createVitals } from "./vitals.js";

const mouse = matchMedia("(hover: hover) and (pointer: fine)");
/** Kalimat dengan [W] jadi gambar tombol. */
const keycaps = (text) => text.split(/\[(.+?)\]/).map((part, i) => (i % 2 ? el("kbd", { text: part }) : part));

export class Hud {
  /** on: { attack(), act(), menu(), skip() } */
  constructor(on) {
    this.node = document.querySelector("#hud");
    this.vitals = createVitals();
    this.map = new Minimap();
    this.bulbs = bulbRow(3);
    this.title = el("h2");
    this.note = el("p.note", { aria: { role: "status" } });
    this.alert = el("div.alert", { hidden: true, text: "!", aria: { hidden: "true" } });
    this.act = el("button.act", { hidden: true, ...tap(on.act) });
    this.attack = el("button.attack", { text: "Tebas", ...tap(on.attack) });
    this.guide = el("div.guide", { aria: { role: "status" } }, [el("h2"), el("p"), el("button", tap(on.skip))]);
    this.node.append(
      this.vitals.node,
      el("div.corner", {}, [this.map.canvas, el("div.goal", {}, [this.title, this.bulbs.node]), el("button.open", { text: "Menu", ...tap(on.menu) })]),
      this.note, this.act, this.attack, this.alert, el("i.swipe"), this.guide,
    );
  }

  open(stage) {
    this.stage = stage;
    this.map.open(stage);
    this.title.textContent = stage.name;
  }

  show(state) {
    this.node.hidden = !state;
  }

  refresh(rules, hero) {
    this.vitals.set(rules, hero);
    this.bulbs.set(this.stage.beaten);
  }

  /** Tombol yang muncul di dekat sebuah tempat; kosongkan untuk menyembunyikan. */
  offer(text) {
    this.act.hidden = !text;
    if (text) this.act.textContent = text;
  }

  /** Sembunyikan semua kecuali pesan, untuk adegan pendek. */
  quiet(state) {
    this.node.classList.toggle("quiet", state);
  }

  /** Tiap frame saat berkeliling: gambar peta, dan taruh tanda seru di atas monster yang baru melihat Hossei. */
  track(hero, foes, renderer) {
    this.map.draw(hero);
    const foe = foes.find(({ mood, beaten }) => mood === "alert" && !beaten);
    const at = foe && renderer.project([foe.actor.at[0], foe.actor.model.box.max[1] + 0.35, foe.actor.at[2]]);
    if (this.alert.hidden === Boolean(at)) this.alert.hidden = !at; // menulis nilai yang sama pun membuat browser menghitung ulang gayanya
    if (at) this.alert.style.transform = `translate(${at[0]}px, ${at[1]}px) translate(-50%, -100%)`;
  }

  say(text) {
    this.note.textContent = text;
    replay(this.note, "in");
  }

  /** Papan tutorial: `done` menyalakannya sebentar, dan tanpa `step` papannya pergi. Kendali yang dimaksud ikut memberi contoh. */
  teach(step, done = false) {
    const { guide, node } = this, [title, text, button] = guide.children;
    node.dataset.guide = step && !done ? step.id : "";
    guide.classList.toggle("in", Boolean(step));
    guide.classList.toggle("done", done);
    if (!step || done) return;
    title.textContent = step.title;
    text.replaceChildren(...keycaps(step.text ?? (mouse.matches ? step.keys : step.touch)));
    button.textContent = step.need ? "Lewati" : "Siap";
    replay(guide, "new");
  }
}
