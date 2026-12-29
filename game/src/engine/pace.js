// Penjaga kelancaran: menghitung berapa gambar yang jadi tiap detik, dan mencari mutu tertinggi yang masih mulus di HP ini.
// Tiap perubahan adalah percobaan: mutu yang diturunkan tapi tidak menolong dikembalikan, dan yang dinaikkan lalu berat diturunkan lagi.
const GOAL = 60;    // gambar per detik
const HEAVY = 54;   // di bawah ini gerakannya mulai terasa berat
const LONG = 1000;  // lama satu pengamatan, dalam milidetik
const BREAK = 250;  // jeda sepanjang ini berarti gamenya tadi tidak tampil, bukan lambat
const HELPS = 1.1;  // gambar per detik harus naik sekian kali supaya penurunan mutu dianggap menolong
const TICKS = 40;   // segaran layar yang diukur untuk menebak kecepatan layarnya

/** Tangga mutu dari yang terbaik: ketajaman turun sampai 1, lalu bloom dilepas, baru sesudah itu gambarnya dibuat lebih kasar. */
function ladder(best) {
  const steps = [], low = Math.min(best, 1);
  for (let sharp = best; sharp > 1; sharp -= 0.125) steps.push({ sharp, bloom: true });
  return [...steps, { sharp: low, bloom: true }, ...[1, 0.875, 0.75].map((part) => ({ sharp: low * part, bloom: false }))];
}

/** Kerja GPU sebuah mutu; sebanding dengan luas gambarnya. */
const cost = ({ sharp, bloom }) => sharp ** 2 * (bloom ? 1 : 0.75);

/**
 * Batas gambar per detik untuk p5 di layar `hertz`: tiap segaran, atau tiap dua kali kalau layarnya dua kali lebih cepat.
 * Batas bawaan p5 selalu 60, dan di layar 90 Hz jatuhnya jadi 45.
 */
export const limitFor = (hertz) => Math.max(GOAL, hertz / Math.max(Math.floor(hertz / GOAL + 0.1), 1));

export class Pace {
  /** best: ketajaman terbaik di layar ini, dalam piksel gambar per piksel CSS. */
  constructor(best) {
    Object.assign(this, { steps: ladder(best), step: 0, trial: null, rate: GOAL, work: 0, last: 0, gaps: [] });
    this.late = this.smooth = 0; // pengamatan berturut-turut yang berat dan yang mulus
    this.patience = 2;           // pengamatan berat sebelum mutunya diturunkan, supaya satu gangguan sesaat tidak dihitung
    this.climb = 30;             // pengamatan mulus sebelum mutunya dicoba naik lagi
    this.restart();
  }

  /** { sharp, bloom } yang dipakai sekarang. */
  get quality() {
    return this.steps[this.step];
  }

  /** Mulai pengamatan dari awal. */
  restart() {
    this.frames = this.time = this.busy = 0;
  }

  /** Catat satu gambar: jarak dari gambar sebelumnya dan lama kerja JavaScript-nya, dalam milidetik. true tiap satu pengamatan selesai. */
  frame(gap, work) {
    if (gap > BREAK) {
      this.restart();
      return false;
    }
    this.frames++;
    this.time += gap;
    this.busy += work;
    if (this.time < LONG) return false;
    this.rate = this.frames / this.time * 1000;
    this.work = this.busy / this.frames;
    this.restart();
    this.#judge(this.rate < HEAVY);
    return true;
  }

  #judge(heavy) {
    const { trial, rate, steps, step } = this;
    if (trial) {
      if (trial.wait-- > 0) return; // pengamatan pertama masih terganggu oleh pergantiannya
      const lowered = step > trial.step;
      if (heavy && !(lowered && rate > trial.rate * HELPS)) {
        this.step = trial.step;
        if (lowered) this.patience *= 4;
        else this.climb *= 2;
      }
      this.trial = null;
      this.late = this.smooth = 0;
      return;
    }
    this.late = heavy ? this.late + 1 : 0;
    this.smooth = heavy ? 0 : this.smooth + 1;
    if (this.late >= this.patience && this.work * rate < 800) { // JavaScript yang lambat tidak tertolong gambar kecil
      const enough = cost(steps[step]) * rate / GOAL * 0.92, next = steps.findIndex((quality, i) => i > step && cost(quality) <= enough);
      this.#move(next < 0 ? steps.length - 1 : next);
      this.climb *= 2;
    } else if (this.smooth >= this.climb) {
      this.#move(Math.max(step - 1, 0));
    }
  }

  #move(step) {
    if (step === this.step) return;
    this.trial = { step: this.step, rate: this.rate, wait: 1 };
    this.step = step;
  }

  /** Catat satu segaran layar; tiap TICKS hasilnya kecepatan layar dalam Hz, selain itu 0. Jarak yang panjang berarti ada segaran terlewat. */
  tick(now) {
    const { gaps } = this;
    gaps.push(now - this.last);
    this.last = now;
    if (gaps.length < TICKS) return 0;
    const shortest = gaps.sort((a, b) => a - b)[TICKS / 4];
    gaps.length = 0;
    return 1000 / shortest;
  }
}
