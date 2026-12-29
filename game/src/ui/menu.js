// Menu: Hossei jatuh melayang di atas kota, dan tiap halaman punya sudut kamera sendiri.
import { sweep, tall } from "../engine/camera.js";
import { sound } from "../engine/sound.js";
import { expToNext, healWith, isGasping, statsOf, whyNot } from "../game/rules.js";
import { Choices } from "./choices.js";
import { el, quit, replay } from "./dom.js";
import { createVitals } from "./vitals.js";

const GRADES = { weak: "lemah", resist: "tahan", plain: "biasa" };
const PAGES = {
  jurus: ["Jurus", "Daftar jurus, dan pakai Hangat untuk memulihkan diri."],
  barang: ["Barang", "Isi tas. Kopi dan baterai bisa dipakai sekarang."],
  monster: ["Monster", "Terbang ke sarang mereka dan baca kelemahannya."],
  status: ["Status", "Level, tenaga, dan pedang Arang."],
  sistem: ["Sistem", "Cara main, suara, getaran kamera, FPS, dan ulang stage."],
  ...(quit && { keluar: ["Keluar", "Tutup game."] }),
};
const wordHeight = () => Math.min(innerWidth, innerHeight) * 0.24; // judul raksasa di pojok kiri atas
/** Bidikan tiap halaman untuk Sky.shoot. */
const VIEWS = {
  root: { size: [2.9, 2.75], yaw: 200, pitch: 62, roll: 24, fov: 50, from: { size: [5.5, 5.5], yaw: 250, pitch: 74, roll: 96 } },
  jurus: { mood: "smirk", size: [1.35, 1.35], shift: 0.32, yaw: 152, pitch: 47, roll: -150, fov: 40, from: { size: [2.3, 2.3], yaw: 118, pitch: 60, roll: -120 } },
  barang: { mood: "smile", bare: true, size: [2.3, 2.1], yaw: -62, pitch: -36, roll: 58, fov: 46, from: { size: [1.6, 1.5], yaw: -20, pitch: -58, roll: 20 }, wide: { roll: 180 } },
  status: { mood: "ready", size: [2.9, 2.2], yaw: 95, pitch: 50, roll: 166, fov: 46, from: { size: [1.7, 1.5], yaw: 60, pitch: 32, roll: 138 } },
  sistem: { size: [7, 6], yaw: -112, pitch: 26, roll: -24, fov: 52, from: { size: [2.6, 2.4], yaw: -150, pitch: 44, roll: -60 } },
  keluar: { mood: "worried", size: [1.35, 1.35], shift: 0.32, yaw: 28, pitch: 52, roll: -20, fov: 40, from: { size: [2.6, 2.6], yaw: 70, pitch: 66, roll: 14 } },
};

export class Menu {
  constructor({ rules, director, wipe, sky, renderer }) {
    Object.assign(this, { rules, director, wipe, sky });
    this.meter = document.querySelector("#meter");
    renderer.paced = ({ rate, work }) => {
      const { width, height } = renderer.canvas;
      if (!this.meter.hidden) this.meter.textContent = `${Math.round(rate)} fps, ${work.toFixed(1)} ms, ${width} × ${height}`;
    };
    this.node = document.querySelector("#menu");
    this.word = document.querySelector("#word");
    this.vitals = createVitals();
    this.choices = new Choices("Menu");
    this.detail = el("div.detail");
    this.node.append(this.vitals.node, this.detail, this.choices.node);
    addEventListener("keydown", (event) => { if (!this.node.hidden) this.choices.key(event); });
    addEventListener("resize", () => { if (this.page === "monster") this.#visit(this.visited); }); // jaraknya berubah, jadi sisi yang bebas juga
  }

  /** on: { close(tombol), restart() } */
  open({ stage, state, on }) {
    Object.assign(this, { stage, state, on });
    this.sky.enter(stage);
    stage.scene.actors.push(...stage.foes.filter((foe) => !foe.beaten).map(({ actor }) => actor));
    this.vitals.set(this.rules, state);
    this.node.hidden = this.word.hidden = false;
    this.#root();
    this.#view("root");
  }

  close() {
    this.sky.leave();
    this.choices.clear();
    this.page = null;
    this.node.hidden = this.word.hidden = true;
  }

  update(dt) {
    this.sky.update(dt);
    for (const foe of this.stage.foes) if (!foe.beaten) foe.actor.update(dt);
  }

  #view(name) {
    const weary = isGasping(this.rules, this.state) && { mood: "weary" };
    this.sky.shoot({ ...VIEWS[name], ...weary }, name === "root" ? () => (tall() ? { top: 20, bottom: innerHeight * 0.40 } : { right: innerWidth * 0.40 }) : this.#room);
  }

  /** Ruang yang tersisa antara judul raksasa dan panel, atau daftar kalau halamannya tanpa panel. */
  #room = () => {
    const { offsetTop: top, offsetLeft: left } = this.detail.hasChildNodes() ? this.detail : this.choices.node, { list } = this.choices;
    if (tall()) return { top: wordHeight(), bottom: innerHeight - top };
    return { top: wordHeight(), right: innerWidth - left, bottom: list.offsetLeft < left ? innerHeight - list.offsetTop : 0 }; // di layar pendek daftarnya tidur di bawah
  };

  /** Ganti halaman: segi delapan membesar dari tombol yang ditekan, kamera sudah berpindah di baliknya. */
  #turnTo(name, fill, button) {
    const { left, top, width, height } = button.getBoundingClientRect();
    this.choices.clear();
    this.wipe.play(() => {
      fill();
      this.#view(name);
    }, { shape: { x: left + width / 2, y: top + height / 2 }, seconds: name === "root" ? 0.36 : 0.5 });
  }

