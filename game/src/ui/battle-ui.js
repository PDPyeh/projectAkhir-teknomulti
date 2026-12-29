// Tampilan pertarungan: perintah, papan monster, isyarat, angka kerusakan, pita, hasil, dan cara bertarung.
import { tall } from "../engine/camera.js";
import { sound } from "../engine/sound.js";
import { statsOf, whyNot } from "../game/rules.js";
import { Choices } from "./choices.js";
import { el, replay } from "./dom.js";
import { createBar, createVitals } from "./vitals.js";

const GRADES = { weak: "Lemah", resist: "Tahan", plain: "Biasa" };
const LIGHTS = ["merah", "kuning", "hijau"];
const COMMANDS = {
  penuh: ["Nyala Penuh", "Habisi selagi tumbang."],
  tebas: ["Tebas", "Serangan pedang, gratis."],
  jurus: ["Jurus", "Pakai Bara. Cari kelemahannya."],
  barang: ["Barang", "Pulihkan diri atau lempar petasan."],
  bertahan: ["Bertahan", "Separuh kerusakan, tidak bisa dijatuhkan, Bara +4."],
  kabur: ["Kabur", "Tinggalkan pertarungan."],
};

export class BattleUi {
  constructor() {
    this.node = document.querySelector("#battle");
    this.vitals = createVitals();
    this.foeName = el("h2");
    this.foeBar = createBar("foe-hp", "HP");
    this.known = el("ul.known", { aria: { label: "Kelemahan yang sudah diketahui" } });
    this.signText = el("p.sign", { aria: { role: "status" } });
    this.foePanel = el("div.foe-panel", {}, [this.foeName, this.foeBar.node, this.known, this.signText]);
    this.choices = new Choices("Perintah");
    this.pops = el("div.pops", { aria: { hidden: "true" } });
    this.banner = el("div.banner", { hidden: true });
    this.result = el("div.result", { hidden: true });
    this.node.append(this.foePanel, this.vitals.node, this.choices.node, this.pops, this.banner, this.result);
    addEventListener("keydown", (event) => this.#keys(event));
  }

  open({ rules, state, foeId, foe }) {
    Object.assign(this, { rules, state, foeId, foe });
    this.foeName.textContent = foe.name;
    this.node.hidden = false;
    this.node.classList.remove("cinema");
    for (const panel of [this.foePanel, this.vitals.node]) panel.classList.add("away");
    this.choices.clear();
    this.sign(null);
    this.pops.replaceChildren();
    this.banner.hidden = this.result.hidden = true;
  }

  close() {
    this.node.hidden = true;
  }

  /** Papan HP masuk setelah kamera pembuka selesai. */
  ready(duel) {
    this.refresh(duel);
    for (const panel of [this.foePanel, this.vitals.node]) panel.classList.remove("away");
  }

  refresh({ foeHp, foe }) {
    this.vitals.set(this.rules, this.state);
    this.foeBar.set(foeHp, foe.hp, "");
    const known = this.state.known[this.foeId] ?? {};
    this.known.replaceChildren(...Object.entries(this.rules.elements).map(([id, { name }]) =>
      el("li", { data: { grade: known[id] ?? "none" }, text: `${name} ${known[id] ? GRADES[known[id]].toLowerCase() : "?"}` })));
  }

  /** Isyarat rencana monster; kosongkan untuk menyembunyikan. */
  sign(sign) {
    this.signText.textContent = sign?.text ?? "";
    this.signText.dataset.light = LIGHTS[sign?.light] ?? "";
    if (sign) replay(this.signText, "in");
  }

  // ---------------------------------------------------------------- perintah

  /** Tunggu pemain memilih. `view(nama)` dipanggil saat daftar berganti, supaya kamera ikut pindah. */
  command(duel, view) {
    const { rules, state, choices } = this, known = state.known[this.foeId] ?? {};
    return new Promise((resolve) => {
      const choose = (command) => {
        choices.clear();
        resolve(command);
      };
      const usable = (id, more) => ({ id, why: whyNot(rules, state, id, duel), pick: () => choose(id), ...more });
      const open = (name, start) => {
        view(name);
        choices.list.dataset.view = name;
        if (name === "root") {
          choices.fill(Object.entries(COMMANDS).filter(([id]) => id !== "penuh" || duel.down).map(([id, [title, about]]) =>
            (id === "jurus" || id === "barang" ? { id, title, about, pick: () => open(id) } : usable(id, { title, about }))), { start });
          return;
        }
        const items = name === "jurus"
          ? Object.entries(rules.skills).map(([id, { name, about, cost, element }]) =>
            usable(`jurus:${id}`, { title: name, about, side: `${cost} Bara`, grade: known[element], tag: element && `${rules.elements[element].name}${known[element] ? `, ${GRADES[known[element]].toLowerCase()}` : ""}` }))
          : Object.entries(rules.items).filter(([id]) => state.items[id]).map(([id, { name, about }]) =>
            usable(`barang:${id}`, { title: name, about, side: `×${state.items[id]}` }));
        choices.fill(items, { back: () => open("root", name), empty: "Tas kosong. Cari bohlam menyala di jalan." });
      };
      open("root");
    });
  }

  #keys(event) {
    if (this.node.hidden) return;
    if (this.result.hidden) this.choices.key(event);
  }

