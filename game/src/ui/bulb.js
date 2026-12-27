// Bohlam kecil: penanda lampu gerbang yang sudah menyala.
import { el } from "./dom.js";

const SHAPE = `<svg viewBox="0 0 28 42" aria-hidden="true">
  <path class="cap" d="M9 0h10v9H9z"/>
  <path class="glass" d="M10 9h8c.3 4.6 7 7 7 15.4L19.500 34h-11L3 24.400C3 16 9.700 13.600 10 9z"/>
</svg>`;

export function bulbRow(count) {
  const bulbs = Array.from({ length: count }, () => el("span.bulb", { innerHTML: SHAPE }));
  const node = el("div.bulbs", { aria: { role: "img" } }, bulbs);
  return {
    node,
    set(lit) {
      bulbs.forEach((bulb, i) => bulb.classList.toggle("lit", i < lit));
      node.setAttribute("aria-label", `Lampu gerbang ${lit} dari ${count}`);
    },
  };
}
