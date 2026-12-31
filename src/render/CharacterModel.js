import * as THREE from 'three';
import { ROSTER } from '../config.js';
import { at, ball, box, hull, merge, paint, Profile } from './geometry.js';
import { Contour } from './Contour.js';
import { comicMaterial, INK, INK_THIN, outlineMaterial } from './materials.js';
import { Jelly } from './Jelly.js';
import { hatGeometry } from './hats.js';
import { CELL, createMouthAtlas, createSpiral } from './faceAtlas.js';
import { LOOK } from './look.js';
import { PALETTE as P } from './palette.js';

/**
 * Silhouettes and trim. Purely cosmetic: everybody has the same body as far as the
 * rules are concerned. Each has to be recognisable as a black shape from across the
 * roof: a pear, a wardrobe, a ball and a bullet. [radius, height] from bottom to top.
 */
export const LOOKS = {
  bonk: { // a pear: all belly, soft
    profile: [[0, -0.5], [0.26, -0.49], [0.445, -0.41], [0.555, -0.25], [0.585, -0.07], [0.545, 0.12], [0.45, 0.32], [0.355, 0.51], [0.265, 0.67], [0.14, 0.785], [0, 0.82]],
    waist: -0.13, stripes: [P.black, P.ivory], band: P.ivory, shoe: P.purple, shoeScale: 1.14, brow: [0.15, 0.036], eye: 0.132, pupil: 0.037, browY: 1.38, eyePhi: 0.33, eyeY: 0.4,
    glove: 1, arm: [0.115, 0.09], shoulder: [1.36, 0.17], hip: 0.23,
  },
  bruiser: { // a wardrobe: shoulders first, then gloves, hardly any legs to speak of
    profile: [[0, -0.5], [0.18, -0.485], [0.285, -0.4], [0.345, -0.24], [0.42, -0.06], [0.545, 0.12], [0.655, 0.27], [0.665, 0.39], [0.55, 0.51], [0.37, 0.61], [0.19, 0.68], [0, 0.7]],
    waist: -0.15, stripes: [P.black, P.ivory], band: P.ivory, shoe: '#FFE600', shoeScale: 1.05, brow: [0.23, 0.08], eye: 0.108, pupil: 0.04, browY: 1.3, eyePhi: 0.215, eyeY: 0.38,
    glove: 1.32, arm: [0.17, 0.125], shoulder: [1.42, 0.3], hip: 0.18,
  },
  bubble: { // a ball: round from every side
    profile: [[0, -0.5], [0.26, -0.465], [0.44, -0.355], [0.565, -0.18], [0.62, 0.03], [0.61, 0.25], [0.525, 0.45], [0.375, 0.605], [0.19, 0.695], [0, 0.72]],
    waist: -0.2, stripes: [P.deepPurple, P.deepPurple, P.white], band: P.white, shoe: '#FFFFFF', shoeScale: 1.0, brow: [0.11, 0.032], eye: 0.134, pupil: 0.052, browY: 1.2, eyePhi: 0.27, eyeY: 0.31,
    glove: 0.96, arm: [0.115, 0.09], shoulder: [1.4, 0.1], hip: 0.22,
  },
  zip: { // a bullet: long, lean, built for running away
    profile: [[0, -0.5], [0.15, -0.485], [0.255, -0.4], [0.32, -0.22], [0.35, 0], [0.365, 0.26], [0.36, 0.54], [0.315, 0.8], [0.23, 0.96], [0.11, 1.04], [0, 1.06]],
    waist: -0.12, stripes: [P.black, P.black, P.yellow], band: P.yellow, shoe: P.deepPurple, shoeScale: 0.92, brow: [0.13, 0.036], eye: 0.12, pupil: 0.044, browY: 1.2, eyePhi: 0.36, eyeY: 0.47,
    glove: 0.9, arm: [0.1, 0.078], shoulder: [1.4, 0.24], hip: 0.16,
  },
};

