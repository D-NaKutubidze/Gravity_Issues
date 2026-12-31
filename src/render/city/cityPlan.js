import { CityKit, SKIN, TOP } from './CityKit.js';
import { GROUND } from './atmosphere.js';

/**
 * Street grid. A boulevard runs from the arena straight into the sunset, with
 * regular blocks on both sides, so every facade line points at the horizon and
 * the drop stays readable. streets.js draws roads with the same numbers.
 */
export const PLAN = {
  bx0: -7, bx1: 11,          // boulevard
  block: 30, avenue: 10,     // across
  z: -15.5, depth: 28, street: 10, // rows towards the horizon
  side: 21, sideAvenue: 11,  // left and right of the arena
};
const BRICK = ['#e2748f', '#ff9a66', '#d95f86', '#f0b07a', '#b8579a'], STONE = ['#f0d0d8', '#cfa4ea', '#ffd2ac', '#a9b0f0', '#e6b4d8'], TOWER = ['#9a6be0', '#5f6ae0', '#c765cc', '#4a86d8', '#ec7fa6', '#7a52cc'], GLASS = ['#4f8cf4', '#3fb8d8', '#8c7cf4', '#48cdb8', '#c07cf0'];

/** Our own tower ends here for the street scene; the floors above are TowerTop's and may not survive the match. */
export const BREAK = -10.4;

