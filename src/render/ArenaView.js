import * as THREE from 'three';
import { ARENA, PROP_SPECS } from '../sim/arenaLayout.js';
import { Billboard } from './Billboard.js';
import { Bumper } from './Bumper.js';
import { Crumble } from './Crumble.js';
import { ROOF } from './liveRoof.js';
import { lerp } from '../sim/math.js';
import { at, ball, box, cyl, hull, merge, paint } from './geometry.js';
import { comicMaterial, INK, SHARED } from './materials.js';
import { PALETTE as P } from './palette.js';
import { roofMaterial } from './roofSurface.js';
import { DECOR } from './roofDecor.js';


function propGeometry(type) {
  const s = PROP_SPECS[type];
  if (type === 'cone') {
    const h = s.half;
    const band = (y0, y1, col) => { const r = (y) => 0.045 + (1 - (y + h) / (2 * h)) * 0.2; return paint(at(cyl(r(y1), r(y0), y1 - y0, 20), 0, (y0 + y1) / 2, 0), col); };
    return merge([paint(at(box(0.56, 0.07, 0.56, 0.03), 0, -h + 0.035, 0), P.orange), band(-h + 0.05, -h + 0.22, P.orange), band(-h + 0.22, -h + 0.36, P.ivory), band(-h + 0.36, h - 0.03, P.orange), paint(at(ball(0.05), 0, h - 0.04, 0), P.orange)]);
  }
  if (type === 'barrel') {
    const h = s.half, r = s.radius;
    const parts = [paint(cyl(r * 0.96, r * 0.96, h * 2 - 0.04, 24), P.cyan)];
    for (const y of [-h + 0.05, -h * 0.35, h * 0.35, h - 0.05]) parts.push(paint(at(new THREE.TorusGeometry(r * 0.97, 0.035, 8, 26).rotateX(Math.PI / 2), 0, y, 0), y > -h * 0.4 && y < h * 0.4 ? P.ivory : '#0087C7'));
    parts.push(paint(at(cyl(0.06, 0.06, 0.03, 12), 0.12, h - 0.01, 0), P.black));
    return merge(parts);
  }
  const k = s.half * 2, parts = [paint(box(k * 0.93, k * 0.93, k * 0.93, 0.03), '#C9743A')];
  const e = 0.085, o = s.half - e / 2;
  for (const a of [-o, o]) for (const b of [-o, o]) parts.push(paint(at(box(k, e, e, 0.02, 1), 0, a, b), '#FFAE57'), paint(at(box(e, k, e, 0.02, 1), a, 0, b), '#FFAE57'), paint(at(box(e, e, k, 0.02, 1), a, b, 0), '#FFAE57'));
  for (const z of [-1, 1]) parts.push(paint(box(k * 1.18, e, 0.03, 0.01, 1).rotateZ(Math.PI / 4 * z).translate(0, 0, z * (s.half - 0.02)), '#FFAE57'));
  return merge(parts);
}

