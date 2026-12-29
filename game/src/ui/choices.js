// Daftar pilihan miring, dipakai di pertarungan dan di menu: bisa disentuh, diarahkan mouse, atau dipilih dengan panah dan Enter.
import { sound } from "../engine/sound.js";
import { el, replay } from "./dom.js";

export class Choices {
  constructor(label) {
    this.hint = el("p.hint", { aria: { live: "polite" } });
    this.list = el("div.choices", { aria: { role: "group", label } });
    this.node = el("div.deck", {}, [this.hint, this.list]);
    this.back = null;
  }

  /**
   * items: [{ id, title, about, side, tag, grade, why, pick(tombol), point() }]
   * `why` = alasan tidak bisa dipilih; `back` = fungsi tombol Kembali; `start` = id yang disorot lebih dulu.
   */
  fill(items, { back = null, backLabel = "Kembali", empty = "", start } = {}) {
    this.back = back;
    const buttons = items.map((item, i) => {
      const { id, title, side, tag, grade = "", why, pick } = item;
      const button = el("button.slab", { style: { "--i": i }, data: { id, grade }, aria: { disabled: String(Boolean(why)) } }, [
        el("b", { text: title }), tag && el("small", { text: tag }), side && el("span", { text: side }),
      ]);
      button.addEventListener("click", () => {
        this.#point(button, item);
        sound.play(why ? "refuse" : "confirm");
        if (!why) pick?.(button);
        else replay(this.hint, "no");
      });
      button.addEventListener("pointerenter", ({ pointerType }) => {
        if (pointerType !== "mouse" || this.now === button) return;
        sound.play("pick");
        this.#point(button, item);
      });
      button.addEventListener("focus", () => this.#point(button, item));
      return button;
    });
    const others = [];
    if (!items.length && empty) others.push(el("p.empty", { text: empty }));
    if (back) others.push(el("button.slab.back", { text: backLabel, style: { "--i": items.length }, onclick: ({ currentTarget }) => {
      sound.play("back");
      back(currentTarget);
    } }));
    this.list.replaceChildren(...buttons, ...others);
    this.now = null;
    const first = buttons[Math.max(items.findIndex(({ id }) => id === start), 0)];
    if (first) {
      first.focus({ preventScroll: true });
      this.#point(first, items[buttons.indexOf(first)]);
    } else {
      this.hint.textContent = "";
    }
  }

  clear() {
    this.back = this.now = null;
    this.hint.textContent = "";
    this.list.replaceChildren();
  }

  #point(button, item) {
    if (this.now === button) return;
    this.now = button;
    for (const other of this.list.children) other.classList.toggle("on", other === button);
    this.hint.textContent = item.why ? `${item.about} ${item.why}.` : item.about;
    item.point?.();
  }

  key(event) {
    const buttons = [...this.list.querySelectorAll("button")];
    if (!buttons.length) return;
    const step = { ArrowDown: 1, KeyS: 1, ArrowUp: -1, KeyW: -1 }[event.code];
    if (step) {
      event.preventDefault();
      const at = buttons.indexOf(document.activeElement);
      buttons[(at + step + buttons.length) % buttons.length].focus();
      sound.play("pick");
    }
    if ((event.code === "Escape" || event.code === "Backspace") && this.back) {
      event.preventDefault();
      event.stopImmediatePropagation(); // jangan sampai Esc yang sama juga membuka menu
      this.list.lastChild.click();
    }
  }
}