let shared = null;
function sharedAssets() {
  if (shared) return shared;
  const eye = new THREE.SphereGeometry(1, 24, 18);
  const lid = new THREE.SphereGeometry(1.09, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
  shared = {
    eye, lid,
    pupil: new THREE.SphereGeometry(1, 14, 10),
    mouthAtlas: createMouthAtlas(),
    spiral: new THREE.MeshBasicMaterial({ map: createSpiral(), transparent: true, depthWrite: false }),
    plane: new THREE.PlaneGeometry(1, 1),
    white: comicMaterial({ color: '#ffffff', halftone: 0, gloss: 0.7, rim: 0 }),
    black: comicMaterial({ color: P.black, halftone: 0, gloss: 0.35, rim: 0 }),
  };
  return shared;
}

function gloveGeometry(color, side, k) {
  const cuff = new THREE.CylinderGeometry(0.128, 0.118, 0.13, 20, 1).rotateX(Math.PI / 2);
  const roll = new THREE.TorusGeometry(0.122, 0.034, 10, 22);
  const cuffCol = color === '#FFFFFF' ? '#C9A6FF' : P.ivory;
  return merge([
    paint(at(cuff, 0, 0, 0.03), cuffCol), paint(at(roll.clone(), 0, 0, -0.03), cuffCol), paint(at(roll, 0, 0, 0.085), cuffCol),
    paint(at(ball(0.222, 1.02, 0.94, 1.08, 26), 0, 0.01, 0.285), color),
    paint(at(ball(0.17, 1.12, 0.8, 0.85, 20), 0, -0.055, 0.375), color), // curled fingers
    paint(at(ball(0.1, 0.9, 0.9, 1.45, 16).rotateY(side * 0.35), -side * 0.175, 0.075, 0.27), color), // thumb
  ]).scale(k, k, k);
}

function shoeGeometry(color, k) {
  // Foot outline for the chunky ivory sole
  const s = new THREE.Shape();
  s.moveTo(0, -0.21); s.bezierCurveTo(0.13, -0.21, 0.135, -0.08, 0.115, 0.02); s.bezierCurveTo(0.12, 0.1, 0.175, 0.15, 0.165, 0.25);
  s.bezierCurveTo(0.15, 0.37, 0.06, 0.38, 0, 0.38); s.bezierCurveTo(-0.06, 0.38, -0.15, 0.37, -0.165, 0.25);
  s.bezierCurveTo(-0.175, 0.15, -0.12, 0.1, -0.115, 0.02); s.bezierCurveTo(-0.135, -0.08, -0.13, -0.21, 0, -0.21);
  const sole = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.022, bevelSegments: 3, curveSegments: 10 });
  sole.rotateX(Math.PI / 2).translate(0, -0.115, 0); // spans y -0.172 .. -0.093
  // Upper: a sphere pulled into a sneaker
  const up = new THREE.SphereGeometry(1, 26, 18);
  const p = up.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = (z + 1) / 2;
    const w = 0.128 + 0.05 * Math.sin(Math.min(1, t * 1.05) * Math.PI * 0.75);
    const h = 0.19 - 0.075 * t * t;
    p.setXYZ(i, x * w, Math.max(-0.12, y * h - 0.02 - 0.012 * t), 0.085 + z * 0.285);
  }
  up.computeVertexNormals();
  const parts = [
    paint(sole, P.ivory), paint(up, color),
    paint(at(ball(0.135, 1.12, 0.62, 0.7, 18), 0, -0.075, 0.27), P.ivory),                                // toe cap
    paint(at(new THREE.TorusGeometry(0.105, 0.038, 10, 20).rotateX(Math.PI / 2 - 0.12), 0, 0.085, -0.03), P.ivory), // collar
  ];
  for (let i = 0; i < 3; i++) parts.push(paint(at(box(0.15 - i * 0.012, 0.022, 0.032, 0.01).rotateX(0.5), 0, 0.115 - i * 0.032, 0.105 + i * 0.05), P.ivory)); // laces
  // Grooves on the underside: the sole is a star of this game, you see it a lot.
  for (let i = 0; i < 7; i++) {
    const z = -0.15 + i * 0.076, w = z < 0.04 ? 0.18 : 0.25;
    parts.push(paint(at(box(w * (i === 0 || i === 6 ? 0.78 : 1), 0.014, 0.03, 0.006, 1), 0, -0.176, z), '#B79FA8'));
  }
  return merge(parts).scale(k, k, k);
}

