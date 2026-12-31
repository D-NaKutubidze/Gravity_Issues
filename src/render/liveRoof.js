import { ARENA } from '../sim/arenaLayout.js';

/** How high the roof is that everybody meets on online, in metres above the street. */
export const HOME_HEIGHT = 72;

const boxOf = (b, on = true) => ({ x: b.x, y: b.hy, z: b.z, hx: b.hx, hy: b.hy, hz: b.hz, on });

/**
 * The roof as it looks right now, for everything that draws. Menus see a whole
 * one; a match copies its own state in before every frame.
 */
export const ROOF = {
  /** Layout of this roof, and where the street is. The roof itself is always y = 0. */
  arena: ARENA, ground: -HOME_HEIGHT,
  x0: 0, x1: 0, z0: 0, z1: 0, n: 0, phase: 'whole', t: 0,
  /** The inflatable ring is up. */
  bumper: false,
  /** 0..1: it is running out of air. */
  leak: 0,
  /** Things limbs bump into. */
  boxes: [],
  /** Move to another building. */
  use(arena = ARENA, height = HOME_HEIGHT) { this.arena = arena; this.ground = -height; this.reset(); },
  reset() {
    const { arena } = this;
    Object.assign(this, { x0: -arena.halfX, x1: arena.halfX, z0: -arena.halfZ, z1: arena.halfZ, n: 0, phase: 'whole', t: 0, strip: null, bumper: false, leak: 0 });
    this.boxes = [...arena.solids.map((s) => ({ ...s, on: true })), ...arena.barriers.map((b) => boxOf(b))];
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