/** A rooftop, everything bolted onto it, and the loose props. One per building; the online one is `home`. */
export class ArenaView {
  constructor(layout = ARENA, theme = 'home') {
    this.layout = layout; this.theme = theme; this.decor = DECOR[theme];
    const W = layout.halfX * 2, D = layout.halfZ * 2;
    this.group = new THREE.Group();
    const solid = comicMaterial({ vertexColors: true, halftone: 0.55, gloss: 0.25, rim: 0.12, sunset: true });
    this.decorMat = solid;

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), roofMaterial(layout, theme));
    floor.receiveShadow = true;
    this.group.add(floor);

    /** What stands on the roof, and which sides have to hold for it to stay: 0 right, 1 left, 2 front, 3 back. */
    this.pieces = []; this.intact = [];
    /** What stands tall along the far edge. Out of the picture while somebody is watched falling behind it. */
    this.back = []; this.clear = false;
    this._decor(solid);
    this.decor.extras(this, solid);
    this._props();
    this.crumble = new Crumble(this, floor, this.pieces, this.intact);
    this.bumper = new Bumper(comicMaterial({ vertexColors: true, halftone: 0.35, gloss: 0.9, rim: 0.35, sunset: true }), layout); this.group.add(this.bumper.group);
  }

  _add(geo, mat, shadow = true) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = shadow;
    m.add(new THREE.Mesh(hull(geo), INK));
    this.group.add(m);
    return m;
  }

  _decor(mat) {
    const { layout: A, decor: X } = this, W = A.halfX * 2, D = A.halfZ * 2;
    let q; const parts = [], part = (...sides) => { q = []; parts.push({ sides, q }); }, stand = (x, z) => { q = []; parts.push({ sides: [], spot: { x, z }, q }); };
    const add = (g, x, y, z, c) => q.push(paint(at(g, x, y, z), c));
    // Cornice: the lip you really want to grab but can't.
    const lip = 0.55, y = -lip / 2 - 0.005, L = X.lip, SX = A.slabX, SZ = A.slabZ;
    for (const [z, k] of [[D / 2 - 0.2, 2], [-D / 2 + 0.2, 3]]) { part(k); add(box(W - 2 * SX, lip, 0.4, 0.05, 1), 0, y, z, L); }
    for (const [x, k] of [[W / 2 - 0.2, 0], [-W / 2 + 0.2, 1]]) { part(k); add(box(0.4, lip, D - 2 * SZ, 0.05, 1), x, y, 0, L); }
    for (const [sx, kx] of [[1, 0], [-1, 1]]) for (const [sz, kz] of [[1, 2], [-1, 3]]) { part(kx, kz); add(box(SX, lip, 0.4, 0.05, 1), sx * (W - SX) / 2, y, sz * (D / 2 - 0.2), L); add(box(0.4, lip, SZ, 0.05, 1), sx * (W / 2 - 0.2), y, sz * (D - SZ) / 2, L); }

    this.decor.build({ v: this, add, part, stand, push: (g) => q.push(g), solids: this.layout.solids, D });

    // Striped kerbs
    A.barriers.forEach((b) => {
      const alongX = b.hx > b.hz, side = alongX ? (b.z > 0 ? 2 : 3) : b.x > 0 ? 0 : 1, inner = (alongX ? W / 2 - SX : D / 2 - SZ); // which strip it stands on, and from where on also a second one
      part(side); const own = q, reach = (o) => { const p = (alongX ? b.x : b.z) + o; return Math.abs(p) > inner ? (alongX ? (p > 0 ? 0 : 1) : p > 0 ? 2 : 3) : -1; }, tails = new Map();
      const long = b.hx > b.hz, L = (long ? b.hx : b.hz) * 2, n = Math.round(L / 0.55), s = L / n;
      for (let i = 0; i < n; i++) {
        const o = -L / 2 + s * (i + 0.5); const t = reach(o); if (t < 0) q = own; else { if (!tails.has(t)) { part(side, t); tails.set(t, q); } q = tails.get(t); }
        add(box(long ? s : b.hx * 2, b.hy * 2, long ? b.hz * 2 : s, 0.035, 1), b.x + (long ? o : 0), b.hy, b.z + (long ? 0 : o), X.kerb[i % 2]);
      }
    });

    part(); this.decor.behind?.({ v: this, add, push: (g) => q.push(g) });
    // One mesh while everything stands, its parts once it starts to fall. Parts turn around their own middle.
    const still = parts.pop(); if (still.q.length) this._add(merge(still.q), mat);
    for (let i = parts.length - 1; i >= 0; i--) if (!parts[i].q.length) parts.splice(i, 1);
    const geos = parts.map((p) => merge(p.q));
    this.intact.push(this._add(merge(geos), mat));
    parts.forEach((p, i) => {
      const g = geos[i].clone(); g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()); g.translate(-c.x, -c.y, -c.z);
      const m = this._add(g, mat); m.position.copy(c); m.visible = false; this.pieces.push({ sides: p.sides, spot: p.spot, objects: [m], hidden: true });
    });
  }

  /** The big screen on the roof next door. Expects its frame in `board`. */
  billboard() {
    const B = this.board;
    this.poster = new Billboard(B.w, B.h); const m = this.poster.mesh;
    m.position.set(B.x + Math.sin(B.ry) * 0.2, B.y, B.z + Math.cos(B.ry) * 0.2); m.rotation.y = B.ry;
    this.group.add(m);
  }

  /** Bulbs and pennants strung across the back, outside the playing field, from A to a pole at B. */
  party(A, B, n = 17, M = 19) {
    const at_ = (k, sag, out = new THREE.Vector3()) => { out.lerpVectors(A, B, k); out.y -= sag * 4 * k * (1 - k); return out; };
    const pole = [paint(at(cyl(0.06, 0.08, 4.2, 10), B.x, B.y - 2, B.z), P.black), paint(at(ball(0.12), B.x, B.y + 0.12, B.z), P.yellow), paint(at(cyl(0.05, 0.05, 0.5, 8), A.x, A.y - 0.2, A.z), P.black)];
    const wire = [0.4, 0.8].map((sag) => paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 16 }, (_, i) => at_(i / 15, sag))), 40, 0.018, 5), P.black));
    const line = this._add(merge([...pole, ...wire]), this.decorMat, false);
    // bulbs: a solid core and a halo that always faces the camera
    const N = n, g = new THREE.PlaneGeometry(1, 1), geo = new THREE.InstancedBufferGeometry(), a = new Float32Array(N * 4), c = new Float32Array(N * 3), col = new THREE.Color();
    const tint = ['#ffd45a', '#ff8fc0', '#ffd45a', '#8fe9ff', '#ffb066'];
    for (let i = 0; i < N; i++) { const p = at_((i + 0.5) / N, 0.4); a.set([p.x, p.y - 0.1, p.z, i], i * 4); col.set(tint[i % 5]); c.set([col.r, col.g, col.b], i * 3); }
    geo.index = g.index; geo.attributes.position = g.attributes.position; geo.setAttribute('aP', new THREE.InstancedBufferAttribute(a, 4)); geo.setAttribute('aC', new THREE.InstancedBufferAttribute(c, 3)); geo.instanceCount = N;
    const bulbs = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTime: SHARED.uTime },
      vertexShader: 'attribute vec4 aP; attribute vec3 aC; uniform float uTime; varying vec2 vU; varying vec3 vC; varying float vL; void main(){ vU = position.xy * 2.; vC = aC; vL = .82 + .18 * sin(uTime * 2.2 + aP.w * 1.9); vec3 p = aP.xyz; p.z += sin(uTime * 1.3 + aP.w * .5) * .05; vec4 mv = viewMatrix * vec4(p, 1.); mv.xy += position.xy * .92; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec2 vU; varying vec3 vC; varying float vL; void main(){ float r = length(vU); if (r > 1.) discard; float core = 1. - smoothstep(.15, .18, r), halo = pow(1. - r, 2.4) * .55 * vL; vec3 c = mix(vC, vec3(1., .97, .86), core * .7); gl_FragColor = vec4(c, max(core, halo));\n#include <colorspace_fragment>\n}',
    }));
    bulbs.frustumCulled = false; bulbs.renderOrder = 2;
    // pennants that flap
    const pg = new THREE.BufferGeometry(), pos = [], cc = [], ph = [], cols = [P.yellow, P.pink, P.ivory, P.cyan, P.purple, P.orange], q = new THREE.Vector3();
    for (let i = 0; i < M; i++) { at_((i + 0.5) / M, 0.8, q); col.set(cols[i % 6]); for (const [dx, dy] of [[-0.2, 0], [0, -0.5], [0.2, 0]]) { pos.push(q.x + dx, q.y + dy, q.z); cc.push(col.r, col.g, col.b); ph.push(i, -dy); } }
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); pg.setAttribute('aC', new THREE.Float32BufferAttribute(cc, 3)); pg.setAttribute('aF', new THREE.Float32BufferAttribute(ph, 2));
    const flags = new THREE.Mesh(pg, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { uTime: SHARED.uTime },
      vertexShader: 'attribute vec3 aC; attribute vec2 aF; uniform float uTime; varying vec3 vC; void main(){ float s = sin(uTime * 5. + aF.x * .8) * .5 + sin(uTime * 2.1 + aF.x * .35) * .7; vec3 p = position; p.z += aF.y * (.25 + s * .45); p.x += aF.y * s * .28; p.y += aF.y * abs(s) * .12; vC = aC * (.82 + .22 * s * aF.y * 2.); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }',
      fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.);\n#include <colorspace_fragment>\n}',
    }));
    this.group.add(flags, bulbs); this.pieces.push({ sides: [3, 1], objects: [line, flags, bulbs] });
  }

  _props() {
    this.propMat = comicMaterial({ vertexColors: true, halftone: 0.3, gloss: 0.6, rim: 0.3, sunset: true });
    this.propSets = {}; this.propInks = {};
    for (const type of Object.keys(PROP_SPECS)) {
      const g = propGeometry(type), n = this.layout.props.filter((p) => p.type === type).length;
      const mesh = new THREE.InstancedMesh(g, this.propMat, n), ink = new THREE.InstancedMesh(hull(g), INK, n);
      ink.instanceMatrix = mesh.instanceMatrix;
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = ink.frustumCulled = false;
      this.group.add(mesh, ink);
      this.propSets[type] = mesh; this.propInks[type] = ink;
    }
    this._m = new THREE.Matrix4(); this._p = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._q2 = new THREE.Quaternion(); this._s = new THREE.Vector3(1, 1, 1);
    this.resetProps();
  }

  resetProps() {
    this.bumper?.reset();
    this.updateProps(this.layout.props.map((p) => { const o = { x: p.x, y: PROP_SPECS[p.type].half, z: p.z }, r = { x: 0, y: 0, z: 0, w: 1 }; return { type: p.type, pos: o, prevPos: o, rot: r, prevRot: r }; }), 1);
  }

  showProps(on) { for (const k in this.propSets) this.propSets[k].visible = this.propInks[k].visible = on; }

  updateProps(props, alpha) {
    const n = { cone: 0, crate: 0, barrel: 0 };
    for (const p of props) {
      this._p.set(lerp(p.prevPos.x, p.pos.x, alpha), lerp(p.prevPos.y, p.pos.y, alpha), lerp(p.prevPos.z, p.pos.z, alpha));
      this._q.set(p.prevRot.x, p.prevRot.y, p.prevRot.z, p.prevRot.w).slerp(this._q2.set(p.rot.x, p.rot.y, p.rot.z, p.rot.w), alpha);
      this.propSets[p.type].setMatrixAt(n[p.type]++, this._m.compose(this._p, this._q, this._s));
    }
    for (const k in this.propSets) this.propSets[k].instanceMatrix.needsUpdate = true;
  }

  /** @param p who is falling, or null */
  clearBack(p) {
    const on = !!p && p.z < -this.layout.halfZ && p.y < 1; if (on === this.clear) return;
    this.clear = on; for (const o of this.back) o.traverse((x) => x.layers.set(on ? 1 : 0)); // the camera only sees layer 0
  }

  update(dt) {
    this.poster?.update(dt, this.calm);
    this.crumble.update(dt); this.bumper.update(dt, ROOF.bumper, ROOF.leak);
    this.decor.update?.(this, dt, SHARED.uTime.value);
  }
}
