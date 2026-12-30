import { ARENA } from '../sim/arenaLayout.js';

const boxOf = (b, on = true) => ({ x: b.x, y: b.hy, z: b.z, hx: b.hx, hy: b.hy, hz: b.hz, on });

/**
 * The roof as it looks right now, for everything that draws. Menus see a whole
 * one; a match copies its own state in before every frame.
 */
export const ROOF = {
  x0: 0, x1: 0, z0: 0, z1: 0, n: 0, phase: 'whole', t: 0,
  /** The inflatable ring is up. */
  bumper: false,
  /** 0..1: it is running out of air. */
  leak: 0,
  /** Things limbs bump into. */
  boxes: [],
  reset() {
    Object.assign(this, { x0: -ARENA.halfX, x1: ARENA.halfX, z0: -ARENA.halfZ, z1: ARENA.halfZ, n: 0, phase: 'whole', t: 0, strip: null, bumper: false, leak: 0 });
    this.boxes = [...ARENA.solids.map((s) => ({ ...s, on: true })), ...ARENA.barriers.map((b) => boxOf(b))];
  },
  follow(roof) {
    if (roof.phase === 'warn' && (this.phase !== 'warn' || this.n !== roof.n)) this.strip = roof.strip();
    this.phase = roof.phase; this.t = roof.t;
    if (this.n === roof.n) return;
    const { x0, x1, z0, z1, n } = roof; Object.assign(this, { x0, x1, z0, z1, n });
    this.boxes = [...roof.solids.map((s) => ({ ...s.def, on: roof.has(s.def.x, s.def.z) })), ...roof.barriers.map((b) => ({ x: b.x ?? b.def.x, y: b.def.hy, z: b.z ?? b.def.z, hx: b.hx ?? b.def.hx, hy: b.def.hy, hz: b.hz ?? b.def.hz, on: b.on }))].filter((b) => b.on);
  },
  has(x, z, margin = 0) { return x > this.x0 + margin && x < this.x1 - margin && z > this.z0 + margin && z < this.z1 - margin; },
};
ROOF.reset();
