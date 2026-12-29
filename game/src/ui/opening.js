// Layar pembuka: bara merambat dari kiri sejauh game yang sudah dimuat dan menyalakan huruf NYALA satu per satu,
// lalu jalurnya berubah jadi ajakan untuk menyentuh layar.
import { el, quit } from "./dom.js";

const LEAST = 1.4; // detik tersingkat sampai penuh, supaya di perangkat cepat tidak cuma berkelebat
const pause = (seconds) => new Promise((next) => { setTimeout(next, seconds * 1000); });

export class Opening {
  constructor() {
    this.node = document.querySelector("#opening");
    this.word = document.querySelector("#word");
    this.strip = this.node.querySelector(".strip");
    this.letters = [...this.word.children];
    this.ready = 0;
    this.began = performance.now();
  }

  /** Tampilkan bagian game yang sudah dimuat, 0-1. Tunggu hasilnya, supaya halaman sempat menggambar di sela pekerjaan berat. */
  set(part) {
    this.ready = part;
    this.#draw();
    return pause(0);
  }

  /** Selesai saat baranya sampai di ujung. */
  async full() {
    this.ready = 1;
    while (this.#draw() < 1) await pause(1 / 60);
    await pause(0.3);
  }

  /** Muatan aslinya, kecuali di perangkat cepat: di sana bilahnya merambat rata selama LEAST. */
  #draw() {
    const { strip, letters } = this, shown = Math.min(this.ready, (performance.now() - this.began) / 1000 / LEAST), percent = Math.floor(shown * 100);
    strip.querySelector("i").style.transform = `translateX(${shown * 100 - 100}%)`;
    strip.querySelector("span").textContent = `${percent}%`;
    strip.setAttribute("aria-valuenow", percent);
    // Tiap huruf menyala saat baranya lewat di tengahnya; yang berikutnya masih mencoba menyala
    const lit = letters.filter((_, i) => shown >= (i + 0.5) / letters.length).length;
    letters.forEach((letter, i) => { letter.className = i < lit ? "lit" : i === lit ? "next" : ""; });
    return shown;
  }

  /** Tunggu pemain menyentuh layar di mana saja, atau menekan Enter. Sesudahnya layar pembuka tidak dipakai lagi. */
  touch(text) {
    const { node, strip, word } = this;
    for (const { name } of [...strip.attributes].filter(({ name }) => name !== "class")) strip.removeAttribute(name);
    strip.setAttribute("aria-hidden", "true"); // tulisannya sudah jadi nama tombolnya
    strip.querySelector("b").textContent = text;
    node.classList.add("ready");
    return new Promise((resolve) => {
      const button = el("button", { lang: "en", aria: { label: text }, onclick: () => {
        node.remove();
        word.hidden = true;
        resolve();
      } });
      node.append(button);
      if (quit) node.append(el("button.quit", { text: "Keluar", onclick: quit }));
      button.focus({ preventScroll: true });
    });
  }

  fail(message) {
    this.node.classList.add("failed");
    document.querySelector("#status").textContent = message;
  }
}
