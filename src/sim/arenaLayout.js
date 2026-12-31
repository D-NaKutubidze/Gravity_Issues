/** Collision layout of the Sunset Rooftop, where everybody meets online. Shared by physics, AI and rendering. Career mode has more: career/buildings.js. */
export const ARENA = {
  halfX: 9,
  halfZ: 7,
  /** One slab of concrete. Strips of them break off towards the end of a match, see RoofSystem. */
  slabX: 3,
  slabZ: 2.8,
  fallY: -0.7,
  killY: -9,
  /** How many strips can break off before nothing sensible is left. */
  strips: 6,

  /** Static boxes: centre + half extents. */
  solids: [
    { id: 'hut', x: -7.35, y: 1.15, z: -5.75, hx: 1.35, hy: 1.15, hz: 1.0 },
    { id: 'ac', x: 7.2, y: 0.55, z: -5.85, hx: 1.2, hy: 0.55, hz: 0.75 },
    { id: 'vent', x: -8.35, y: 0.4, z: 5.9, hx: 0.42, hy: 0.4, hz: 0.42 },
  ],

  /** Low kerbs. Jumpable, and strong hits still send you over them. */
  barriers: [
    { x: 0, z: -6.86, hx: 2.6, hy: 0.24, hz: 0.14 },
    { x: -8.86, z: 0.6, hx: 0.14, hy: 0.24, hz: 2.0 },
    { x: 8.86, z: -1.4, hx: 0.14, hy: 0.24, hz: 1.9 },
    { x: 4.6, z: 6.86, hx: 2.2, hy: 0.2, hz: 0.14 },
  ],

  props: [
    { type: 'cone', x: -5.6, z: 5.4 }, { type: 'cone', x: -4.9, z: 5.9 }, { type: 'cone', x: 7.8, z: 2.6 },
    { type: 'crate', x: 5.2, z: -5.7 }, { type: 'crate', x: 5.95, z: -5.0 }, { type: 'crate', x: -7.6, z: -3.6 },
    { type: 'barrel', x: 7.9, z: 5.6 }, { type: 'barrel', x: -4.9, z: -5.9 }, { type: 'barrel', x: 7.2, z: 5.9 },
  ],

  starts: [
    { x: -4, z: 2.6 }, { x: 4, z: 2.6 }, { x: 4, z: -2.6 }, { x: -4, z: -2.6 },
  ],
  respawns: [
    { x: 0, z: 0 }, { x: -4, z: 2.5 }, { x: 4, z: 2.5 }, { x: 4, z: -2.5 }, { x: -4, z: -2.5 }, { x: 0, z: 3.2 }, { x: 0, z: -3.2 },
  ],
};

export const PROP_SPECS = {
  cone:   { mass: 3,  radius: 0.27, half: 0.33 },
  crate:  { mass: 9,  half: 0.34 },
  barrel: { mass: 7,  radius: 0.3, half: 0.42 },
};

/** The roof before anything breaks off. A RoofSystem can stand in for it everywhere below. */
export const WHOLE_ROOF = { x0: -ARENA.halfX, x1: ARENA.halfX, z0: -ARENA.halfZ, z1: ARENA.halfZ };

/** Signed distance to the nearest roof edge (negative = outside). */
export function edgeDistance(x, z, r = WHOLE_ROOF) {
  return Math.min(r.x1 - x, x - r.x0, r.z1 - z, z - r.z0);
}

/** Nearest edge as an outward unit direction, its distance and whether a kerb covers it. */
export function nearestEdge(x, z, r = WHOLE_ROOF, arena = ARENA) {
  const c = [
    { d: r.x1 - x, nx: 1, nz: 0 }, { d: x - r.x0, nx: -1, nz: 0 },
    { d: r.z1 - z, nx: 0, nz: 1 }, { d: z - r.z0, nx: 0, nz: -1 },
  ];
  let best = null;
  for (const e of c) {
    const ex = e.nx ? (e.nx > 0 ? r.x1 : r.x0) : x, ez = e.nz ? (e.nz > 0 ? r.z1 : r.z0) : z;
    e.kerb = arena.barriers.some((b) => Math.abs(ex - b.x) <= b.hx + 0.4 && Math.abs(ez - b.z) <= b.hz + 0.4);
    e.score = e.d + (e.kerb ? 1.6 : 0);
    if (!best || e.score < best.score) best = e;
  }
  return best;
}