function trim(id, prof, L, skin) {
  const parts = [];
  const put = (g, phi, y, off, roll = 0, color = P.ivory) => {
    const p = prof.point(phi, y, off), n = prof.normal(phi, y);
    const m = new THREE.Matrix4().lookAt(n, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
    g.rotateZ(roll).applyMatrix4(m).translate(p.x, p.y, p.z);
    parts.push(paint(g, color));
  };
  const ringAt = (y, off, tube, color, tilt = 0) => {
    const [r] = prof.sample(y);
    parts.push(paint(at(new THREE.TorusGeometry(r + off, tube, 10, 44).rotateX(Math.PI / 2 + tilt), 0, y, 0), color));
  };
  if (id === 'bonk') {
    put(box(0.2, 0.068, 0.035, 0.03), 0.8, 0.1, 0.012, 0.65);
    put(box(0.2, 0.068, 0.04, 0.03), 0.8, 0.1, 0.014, 0.65 + Math.PI / 2);
  }
  if (id === 'bruiser') { // cauliflower ears + a scar plaster on the crown
    for (const s of [-1, 1]) { put(ball(0.08, 0.8, 1.1, 0.8, 14), s * 1.35, 0.55, 0.02, 0, skin); put(ball(0.2, 1, 0.92, 0.75, 20), s * 1.5, 0.33, -0.07, 0, skin); }
    put(box(0.17, 0.06, 0.035, 0.025), -0.75, 0.57, 0.01, -0.5);
  }
  if (id === 'bubble') {
    ringAt(0.53, -0.008, 0.045, P.white);
    ringAt(0.533, 0.002, 0.03, P.yellow);
    for (const s of [-1, 1]) put(ball(0.085, 1.15, 0.8, 0.45, 16), s * 0.66, 0.17, -0.004, 0, '#FF86BC');
    // Knot of the sweatband
    const q = prof.point(Math.PI - 0.5, 0.52, 0.05);
    parts.push(paint(at(ball(0.06, 1, 1, 1, 12), q.x, q.y, q.z), P.white));
    parts.push(paint(at(box(0.07, 0.2, 0.03, 0.014).rotateZ(-0.35).rotateX(-0.35), q.x + 0.03, q.y - 0.1, q.z - 0.045), P.white));
    parts.push(paint(at(box(0.06, 0.17, 0.03, 0.014).rotateZ(0.45).rotateX(-0.4), q.x - 0.04, q.y - 0.08, q.z - 0.05), P.white));
  }
  if (id === 'zip') { // goggles pushed up on the forehead
    ringAt(0.77, 0.0, 0.036, P.black, -0.1);
    for (const s of [-1, 1]) {
      put(new THREE.TorusGeometry(0.108, 0.034, 10, 24), s * 0.4, 0.78, 0.045, 0, P.yellow);
      put(ball(0.1, 1, 1, 0.42, 18), s * 0.4, 0.78, 0.03, 0, P.orange);
    }
    put(box(0.09, 0.045, 0.05, 0.02), 0, 0.78, 0.045, 0, P.yellow);
    // little cowlick for the silhouette
    parts.push(paint(at(ball(0.085, 0.62, 0.62, 1.7, 14).rotateX(0.75), 0, 1.1, -0.1), skin));
  }
  return parts;
}

/** Earned in career mode: the same gloves, other paint. */
const GLOVES = {
  hazard: { cuff: P.black, skin: ['#ffd800', P.black] },
  velvet: { cuff: '#ffcf52', skin: ['#d3163f'], knob: '#ffcf52' },
  gold: { cuff: P.ivory, skin: ['#ffb300'], star: '#e3204c' },
};
const TILT = new THREE.Vector3(0.18, 0.72, 0.68).normalize(), TURN = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), TILT);
/** A ball in slices, every other one in the other colour. The cuts are the same planes for every ball, so stripes run on from one to the next. */
function sliced(r, sx, sy, sz, x, y, z, skin, turn = 0) {
  const whole = () => ball(r, sx, sy, sz, 26); if (skin.length < 2) return [paint(at(turn ? whole().rotateY(turn) : whole(), x, y, z), skin[0])];
  const mid = TILT.x * x + TILT.y * y + TILT.z * z, W = 0.082, out = []; let k = Math.floor((mid - r) / W);
  for (; k * W < mid + r; k++) {
    const a = Math.acos(Math.max(-1, Math.min(1, ((k + 1) * W - mid) / r))), b = Math.acos(Math.max(-1, Math.min(1, (k * W - mid) / r))); if (b - a < 0.02) continue;
    const g = new THREE.SphereGeometry(r, 30, Math.max(2, Math.round((b - a) * 8)), 0, Math.PI * 2, a, b - a).applyQuaternion(TURN); g.scale(sx, sy, sz); out.push(paint(at(turn ? g.rotateY(turn) : g, x, y, z), skin[((k % 2) + 2) % 2]));
  }
  return out;
}
function earnedGlove(id, side, k) {
  const S = GLOVES[id], roll = new THREE.TorusGeometry(0.122, 0.034, 10, 22), parts = [paint(at(new THREE.CylinderGeometry(0.128, 0.118, 0.13, 20, 1).rotateX(Math.PI / 2), 0, 0, 0.03), S.cuff), paint(at(roll.clone(), 0, 0, -0.03), S.cuff), paint(at(roll, 0, 0, 0.085), S.cuff),
    ...sliced(0.222, 1.02, 0.94, 1.08, 0, 0.01, 0.285, S.skin), ...sliced(0.17, 1.12, 0.8, 0.85, 0, -0.055, 0.375, S.skin), ...sliced(0.1, 0.9, 0.9, 1.45, -side * 0.175, 0.075, 0.27, S.skin, side * 0.35)];
  if (S.knob) for (const a of [-0.55, 0, 0.55]) parts.push(paint(at(ball(0.032), Math.sin(a) * 0.15, Math.cos(a) * 0.15, 0.03), S.knob));
  if (S.star) { // on the back of the hand, facing whoever is about to meet it
    const shape = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.2832 - Math.PI / 2, q = i % 2 ? 0.055 : 0.12; shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); }
    parts.push(paint(at(new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false }).rotateX(-Math.PI / 2), 0, 0.185, 0.27), S.star));
  }
  return merge(parts).scale(k, k, k);
}

