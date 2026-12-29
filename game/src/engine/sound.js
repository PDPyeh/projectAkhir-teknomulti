// Suara: musik yang berputar tanpa sambungan dan efek sekali bunyi, lewat WebAudio. Semua berkasnya dibuat audio/build.py.
// Kalau suaranya gagal dimuat, game tetap jalan: play() dan music() diam saja.
export const MODES = ["Semua", "Efek saja", "Mati"];
const STORE = "nyala.suara";
const STREET = "kota";                // musik jalan; hanya ini yang lanjut dari tempat berhentinya
const MUSIC = 0.6;                    // keras musik dibanding efek
const OPEN = 18000, MUFFLED = 620;    // batas nada atas musik: biasa, dan saat permainannya di balik menu (Hz)

class Sound {
  #context = null;
  #awake = false; // boleh berbunyi sekarang
  #touched = false;
  #tune = null;   // musik yang sedang berbunyi atau sedang dimuat
  #left = 0;      // detik terakhir musik jalan, supaya lanjut dari situ sesudah bertarung

  mode = MODES[0];

  async load() {
    const context = this.#context = new AudioContext({ sampleRate: 48000 }); // seperti berkasnya; laju yang lebih tinggi hanya menggandakan memori
    this.mode = MODES.find((mode) => mode === localStorage.getItem(STORE)) ?? MODES[0];
    this.#touched = Boolean(window.Android); // browser menunggu sentuhan pertama, APK tidak
    const limit = new DynamicsCompressorNode(context, { threshold: -8, knee: 8, ratio: 12, attack: 0.003, release: 0.15 });
    const master = new GainNode(context, { gain: 0.8 });
    master.connect(limit).connect(new GainNode(context, { gain: 0.88 })).connect(context.destination); // limiternya menaikkan volume, jadi diturunkan lagi supaya tidak pecah
    this.effects = new GainNode(context);
    this.effects.connect(master);
    this.filter = new BiquadFilterNode(context, { type: "lowpass", frequency: OPEN, Q: 0.5 });
    this.dip = new GainNode(context);
    this.level = new GainNode(context, { gain: 0 }); // dinaikkan #rouse() kalau musiknya memang boleh berbunyi
    this.filter.connect(this.dip).connect(this.level).connect(master);
    this.#rouse();
    document.addEventListener("visibilitychange", () => this.#rouse());
    for (const event of ["pointerup", "keydown"]) {
      addEventListener(event, () => { this.#touched = true; this.#rouse(); }, { capture: true, once: true });
    }
    const data = await (await fetch("audio/sounds.json")).json(), tape = this.#read("effects");
    let last = tape;
    this.songs = {};
    for (const name in data.music) last = this.songs[name] = last.then(() => this.#read(name)); // tidak ditunggu: dibuka satu per satu di belakang layar
    this.tape = await tape;
    this.data = data;
  }

  /** Bangunkan pemutarnya, atau tidurkan saat dibisukan dan saat game tidak terlihat. */
  #rouse() {
    this.level.gain.setTargetAtTime(this.mode === MODES[0] ? MUSIC : 0, this.#context.currentTime, 0.04);
    this.#awake = this.#touched && !document.hidden && this.mode !== "Mati";
    if (this.#awake) this.#context.resume();
    else this.#context.suspend();
  }

  /** Semua, efek saja, lalu mati; pilihannya diingat. */
  nextMode() {
    this.mode = MODES[(MODES.indexOf(this.mode) + 1) % MODES.length];
    localStorage.setItem(STORE, this.mode);
    if (this.#context) this.#rouse();
  }

  async #read(name) {
    const response = await fetch(`audio/${name}.ogg`);
    if (!response.ok) throw new Error(`audio/${name}.ogg tidak bisa dibuka (${response.status}).`);
    return this.#context.decodeAudioData(await response.arrayBuffer());
  }

  /** Bunyikan satu efek. after = jeda detik, rate = cepat dan tinggi nadanya, hush = musik mengecil dulu selama sekian detik. */
  play(name, { volume = 1, rate = 1, after = 0, hush = 0 } = {}) {
    if (!this.data || !this.#awake) return;
    const context = this.#context, takes = this.data.effects[name];
    const [start, length] = takes[Math.floor(Math.random() * takes.length)], now = context.currentTime;
    const source = new AudioBufferSourceNode(context, { buffer: this.tape, playbackRate: rate });
    source.connect(new GainNode(context, { gain: volume })).connect(this.effects);
    source.start(now + Math.max(after, 0), start, length);
    if (!hush) return;
    this.dip.gain.cancelScheduledValues(now);
    this.dip.gain.setTargetAtTime(0.25, now, 0.03);
    this.dip.gain.setTargetAtTime(1, now + hush, 0.3);
  }

  /**
   * Ganti musik: "kota", "tarung", "bos", atau null untuk berhenti.
   * Yang lama memudar selama `fade` detik, yang baru masuk `after` detik lagi.
   */
  async music(name, { fade = 0.4, after = 0 } = {}) {
    if (!this.data || name === (this.#tune?.name ?? null)) return;
    const context = this.#context, old = this.#tune, tune = this.#tune = name && { name }, due = context.currentTime + after;
    if (old?.source) {
      const now = context.currentTime;
      if (old.name === STREET) this.#left = (old.from + Math.max(now - old.at, 0)) % this.data.music[STREET];
      old.gain.gain.setTargetAtTime(0, now, fade / 4);
      old.source.stop(now + fade * 1.5);
    }
    if (!tune) return;
    const buffer = await this.songs[name], { lead, music: { [name]: length } } = this.data;
    if (this.#tune !== tune) return; // sudah diganti lagi selagi ditunggu
    const at = Math.max(context.currentTime + 0.02, due), from = name === STREET ? this.#left : 0;
    const source = new AudioBufferSourceNode(context, { buffer, loop: true, loopStart: lead, loopEnd: lead + length });
    const gain = new GainNode(context, { gain: from ? 0 : 1 });
    if (from) gain.gain.setTargetAtTime(1, at, 0.5);
    source.connect(gain).connect(this.filter);
    source.start(at, lead + from);
    Object.assign(tune, { source, gain, at, from });
  }

  /** Musik terdengar dari balik dinding selama menu atau layar akhir terbuka. */
  muffle(state) {
    this.filter?.frequency.setTargetAtTime(state ? MUFFLED : OPEN, this.#context.currentTime, 0.12);
  }
}

export const sound = new Sound();
