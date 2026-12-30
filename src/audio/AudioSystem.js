const rnd = (a, b) => a + Math.random() * (b - a);
/** Sounds somebody may lose a life for missing, and how long everything else makes room for them. */
const ALERTS = { warn: 0.32, leak: 0.7, crack: 0.6 };
const VOICE = { bonk: 1.25, bruiser: 0.62, bubble: 1.6, zip: 1.42 };

/**
 * Every sound is synthesised on the fly: layered filtered noise plus pitched
 * bodies with random detune, so no two punches are identical and nothing has to
 * be downloaded.
 */
export class AudioSystem {
  constructor() {
    this.ctx = null; this.master = 0.8; this.sfx = 1; this.muted = false;
    /** Music integration point, see playMusic(). */
    this.musicVolume = 0.6; this.musicNode = null;
  }

  /** Must be called from a user gesture (browser autoplay rules). Safe to call repeatedly. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const c = this.ctx = new AC();
      this.noise = this._makeNoise(c);
      this._graph(c);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  _makeNoise(c) {
    const n = c.createBuffer(1, c.sampleRate * 1.5, c.sampleRate), d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return n;
  }

  /** sfx -> duck, music -> limiter -> master. Warnings have a way of their own, past the limiter, and everything else steps back for them. */
  _graph(c) {
    this.out = c.createGain();
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.002; comp.release.value = 0.14;
    this.sfxBus = c.createGain(); this.musicBus = c.createGain();
    this.duck = c.createGain(); this.alertBus = c.createGain(); this.bus = this.sfxBus;
    this.sfxBus.connect(this.duck); this.duck.connect(comp); this.alertBus.connect(this.out); this.musicBus.connect(comp); comp.connect(this.out); this.out.connect(c.destination);
    this.apply();
  }

  apply() {
    if (!this.ctx) return;
    this.out.gain.value = this.muted ? 0 : this.master;
    this.sfxBus.gain.value = this.alertBus.gain.value = this.sfx; this.musicBus.gain.value = this.musicVolume;
  }

  suspend(on) { if (this.ctx) (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {}); }

  /** Future soundtrack: pass a decoded AudioBuffer; it loops on its own bus. */
  playMusic(buffer) {
    if (!this.ctx) return;
    this.stopMusic();
    const s = this.ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.connect(this.musicBus); s.start(); this.musicNode = s;
  }
  stopMusic() { this.musicNode?.stop(); this.musicNode = null; }

  // ---------------------------------------------------------- synth blocks ---
  _env(g, t, peak, a, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  _dest(pan) { if (!pan) return this.bus; const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-0.8, Math.min(0.8, pan)); p.connect(this.bus); return p; }

  /** Everything but the warnings goes down for `seconds`. */
  _stepBack(seconds) { const g = this.duck.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(0.38, t, 0.012); g.setTargetAtTime(1, t + seconds, 0.12); }