/** Everything that is identical for all instances of one roster entry. */
const cache = new Map();
function bodyAssets(id) {
  if (cache.has(id)) return cache.get(id);
  const L = LOOKS[id], R = ROSTER.find((r) => r.id === id);
  const prof = new Profile(L.profile);
  const stripe = (s) => L.stripes[Math.floor(s / 4) % L.stripes.length];
  const [wr] = prof.sample(L.waist), my = L.eyeY - 0.31, wide = CELL.w / 200 / Math.max(0.4, prof.sample(my)[0]);
  const body = merge([
    prof.mesh({ rings: 30, cosine: true, colorAt: () => R.color }),
    prof.mesh({ y0: prof.y0, y1: L.waist, offset: 0.02, rings: 10, cosine: true, colorAt: stripe }),
    paint(at(new THREE.TorusGeometry(wr + 0.018, 0.052, 10, 48).rotateX(Math.PI / 2).scale(1, 1.15, 1), 0, L.waist, 0), L.band),
    ...trim(id, prof, L, R.color),
  ]);
  const a = {
    L, R, prof, body, bodyHull: hull(body),
    gloves: [-1, 1].map((s) => gloveGeometry(R.glove, s, L.glove)),
    shoe: shoeGeometry(L.shoe, L.shoeScale),
    brow: box(L.brow[0], L.brow[1], 0.05, 0.022),
    mouth: prof.mesh({ // as wide on a slim face as on a round one
      phi0: -wide, phi1: wide, y0: my - CELL.h / 200, y1: my + CELL.h / 200, offset: 0.012, rings: 12, segs: 16, uv: true,
    }),
  };
  a.gloveHulls = a.gloves.map(hull);
  a.shoeHull = hull(a.shoe);
  cache.set(id, a);
  return a;
}

