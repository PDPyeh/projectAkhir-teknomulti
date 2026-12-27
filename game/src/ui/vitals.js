// Papan HP dan Bara Hossei; dipakai di jalan, di pertarungan, dan di menu.
import { expToNext, isLow, statsOf } from "../game/rules.js";
import { el } from "./dom.js";

/** Batang miring dengan bayangan yang menyusul, supaya kehilangan terasa. */
export function createBar(name, label) {
  const fill = el("i"), ghost = el("i.ghost"), value = el("b");
  const node = el(`div.bar.${name}`, { aria: { role: "img" } }, [el("span.name", { text: label }), el("div.track", {}, [ghost, fill]), value]);
  return {
    node,
    set(now, full, text = `${now}`) {
      const share = `${Math.max(now / full, 0) * 100}%`;
      fill.style.width = ghost.style.width = share;
      value.textContent = text;
      node.classList.toggle("low", isLow(now, full));
      node.setAttribute("aria-label", `${label} ${now} dari ${full}`);
    },
  };
}

export function createVitals() {
  const level = el("span.level"), hp = createBar("hp", "HP"), bara = createBar("bara", "Bara");
  const node = el("div.vitals", {}, [el("div.who", {}, [el("b", { text: "Hossei" }), level]), hp.node, bara.node]);
  return {
    node,
    set(rules, hero) {
      const full = statsOf(rules, hero.level);
      level.textContent = `Lv ${hero.level}`;
      hp.set(hero.hp, full.hp);
      bara.set(hero.bara, full.bara);
    },
    exp: (hero) => hero.exp / expToNext(hero.level),
  };
}
