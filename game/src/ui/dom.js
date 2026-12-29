// Pembantu kecil untuk membuat elemen.
/** el("button.slab", { text: "Tebas", onclick }, [anak]) */
export function el(spec, { text, data, style, aria, ...props } = {}, children = []) {
  const [tag, ...classes] = spec.split(".");
  const node = document.createElement(tag);
  if (classes.length) node.className = classes.join(" ");
  if (tag === "button") node.type = "button";
  if (text !== undefined) node.textContent = text;
  Object.assign(node, props);
  Object.assign(node.dataset, data);
  for (const [name, value] of Object.entries(style ?? {})) node.style.setProperty(name, value);
  for (const [name, value] of Object.entries(aria ?? {})) node.setAttribute(name === "role" ? name : `aria-${name}`, value);
  node.append(...children.filter(Boolean));
  return node;
}

/** Putar ulang animasi CSS sebuah elemen. */
export function replay(node, name) {
  node.classList.remove(name);
  void getComputedStyle(node).animationName; // browser menghitung ulang gayanya saja, tanpa tata letak, supaya animasinya mulai dari awal
  node.classList.add(name);
}

/**
 * Untuk tombol di layar jelajah: tetap bekerja selagi jempol lain menahan joystick atau baru menggeser kamera.
 * Di saat seperti itu Chrome tidak membuat `click`, jadi akhir sentuhannya ditangani sendiri.
 */
export const tap = (action) => ({
  onclick: action,
  ontouchend: (event) => {
    if (event.cancelable) event.preventDefault(); // supaya `click` tidak menyusul dan mengenai tampilan berikutnya
    const { clientX, clientY } = event.changedTouches[0];
    if (event.currentTarget.contains(document.elementFromPoint(clientX, clientY))) action();
  },
});

export const calm = matchMedia("(prefers-reduced-motion: reduce)");

/** Tutup aplikasinya. Hanya ada di APK (lihat MainActivity); di browser tombol Keluar tidak tampil. */
export const quit = window.Android && (() => window.Android.exit());
