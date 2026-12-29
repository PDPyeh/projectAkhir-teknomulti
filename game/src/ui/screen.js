// Layar penuh: kalah dan tamat.
import { sound } from "../engine/sound.js";
import { el } from "./dom.js";

export class Screen {
  constructor() {
    this.node = document.querySelector("#screen");
    addEventListener("keydown", (event) => {
      if (this.node.hidden || !["ArrowDown", "ArrowUp"].includes(event.code)) return;
      const buttons = [...this.node.querySelectorAll("button")], at = buttons.indexOf(document.activeElement);
      buttons[(at + (event.code === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length]?.focus();
    });
  }

  /** actions: { id: tulisan }; hasilnya id tombol yang ditekan. Layarnya tetap ada sampai close(). */
  ask({ kind, title, lines = [], facts = {}, actions }) {
    return new Promise((resolve) => {
      const pick = (id, button) => {
        button.classList.add("picked");
        sound.play("confirm");
        this.node.classList.add("done");
        resolve(id);
      };
      this.node.classList.remove("done", "out");
      this.node.dataset.kind = kind;
      this.node.replaceChildren(el("div.sheet", {}, [
        el("h1", { text: title }),
        ...lines.map((text) => el("p", { text })),
        Object.keys(facts).length ? el("dl", {}, Object.entries(facts).flatMap(([name, value]) => [el("dt", { text: name }), el("dd", { text: value })])) : null,
        el("div.actions", {}, Object.entries(actions).map(([id, text], i) => el(i ? "button.go.quiet" : "button.go", { text, onclick: ({ currentTarget }) => pick(id, currentTarget) }))),
      ]));
      this.node.hidden = false;
      this.node.querySelector("button").focus({ preventScroll: true });
    });
  }

  /** Memudar begitu adegan berikutnya sudah siap di baliknya. */
  close() {
    if (this.node.hidden) return;
    this.node.classList.add("out");
    setTimeout(() => { this.node.hidden = true; }, 260);
  }
}