/** A tapered tube along a quadratic bezier whose vertices are rewritten each frame. */
export class Limb {
  constructor(material, color, r0, r1, cuffs) {
    this.rings = 8; this.segs = 12; this.r0 = r0; this.r1 = r1;
    const n = (this.rings + 1) * (this.segs + 1);
    const g = this.geo = new THREE.BufferGeometry();
    this.p = new Float32Array(n * 3); this.n = new Float32Array(n * 3);
    const c = new Float32Array(n * 3), idx = [], k = new THREE.Color();
    for (let i = 0; i <= this.rings; i++) for (let s = 0; s <= this.segs; s++) {
      k.set(cuffs && i <= 4 ? cuffs[Math.floor(s / 2) % cuffs.length] : color);
      c.set([k.r, k.g, k.b], (i * (this.segs + 1) + s) * 3);
      if (i < this.rings && s < this.segs) {
        const a = i * (this.segs + 1) + s, b = a + this.segs + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    g.setIndex(idx);
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.n, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    this.mesh = new THREE.Mesh(g, material);
    this.ink = new THREE.Mesh(g, INK);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = this.ink.frustumCulled = false;
    this.mesh.add(this.ink);
    this.end = new THREE.Vector3();
  }

  /** a: root, b: control, c: tip. Returns the tip direction in `this.end`. */
  set(a, b, c) {
    const { rings, segs, p, n } = this;
    let px = 0, py = 0, pz = 1;
    for (let i = 0, o = 0; i <= rings; i++) {
      const t = i / rings, u = 1 - t;
      const x = u * u * a.x + 2 * u * t * b.x + t * t * c.x;
      const y = u * u * a.y + 2 * u * t * b.y + t * t * c.y;
      const z = u * u * a.z + 2 * u * t * b.z + t * t * c.z;
      let tx = u * (b.x - a.x) + t * (c.x - b.x), ty = u * (b.y - a.y) + t * (c.y - b.y), tz = u * (b.z - a.z) + t * (c.z - b.z);
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      // Parallel-transported side vector
      let d = px * tx + py * ty + pz * tz;
      if (Math.abs(d) > 0.98 && i === 0) { px = 1; py = 0; pz = 0; d = tx; }
      px -= d * tx; py -= d * ty; pz -= d * tz;
      const pl = Math.hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl;
      const qx = ty * pz - tz * py, qy = tz * px - tx * pz, qz = tx * py - ty * px;
      const r = this.r0 + (this.r1 - this.r0) * Math.min(1, t * 1.6);
      for (let s = 0; s <= segs; s++, o += 3) {
        const an = (s / segs) * Math.PI * 2, cs = Math.cos(an), sn = Math.sin(an);
        const nx = px * cs + qx * sn, ny = py * cs + qy * sn, nz = pz * cs + qz * sn;
        n[o] = nx; n[o + 1] = ny; n[o + 2] = nz;
        p[o] = x + nx * r; p[o + 1] = y + ny * r; p[o + 2] = z + nz * r;
      }
      if (i === rings) this.end.set(tx, ty, tz);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.normal.needsUpdate = true;
  }

  dispose() { this.geo.dispose(); }
}

/** Assembles the scene graph of one character. Animation lives in CharacterView. */
export function buildCharacter(id) {
  const S = sharedAssets(), A = bodyAssets(id);
  const { L, R, prof } = A;
  const mat = comicMaterial({ vertexColors: true, halftone: 0.22, rim: 0.42 * LOOK.character.rim });
  // The torso wobbles, so it needs materials of its own.
  const jelly = new Jelly();
  const bodyMat = jelly.attach(comicMaterial({ vertexColors: true, halftone: 0.22, rim: 0.42 * LOOK.character.rim }), 'body'), bodyInk = jelly.attach(outlineMaterial(0.028));
  bodyMat.userData.uniforms.uFlash = mat.userData.uniforms.uFlash;
  const inked = (geo, inkGeo, ink = INK, skin = mat) => {
    const m = new THREE.Mesh(geo, skin);
    m.castShadow = true; m.receiveShadow = true;
    m.add(new THREE.Mesh(inkGeo, ink));
    return m;
  };
  const root = new THREE.Group();
  const torso = new THREE.Group();
  root.add(torso);
  torso.add(inked(A.body, A.bodyHull, bodyInk, bodyMat));

  /** Earned in career mode. Part of the head, so it wobbles with it. */
  let hat = null, hatId = null;
  const wear = (id) => { if (id === hatId) return; hatId = id; if (hat) torso.remove(hat); hat = null; if (id) { const h = hatGeometry(id, R.id, prof); hat = inked(h.geo, h.ink, bodyInk, bodyMat); torso.add(hat); } };

  const lidMat = comicMaterial({ color: R.color, halftone: 0.1, gloss: 0.4, rim: 0, side: THREE.DoubleSide });
  const browMat = S.black;
  const eyes = [-1, 1].map((s) => {
    const g = new THREE.Group();
    const phi = s * L.eyePhi;
    prof.point(phi, L.eyeY, 0.012, g.position);
    const n = prof.normal(phi, L.eyeY);
    n.y *= 0.35; n.x *= 0.7; n.normalize();
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    const ballG = new THREE.Group();
    ballG.scale.set(L.eye, L.eye * 1.1, L.eye * 0.62);
    const white = new THREE.Mesh(S.eye, S.white);
    white.add(new THREE.Mesh(S.eye, INK_THIN));
    const lid = new THREE.Mesh(S.lid, lidMat);
    ballG.add(white, lid);
    const pupil = new THREE.Mesh(S.pupil, S.black);
    pupil.scale.set(L.pupil, L.pupil, 0.012);
    const spiral = new THREE.Mesh(S.plane, S.spiral);
    spiral.scale.setScalar(L.eye * 1.55); spiral.position.z = L.eye * 0.68; spiral.visible = false;
    const brow = new THREE.Mesh(A.brow, browMat);
    g.add(ballG, pupil, spiral, brow);
    torso.add(g);
    return { side: s, group: g, home: g.position.clone(), ball: ballG, lid, pupil, spiral, brow, r: L.eye };
  });

  const atlas = S.mouthAtlas.clone();
  const mouth = new THREE.Mesh(A.mouth, jelly.attach(new THREE.MeshBasicMaterial({ map: atlas, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 'mouth'));
  torso.add(mouth);

  const arms = [-1, 1].map((s) => {
    const limb = new Limb(mat, R.color, ...L.arm);
    const glove = inked(A.gloves[(s + 1) / 2], A.gloveHulls[(s + 1) / 2]);
    root.add(limb.mesh, glove);
    return { side: s, limb, glove, anchor: prof.point(s * L.shoulder[0], L.shoulder[1], -0.09) };
  });
  const legs = [-1, 1].map((s) => {
    const limb = new Limb(mat, R.color, 0.15, 0.1, L.stripes);
    const shoe = inked(A.shoe, A.shoeHull);
    root.add(limb.mesh, shoe);
    return { side: s, limb, shoe, anchor: new THREE.Vector3(s * L.hip, -0.36, 0) };
  });
  const contour = new Contour([[torso, A.bodyHull], ...arms.map((a, i) => [a.glove, A.gloveHulls[i]]), ...arms.map((a) => [a.limb.mesh, a.limb.geo]), ...legs.map((l) => [l.shoe, A.shoeHull]), ...legs.map((l) => [l.limb.mesh, l.limb.geo])], jelly, id === 'bruiser' ? '#C58BFF' : R.color);
  const gloves = (id) => arms.forEach((a, i) => { const g = id ? earnedGlove(id, a.side, L.glove) : A.gloves[i]; a.glove.geometry = g; a.glove.children[0].geometry = id ? hull(g) : A.gloveHulls[i]; });
  return {
    contour, root, torso, wear, gloves, eyes, mouth, atlas, arms, legs, mat, jelly, look: L, roster: R,
    dispose() { for (const l of [...arms, ...legs]) l.limb.dispose(); atlas.dispose(); mat.dispose(); bodyMat.dispose(); bodyInk.dispose(); lidMat.dispose(); mouth.material.dispose(); contour.dispose(); },
  };
}
