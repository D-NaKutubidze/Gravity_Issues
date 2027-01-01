import * as THREE from 'three';
import { at, ball, hull, merge, paint } from './geometry.js';
import { PALETTE as P } from './palette.js';

/** Earned in career mode: the shape everybody has, other paint. */
const GLOVES = {
  hazard: { cuff: P.black, skin: ['#ffd800', P.black] },
  velvet: { cuff: '#ffcf52', skin: ['#d3163f'], knob: '#ffcf52' },
  gold: { cuff: P.ivory, skin: ['#ffb300'], star: '#e3204c' },
  suit: { cuff: P.ivory, skin: ['#2b3a94', '#3f55c8'], knob: '#ffcf52' },
  steel: { cuff: '#dfe4ff', skin: ['#ff7a1f', '#ff7a1f', '#eef1ff'] },
  toxic: { cuff: '#3a2a66', skin: ['#39e86f'], knob: '#ff4f9e' },
  champ: { cuff: '#ffc21f', skin: [P.purple], star: P.yellow, knob: P.ivory },
};
const TILT = new THREE.Vector3(0.18, 0.72, 0.68).normalize(), TURN = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), TILT);
/** A ball in slices, every other one in the other colour. The cuts are the same planes for every ball, so stripes run on from one to the next. */
function sliced(r, sx, sy, sz, x, y, z, skin, turn = 0) {
  const whole = () => ball(r, sx, sy, sz, 26); if (skin.length < 2) return [paint(at(turn ? whole().rotateY(turn) : whole(), x, y, z), skin[0])];
  const mid = TILT.x * x + TILT.y * y + TILT.z * z, W = 0.082, out = []; let k = Math.floor((mid - r) / W);
  for (; k * W < mid + r; k++) {
    const a = Math.acos(Math.max(-1, Math.min(1, ((k + 1) * W - mid) / r))), b = Math.acos(Math.max(-1, Math.min(1, (k * W - mid) / r))); if (b - a < 0.02) continue;
    const g = new THREE.SphereGeometry(r, 30, Math.max(2, Math.round((b - a) * 8)), 0, Math.PI * 2, a, b - a).applyQuaternion(TURN); g.scale(sx, sy, sz); out.push(paint(at(turn ? g.rotateY(turn) : g, x, y, z), skin[((k % skin.length) + skin.length) % skin.length]));
  }
  return out;
}
function make(id, side, k) {
  const S = GLOVES[id], roll = new THREE.TorusGeometry(0.122, 0.034, 10, 22), parts = [paint(at(new THREE.CylinderGeometry(0.128, 0.118, 0.13, 20, 1).rotateX(Math.PI / 2), 0, 0, 0.03), S.cuff), paint(at(roll.clone(), 0, 0, -0.03), S.cuff), paint(at(roll, 0, 0, 0.085), S.cuff),
    ...sliced(0.222, 1.02, 0.94, 1.08, 0, 0.01, 0.285, S.skin), ...sliced(0.17, 1.12, 0.8, 0.85, 0, -0.055, 0.375, S.skin), ...sliced(0.1, 0.9, 0.9, 1.45, -side * 0.175, 0.075, 0.27, S.skin, side * 0.35)];
  if (S.knob) for (const a of [-0.55, 0, 0.55]) parts.push(paint(at(ball(0.032), Math.sin(a) * 0.15, Math.cos(a) * 0.15, 0.03), S.knob));
  if (S.star) { // on the back of the hand, facing whoever is about to meet it
    const shape = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.2832 - Math.PI / 2, q = i % 2 ? 0.055 : 0.12; shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); }
    parts.push(paint(at(new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false }).rotateX(-Math.PI / 2), 0, 0.185, 0.27), S.star));
  }
  return merge(parts).scale(k, k, k);
}

const cache = new Map();
/** @param side -1 left, 1 right  @param k size, from the looks of the toy */
export function prizeGlove(id, side, k) {
  const key = `${id}/${side}/${k}`; if (!cache.has(key)) { const geo = make(id, side, k); cache.set(key, { geo, ink: hull(geo) }); }
  return cache.get(key);
}
