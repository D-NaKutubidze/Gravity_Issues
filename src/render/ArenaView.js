import * as THREE from 'three';
import { ARENA, PROP_SPECS } from '../sim/arenaLayout.js';
import { Bumper } from './Bumper.js';
import { Crumble } from './Crumble.js';
import { ROOF } from './liveRoof.js';
import { lerp } from '../sim/math.js';
import { at, ball, box, hull, merge, paint } from './geometry.js';
import { comicMaterial, INK, SHARED } from './materials.js';
import { PALETTE as P } from './palette.js';
import { roofMaterial } from './roofSurface.js';

const W = ARENA.halfX * 2, D = ARENA.halfZ * 2;
const cyl = (r0, r1, h, s = 20) => new THREE.CylinderGeometry(r0, r1, h, s);

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function texture(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

function billboardTexture() {
  const [c, g] = canvas(1024, 440);
  g.fillStyle = P.purple; g.fillRect(0, 0, 1024, 440);
  g.fillStyle = 'rgba(75,0,143,.6)';
  for (let y = 0; y < 28; y++) for (let x = 0; x < 62; x++) { const r = Math.max(0, (y / 28) * 7.5 - 0.6); g.beginPath(); g.arc(x * 17 + (y % 2) * 8.5, y * 16.5, r, 0, 7); g.fill(); }
  g.fillStyle = P.yellow; g.beginPath(); g.moveTo(0, 440); g.lineTo(0, 336); g.lineTo(1024, 276); g.lineTo(1024, 440); g.fill();
  g.textAlign = 'center'; g.lineJoin = 'round';
  g.save(); g.translate(512, 190); g.rotate(-0.05); g.transform(1, 0, -0.08, 1, 0, 0);
  g.font = 'italic 900 178px Kanit, Impact, sans-serif'; g.strokeStyle = P.black; g.lineWidth = 34; g.strokeText('SquadPlayz', 6, 10); g.lineWidth = 24; g.strokeText('SquadPlayz', 0, 0);
  g.fillStyle = P.ivory; g.fillText('SquadPlayz', 0, 0); g.restore();
  g.save(); g.translate(512, 395); g.rotate(-0.055); g.fillStyle = P.black; g.font = 'italic 900 62px Kanit, Impact, sans-serif'; g.fillText('WHAT GOES UP… GETS PUNCHED', 0, 0); g.restore();
  return texture(c);
}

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

/** The rooftop, everything bolted onto it, and the loose props. */
export class ArenaView {
  constructor() {
    this.group = new THREE.Group();
    const solid = comicMaterial({ vertexColors: true, halftone: 0.55, gloss: 0.25, rim: 0.12, sunset: true });
    this.decorMat = solid;

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), roofMaterial());
    floor.receiveShadow = true;
    this.group.add(floor);

    /** What stands on the roof, and which sides have to hold for it to stay: 0 right, 1 left, 2 front, 3 back. */
    this.pieces = []; this.intact = [];
    this._decor(solid);
    this._billboard();
    this._party();
    this._fans(solid);
    this._props();
    this.crumble = new Crumble(this, floor, this.pieces, this.intact);
    this.bumper = new Bumper(comicMaterial({ vertexColors: true, halftone: 0.35, gloss: 0.9, rim: 0.35, sunset: true })); this.group.add(this.bumper.group);
  }

  _add(geo, mat, shadow = true) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = shadow;
    m.add(new THREE.Mesh(hull(geo), INK));
    this.group.add(m);
    return m;
  }

  _decor(mat) {
    let q; const parts = [], part = (...sides) => { q = []; parts.push({ sides, q }); };
    const add = (g, x, y, z, c) => q.push(paint(at(g, x, y, z), c));
    // Cornice: the lip you really want to grab but can't.
    const lip = 0.55, y = -lip / 2 - 0.005, L = '#8A4FC0', SX = ARENA.slabX, SZ = ARENA.slabZ;
    for (const [z, k] of [[D / 2 - 0.2, 2], [-D / 2 + 0.2, 3]]) { part(k); add(box(W - 2 * SX, lip, 0.4, 0.05, 1), 0, y, z, L); }
    for (const [x, k] of [[W / 2 - 0.2, 0], [-W / 2 + 0.2, 1]]) { part(k); add(box(0.4, lip, D - 2 * SZ, 0.05, 1), x, y, 0, L); }
    for (const [sx, kx] of [[1, 0], [-1, 1]]) for (const [sz, kz] of [[1, 2], [-1, 3]]) { part(kx, kz); add(box(SX, lip, 0.4, 0.05, 1), sx * (W - SX) / 2, y, sz * (D / 2 - 0.2), L); add(box(0.4, lip, SZ, 0.05, 1), sx * (W / 2 - 0.2), y, sz * (D - SZ) / 2, L); }

    // Stair hut
    const [hut, ac, vent] = ARENA.solids;
    part(1, 3);
    add(box(hut.hx * 2 - 0.1, hut.hy * 2 - 0.2, hut.hz * 2 - 0.1, 0.05), hut.x, hut.y - 0.08, hut.z, '#C77BD6');
    add(box(hut.hx * 2 + 0.12, 0.24, hut.hz * 2 + 0.12, 0.06), hut.x, hut.hy * 2 - 0.12, hut.z, '#8A4FC0');
    add(box(0.98, 1.62, 0.1, 0.03), hut.x - 0.35, 0.82, hut.z + hut.hz - 0.02, '#4B008F'); add(box(0.8, 1.45, 0.12, 0.03), hut.x - 0.35, 0.76, hut.z + hut.hz, P.yellow);
    add(ball(0.055), hut.x - 0.06, 0.78, hut.z + hut.hz + 0.08, P.black);
    add(box(0.5, 0.26, 0.06, 0.02), hut.x + 0.72, 1.55, hut.z + hut.hz - 0.01, P.pink); add(cyl(0.07, 0.1, 0.12, 12), hut.x - 0.35, 1.86, hut.z + hut.hz + 0.04, '#FFD93B');
    // Dish + antennas on the hut
    add(cyl(0.035, 0.035, 1.9, 8), hut.x - 0.9, 3.2, hut.z - 0.4, P.black); add(cyl(0.025, 0.025, 0.7, 8).rotateZ(Math.PI / 2), hut.x - 0.9, 3.7, hut.z - 0.4, P.black); add(cyl(0.025, 0.025, 0.45, 8).rotateZ(Math.PI / 2), hut.x - 0.9, 3.95, hut.z - 0.4, P.black);
    add(new THREE.SphereGeometry(0.42, 20, 10, 0, 7, 0, 1.15).rotateX(-0.9).rotateY(0.5), hut.x + 0.55, 2.62, hut.z - 0.15, P.ivory); add(cyl(0.05, 0.05, 0.4, 8), hut.x + 0.55, 2.5, hut.z - 0.2, P.black);

    // AC units
    part(0, 3);
    for (const s of [-1, 1]) {
      add(box(1.14, 0.98, 1.4, 0.06), ac.x + s * 0.6, 0.56, ac.z, '#E9DDF5'); add(box(1.0, 0.1, 1.2, 0.02), ac.x + s * 0.6, 0.06, ac.z, P.black);
      for (let i = 0; i < 5; i++) add(box(0.9, 0.06, 0.05, 0.015, 1), ac.x + s * 0.6, 0.28 + i * 0.14, ac.z + 0.7, '#9C7FC0');
      add(new THREE.TorusGeometry(0.42, 0.045, 8, 28).rotateX(Math.PI / 2), ac.x + s * 0.6, 1.06, ac.z, P.black);
    }
    // Vent
    part(1, 2);
    add(cyl(0.3, 0.3, 0.66, 20), vent.x, 0.33, vent.z, '#D8C6EA'); add(cyl(0.42, 0.42, 0.16, 20), vent.x, 0.7, vent.z, P.pink); add(new THREE.SphereGeometry(0.36, 18, 8, 0, 7, 0, 1.5), vent.x, 0.7, vent.z, P.pink);
    // Pipes hugging the outside of the back edge
    part(3);
    for (const [y, r, c] of [[-0.28, 0.13, '#FF7847'], [-0.62, 0.1, '#D8C6EA']]) add(cyl(r, r, 7, 14).rotateZ(Math.PI / 2), 0.2, y, -D / 2 - 0.16, c);

    // Striped kerbs
    ARENA.barriers.forEach((b, k) => {
      part([3, 1, 0, 2][k]); const own = q, tail = k === 3 ? (part(2, 0), q) : own; // the front one reaches onto the right-hand strip
      const long = b.hx > b.hz, L = (long ? b.hx : b.hz) * 2, n = Math.round(L / 0.55), s = L / n;
      for (let i = 0; i < n; i++) {
        const o = -L / 2 + s * (i + 0.5); q = b.x + (long ? o : 0) > W / 2 - SX && k === 3 ? tail : own;
        add(box(long ? s : b.hx * 2, b.hy * 2, long ? b.hz * 2 : s, 0.035, 1), b.x + (long ? o : 0), b.hy, b.z + (long ? 0 : o), i % 2 ? P.ivory : P.purple);
      }
    });

    // Water tower on the roof next door, back left
    part();
    const nx = -14.5, nz = -19, ny = -5.4, foot = 7.6;
    for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(cyl(0.11, 0.14, foot + 3.5, 8), nx + dx * 1.2, ny + 3.5 - (foot + 3.5) / 2, nz + dz * 1.2, P.black);
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) add(cyl(0.05, 0.05, 3.3, 6).rotateZ(0.75 * s), nx, ny + 1.9 - i * 2.4, nz + 1.2, P.black);
    add(cyl(1.75, 1.75, 2.6, 26), nx, ny + 4.8, nz, '#FF7847');
    for (const y of [3.8, 4.8, 5.8]) add(new THREE.TorusGeometry(1.76, 0.07, 8, 30).rotateX(Math.PI / 2), nx, ny + y, nz, P.black);
    add(new THREE.ConeGeometry(2.05, 1.25, 26), nx, ny + 6.7, nz, P.purple); add(ball(0.16), nx, ny + 7.4, nz, P.yellow);

    // Billboard frame, back right
    this.board = { x: 11.5, y: 1.0, z: -19, w: 9.6, h: 4.1, ry: -0.28 };
    const B = this.board, bb = [];
    bb.push(paint(box(B.w + 0.4, B.h + 0.4, 0.35, 0.08), P.black));
    for (const s of [-0.36, 0.36]) bb.push(paint(at(cyl(0.16, 0.16, 14.6, 10), B.w * s, -9.3, -0.3), P.black));
    bb.push(paint(at(box(B.w * 0.9, 0.12, 0.9, 0.03), 0, -B.h / 2 - 0.35, 0.4), '#5A1F96'));
    for (let i = -2; i <= 2; i++) bb.push(paint(at(ball(0.13, 1, 0.8, 1.2), i * 1.9, -B.h / 2 - 0.12, 0.75), P.yellow));
    q.push(merge(bb).rotateY(B.ry).translate(B.x, B.y, B.z));
    // One mesh while everything stands, its parts once it starts to fall. Parts turn around their own middle.
    const still = parts.pop(); this._add(merge(still.q), mat);
    const geos = parts.map((p) => merge(p.q));
    this.intact.push(this._add(merge(geos), mat));
    parts.forEach((p, i) => {
      const g = geos[i].clone(); g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()); g.translate(-c.x, -c.y, -c.z);
      const m = this._add(g, mat); m.position.copy(c); m.visible = false; this.pieces.push({ sides: p.sides, objects: [m], hidden: true });
    });
  }

  _billboard() {
    const B = this.board;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(B.w, B.h), new THREE.MeshBasicMaterial({ map: billboardTexture() }));
    m.position.set(B.x + Math.sin(B.ry) * 0.2, B.y, B.z + Math.cos(B.ry) * 0.2); m.rotation.y = B.ry;
    this.group.add(m);
  }

  /** Bulbs and pennants strung across the back, outside the playing field. */
  _party() {
    const hut = ARENA.solids[0], A = new THREE.Vector3(hut.x + 1.1, 2.55, hut.z - 0.9), B = new THREE.Vector3(4.7, 2.2, -7.2), n = 17; // stops short of the billboard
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
    const M = 19, pg = new THREE.BufferGeometry(), pos = [], cc = [], ph = [], cols = [P.yellow, P.pink, P.ivory, P.cyan, P.purple, P.orange], q = new THREE.Vector3();
    for (let i = 0; i < M; i++) { at_((i + 0.5) / M, 0.8, q); col.set(cols[i % 6]); for (const [dx, dy] of [[-0.2, 0], [0, -0.5], [0.2, 0]]) { pos.push(q.x + dx, q.y + dy, q.z); cc.push(col.r, col.g, col.b); ph.push(i, -dy); } }
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); pg.setAttribute('aC', new THREE.Float32BufferAttribute(cc, 3)); pg.setAttribute('aF', new THREE.Float32BufferAttribute(ph, 2));
    const flags = new THREE.Mesh(pg, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { uTime: SHARED.uTime },
      vertexShader: 'attribute vec3 aC; attribute vec2 aF; uniform float uTime; varying vec3 vC; void main(){ float s = sin(uTime * 5. + aF.x * .8) * .5 + sin(uTime * 2.1 + aF.x * .35) * .7; vec3 p = position; p.z += aF.y * (.25 + s * .45); p.x += aF.y * s * .28; p.y += aF.y * abs(s) * .12; vC = aC * (.82 + .22 * s * aF.y * 2.); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }',
      fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.);\n#include <colorspace_fragment>\n}',
    }));
    this.group.add(flags, bulbs); this.pieces.push({ sides: [3, 1], objects: [line, flags, bulbs] });
  }

  _fans(mat) {
    const parts = [];
    for (let i = 0; i < 4; i++) parts.push(paint(at(box(0.36, 0.02, 0.15, 0.01, 1).rotateX(0.35), 0.19, 0, 0).rotateY(i * Math.PI / 2), P.black));
    parts.push(paint(cyl(0.07, 0.07, 0.06, 12), P.yellow));
    const g = merge(parts), ac = ARENA.solids[1];
    this.fans = [-1, 1].map((s) => { const m = new THREE.Mesh(g, mat); m.position.set(ac.x + s * 0.6, 1.07, ac.z); this.group.add(m); return m; });
    this.beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshBasicMaterial({ color: '#ff2a55' }));
    const hut = ARENA.solids[0]; this.beacon.position.set(hut.x - 0.9, 4.2, hut.z - 0.4);
    this.group.add(this.beacon); this.pieces.push({ sides: [1, 3], objects: [this.beacon] }, { sides: [0, 3], objects: this.fans });
  }

  _props() {
    this.propMat = comicMaterial({ vertexColors: true, halftone: 0.3, gloss: 0.6, rim: 0.3, sunset: true });
    this.propSets = {}; this.propInks = {};
    for (const type of Object.keys(PROP_SPECS)) {
      const g = propGeometry(type), n = ARENA.props.filter((p) => p.type === type).length;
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
    this.updateProps(ARENA.props.map((p) => { const o = { x: p.x, y: PROP_SPECS[p.type].half, z: p.z }, r = { x: 0, y: 0, z: 0, w: 1 }; return { type: p.type, pos: o, prevPos: o, rot: r, prevRot: r }; }), 1);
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

  update(dt) {
    this.crumble.update(dt); this.bumper.update(dt, ROOF.bumper);
    const t = SHARED.uTime.value;
    for (const f of this.fans) f.rotation.y += dt * 9;
    this.beacon.material.color.setScalar(0).setRGB(Math.sin(t * 3) > 0 ? 1 : 0.25, 0.05, 0.12);
  }
}