export function buildCity(material) {
  let s = 4711; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647), pick = (a) => a[Math.floor(R() * a.length)], span = (a, b) => a + (b - a) * R();
  /** What gets built goes into `kit`. Our own tower and the two houses beside it are apart: career mode has others there. */
  const city = new CityKit(), own = new CityKit(), sides = new CityKit(), G = GROUND; let kit = city;
  /** Places worth attaching something animated to. */
  const spots = { beacons: [], vents: [] };

  // ------------------------------------------------------------ roof tops ---
  const beacon = (x, y, z) => { kit.box(x, z, 0.5, 0.5, y, y + 0.5, { skin: SKIN.GLOW, color: '#ff2f5c', seed: 0.9 + R() * 0.099 }); spots.beacons.push([x, y, z]); };
  const mast = (x, z, y, h, tip = true) => { kit.box(x, z, 0.34, 0.34, y, y + h, { color: '#3a1f66' }); for (const k of [0.55, 0.75]) kit.box(x, z, 1.7 * (1.2 - k), 0.16, y + h * k, y + h * k + 0.16, { color: '#3a1f66' }); if (tip) beacon(x, y + h, z); };
  const tank = (x, z, y, k = 1) => {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) kit.box(x + a * 0.95 * k, z + b * 0.95 * k, 0.2, 0.2, y, y + 1.9 * k, { color: '#2c1650' });
    kit.prism(x, z, 1.5 * k, 1.5 * k, y + 1.9 * k, y + 4.1 * k, 14, { color: pick(['#ff9a66', '#d98a6a', '#c98fe0']) }); kit.prism(x, z, 1.7 * k, 0.06, y + 4.1 * k, y + 5.2 * k, 14, { color: '#6f35c0' });
  };
  const cooler = (x, z, y) => { const w = span(1.5, 2.6), d = span(1.4, 2.2), h = span(0.9, 1.5); kit.box(x, z, w, d, y, y + h, { color: '#dccbf2' }); kit.box(x, z, w * 0.66, d * 0.66, y + h, y + h + 0.14, { color: '#3a1f66' }); };
  const hut = (x, z, y) => { kit.box(x, z, 3.4, 2.8, y, y + 2.5, { color: '#cf9fe6' }); kit.box(x, z, 3.8, 3.2, y + 2.5, y + 2.75, { color: '#7440b8' }); kit.box(x - 0.6, z + 1.42, 0.9, 0.1, y, y + 1.9, { skin: SKIN.GLOW, color: '#ffcf52', seed: 0.2 }); };
  const chimney = (x, z, y) => { kit.box(x, z, 0.9, 0.9, y, y + 2.4, { color: '#d96a92' }); kit.box(x, z, 1.15, 1.15, y + 2.4, y + 2.65, { color: '#5b2a92' }); spots.vents.push([x, y + 2.8, z]); };
  /** Scatter equipment around the rim, so painted roofs stay visible. */
  const furnish = (x, z, w, d, y, busy) => {
    const place = [[-1, -1], [1, -1], [1, 1], [-1, 1]].sort(() => R() - 0.5), n = Math.min(4, busy);
    for (let i = 0; i < n; i++) {
      const [a, b] = place[i], px = x + a * (w / 2 - 2.7), pz = z + b * (d / 2 - 2.4), k = R();
      if (w < 9 || d < 9) { if (i === 0) cooler(x, z, y); continue; }
      if (k < 0.24) hut(px, pz, y); else if (k < 0.5) { cooler(px, pz, y); if (w > 12) cooler(px - a * 2.9, pz, y); } else if (k < 0.72) tank(px, pz, y, span(0.8, 1.15)); else if (k < 0.86) chimney(px, pz, y); else mast(px, pz, y, span(4, 8));
    }
  };

  // ------------------------------------------------------------ buildings ---
  const T = {
    /** Corner shop with flats above */
    brick(x, z, w, d, top, near) {
      const c = pick(BRICK), o = { skin: SKIN.PUNCHED, color: c, seed: R() };
      kit.box(x, z, w, d, G, top, { ...o, top: pick([TOP.GRAVEL, TOP.GARDEN, TOP.COURT, TOP.GRAVEL]) });
      kit.box(x, z, w + 0.7, d + 0.7, top - 0.9, top - 0.25, { color: '#f0c0cf' }); kit.box(x, z, w + 0.45, d + 0.45, G + 5.2, G + 5.8, { color: '#f0c0cf' });
      if (near) furnish(x, z, w, d, top, 3);
    },
    /** Stepped tower with a crown */
    deco(x, z, w, d, top, near) {
      const c = pick(STONE), seed = R(), H = top - G, tiers = H > 45 ? 4 : 3; let k = 1, y = G;
      for (let i = 0; i < tiers; i++) {
        const y1 = i === tiers - 1 ? top : G + H * [0.52, 0.74, 0.89][i];
        kit.box(x, z, w * k, d * k, y, y1, { skin: SKIN.PIERS, color: c, seed: seed + i * 0.01, top: TOP.GRAVEL }); kit.box(x, z, w * k + 0.5, d * k + 0.5, y1 - 0.8, y1 - 0.2, { color: '#ffd9c4' });
        y = y1; k *= 0.76;
      }
      const r = Math.min(w, d) * k * 0.42; kit.prism(x, z, r, r * 0.5, top, top + r * 1.1, 4, { turn: Math.PI / 4, color: '#ffb072' }); kit.prism(x, z, r * 0.5, 0.05, top + r * 1.1, top + r * 3.4, 4, { turn: Math.PI / 4, color: '#ff8f6a' });
      if (near || R() < 0.5) beacon(x, top + r * 3.4, z);
    },
    /** Curtain wall, sometimes with a leaning roof or an offset upper half */
    glass(x, z, w, d, top, near) {
      const o = { skin: SKIN.GLASS, color: pick(GLASS), seed: R(), roof: '#8c66cf' }, k = R();
      if (k < 0.34) { kit.wedge(x, z, w, d, G, top - w * 0.45, top, o); if (near) beacon(x, top, z - d / 2 + 0.4); return; }
      if (k < 0.68) { const m = G + (top - G) * 0.62; kit.box(x, z, w, d, G, m, { ...o, top: TOP.GARDEN }); kit.box(x - w * 0.12, z - d * 0.1, w * 0.74, d * 0.78, m + 2.2, top, { ...o, top: pick([TOP.HELIPAD, TOP.SOLAR]) }); kit.box(x - w * 0.12, z - d * 0.1, w * 0.6, d * 0.6, m, m + 2.2, { color: '#4b2a80' }); } else { kit.box(x, z, w, d, G, top, { ...o, top: pick([TOP.HELIPAD, TOP.POOL, TOP.SOLAR]) }); for (const a of [-1, 1]) kit.box(x + a * (w / 2 + 0.2), z, 0.5, d * 0.5, G, top + 2.4, { color: '#f4d8ea' }); }
      if (near) { cooler(x + w * 0.28, z - d * 0.3, top); if (R() < 0.5) mast(x - w * 0.36, z - d * 0.34, top, 6); }
    },
    /** Long ribbons, one floor left open */
    slab(x, z, w, d, top, near) {
      const o = { skin: SKIN.RIBBON, color: pick(STONE), seed: R() }, m = G + (top - G) * span(0.5, 0.75);
      kit.box(x, z, w, d, G, m, { ...o, top: TOP.GARDEN }); kit.box(x, z, w * 0.8, d * 0.7, m, m + 2.8, { color: '#5b2f9a' }); kit.box(x, z, w, d, m + 2.8, top, { ...o, top: pick([TOP.POOL, TOP.SOLAR, TOP.SKYLIGHT, TOP.COURT]) });
      if (near) furnish(x, z, w, d, top, 2);
    },
    round(x, z, w, d, top, near) {
      const r = Math.min(w, d) / 2, c = pick(TOWER), seed = R(), n = near ? 26 : 16;
      kit.box(x, z, w, d, G, G + 9, { skin: SKIN.PUNCHED, color: c, seed }); kit.prism(x, z, r, r, G + 9, top, n, { skin: SKIN.RIBBON, color: c, seed }); kit.prism(x, z, r + 0.5, r + 0.5, top - 1, top + 0.3, n, { color: '#ffd9c4', roof: '#a57ade' });
      if (R() < 0.55) { kit.prism(x, z, r * 0.62, r * 0.62, top, top + 2.6, n, { skin: SKIN.GLOW, color: '#ffc95a', seed: 0.3 }); kit.prism(x, z, r * 0.8, r * 0.1, top + 2.6, top + 5.4, n, { color: '#ff6f9e' }); mast(x, z, top + 5.2, 5); } else if (near) { cooler(x, z, top + 0.3); }
    },
    /** Tapering needle */
    taper(x, z, w, d, top) {
      const r = Math.min(w, d) / 2 * 1.3, m = G + (top - G) * 0.94, o = { skin: SKIN.GLASS, color: pick(GLASS), seed: R(), turn: Math.PI / 4 };
      kit.box(x, z, w, d, G, G + 7, { skin: SKIN.PUNCHED, color: pick(TOWER), seed: R() }); kit.prism(x, z, r, r * 0.52, G + 7, m, 4, o); kit.prism(x, z, r * 0.54, r * 0.1, m, top + 5, 4, { turn: Math.PI / 4, color: '#ffb072' }); mast(x, z, top + 5, 7);
    },
    twin(x, z, w, d, top, near) {
      const o = { skin: pick([SKIN.PIERS, SKIN.PUNCHED]), color: pick(TOWER), seed: R(), top: TOP.HELIPAD }, a = w * 0.38, y = G + (top - G) * 0.7;
      kit.box(x, z, w, d, G, G + 10, { ...o, top: TOP.GARDEN }); kit.box(x - w * 0.29, z, a, d * 0.8, G + 10, top, o); kit.box(x + w * 0.29, z, a, d * 0.8, G + 10, top - span(3, 9), { ...o, top: TOP.SOLAR }); kit.box(x, z, w * 0.3, d * 0.3, y, y + 3.4, { skin: SKIN.GLASS, color: GLASS[1], seed: 0.4 });
      if (near) mast(x - w * 0.29, z - d * 0.2, top, 6);
    },
  };
  /** A sign on the wall facing the viewer. */
  const neon = (x, z, w, y, h, color, seed = 0.3) => { kit.box(x, z, w + 0.5, 0.5, y - 0.25, y + h + 0.25, { color: '#1b0c33' }); kit.box(x, z + 0.3, w, 0.2, y, y + h, { skin: SKIN.GLOW, color, seed }); };

  // ----------------------------------------------------- the tower we stand on ---
  const units = []; kit = own;
  kit.box(0, 0, 17.4, 13.4, G, BREAK, { skin: SKIN.PUNCHED, seed: 0.523, color: '#a86bea', roof: '#7d55b4' });
  for (let y = -11.6; y > G + 8; y -= 13.2) kit.box(0, 0, 18, 14, y, y + 0.55, { color: '#e2b8f0' });
  kit.box(0, 0, 18.6, 14.6, G, G + 6.4, { skin: SKIN.PUNCHED, seed: 0.9, color: '#e2b8f0', roof: '#7440b8' });
  for (let i = 0; i < 26; i++) { const f = i % 3, a = Math.floor(span(-3, 3)) * 2.5 + 1.2, y = -4.6 - Math.floor(R() * 13) * 3.3; const u = f === 0 ? { x: a, z: 7.0, w: 1.1, d: 0.8, y } : { x: (f === 1 ? -1 : 1) * 9.0, z: a * 0.7, w: 0.8, d: 1.1, y }; if (y > BREAK) units.push(u); else kit.box(u.x, u.z, u.w, u.d, y, y + 0.8, { color: '#e8dcf6' }); }
  for (const x of [-8.2, 8.2]) kit.box(x, 6.85, 0.3, 0.3, G, BREAK, { color: '#6a35ac' });
  kit.box(-6.6, 7.35, 0.5, 1.5, -27.6, -12.4, { color: '#1b0c33' }); // vertical sign, seen on the way down
  [['#ff3d9a', 0.75], ['#ffe23d', 0.3], ['#33d6ff', 0.8], ['#ff8a3d', 0.35]].forEach(([c, sd], i) => kit.box(-6.6, 7.4, 0.7, 1.1, -15.6 - i * 3.6, -13 - i * 3.6, { skin: SKIN.GLOW, color: c, seed: sd }));

  // -------------------------------------------------------------- next door ---
  kit = city;
  kit.box(-18, -23.5, 18, 15, G, -13, { skin: SKIN.PUNCHED, seed: 0.37, color: '#e27f9c', top: TOP.COURT }); kit.box(-18, -23.5, 18.7, 15.7, -14, -13.3, { color: '#f0c0cf' });
  hut(-24.4, -28.6, -13); cooler(-12, -28.8, -13); chimney(-10.4, -17.4, -13);
  T.slab(-32, -29.5, 9.4, 27, -24, true); T.brick(-16, -37.6, 17, 11, -19, true);
  kit.box(20, -23.4, 17, 14.6, G, -15.5, { skin: SKIN.PIERS, seed: 0.71, color: '#cfa4ea', top: TOP.POOL }); kit.box(20, -23.4, 17.6, 15.2, -16.5, -15.8, { color: '#ffd9c4' });
  cooler(26.2, -18.2, -15.5); hut(26, -28.4, -15.5); chimney(12.8, -29.4, -15.5); cooler(22.6, -29.2, -15.5);
  T.glass(35, -22.5, 11, 13, -28, true); T.deco(20, -37.6, 15, 11, -13, true); T.brick(34.5, -37.6, 12, 11, -23, true);
  // beside the arena: far below, on purpose
  kit = sides; T.brick(-29, 0.2, 14, 15, -34, true); kit = city; T.slab(-44, 0.2, 13, 15, -26, true); kit = sides; T.glass(29, 0.2, 14, 15, -31, true); kit = city; T.brick(44, 0.2, 13, 15, -22, true);
  for (const x of [-44, -29, -8, 8, 29, 44]) T.brick(x, 33, 14, 26, span(-52, -36), true);

  // --------------------------------------------------------- everything else ---
  const height = (x, z) => {
    const D = Math.hypot(x, z), az = Math.atan2(x, -z), k = R(); let t;
    if (D < 75) t = span(-40, -13); else if (D < 140) t = k < 0.2 ? span(-12, 0) : span(-46, -13); else if (D < 230) t = k < 0.26 ? span(-6, 14) : span(-48, -10); else t = k < 0.36 ? span(4, 34) : span(-44, 0);
    if (Math.abs(az - 0.16) < 0.15 && D > 90) t = Math.min(t, span(-34, -8)); // keep the sun in view
    return t;
  };
  const raise = (x, z, w, d) => {
    const D = Math.hypot(x, z), near = D < 125, top = height(x, z), H = top - G, k = R();
    const tall = H > 62, f = tall ? (k < 0.26 ? T.deco : k < 0.5 ? T.glass : k < 0.66 ? T.round : k < 0.84 ? T.taper : T.twin) : (k < 0.34 ? T.brick : k < 0.52 ? T.slab : k < 0.7 ? T.glass : k < 0.82 ? T.deco : k < 0.92 ? T.round : T.twin);
    f(x, z, w, d, top, near);
    if (near && R() < 0.2 && H > 24) neon(x, z + d / 2 + 0.3, Math.min(4, w * 0.4), top - 9, 5, pick(['#ff3d9a', '#33d6ff', '#ffe23d', '#ff8a3d']), R());
  };
  /** A tower that is not finished yet. The crane on top belongs to CityLife. */
  const site = (x, z) => {
    const w = 20, d = 18; kit.box(x, z, w, d, G, -42, { skin: SKIN.GLASS, color: GLASS[0], seed: 0.61 });
    for (let k = 0; k < 6; k++) { const y = -42 + k * 3.8; for (const a of [-1, 0, 1]) for (const b of [-1, 1]) kit.box(x + a * (w / 2 - 1), z + b * (d / 2 - 1), 0.7, 0.7, y, y + 3.4, { color: '#ff9a5e' }); kit.box(x, z, w, d, y + 3.4, y + 3.8, { color: '#a98fd6', roof: '#7f66b4' }); if (k < 3) kit.box(x, z, w * 0.5, d * 0.5, y, y + 3.4, { skin: SKIN.GLOW, color: '#ffb84a', seed: 0.2 }); }
    spots.crane = [x + 4, -19.2, z];
  };
  for (let j = 0; j < 11; j++) for (const side of [-1, 1]) for (let i = 0; i < 14; i++) {
    const x0 = side > 0 ? PLAN.bx1 + i * 40 : PLAN.bx0 - PLAN.block - i * 40, z1 = PLAN.z - j * 38, cx = x0 + 15, cz = z1 - 14;
    if (j === 0 && i === 0) continue;                         // next door, done above
    if (Math.abs(cx) > 85 + Math.abs(cz) * 1.05) continue;    // never on screen
    if (j === 2 && i === 1 && side < 0) continue;             // a park
    if (j === 1 && i === 1 && side > 0) { site(cx, cz); continue; }
    if (j === 5 && i === 3 && side < 0) { spots.wheel = [cx, cz]; continue; }
    const D = Math.hypot(cx, cz), k = R();
    if (D > 260 || k < 0.16) raise(cx, cz, span(22, 28), span(20, 26));
    else if (k < 0.55) { const a = span(11, 17); raise(x0 + a / 2, cz, a - 1, span(20, 27)); raise(x0 + a + (30 - a) / 2, cz, 29 - a, span(20, 27)); } else { for (const a of [-7.4, 7.4]) for (const b of [-6.9, 6.9]) if (R() > 0.08) raise(cx + a, cz + b, span(11, 14), span(10, 13)); }
  }
  // Elevated railway behind the second row
  const rail = { y: -21, z: -86.5, x: 250 }; spots.rail = rail;
  kit.box(0, rail.z, rail.x * 2, 3.4, rail.y - 1.1, rail.y - 0.2, { color: '#6a35ac' }); for (const k of [-1.75, 1.75]) kit.box(0, rail.z + k, rail.x * 2, 0.16, rail.y - 0.2, rail.y + 0.5, { color: '#e2b8f0' });
  for (let x = -238; x <= 238; x += 28) { kit.box(x, rail.z, 1.5, 1.5, G, rail.y - 1.1, { color: '#8a55c8' }); kit.box(x, rail.z, 2.6, 4.4, rail.y - 2.2, rail.y - 1.1, { color: '#6a35ac' }); }

  // Skyline far away: only shapes
  for (let i = 0; i < 74; i++) {
    const a = -1.15 + (i / 73) * 2.3 + (R() - 0.5) * 0.03, r = span(440, 600), x = Math.sin(a) * r, z = -Math.cos(a) * r, sunny = Math.abs(a - 0.16) < 0.13;
    const top = sunny ? span(-30, 2) : span(0, 48) + (R() < 0.18 ? 42 : 0), w = span(18, 40);
    if (R() < 0.6) kit.box(x, z, w, 20, G, top, { skin: SKIN.PUNCHED, color: pick(TOWER), seed: R() }); else { kit.box(x, z, w, 20, G, top * 0.7 - 8, { skin: SKIN.PUNCHED, color: pick(TOWER), seed: R() }); kit.box(x, z, w * 0.6, 14, top * 0.7 - 8, top, { skin: SKIN.PUNCHED, color: pick(TOWER), seed: R() }); }
    if (!sunny && R() < 0.4) kit.box(x, z, 1.6, 1.6, top, top + span(10, 26), { color: '#5b2f9a' });
  }

  const mesh = city.build(material); mesh.frustumCulled = false;
  return { mesh, own: own.build(material), sides: sides.build(material), spots, units };
}
