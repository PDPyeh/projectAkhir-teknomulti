// Waktu dunia: bisa melambat atau berhenti sejenak saat pukulan kena. Semua jeda dihitung dari frame, bukan dari jam komputer.
export class Clock {
  constructor() {
    this.speed = 1;
    this.held = 0;
    this.waits = [];
  }

  /** Ubah detik nyata jadi detik dunia, dan selesaikan jeda yang sudah habis. */
  update(dt) {
    let step = dt * this.speed;
    if (this.held > 0) {
      this.held -= dt;
      step *= 0.04;
    }
    for (const wait of [...this.waits]) {
      wait.spent += wait.real ? dt : step;
      const t = Math.min(wait.spent / wait.seconds, 1);
      wait.each?.(t);
      if (t < 1) continue;
      this.waits.splice(this.waits.indexOf(wait), 1);
      wait.done();
    }
    return step;
  }

  wait(seconds) {
    return this.tween(seconds);
  }

  /** Panggil each(0-1) tiap frame selama sekian detik; `real` = tidak ikut slow motion. */
  tween(seconds, each, real = false) {
    return new Promise((done) => { this.waits.push({ seconds: Math.max(seconds, 1e-4), spent: 0, each, real, done }); });
  }

  /** Bekukan dunia sekejap (hit-stop). */
  hold(seconds) {
    this.held = seconds;
  }

  /** Slow motion selama sekian detik nyata, lalu kembali normal. */
  async drag(speed, seconds) {
    this.speed = speed;
    await this.tween(seconds, null, true);
    this.speed = 1;
  }

  /** Buang semua jeda; giliran yang menunggunya berhenti di situ. */
  clear() {
    Object.assign(this, { speed: 1, held: 0, waits: [] });
  }
}