  // ---------------------------------------------------------------- halaman

  #title(text) {
    this.word.textContent = text;
    this.word.dataset.page = text ? "sub" : "";
    replay(this.word, "in");
  }

  #root(start) {
    this.page = "root";
    this.#title("");
    this.detail.replaceChildren();
    this.node.dataset.page = "root";
    this.choices.fill(Object.entries(PAGES).map(([id, [title, about]]) => ({
      id, title, about, pick: (button) => (id === "monster" ? this.#monsters() : this.#turnTo(id, () => this[`${id}Page`](), button)),
    })), { back: (button) => this.on.close(button), backLabel: "Lanjut main", start });
  }

  #page(name, items, more = {}) {
    this.page = name;
    this.node.dataset.page = name;
    this.#title(PAGES[name][0]);
    this.choices.fill(items, { back: (button) => this.#turnTo("root", () => this.#root(name), button), ...more });
  }

  /** Pakai jurus atau barang pemulih dari menu. */
  #heal(command, page) {
    const { hp, bara } = healWith(this.rules, this.state, command);
    this.vitals.set(this.rules, this.state);
    this.sky.warmth();
    sound.play("heal");
    page();
    this.choices.hint.textContent = [hp && `HP +${hp}`, bara && `Bara +${bara}`].filter(Boolean).join(", ");
  }

  jurusPage() {
    const { rules, state } = this;
    this.detail.replaceChildren();
    this.#page("jurus", Object.entries(rules.skills).map(([id, { name, about, cost, element }]) => ({
      id: `jurus:${id}`, title: name, about, side: `${cost} Bara`, tag: element ? rules.elements[element].name : "Pemulih",
      why: whyNot(rules, state, `jurus:${id}`), pick: () => this.#heal(`jurus:${id}`, () => this.jurusPage()),
    })), { start: "jurus:hangat" });
  }

  barangPage() {
    const { rules, state } = this;
    this.detail.replaceChildren();
    this.#page("barang", Object.entries(rules.items).filter(([id]) => state.items[id]).map(([id, { name, about }]) => ({
      id: `barang:${id}`, title: name, about, side: `×${state.items[id]}`, why: whyNot(rules, state, `barang:${id}`), pick: () => this.#heal(`barang:${id}`, () => this.barangPage()),
    })), { empty: "Tas kosong. Cari bohlam menyala di jalan." });
  }

  statusPage() {
    const { rules, state } = this, { hp, bara, power } = statsOf(rules, state.level), next = expToNext(state.level);
    this.detail.replaceChildren(
      el("h3", { text: `Level ${state.level}` }),
      el("div.exp-bar", { aria: { role: "img", label: `Pengalaman ${state.exp} dari ${next}` } }, [el("i", { style: { width: `${state.exp / next * 100}%` } })]),
      el("p", { text: `${next - state.exp} pengalaman lagi untuk naik level.` }),
      el("dl", {}, [["HP", `${state.hp}/${hp}`], ["Bara", `${state.bara}/${bara}`], ["Tenaga", power], ["Kritis", `${rules.hero.crit * 100}%`]].flatMap(([name, value]) => [el("dt", { text: name }), el("dd", { text: value })])),
      el("p", { text: "Arang, pedang yang nyaris jadi arang. Di retakannya masih ada bara yang belum mau padam." }),
    );
    this.#page("status", []);
  }

  sistemPage(start) {
    const mouse = matchMedia("(hover: hover) and (pointer: fine)").matches;
    this.detail.replaceChildren(
      el("h3", { text: "Cara main" }),
      el("p", { text: mouse ? "WASD atau panah untuk lari, seret mouse untuk memutar kamera, Spasi untuk menebas, E untuk mampir, Esc untuk menu." : "Geser di kiri untuk lari, geser di kanan untuk memutar kamera, tombol Tebas untuk menyerang duluan." }),
      el("p", { text: "Tebas monster di jalan supaya kamu mulai lebih dulu. Cari kelemahannya: lawan yang jatuh memberimu giliran lagi. Saat ia memberi isyarat, bertahanlah atau jatuhkan duluan." }),
    );
    this.#page("sistem", [
      { id: "suara", title: "Suara", side: sound.mode, about: "Musik dan efek, efek saja, atau mati.", pick: () => { sound.nextMode(); this.sistemPage("suara"); } },
      { id: "getar", title: "Getaran", side: this.director.steady ? "Mati" : "Nyala", about: "Kamera bergetar saat pukulan kena.", pick: () => { this.director.steady = !this.director.steady; this.sistemPage("getar"); } },
      { id: "fps", title: "FPS", side: this.meter.hidden ? "Mati" : "Nyala", about: "Berapa gambar per detik di HP ini.", pick: () => { this.meter.hidden = !this.meter.hidden; this.sistemPage("fps"); } },
      { id: "ulang", title: "Ulang stage", about: "Mulai lagi dari awal. Kemajuan di stage ini hilang.", pick: () => this.#confirmRestart() },
    ], { start });
  }

  #confirmRestart() {
    this.#page("sistem", [{ id: "ya", title: "Ya, ulang", about: "Yakin mengulang dari awal?", pick: () => this.on.restart() }], { back: () => this.sistemPage(), backLabel: "Tidak jadi" });
  }

  keluarPage() {
    this.detail.replaceChildren();
    this.#page("keluar", [{ id: "ya", title: "Ya, keluar", about: "Yakin keluar? Kemajuan di stage ini hilang.", pick: quit }], { backLabel: "Tidak jadi" });
  }

  // ---------------------------------------------------------------- monster: kamera terbang turun ke sarangnya

  #monsters() {
    const { stage } = this;
    this.#page("monster", stage.foes.map((foe) => ({
      id: foe.id, title: foe.actor.cast.name, side: foe.beaten ? "Kalah" : foe.asleep ? "Tidur" : "", about: "", point: () => this.#visit(foe),
    })), { back: (button) => this.#turnTo("root", () => this.#root("monster"), button) });
  }

  #visit(foe) {
    this.visited = foe;
    const { state, rules, stage, director } = this, known = state.known[foe.id], { signs } = rules.foes[foe.id], { actor } = foe;
    this.detail.replaceChildren(...[
      el("h3", { text: actor.cast.title }),
      el("ul.known", {}, Object.entries(rules.elements).map(([id, { name }]) => el("li", { data: { grade: known?.[id] ?? "none" }, text: `${name} ${GRADES[known?.[id]] ?? "?"}` }))),
      ...(known
        ? [el("p", { text: "Isyaratnya:" }), el("ul.signs", {}, Object.values(signs).map(({ text }) => el("li", { text })))]
        : [el("p", { text: actor.cast.about }), !foe.asleep && el("p", { text: "Belum pernah dilawan. Coba tiap elemen untuk mencari kelemahannya." })]),
      foe.asleep && el("p", { text: "Masih tidur di depan gerbang. Bangun setelah yang lain kalah." }),
      foe.beaten && el("p", { text: "Sudah kalah. Lampu di sarangnya menyala lagi." }),
    ].filter(Boolean));
    director.frame(this.#room);
    const lamp = stage.props.find((prop) => prop.foe === foe.id), height = actor.model.box.max[1];
    const view = foe.beaten
      ? { at: [lamp.at[0], 3, lamp.at[2]], size: [3.6, 5.8], pitch: -8, roll: 5, fov: 46 }
      : { at: [actor.at[0], height * 0.5, actor.at[2]], size: [height * 1.05, height * 1.12], pitch: -5, roll: 6, fov: 40 };
    const yaw = this.#clearSide(view, foe.beaten ? 0 : actor.facing * 180 / Math.PI + 24);
    director.go(() => ({ ...view, yaw: yaw + Math.sin(this.sky.clock * 0.4) * 6 }), 1.15, sweep, director.now.y < 12 ? 9 : 0);
  }

  /** Arah kamera terdekat dari `front` yang tidak terhalang bangunan atau gerobak. */
  #clearSide(view, front) {
    const { ground } = this.stage, far = this.director.distanceFor(view) + 0.3;
    const free = (yaw) => [-7, 0, 7].every((sway) => {
      const angle = (yaw + sway) * Math.PI / 180;
      return ground.clear(view.at, [view.at[0] + Math.sin(angle) * far, 0, view.at[2] + Math.cos(angle) * far]);
    });
    return [0, -25, 25, -50, 50, -80, 80, -110, 110, -145, 145, 180].map((turn) => front + turn).find(free) ?? front;
  }
}
