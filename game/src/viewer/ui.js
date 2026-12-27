// Tombol dan tulisan di atas panggung.
const BULB = `<svg class="bulb" viewBox="0 0 28 42" aria-hidden="true">
  <path class="cap" d="M9.5 0h9v10h-9z"/>
  <path class="glass" d="M10.5 10h7c.3 4.2 6.5 6.7 6.5 14.5a10 10 0 0 1-20 0C4 16.7 10.2 14.2 10.5 10z"/>
  <path class="wire" d="M10.8 26l1.6-6 1.6 6 1.6-6 1.6 6"/>
</svg>`;
const CABLE = 30; // tinggi titik lengkung kabel dalam piksel; lihat .cable di viewer.css
const SHEETS = { moves: "Gerakan", faces: "Ekspresi" };
const count = new Intl.NumberFormat("id");

function plate(label, press) {
  const button = document.createElement("button");
  Object.assign(button, { type: "button", textContent: label });
  button.addEventListener("click", press);
  return button;
}

export function createUi({ views, onShow, onSheet, onMove }) {
  const [name, about, facts, deck, tabs, moves, lamps, status] = ["#sign h1", "#about", "#facts", "#deck", "#tabs", "#moves", "#lamps", "#status"].map((query) => document.querySelector(query));
  let pressed = null;

  lamps.innerHTML = `<svg class="cable" viewBox="0 0 100 ${CABLE}" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0Q50 ${CABLE} 100 0"/></svg>`;
  const bulbs = new Map(views.map(({ id, name }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML = `${BULB}<span></span>`;
    button.lastChild.textContent = name;
    button.addEventListener("click", () => onShow(id));
    lamps.append(button);
    return [id, button];
  }));

  return {
    /** Gantung tiap bohlam tepat di kabelnya; panggil lagi saat ukuran layar berubah. */
    hang() {
      for (const button of bulbs.values()) {
        const { left, width } = button.getBoundingClientRect();
        const t = (left + width / 2) / innerWidth;
        button.style.setProperty("--drop", `${2 * t * (1 - t) * CABLE}px`);
      }
    },
    /** Isi papan nama dan tombol untuk satu tampilan; sheet: "moves" (gerakan) atau "faces" (ekspresi). */
    show(id, sheet) {
      const view = views.find((view) => view.id === id);
      name.textContent = view.name;
      about.textContent = view.about;
      facts.textContent = view.facts.map(([amount, unit]) => `${count.format(amount)} ${unit}`).join(", ");
      bulbs.forEach((button, key) => button.setAttribute("aria-pressed", String(key === id)));
      if (view.faces && tabs.childElementCount) {
        for (const button of tabs.children) button.setAttribute("aria-pressed", String(button.dataset.sheet === sheet)); // tombolnya tetap, supaya fokus papan ketik tidak hilang
      } else {
        tabs.replaceChildren(...Object.entries(view.faces ? SHEETS : {}).map(([key, label]) => {
          const button = plate(label, () => onSheet(key));
          button.dataset.sheet = key;
          button.setAttribute("aria-pressed", String(key === sheet));
          return button;
        }));
      }
      moves.classList.toggle("wide", id === null);
      moves.setAttribute("aria-label", SHEETS[sheet]);
      moves.replaceChildren(...view[sheet].map(([move, label]) => {
        const button = plate(label, () => {
          if (button.getAttribute("aria-disabled") !== "true") onMove(move);
        });
        button.dataset.move = move;
        return button;
      }));
      moves.scrollTop = 0;
      pressed = null;
    },
    /** Tandai gerakan atau ekspresi yang sedang tampil; progress 0-1 untuk garis waktunya. */
    playing(move, progress) {
      const button = [...moves.children].find((child) => child.dataset.move === move);
      if (button !== pressed) {
        pressed?.setAttribute("aria-pressed", "false");
        pressed?.style.removeProperty("--progress");
        pressed = button ?? null;
        pressed?.setAttribute("aria-pressed", "true");
      }
      pressed?.style.setProperty("--progress", progress.toFixed(3));
    },
    /** Kunci tombol selama giliran jalan. Bukan `disabled`, supaya fokus papan ketik tidak hilang. */
    busy(state) {
      for (const button of moves.children) button.setAttribute("aria-disabled", String(state));
    },
    say(text) {
      status.textContent = text;
    },
    /** Bagian layar yang tertutup tombol, dalam piksel. */
    insets() {
      const tall = innerHeight > innerWidth;
      const cover = tall && moves.children.length ? deck : lamps;
      return { top: tall ? facts.getBoundingClientRect().bottom : 14, right: 0, bottom: innerHeight - cover.getBoundingClientRect().top, left: 0 };
    },
  };
}
