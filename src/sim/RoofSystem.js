
/** Sides a strip can break off from: outward direction. The index is what travels over the network. */
export const ROOF_SIDES = [{ x: 1, z: 0 }, { x: -1, z: 0 }, { x: 0, z: 1 }, { x: 0, z: -1 }];

/**
 * What is left of the roof. It starts whole; towards the end one strip of slabs
 * after another cracks, shakes and drops. The rest stays a rectangle, x0..x1 by
 * z0..z1, and everybody who needs to know where the edge is asks here.
 */
export class RoofSystem {
  constructor(sim) {
    this.sim = sim;
    const r = sim.rng, mix = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    this.A = sim.arena; this.C = sim.cfg.crumble;
    this.order = [...mix([0, 1, 2, 3]), ...mix([0, 1])].slice(0, this.A.strips);
    this.phase = 'whole'; // whole | wait | warn
    this.n = 0;           // strips gone
    this.t = 0;
    /** Strips somebody has earned on top of the schedule: a boss who falls hard enough. */
    this.owed = 0;
    /** Where it is still safe to stand, the strip that is about to go already excluded. */
    this.safe = { x0: 0, x1: 0, z0: 0, z1: 0 };
    this.solids = []; this.barriers = []; this.floor = null; // colliders, set by the simulation
    this._measure();
  }

  /** The rectangle after the first n strips. */
  boundsAfter(n, out = {}) {
    const { A } = this;
    out.x0 = -A.halfX; out.x1 = A.halfX; out.z0 = -A.halfZ; out.z1 = A.halfZ;
    for (let i = 0; i < n; i++) { const s = this.order[i]; if (s === 0) out.x1 -= A.slabX; else if (s === 1) out.x0 += A.slabX; else if (s === 2) out.z1 -= A.slabZ; else out.z0 += A.slabZ; }
    return out;
  }

  _measure() {
    this.boundsAfter(this.n, this);
    this.boundsAfter(this.n + (this.phase === 'warn' ? 1 : 0), this.safe);
  }

  /** The strip that is shaking, or that fell last. */
  strip(n = this.n) {
    const a = this.boundsAfter(n), b = this.boundsAfter(n + 1), s = this.order[n];
    return { side: s, x0: s === 0 ? b.x1 : a.x0, x1: s === 1 ? b.x0 : a.x1, z0: s === 2 ? b.z1 : a.z0, z1: s === 3 ? b.z0 : a.z1 };
  }

  has(x, z, margin = 0) { return x > this.x0 + margin && x < this.x1 - margin && z > this.z0 + margin && z < this.z1 - margin; }

  /** Seconds since the last strip fell. */
  get rest() { const { C } = this; return (this.sim.suddenDeath ? C.suddenInterval : C.interval) - C.warning - this.t; }

  /** One warning at a time: gravity may finish its sentence first. */
  get _clear() { const g = this.sim.gravity; return g.phase !== 'warn' && !(g.phase === 'active' && g.duration - g.t < this.C.breather); }

  _due() {
    const s = this.sim, { C } = this;
    return s.suddenDeath || s.timeLeft <= C.startAt || (s.timeLeft <= s.cfg.match.duration - C.duelFrom && s.characters.filter((c) => c.alive).length === 2);
  }

  /** A boss went down and takes a piece of the roof along. Returns whether there is one left to take. */
  hurry() { if (this.n + this.owed + (this.phase === 'warn' ? 1 : 0) >= this.C.even) return false; this.owed++; return true; }

  step(dt) {
    if (this.owed && this.phase !== 'warn' && this._clear) { this.owed--; this._warn(); return; }
    if (this.phase === 'whole') { if (this._due() && this._clear) this._warn(); return; }
    this.t -= dt;
    if (this.t > 0) return;
    if (this.phase === 'warn') this._fall();
    else if (this.n < (this.sim.suddenDeath ? this.order.length : this.C.even) && this._due() && this._clear) this._warn();
  }

  _warn() {
    this.sim.bumper.pop();
    this.phase = 'warn'; this.t = this.C.warning; this._measure();
    this.sim.emit('crumbleWarn', { n: this.n, ...this.strip() });
  }

  _fall() {
    const strip = this.strip(), { sim, C } = this;
    this.n++; this.phase = 'wait'; this.t = (sim.suddenDeath ? C.suddenInterval : C.interval) - C.warning;
    this.apply();
    for (const p of sim.props) if (p.body.isEnabled()) p.body.wakeUp();
    sim.ledge.edgeGone();
    sim.emit('crumble', { n: this.n - 1, ...strip });
  }

  /** The match is over: what still stands may stay. */
  calm() { if (this.phase === 'warn') { this.phase = 'wait'; this.t = 1e3; this._measure(); } }

  /** Make the colliders match `n` and `phase`. Also after a network snapshot. */
  apply() {
    this._measure();
    if (this.applied === this.n || !this.floor) return;
    this.applied = this.n;
    const { x0, x1, z0, z1 } = this;
    this.floor.setHalfExtents({ x: (x1 - x0) / 2, y: 20, z: (z1 - z0) / 2 });
    this.floor.setTranslationWrtParent({ x: (x0 + x1) / 2, y: -20, z: (z0 + z1) / 2 });
    for (const s of this.solids) s.col.setEnabled(this.has(s.def.x, s.def.z));
    for (const b of this.barriers) { // kerbs end where the roof ends
      const d = b.def, a0 = Math.max(x0, d.x - d.hx), a1 = Math.min(x1, d.x + d.hx), b0 = Math.max(z0, d.z - d.hz), b1 = Math.min(z1, d.z + d.hz), on = a1 - a0 > 0.1 && b1 - b0 > 0.1;
      b.on = on; b.col.setEnabled(on);
      if (on) { b.x = (a0 + a1) / 2; b.z = (b0 + b1) / 2; b.hx = (a1 - a0) / 2; b.hz = (b1 - b0) / 2; b.col.setHalfExtents({ x: b.hx, y: d.hy, z: b.hz }); b.col.setTranslationWrtParent({ x: b.x, y: d.hy, z: b.z }); }
    }
  }
}