  _tone({ type = 'sine', f0, f1 = f0, d = 0.1, g = 0.3, a = 0.003, at = 0, pan = 0, vib = 0, vibF = 7, lp = 0, bp = 0, q = 3 }) {
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), e = c.createGain();
    o.type = type; const r = rnd(0.95, 1.05);
    o.frequency.setValueAtTime(f0 * r, t); o.frequency.exponentialRampToValueAtTime(Math.max(12, f1 * r), t + a + d);
    if (vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = vibF; lg.gain.value = vib; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + a + d + 0.05); }
    this._env(e, t, g * rnd(0.88, 1.06), a, d);
    let n = o;
    if (lp || bp) { const f = c.createBiquadFilter(); f.type = bp ? 'bandpass' : 'lowpass'; f.frequency.value = bp || lp; f.Q.value = bp ? q : 0.7; o.connect(f); n = f; }
    n.connect(e); e.connect(this._dest(pan)); o.start(t); o.stop(t + a + d + 0.05);
  }

  _noise({ type = 'bandpass', f0, f1 = f0, q = 1, d = 0.1, g = 0.3, a = 0.002, at = 0, pan = 0 }) {
    const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), e = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q; const r = rnd(0.9, 1.12);
    f.frequency.setValueAtTime(f0 * r, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1 * r), t + a + d);
    this._env(e, t, g * rnd(0.85, 1.05), a, d);
    s.connect(f); f.connect(e); e.connect(this._dest(pan)); s.start(t, Math.random()); s.stop(t + a + d + 0.05);
  }

  /** Rubbery little mouth: saw through two vowel formants. */
  _voice(id, { f0, f1, d, g = 0.2, at = 0, pan = 0, vib = 0, open = 1 }) {
    const k = VOICE[id] ?? 1;
    for (const [bp, m] of [[720 * open * (0.7 + k * 0.3), 1], [1250 * (0.7 + k * 0.3), 0.6]]) this._tone({ type: 'sawtooth', f0: f0 * k, f1: f1 * k, d, g: g * m, a: 0.02, at, pan, vib: vib * k, vibF: 11, bp, q: 4 });
  }

  play(name, o = {}) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const pan = (o.x ?? 0) / 14, id = o.id, alert = ALERTS[name];
    this.bus = alert ? this.alertBus : this.sfxBus; if (alert) this._stepBack(alert);
    switch (name) {
      case 'whoosh': this._noise({ f0: 700, f1: 2400, q: 1.4, d: 0.09, g: 0.22, a: 0.03, pan }); break;
      case 'heavyWindup': this._noise({ f0: 220, f1: 900, q: 2, d: 0.28, g: 0.1, a: 0.1, pan }); this._tone({ type: 'triangle', f0: 120, f1: 260, d: 0.3, g: 0.08, a: 0.05, pan }); break;
      case 'heavySwing': this._noise({ f0: 1500, f1: 260, q: 0.9, d: 0.2, g: 0.3, a: 0.02, pan }); break;
      case 'light':
        this._noise({ f0: 2100, f1: 600, q: 0.8, d: 0.055, g: 0.5, pan }); this._tone({ f0: 230, f1: 85, d: 0.1, g: 0.5, pan }); this._noise({ type: 'highpass', f0: 3800, d: 0.02, g: 0.14, pan });
        break;
      case 'heavy':
        this._noise({ type: 'lowpass', f0: 2600, f1: 120, q: 0.6, d: 0.24, g: 0.95, pan }); this._tone({ f0: 165, f1: 34, d: 0.42, g: 1.0, pan });
        this._tone({ type: 'square', f0: 95, f1: 40, d: 0.12, g: 0.24, lp: 500, pan }); this._noise({ type: 'highpass', f0: 2600, d: 0.035, g: 0.34, pan });
        this._tone({ type: 'triangle', f0: 380, f1: 130, d: 0.2, g: 0.16, at: 0.05, vib: 40, vibF: 24, pan }); break;
      case 'ouch': this._voice(id, { f0: rnd(270, 330), f1: rnd(150, 190), d: 0.15, g: 0.34, pan, at: 0.03 }); break;
      case 'block': this._noise({ f0: 900, f1: 380, q: 2, d: 0.09, g: 0.5, pan }); this._tone({ type: 'triangle', f0: 420, f1: 300, d: 0.12, g: 0.24, pan }); break;
      case 'perfect': for (const [f, t] of [[880, 0], [1320, 0.05], [1760, 0.1]]) this._tone({ type: 'triangle', f0: f, d: 0.22, g: 0.2, at: t, pan }); break;
      case 'guardBreak': this._noise({ type: 'highpass', f0: 1200, f1: 500, d: 0.3, g: 0.4, pan }); this._tone({ type: 'sawtooth', f0: 520, f1: 90, d: 0.32, g: 0.22, lp: 1400, pan }); break;
      case 'jump': this._tone({ f0: 210, f1: 520, d: 0.13, g: 0.2, a: 0.008, pan }); this._noise({ f0: 900, f1: 1800, d: 0.06, g: 0.08, pan }); break;
      case 'land': { const p = Math.min(1, (o.power ?? 5) / 14); this._noise({ type: 'lowpass', f0: 420 + p * 500, f1: 90, d: 0.09 + p * 0.1, g: 0.18 + p * 0.5, pan }); this._tone({ f0: 120, f1: 48, d: 0.1 + p * 0.12, g: 0.16 + p * 0.5, pan }); break; }
      case 'dash': this._noise({ f0: 500, f1: 3200, q: 1.1, d: 0.16, g: 0.3, a: 0.02, pan }); this._tone({ type: 'triangle', f0: 180, f1: 420, d: 0.12, g: 0.1, pan }); break;
      case 'grab': this._noise({ f0: 1300, f1: 700, q: 3, d: 0.05, g: 0.35, pan }); this._tone({ type: 'triangle', f0: 300, f1: 460, d: 0.09, g: 0.25, pan }); this._voice(id, { f0: 300, f1: 460, d: 0.16, g: 0.26, at: 0.05, pan }); break;
      case 'struggle': this._voice(id, { f0: rnd(330, 420), f1: rnd(280, 440), d: 0.07, g: 0.27, pan }); break;
      case 'throw': this._noise({ f0: 380, f1: 2600, q: 0.9, d: 0.26, g: 0.42, a: 0.04, pan }); this._tone({ f0: 160, f1: 620, d: 0.24, g: 0.22, a: 0.02, pan }); break;
      case 'fall': // slide whistle + scream, the classics
        this._tone({ f0: 1500 * (0.8 + (VOICE[id] ?? 1) * 0.2), f1: 260, d: 1.05, g: 0.13, a: 0.03, vib: 24, vibF: 9, pan }); this._voice(id, { f0: 460, f1: 170, d: 0.95, g: 0.3, vib: 22, pan }); break;
      case 'ko':
        this._tone({ f0: 120, f1: 30, d: 0.5, g: 0.8, pan }); this._noise({ type: 'lowpass', f0: 1800, f1: 80, d: 0.4, g: 0.55, pan });
        for (const [f, t] of [[392, 0.05], [523, 0.11], [784, 0.17]]) this._tone({ type: 'square', f0: f, d: 0.13, g: 0.07, at: t, lp: 2600 }); break;
      case 'warn': { const k = o.n ?? 0; for (const f of [330, 495]) this._tone({ type: 'triangle', f0: f * (1 + k * 0.12), f1: f * (1.12 + k * 0.12), d: 0.28, g: 0.2, a: 0.02 }); this._tone({ type: 'triangle', f0: 1320 * (1 + k * 0.12), f1: 1480 * (1 + k * 0.12), d: 0.24, g: 0.1, a: 0.02 }); this._noise({ f0: 400, f1: 1500, q: 4, d: 0.26, g: 0.07, a: 0.08 }); break; }
      case 'gravLow': [262, 330, 392, 523, 659].forEach((f, i) => this._tone({ f0: f, f1: f * 1.5, d: 0.7, g: 0.13, a: 0.06, at: i * 0.07, vib: 6 })); this._noise({ f0: 300, f1: 3800, q: 2, d: 0.8, g: 0.12, a: 0.2 }); break;
      case 'gravHeavy': this._tone({ f0: 220, f1: 28, d: 0.95, g: 1, a: 0.01 }); this._tone({ type: 'sawtooth', f0: 110, f1: 32, d: 0.7, g: 0.3, lp: 340 }); this._noise({ type: 'lowpass', f0: 900, f1: 60, d: 0.6, g: 0.6 }); break;
      case 'gravSide': this._noise({ f0: 260, f1: 1700, q: 1.6, d: 0.9, g: 0.36, a: 0.2, pan: (o.dx ?? 0) * 0.7 }); this._tone({ type: 'triangle', f0: 200, f1: 330, d: 0.7, g: 0.2, vib: 18, vibF: 5 }); break;
      case 'gravPulse': this._tone({ f0: 300, f1: 24, d: 1.0, g: 1.1, pan }); this._noise({ type: 'lowpass', f0: 5000, f1: 90, q: 0.5, d: 0.75, g: 0.85, pan }); this._tone({ type: 'sawtooth', f0: 900, f1: 60, d: 0.4, g: 0.16, lp: 2000, pan }); break;
      case 'gravEnd': this._tone({ type: 'triangle', f0: 520, f1: 262, d: 0.35, g: 0.15, a: 0.02 }); break;
      case 'count': this._tone({ type: 'triangle', f0: 440, f1: 420, d: 0.16, g: 0.42 }); this._noise({ f0: 1800, q: 5, d: 0.03, g: 0.3 }); break;
      case 'go': for (const f of [523, 659, 784, 1046]) this._tone({ type: 'sawtooth', f0: f, d: 0.42, g: 0.11, a: 0.008, lp: 2800 }); this._tone({ f0: 180, f1: 50, d: 0.3, g: 0.6 }); break;
      case 'tick': this._tone({ type: 'triangle', f0: 880, d: 0.06, g: 0.2 }); break;
      case 'respawn': [523, 784].forEach((f, i) => this._tone({ f0: f, f1: f * 1.2, d: 0.13, g: 0.15, at: i * 0.07, pan })); break;
      case 'victory': [[523, 0], [523, 0.13], [523, 0.26], [698, 0.39], [880, 0.62], [784, 0.82], [1046, 1.0]].forEach(([f, t], i) => { for (const m of [1, 0.5, 1.26]) this._tone({ type: 'sawtooth', f0: f * m, d: i === 6 ? 0.9 : 0.2, g: 0.09, a: 0.012, at: t, lp: 2400 }); }); this._noise({ type: 'highpass', f0: 5000, d: 0.9, g: 0.12, at: 1.0 }); break;
      case 'defeat': [[392, 0], [370, 0.24], [349, 0.48], [330, 0.72]].forEach(([f, t], i) => this._tone({ type: 'sawtooth', f0: f, f1: f * 0.96, d: i === 3 ? 0.8 : 0.22, g: 0.16, a: 0.02, at: t, lp: 900, vib: i === 3 ? 9 : 0, vibF: 6 })); break;
      case 'hover': this._tone({ type: 'triangle', f0: 520, f1: 600, d: 0.035, g: 0.1 }); break;
      case 'click': this._tone({ f0: 300, f1: 760, d: 0.07, g: 0.32 }); this._noise({ f0: 2400, q: 2, d: 0.03, g: 0.2 }); break;
      case 'wobble': for (const t of [0, 0.09, 0.18]) this._tone({ type: 'triangle', f0: 300 + t * 500, f1: 420 + t * 500, d: 0.09, g: 0.16, at: t, pan }); this._voice(id, { f0: 300, f1: 390, d: 0.26, g: 0.18, vib: 40, pan }); break;
      case 'trip': this._tone({ f0: 340, f1: 1250, d: 0.16, g: 0.2, a: 0.01, pan }); this._noise({ f0: 700, f1: 260, q: 3, d: 0.08, g: 0.45, pan }); this._voice(id, { f0: 420, f1: 250, d: 0.3, g: 0.3, at: 0.06, vib: 26, pan }); break;
      case 'flap': for (const t of [0, 0.05, 0.1]) this._noise({ f0: 480, f1: 1300, q: 1.2, d: 0.045, g: 0.3, at: t, pan }); break;
      case 'hang': this._noise({ f0: 2600, f1: 1500, q: 7, d: 0.16, g: 0.4, pan }); this._tone({ type: 'triangle', f0: 760, f1: 540, d: 0.16, g: 0.2, vib: 60, vibF: 24, pan }); this._voice(id, { f0: 360, f1: 460, d: 0.24, g: 0.26, at: 0.05, pan }); break;
      case 'climb': this._voice(id, { f0: 170, f1: 330, d: 0.42, g: 0.3, vib: 12, pan }); this._noise({ f0: 500, f1: 900, q: 2, d: 0.3, g: 0.14, a: 0.05, pan }); break;
      case 'kick': this._noise({ type: 'lowpass', f0: 2200, f1: 130, d: 0.16, g: 0.8, pan }); this._tone({ f0: 210, f1: 46, d: 0.24, g: 0.85, pan }); this._noise({ f0: 600, f1: 2600, q: 1.2, d: 0.14, g: 0.3, a: 0.02, at: 0.06, pan }); break;
      case 'reach': this._noise({ f0: 500, f1: 2100, q: 1.6, d: 0.18, g: 0.34, a: 0.02, pan }); this._voice(id, { f0: 300, f1: 560, d: 0.2, g: 0.28, pan }); break;
      case 'pull': this._voice(id, { f0: 150, f1: 240, d: 0.7, g: 0.34, vib: 16, pan }); this._noise({ f0: 900, f1: 1500, q: 6, d: 0.5, g: 0.16, a: 0.1, pan }); break;
      case 'rescued': for (const [f, t] of [[523, 0], [659, 0.07], [784, 0.14], [1046, 0.21]]) this._tone({ type: 'triangle', f0: f, d: 0.2, g: 0.2, at: t, pan }); break;
      case 'crack': for (const t of [0, 0.11, 0.19, 0.4, 0.52, 0.9, 1.2, 1.5, 1.75]) this._noise({ f0: rnd(900, 2400), f1: 400, q: 2.5, d: 0.05, g: 0.5, at: t, pan }); this._noise({ type: 'lowpass', f0: 160, f1: 260, d: 2.1, g: 0.6, a: 0.5, pan }); this._tone({ f0: 46, f1: 62, d: 2.1, g: 0.4, a: 0.4, vib: 8, vibF: 11, pan }); break;
      case 'crumble': this._noise({ type: 'lowpass', f0: 3600, f1: 70, d: 1.5, g: 1.1, pan }); this._tone({ f0: 110, f1: 24, d: 1.1, g: 1.1, pan }); for (let i = 0; i < 9; i++) this._noise({ f0: rnd(300, 1500), f1: 160, q: 2, d: 0.09, g: 0.5, at: 0.1 + i * 0.12 + rnd(0, 0.06), pan }); break;
      case 'gravFlip': this._tone({ f0: 60, f1: 980, d: 1.0, g: 0.5, a: 0.05, vib: 10 }); this._noise({ f0: 240, f1: 4200, q: 1.3, d: 1.1, g: 0.42, a: 0.3 }); for (const [f, t] of [[330, 0.1], [440, 0.25], [587, 0.4], [784, 0.55], [1046, 0.7]]) this._tone({ type: 'triangle', f0: f, f1: f * 1.4, d: 0.3, g: 0.14, at: t }); break;
      case 'boing': { const p = Math.min(1, (o.power ?? 4) / 9); this._tone({ f0: 130 + p * 40, f1: 420 + p * 160, d: 0.3, g: 0.55, a: 0.005, vib: 60, vibF: 19, pan }); this._tone({ type: 'triangle', f0: 260, f1: 180, d: 0.22, g: 0.3, vib: 70, vibF: 24, pan }); this._noise({ type: 'lowpass', f0: 700, f1: 200, d: 0.08, g: 0.4, pan }); break; }
      case 'leak': this._noise({ f0: 2600, f1: 5200, q: 2.2, d: 1.35, g: 0.34, a: 0.05 }); for (const t of [0, 0.4, 0.8, 1.15]) this._tone({ type: 'triangle', f0: 760 + t * 260, f1: 620 + t * 260, d: 0.16, g: 0.26, at: t, vib: 40, vibF: 24 }); break;
      case 'deflate': this._noise({ f0: 1900, f1: 700, q: 1.4, d: 1.5, g: 0.42, a: 0.02 }); for (let i = 0; i < 14; i++) this._tone({ type: 'sawtooth', f0: rnd(150, 210) * (1 - i * 0.03), f1: rnd(110, 160) * (1 - i * 0.03), d: 0.07, g: 0.22, at: 0.05 + i * 0.1, lp: 900 }); break;
      case 'gravHole': this._tone({ f0: 38, f1: 74, d: 3.4, g: 0.75, a: 0.5, vib: 9, vibF: 3 }); this._noise({ type: 'lowpass', f0: 180, f1: 620, d: 3.2, g: 0.55, a: 0.8 }); this._noise({ f0: 3000, f1: 420, q: 3, d: 1.2, g: 0.3, a: 0.3 }); this._tone({ type: 'sawtooth', f0: 880, f1: 55, d: 1.1, g: 0.16, lp: 1400 }); break;
      case 'holeEnd': this._tone({ f0: 90, f1: 900, d: 0.22, g: 0.5, a: 0.1 }); this._tone({ f0: 620, f1: 90, d: 0.16, g: 0.55, at: 0.24 }); this._noise({ type: 'lowpass', f0: 1600, f1: 120, d: 0.2, g: 0.5, at: 0.24 }); break;
      case 'gulp': this._tone({ f0: 420, f1: 110, d: 0.14, g: 0.5, pan }); this._tone({ f0: 160, f1: 330, d: 0.09, g: 0.4, at: 0.14, pan }); break;
      case 'gravDrop': this._tone({ f0: 1300, f1: 130, d: 1.15, g: 0.3, a: 0.02, vib: 30, vibF: 8 }); this._noise({ f0: 3400, f1: 300, q: 1, d: 1.0, g: 0.34, a: 0.08 }); break;
      case 'moment': { // six little signatures, higher when stories chain
        const up = 1 + ((o.chain ?? 1) - 1) * 0.12, seq = { REVENGE: [[196, 0], [196, 0.09], [294, 0.18], [392, 0.27]], DOUBLE: [[523, 0], [523, 0.12], [784, 0.24], [1046, 0.24]], BETRAYAL: [[466, 0], [440, 0.13], [311, 0.26], [233, 0.42]], DENIED: [[185, 0], [139, 0.16]], NOT_TODAY: [[392, 0], [494, 0.07], [587, 0.14], [784, 0.21], [988, 0.3]], KARMA: [[784, 0], [587, 0.1], [784, 0.2], [392, 0.34]] }[o.kind] ?? [[523, 0]];
        const type = { DENIED: 'square', BETRAYAL: 'sawtooth', REVENGE: 'sawtooth' }[o.kind] ?? 'triangle'; for (const [f, t] of seq) { this._tone({ type, f0: f * up, d: 0.26, g: 0.24, at: t, lp: 2600 }); this._tone({ type: 'triangle', f0: f * up * 0.5, d: 0.26, g: 0.2, at: t }); }
        break;
      }
      case 'slowmo': this._tone({ f0: 330, f1: 38, d: 0.8, g: 0.75, a: 0.03 }); this._noise({ type: 'lowpass', f0: 3200, f1: 110, d: 0.75, g: 0.4, a: 0.03 }); this._tone({ type: 'triangle', f0: 990, f1: 120, d: 0.6, g: 0.14, a: 0.02, vib: 12, vibF: 5 }); break;
      case 'slip': [0, 0.07, 0.14, 0.2].forEach((t, i) => this._tone({ type: 'square', f0: 900 - i * 130, f1: 820 - i * 130, d: 0.045, g: 0.1, at: t, lp: 2400, pan })); this._voice(id, { f0: 520, f1: 480, d: 0.2, g: 0.2, at: 0.2, pan }); break;
      case 'stomp': this._noise({ type: 'lowpass', f0: 1500, f1: 160, d: 0.1, g: 0.7, pan }); for (const t of [0.01, 0.035, 0.065]) this._noise({ f0: 1900 - t * 9000, q: 6, d: 0.03, g: 0.4, at: t, pan }); break;
      case 'prop': this._noise({ f0: 1100, f1: 500, q: 4, d: 0.09, g: 0.36, pan }); this._tone({ type: 'triangle', f0: rnd(300, 420), f1: 190, d: 0.12, g: 0.22, pan }); break;
    }
  }
}
