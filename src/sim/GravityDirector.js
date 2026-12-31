import { CONFIG } from '../config.js';
import { clamp, smooth } from './math.js';

export const GRAVITY_KINDS = ['low', 'heavy', 'side', 'pulse', 'flip', 'hole'];
const SIDES = [{ x: 1, z: 0 }, { x: -1, z: 0 }, { x: 0, z: 1 }, { x: 0, z: -1 }];

/**
 * Schedules gravity events on simulation time and owns the current gravity vector.
 * Entirely driven by the match RNG, so a server can replicate it by seed or snapshot.
 */
export class GravityDirector {
  constructor(sim) {
    this.sim = sim;
    const G = this.G = sim.cfg.gravity;
    /** What can happen up here. Online: everything. */
    this.kinds = G.kinds ?? GRAVITY_KINDS;
    this.phase = 'idle'; // idle | warn | active | recover
    this.kind = null;
    this.t = 0;
    this.duration = 0;
    this.dir = { x: 0, z: 0 };
    this.point = { x: 0, z: 0 };
    this.clock = 0;
    this.nextAt = sim.rng.range(G.firstMin, G.firstMax);
    this.lastKind = null;
    this.bag = [];
    this.history = [];
    /** 0..1 strength of the current continuous event. */
    this.weight = 0;
    this.multiplier = 1;
    this.side = { x: 0, z: 0 };
    this.vector = { x: 0, y: CONFIG.physics.gravity, z: 0 };
    /** Where the black hole is, and how strong (0..1). */
    this.hole = { x: 0, z: 0, w: 0 };
    this.scheduling = this.kinds.length > 0;
    this.tilt = null;
  }

  /** Seconds of warning for the event that is due now. Follows from the clock, so snapshots need not carry it. */
  get warningTime() { const g = this.G; return this.kind === 'flip' ? g.flip.warning : this.clock <= g.firstMax ? g.firstWarning : g.warning; }

  /** Up is down right now. */
  get rising() { return this.kind === 'flip' && this.multiplier < 0; }

