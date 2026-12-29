import { CONFIG } from '../config.js';
import { clamp, smooth } from './math.js';

export const GRAVITY_KINDS = ['low', 'heavy', 'side', 'pulse'];
const SIDES = [{ x: 1, z: 0 }, { x: -1, z: 0 }, { x: 0, z: 1 }, { x: 0, z: -1 }];

/**
 * Schedules gravity events on simulation time and owns the current gravity vector.
 * Entirely driven by the match RNG, so a server can replicate it by seed or snapshot.
 */
export class GravityDirector {
  constructor(sim) {
    this.sim = sim;
    this.phase = 'idle'; // idle | warn | active | recover
    this.kind = null;
    this.t = 0;
    this.duration = 0;
    this.dir = { x: 0, z: 0 };
    this.point = { x: 0, z: 0 };
    this.clock = 0;
    this.nextAt = sim.rng.range(CONFIG.gravity.firstMin, CONFIG.gravity.firstMax);
    this.lastKind = null;
    this.bag = [];
    this.history = [];
    /** 0..1 strength of the current continuous event. */
    this.weight = 0;
    this.multiplier = 1;
    this.side = { x: 0, z: 0 };
    this.vector = { x: 0, y: CONFIG.physics.gravity, z: 0 };
    this.scheduling = true;
    this.tilt = null;
  }

  /** Seconds of warning for the event that is due now. Follows from the clock, so snapshots need not carry it. */
  get warningTime() { const g = CONFIG.gravity; return this.clock <= g.firstMax ? g.firstWarning : g.warning; }

  _draw() {
    const opener = CONFIG.gravity.firstKind;
    if (this.lastKind === null && opener) { // the rest of the first round follows in random order
      this.bag = GRAVITY_KINDS.filter((k) => k !== opener).sort(() => this.sim.rng.next() - 0.5);
      return opener;
    }
    if (!this.bag.length) {
      this.bag = [...GRAVITY_KINDS];
      for (let i = this.bag.length - 1; i > 0; i--) {
        const j = Math.floor(this.sim.rng.next() * (i + 1));
        [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
      }
      if (this.bag[this.bag.length - 1] === this.lastKind) this.bag.unshift(this.bag.pop());
    }
    return this.bag.pop();
  }

  /** Begin the warning for an event. Also used by the debug panel. */
  announce(kind, warning = this.warningTime) {
    const rng = this.sim.rng;
    this.kind = kind;
    this.lastKind = kind;
    this.phase = 'warn';
    this.t = warning;
    this.weight = 0;
    if (kind === 'side') this.dir = rng.pick(SIDES);
    if (kind === 'pulse') this.point = { x: rng.range(-4.5, 4.5), z: rng.range(-3, 3) };
    this.duration = kind === 'pulse'
      ? CONFIG.gravity.pulse.recover
      : rng.range(CONFIG.gravity.minDuration, CONFIG.gravity.maxDuration);
    this.sim.emit('gravityWarn', { kind, time: warning, dir: this.dir, point: this.point });
  }

  step(dt) {
    const g = CONFIG.gravity;
    this.clock += dt;
    if (this.phase === 'idle') {
      if (this.scheduling && this.clock >= this.nextAt - this.warningTime) this.announce(this._draw());
    } else {
      this.t -= dt;
      if (this.t <= 0) {
        if (this.phase === 'warn') this._activate();
        else if (this.phase === 'active') {
          this.phase = 'recover';
          this.t = this.kind === 'pulse' ? 0.01 : g.rampOut;
          this.sim.emit('gravityEnd', { kind: this.kind });
        } else { this.phase = 'idle'; this.kind = null; }
      }
    }
    this._updateVector();
  }

  _activate() {
    const g = CONFIG.gravity;
    this.phase = 'active';
    this.t = this.duration;
    this.history.push({ kind: this.kind, at: this.clock });
    this.nextAt = this.clock + this.sim.rng.range(g.minInterval, g.maxInterval);
    this.sim.emit('gravityStart', { kind: this.kind, dir: this.dir, point: this.point, duration: this.duration });
    if (this.kind === 'pulse') this.sim.combat.pulse(this.point);
  }

  _updateVector() {
    const g = CONFIG.gravity;
    let w = 0;
    if (this.kind && this.kind !== 'pulse') {
      if (this.phase === 'active') w = smooth((this.duration - this.t) / g.rampIn);
      else if (this.phase === 'recover') w = smooth(this.t / g.rampOut);
    }
    this.weight = w;
    const target = this.kind && g[this.kind]?.multiplier !== undefined ? g[this.kind].multiplier : 1;
    this.multiplier = 1 + (target - 1) * w;
    let sx = this.kind === 'side' ? this.dir.x * w : 0;
    let sz = this.kind === 'side' ? this.dir.z * w : 0;
    if (this.tilt) { sx += this.tilt.x * this.tilt.w; sz += this.tilt.z * this.tilt.w; }
    this.side.x = clamp(sx, -2, 2);
    this.side.z = clamp(sz, -2, 2);
    this.vector.x = this.side.x * g.side.accel;
    this.vector.y = CONFIG.physics.gravity * this.multiplier;
    this.vector.z = this.side.z * g.side.accel;
  }
}
