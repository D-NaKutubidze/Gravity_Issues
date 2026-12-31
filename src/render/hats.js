import * as THREE from 'three';
import { at, ball, box, cyl, hull, merge, paint } from './geometry.js';
import { PALETTE as P } from './palette.js';

/** Hats stand on y = 0 and fit a head that is 0.3 wide there. */
const MAKE = {
  cone() {
    const band = (y0, y1, c) => { const r = (y) => 0.05 + (1 - y / 0.72) * 0.25; return paint(at(cyl(r(y1), r(y0), y1 - y0, 24), 0, (y0 + y1) / 2 + 0.03, 0), c); };
    return [paint(at(box(0.78, 0.07, 0.78, 0.03), 0, 0.03, 0), P.orange), band(0.02, 0.24, P.orange), band(0.24, 0.42, P.ivory), band(0.42, 0.7, P.orange), paint(at(ball(0.055), 0, 0.72, 0), P.orange)];
  },
  bellhop() {
    const parts = [paint(at(cyl(0.29, 0.33, 0.3, 28), 0, 0.15, 0), '#e3204c'), paint(at(cyl(0.3, 0.3, 0.05, 28), 0, 0.31, 0), '#ff5f7e'), paint(at(new THREE.TorusGeometry(0.325, 0.028, 8, 32).rotateX(Math.PI / 2), 0, 0.06, 0), '#ffcf2e'), paint(at(new THREE.TorusGeometry(0.295, 0.022, 8, 32).rotateX(Math.PI / 2), 0, 0.3, 0), '#ffcf2e'), paint(at(ball(0.055), 0, 0.36, 0), '#ffcf2e')];
    for (const s of [-1, 1]) parts.push(paint(at(ball(0.035), s * 0.1, 0.17, 0.31), '#ffcf2e')); return parts;
  },
  popcorn() {
    const parts = [], n = 14, h = 0.46; for (let i = 0; i < n; i++) parts.push(paint(at(new THREE.CylinderGeometry(0.4, 0.3, h, 2, 1, false, (i / n) * 6.2832, 6.2832 / n), 0, h / 2, 0), i % 2 ? P.ivory : '#ff2a45'));
    parts.push(paint(at(new THREE.TorusGeometry(0.4, 0.03, 8, 30).rotateX(Math.PI / 2), 0, h, 0), P.ivory)); let s = 11; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 22; i++) { const a = R() * 6.283, q = Math.sqrt(R()) * 0.32; parts.push(paint(at(ball(0.085 + R() * 0.035, 1, 0.85, 1, 9), Math.cos(a) * q, h + 0.13 - q * 0.3 + R() * 0.06, Math.sin(a) * q), R() < 0.4 ? '#ffe27a' : '#fff6da')); }
    return parts;
  },
};

const cache = new Map();
/** Geometry and ink hull of a hat for a head with this profile, in the space of the torso. */
export function hatGeometry(id, who, prof) {
  const key = `${id}/${who}`; if (cache.has(key)) return cache.get(key);
  let y = prof.y1; while (y > 0.2 && prof.sample(y)[0] < 0.27) y -= 0.01; // where the head gets as wide as the hat
  const g = merge(MAKE[id]()).rotateX(-0.1).rotateZ(-0.09).translate(0, y - 0.03, -0.02), out = { geo: g, ink: hull(g) }; cache.set(key, out); return out;
}