  /** Fisher-Yates. Sorting with a random comparison looks similar and is not: it favours some orders a lot. */
  _shuffled(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.sim.rng.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  /** One warning at a time: wait until the roof has had its say. */
  get _clear() { const r = this.sim.roof; return r.phase !== 'warn' && !(r.phase === 'wait' && r.rest < this.sim.cfg.crumble.breather); }

  _draw() {
    const opener = this.G.firstKind;
    if (this.lastKind === null && this.kinds.includes(opener)) { // the rest of the first round follows in random order
      this.bag = this._shuffled(this.kinds.filter((k) => k !== opener));
      return opener;
    }
    if (!this.bag.length) {
      this.bag = this._shuffled([...this.kinds]);
      if (this.bag[this.bag.length - 1] === this.lastKind) this.bag.unshift(this.bag.pop());
    }
    return this.bag.pop();
  }

  /** Begin the warning for an event. Also used by the debug panel. */
  announce(kind, warning = null) {
    const rng = this.sim.rng;
    this.kind = kind;
    warning ??= this.warningTime;
    this.lastKind = kind;
    this.phase = 'warn';
    this.t = warning;
    this.weight = 0;
    if (kind === 'side') this.dir = rng.pick(SIDES);
    if (kind === 'pulse') this.point = { x: rng.range(-4.5, 4.5), z: rng.range(-3, 3) };
    if (kind === 'flip') { const a = rng.range(0, Math.PI * 2); this.dir = { x: Math.sin(a), z: Math.cos(a) }; }
    if (kind === 'hole') this._route(rng);
    const { G } = this;
    this.duration = kind === 'pulse' ? G.pulse.recover : kind === 'flip' || kind === 'hole' ? rng.range(G[kind].minDuration, G[kind].maxDuration) : rng.range(G.minDuration, G.maxDuration);
    this.sim.bumper.pop(); // from here on it counts
    this.sim.emit('gravityWarn', { kind, time: warning, dir: this.dir, point: this.point });
  }

  step(dt) {
    const g = this.G;
    this.clock += dt;
    if (this.phase === 'idle') {
      const due = this.nextAt - this.warningTime;
      if (this.scheduling && this.lastKind === null && this.clock >= due - this.sim.cfg.bumper.early) this.sim.bumper.pop(); // first things first
      if (this.scheduling && this.clock >= due && this._clear) this.announce(this._draw());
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

  /** A boss has been humiliated: the next event comes at once, or the one that is on lasts longer. Returns whether that makes a difference. */
  hurry() {
    if (!this.scheduling || this.phase === 'warn') return false;
    if (this.phase === 'active') { const more = 5 - this.t; if (more < 1) return false; this.t += more; this.duration += more; return true; }
    const soon = this.clock + this.G.warning + 0.6; if (this.nextAt <= soon + 1) return false;
    this.nextAt = soon; return true;
  }

  _activate() {
    const g = this.G;
    this.phase = 'active';
    this.t = this.duration;
    this.history.push({ kind: this.kind, at: this.clock });
    this.nextAt = this.clock + this.sim.rng.range(g.minInterval, g.maxInterval);
    this.sim.emit('gravityStart', { kind: this.kind, dir: this.dir, point: this.point, duration: this.duration });
    if (this.kind === 'pulse') this.sim.combat.pulse(this.point);
    if (this.kind === 'flip') this._liftOff();
  }

  /** Opens near the middle, leaves over one of the edges. `dir` is the whole way, not a unit vector. */
  _route(rng) {
    const r = this.sim.roof.safe, w = r.x1 - r.x0, d = r.z1 - r.z0, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, s = rng.pick(SIDES), far = CONFIG.gravity.hole.beyond;
    this.point = { x: cx - s.x * w * 0.12 + rng.range(-0.1, 0.1) * w, z: cz - s.z * d * 0.12 + rng.range(-0.1, 0.1) * d };
    const to = { x: s.x ? (s.x > 0 ? r.x1 : r.x0) + s.x * far : cx + rng.range(-0.3, 0.3) * w, z: s.z ? (s.z > 0 ? r.z1 : r.z0) + s.z * far : cz + rng.range(-0.3, 0.3) * d };
    this.dir = { x: to.x - this.point.x, z: to.z - this.point.z };
  }

  /**
   * Sideways pull somebody feels at a spot, in units of a full side gravity.
   * The same everywhere for a tilted world, different for everybody near a black hole.
   */
  feltAt(p, out) {
    out.x = this.side.x; out.z = this.side.z;
    const h = this.hole; if (h.w <= 0) return out;
    const s = this.pullAt(p) * CONFIG.gravity.hole.pull / CONFIG.gravity.side.groundDrift, dx = h.x - p.x, dz = h.z - p.z, d = Math.hypot(dx, dz) || 1;
    out.x += dx / d * s; out.z += dz / d * s; return out;
  }

  /** 0..1, strongest close by, never quite nothing. */
  pullAt(p) {
    const H = CONFIG.gravity.hole, h = this.hole, d = Math.hypot(h.x - p.x, h.z - p.z), k = clamp(1 - (d - H.near) / (H.far - H.near), 0, 1);
    return h.w * (H.floor + (1 - H.floor) * k) * Math.min(1, d / 0.5);
  }

  /** What is loose or in the air falls towards it, round and round. */
  tug(body, m, a, dt) {
    const h = this.hole, H = CONFIG.gravity.hole, p = body.translation(), dx = h.x - p.x, dy = H.y - p.y, dz = h.z - p.z, d = Math.hypot(dx, dy, dz) || 1, s = this.pullAt(p) * a * m * dt / d;
    body.applyImpulse({ x: (dx - dz * 0.4) * s, y: d < 4.5 ? (dy + 0.6) * s + 13 * m * dt * h.w * (1 - d / 4.5) : 0, z: (dz + dx * 0.4) * s }, true);
    return d;
  }

  /** Feet leave the ground all at once, so that everybody understands at the same moment. */
  _liftOff() {
    const { sim } = this, up = CONFIG.gravity.flip.kick;
    for (const c of sim.characters) {
      if (!c.active) continue;
      sim.ledge.liftOff(c);
      if (c.grounded) { c.grounded = false; c.coyoteT = 0; c.noGroundT = 0.35; c.blocking = false; c.push(0, up - c.vel.y, 0); } else if (c.vel.y < 0) c.push(0, -c.vel.y * 0.75, 0); // the last moment to be lucky
    }
    for (const p of sim.props) { const m = p.body.mass(); p.body.wakeUp(); p.body.applyImpulse({ x: 0, y: up * m * (0.8 + sim.rng.next() * 0.5), z: 0 }, true); p.body.applyTorqueImpulse({ x: (sim.rng.next() - 0.5) * m * 0.12, y: 0, z: (sim.rng.next() - 0.5) * m * 0.12 }, true); }
  }

  _updateVector() {
    const g = CONFIG.gravity;
    let w = 0;
    if (this.kind && this.kind !== 'pulse') {
      if (this.phase === 'active') w = smooth((this.duration - this.t) / g.rampIn);
      else if (this.phase === 'recover') w = smooth(this.t / g.rampOut);
    }
    this.weight = w;
    const h = this.hole; h.w = this.kind === 'hole' ? w : 0;
    if (this.kind === 'hole') { const k = this.phase === 'warn' ? 0 : this.phase === 'active' ? clamp((this.duration - this.t) / this.duration, 0, 1) : 1; h.x = this.point.x + this.dir.x * k; h.z = this.point.z + this.dir.z * k; }
    const target = this.kind && g[this.kind]?.multiplier !== undefined ? g[this.kind].multiplier : 1;
    this.multiplier = 1 + (target - 1) * w;
    const blow = this.kind === 'side' ? w : this.kind === 'flip' ? w * g.flip.drift : 0; // a breeze up there: sit still and you miss the roof
    let sx = this.dir.x * blow, sz = this.dir.z * blow;
    if (this.tilt) { sx += this.tilt.x * this.tilt.w; sz += this.tilt.z * this.tilt.w; }
    this.side.x = clamp(sx, -2, 2);
    this.side.z = clamp(sz, -2, 2);
    this.vector.x = this.side.x * g.side.accel;
    this.vector.y = CONFIG.physics.gravity * this.multiplier;
    this.vector.z = this.side.z * g.side.accel;
  }
}