  // ---------------------------------------------------------------- tulisan di atas adegan

  /** Angka yang meloncat dari titik layar [x, y]. kind: weak, crit, resist, plain, hero, heal, bara */
  number(point, text, kind = "plain", word = "") {
    if (!point) return;
    const x = Math.min(Math.max(point[0], 60), innerWidth - 60), y = Math.min(Math.max(point[1], 70), innerHeight - 40);
    const pop = el(`div.pop.${kind}`, { style: { left: `${x}px`, top: `${y}px`, "--lean": `${(Math.random() * 8 - 4).toFixed(1)}deg` } }, [word && el("em", { text: word }), el("b", { text })]);
    pop.addEventListener("animationend", ({ target }) => { if (target === pop) pop.remove(); });
    this.pops.append(pop);
  }

  /** Pita miring melintang layar. kind mengatur bentuknya: name, again, danger, finish */
  async band(text, kind, clock, seconds = 0.9, small = "") {
    this.banner.className = `banner ${kind}`;
    this.banner.replaceChildren(el("div.strip", {}, [el("b", { text }), small && el("span", { text: small })]));
    this.banner.hidden = false;
    this.node.dataset.band = kind;
    await clock.tween(seconds, null, true);
    this.banner.hidden = true;
    delete this.node.dataset.band;
  }

  /** Sembunyikan papan selama adegan sinematik. */
  cinema(state) {
    this.node.classList.toggle("cinema", state);
  }

  /** Panel di tepi layar; selesai saat pemain menekan tombolnya. */
  #panel(kind, children, button) {
    return new Promise((resolve) => {
      this.result.className = `result ${kind}`;
      this.result.replaceChildren(...children.filter(Boolean), el("button.go", { text: button, onclick: () => {
        sound.play("confirm");
        this.result.hidden = true;
        resolve();
      } }));
      this.result.hidden = false;
      this.result.querySelector("button").focus({ preventScroll: true });
    });
  }

  /** Cara bertarung, untuk pertarungan pertama. */
  teach() {
    const commands = Object.entries(COMMANDS).filter(([id]) => id !== "penuh").flatMap(([, [name, about]]) => [el("dt", { text: name }), el("dd", { text: about })]);
    return this.#panel("lesson", [
      el("h2", { text: "Cara bertarung" }),
      el("dl", {}, commands),
      el("p", { text: "Kena kelemahannya, monster jatuh dan kamu dapat giliran lagi." }),
      el("p", { text: "Kalau ia memberi isyarat, pukulan berat datang. Bertahanlah." }),
    ], "Mengerti");
  }

  /** Layar hasil; selesai saat pemain menekan Lanjut. */
  showResult({ foe, exp, levels, state }) {
    const now = statsOf(this.rules, state.level), old = statsOf(this.rules, state.level - levels);
    const rows = levels ? Object.entries({ hp: "HP", bara: "Bara", power: "Tenaga" }).map(([key, name]) => el("li", {}, [el("span", { text: name }), el("b", { text: `${old[key]}` }), el("i"), el("b", { text: `${now[key]}` })])) : [];
    for (const panel of [this.foePanel, this.vitals.node]) panel.classList.add("away");
    return this.#panel("", [
      el("h2", { text: "Terang!" }),
      el("p", { text: `${foe.name} kalah. Lampu di sekitar sini menyala lagi.` }),
      el("p.exp", { text: `+${exp} pengalaman` }),
      levels && el("div.level-up", {}, [el("h3", { text: `Naik ke Lv ${state.level}` }), el("ul", {}, rows)]),
    ], "Lanjut");
  }

  /** Bagian layar yang tertutup panel, untuk Director.frame. Di HP tegak yang pendek kameranya tidak ikut mundur terlalu jauh. */
  beside = () => (tall() ? { bottom: Math.min(this.result.offsetHeight, innerHeight * 0.58) } : { right: this.result.offsetWidth });

  /** Bagian layar yang tertutup papan dan daftar perintah, untuk Director.frame. */
  insets() {
    return tall() ? { top: 140, bottom: Math.min(300, innerHeight * 0.42) } : { top: Math.min(110, innerHeight * 0.27), right: Math.min(200, innerWidth * 0.2), bottom: 12 };
  }
}
