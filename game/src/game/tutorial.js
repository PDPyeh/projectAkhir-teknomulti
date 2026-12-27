// Tutorial singkat di awal permainan: satu petunjuk pada satu waktu, dan selesai begitu pemain melakukannya sendiri.

/**
 * need: yang harus dilakukan, dalam meter, radian, atau kali; tanpa itu petunjuknya cukup dibaca.
 * text: kalimatnya, atau touch dan keys kalau layar sentuh dan papan ketik berbeda; [W] digambar sebagai tombol.
 */
const STEPS = [
  { id: "jalan", need: 5, title: "Jalan dan lari", touch: "Geser jempol di sisi kiri. Dorong penuh untuk lari.", keys: "Tekan [W] [A] [S] [D] atau tombol panah." },
  { id: "kamera", need: 0.5, title: "Lihat sekitar", touch: "Geser di sisi kanan untuk memutar kamera.", keys: "Seret mouse untuk memutar kamera." },
  { id: "tebas", need: 1, title: "Tebas", touch: "Ketuk Tebas. Kena monster duluan, kamu mulai duluan.", keys: "Tekan [Spasi]. Kena monster duluan, kamu mulai duluan." },
  { id: "tujuan", title: "Nyalakan gerbang", text: "Kalahkan semua monster supaya jalannya terbuka." },
];
const PAUSE = 0.6;     // jeda sebelum petunjuk pertama
const PRAISE = 0.8;    // lama papannya menyala setelah berhasil
const PATIENCE = 15;   // petunjuk yang dibiarkan selama ini lewat sendiri, supaya tidak menghalangi
const READING = 9;     // lama petunjuk yang cukup dibaca

export class Tutorial {
  /** show(petunjuk, berhasil) memasangnya di layar; tanpa petunjuk berarti papannya ditutup. */
  constructor(show) {
    Object.assign(this, { show, at: -1, rest: Infinity, spent: 0, done: {}, told: new Set(), skipped: false });
  }

  start() {
    this.rest = PAUSE;
  }

  /** Pemain melakukan sesuatu. Dihitung walau petunjuknya belum tampil, jadi yang sudah bisa tidak diajari lagi. */
  did(id, amount = 1) {
    this.done[id] = (this.done[id] ?? 0) + amount;
  }

  /** Dipanggil tiap frame selama berkeliling saja, jadi tutorialnya menunggu saat bertarung atau di menu. */
  update(dt) {
    if (this.rest > 0) {
      this.rest -= dt;
      if (this.rest <= 0) this.#next();
      return;
    }
    const step = STEPS[this.at];
    if (!step) return;
    this.spent += dt;
    if (this.#knows(step)) {
      this.show(step, true);
      this.rest = PRAISE;
    } else if (this.spent > (step.need ? PATIENCE : READING)) {
      this.#next();
    }
  }

  /** Tombol di papannya. Hasilnya `true` kalau masih ada yang dilewati. */
  dismiss() {
    if (this.at === STEPS.length) return false; // ketukan kedua selagi papannya pergi
    this.skipped = this.at < STEPS.length - 1;
    Object.assign(this, { at: STEPS.length, rest: 0 });
    this.show(null);
    return this.skipped;
  }

  /** Petunjuk yang muncul di tempatnya masing-masing: `true` hanya di kali pertama, dan tidak pernah kalau pemain memilih Lewati. */
  once(id) {
    if (this.skipped || this.told.has(id)) return false;
    this.told.add(id);
    return true;
  }

  #knows({ id, need }) {
    return Boolean(need) && (this.done[id] ?? 0) >= need;
  }

  #next() {
    do this.at++; while (STEPS[this.at] && this.#knows(STEPS[this.at]));
    this.spent = 0;
    this.show(STEPS[this.at] ?? null);
  }
}
