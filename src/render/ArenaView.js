import * as THREE from 'three';
import { ARENA, PROP_SPECS } from '../sim/arenaLayout.js';
import { lerp } from '../sim/math.js';
import { at, ball, box, hull, merge, paint } from './geometry.js';
import { comicMaterial, INK, SHARED } from './materials.js';
import { PALETTE as P } from './palette.js';

const W = ARENA.halfX * 2, D = ARENA.halfZ * 2;
const cyl = (r0, r1, h, s = 20) => new THREE.CylinderGeometry(r0, r1, h, s);

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function texture(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
function seeded(n) { let s = n; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

function floorTexture() {
  const K = 110, [c, g] = canvas(W * K, D * K), rnd = seeded(77);
  const cw = c.width, ch = c.height;
  g.fillStyle = '#B08AD0'; g.fillRect(0, 0, cw, ch);
  // concrete slabs with slightly different tones
  const sx = cw / 6, sy = ch / 5;
  const tones = ['#B08AD0', '#A982CB', '#B793D5', '#AE86CC', '#BA98D8'];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) { g.fillStyle = tones[Math.floor(rnd() * 5)]; g.fillRect(i * sx, j * sy, sx, sy); }
  // speckles, stains
  for (let i = 0; i < 2600; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(80,30,130,.2)' : 'rgba(255,235,250,.22)'; const r = 1 + rnd() * 3; g.fillRect(rnd() * cw, rnd() * ch, r * 2, r); }
  g.fillStyle = 'rgba(94,44,150,.16)';
  for (let i = 0; i < 9; i++) { g.beginPath(); const x = rnd() * cw, y = rnd() * ch; for (let a = 0; a < 6.3; a += 0.5) { const r = 50 + rnd() * 70; g.lineTo(x + Math.cos(a) * r * 1.5, y + Math.sin(a) * r); } g.fill(); }
  g.strokeStyle = 'rgba(70,24,120,.55)'; g.lineWidth = 5;
  for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(i * sx, 0); g.lineTo(i * sx, ch); g.stroke(); }
  for (let j = 1; j < 5; j++) { g.beginPath(); g.moveTo(0, j * sy); g.lineTo(cw, j * sy); g.stroke(); }
  // comic cracks
  g.strokeStyle = 'rgba(48,14,84,.75)'; g.lineJoin = 'round';
  for (let i = 0; i < 12; i++) {
    let x = rnd() * cw, y = rnd() * ch, a = rnd() * 6.3; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 6; k++) { a += (rnd() - 0.5) * 1.7; x += Math.cos(a) * 34; y += Math.sin(a) * 34; g.lineTo(x, y); }
    g.lineWidth = 2.5 + rnd() * 3; g.stroke();
  }
  // centre mark: arrow pointing "down", obviously painted by an optimist
  g.save(); g.translate(cw / 2, ch / 2);
  g.lineWidth = 26; g.strokeStyle = 'rgba(255,245,229,.8)'; g.beginPath(); g.arc(0, 0, 250, 0, 7); g.stroke();
  g.lineWidth = 9; g.setLineDash([38, 26]); g.beginPath(); g.arc(0, 0, 292, 0, 7); g.stroke(); g.setLineDash([]);
  g.rotate(-0.08);
  g.fillStyle = 'rgba(255,240,0,.86)'; g.beginPath();
  for (const [x, y] of [[-58, -150], [58, -165], [58, 0], [140, -8], [0, 160], [-140, 8], [-58, 4]]) g.lineTo(x, y);
  g.closePath(); g.fill();
  g.restore();
  g.font = 'italic 900 92px Kanit, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(255,245,229,.62)';
  g.save(); g.translate(cw * 0.2, ch * 0.8); g.rotate(-0.06); g.fillText('MIND THE GAP', 0, 0); g.restore();
  g.save(); g.translate(cw * 0.8, ch * 0.21); g.rotate(0.05); g.fillText('NO REFUNDS', 0, 0); g.restore();
  // hazard border
  const b = 50;
  const hatch = (x, y, w, h) => {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = '#FFE100'; g.fillRect(x, y, w, h); g.fillStyle = P.black;
    for (let k = -h; k < w + h; k += 92) { g.beginPath(); g.moveTo(x + k, y + h); g.lineTo(x + k + 46, y + h); g.lineTo(x + k + 46 + b, y); g.lineTo(x + k + b, y); g.fill(); }
    g.restore();
  };
  hatch(0, 0, cw, b); hatch(0, ch - b, cw, b);
  for (const x of [0, cw - b]) {
    g.save(); g.beginPath(); g.rect(x, b, b, ch - 2 * b); g.clip(); g.fillStyle = '#FFE100'; g.fillRect(x, b, b, ch); g.fillStyle = P.black;
    for (let k = 0; k < ch; k += 92) { g.beginPath(); g.moveTo(x, k); g.lineTo(x + b, k - b); g.lineTo(x + b, k - b + 46); g.lineTo(x, k + 46); g.fill(); }
    g.restore();
  }
  g.strokeStyle = P.black; g.lineWidth = 7; g.strokeRect(b, b, cw - 2 * b, ch - 2 * b);
  return texture(c);
}

function facadeTexture() {
  const [c, g] = canvas(512, 1024), rnd = seeded(5);
  g.fillStyle = '#6A2BA8'; g.fillRect(0, 0, 512, 1024);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) {
    const lit = rnd() < 0.42;
    g.fillStyle = P.black; g.fillRect(x * 128 + 22, y * 128 + 26, 84, 84);
    g.fillStyle = lit ? (rnd() < 0.5 ? '#FFD93B' : '#FFB04A') : '#3B1370'; g.fillRect(x * 128 + 29, y * 128 + 33, 70, 70);
    g.fillStyle = lit ? 'rgba(255,255,255,.35)' : 'rgba(160,90,230,.4)'; g.beginPath(); g.moveTo(x * 128 + 29, y * 128 + 103); g.lineTo(x * 128 + 29, y * 128 + 70); g.lineTo(x * 128 + 62, y * 128 + 33); g.lineTo(x * 128 + 90, y * 128 + 33); g.fill();
    g.fillStyle = P.black; g.fillRect(x * 128 + 61, y * 128 + 33, 6, 70);
  }
  g.fillStyle = 'rgba(20,5,45,.4)'; for (let y = 0; y < 8; y++) g.fillRect(0, y * 128 + 118, 512, 7);
  const t = texture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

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
    const solid = comicMaterial({ vertexColors: true, halftone: 0.55, gloss: 0.25, rim: 0.12 });
    this.decorMat = solid;

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), comicMaterial({ map: floorTexture(), halftone: 0.75, gloss: 0, rim: 0 }));
    floor.receiveShadow = true;
    this.group.add(floor);

    // Tower under the arena
    const facade = facadeTexture();
    const mk = (w) => { const t = facade.clone(); t.repeat.set(w / 6, 4.5); return comicMaterial({ map: t, halftone: 0.6, gloss: 0, rim: 0 }); };
    const H = 54, side = new THREE.BoxGeometry(W - 0.5, H, D - 0.5);
    const mx = mk(D), mz = mk(W);
    const tower = new THREE.Mesh(side, [mx, mx, mz, mz, mz, mz]);
    tower.position.y = -H / 2 - 0.55;
    this.group.add(tower);

    this._decor(solid);
    this._billboard();
    this._fans(solid);
    this._props();
  }

  _add(geo, mat, shadow = true) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = shadow;
    m.add(new THREE.Mesh(hull(geo), INK));
    this.group.add(m);
    return m;
  }

  _decor(mat) {
    const q = [];
    const add = (g, x, y, z, c) => q.push(paint(at(g, x, y, z), c));
    // Cornice: the lip you really want to grab but can't.
    const lip = 0.55;
    add(box(W, lip, 0.4, 0.05, 1), 0, -lip / 2 - 0.005, D / 2 - 0.2, '#8A4FC0'); add(box(W, lip, 0.4, 0.05, 1), 0, -lip / 2 - 0.005, -D / 2 + 0.2, '#8A4FC0');
    add(box(0.4, lip, D, 0.05, 1), W / 2 - 0.2, -lip / 2 - 0.005, 0, '#8A4FC0'); add(box(0.4, lip, D, 0.05, 1), -W / 2 + 0.2, -lip / 2 - 0.005, 0, '#8A4FC0');

    // Stair hut
    const [hut, ac, vent] = ARENA.solids;
    add(box(hut.hx * 2 - 0.1, hut.hy * 2 - 0.2, hut.hz * 2 - 0.1, 0.05), hut.x, hut.y - 0.08, hut.z, '#C77BD6');
    add(box(hut.hx * 2 + 0.12, 0.24, hut.hz * 2 + 0.12, 0.06), hut.x, hut.hy * 2 - 0.12, hut.z, '#8A4FC0');
    add(box(0.98, 1.62, 0.1, 0.03), hut.x - 0.35, 0.82, hut.z + hut.hz - 0.02, '#4B008F'); add(box(0.8, 1.45, 0.12, 0.03), hut.x - 0.35, 0.76, hut.z + hut.hz, P.yellow);
    add(ball(0.055), hut.x - 0.06, 0.78, hut.z + hut.hz + 0.08, P.black);
    add(box(0.5, 0.26, 0.06, 0.02), hut.x + 0.72, 1.55, hut.z + hut.hz - 0.01, P.pink); add(cyl(0.07, 0.1, 0.12, 12), hut.x - 0.35, 1.86, hut.z + hut.hz + 0.04, '#FFD93B');
    // Dish + antennas on the hut
    add(cyl(0.035, 0.035, 1.9, 8), hut.x - 0.9, 3.2, hut.z - 0.4, P.black); add(cyl(0.025, 0.025, 0.7, 8).rotateZ(Math.PI / 2), hut.x - 0.9, 3.7, hut.z - 0.4, P.black); add(cyl(0.025, 0.025, 0.45, 8).rotateZ(Math.PI / 2), hut.x - 0.9, 3.95, hut.z - 0.4, P.black);
    add(new THREE.SphereGeometry(0.42, 20, 10, 0, 7, 0, 1.15).rotateX(-0.9).rotateY(0.5), hut.x + 0.55, 2.62, hut.z - 0.15, P.ivory); add(cyl(0.05, 0.05, 0.4, 8), hut.x + 0.55, 2.5, hut.z - 0.2, P.black);

    // AC units
    for (const s of [-1, 1]) {
      add(box(1.14, 0.98, 1.4, 0.06), ac.x + s * 0.6, 0.56, ac.z, '#E9DDF5'); add(box(1.0, 0.1, 1.2, 0.02), ac.x + s * 0.6, 0.06, ac.z, P.black);
      for (let i = 0; i < 5; i++) add(box(0.9, 0.06, 0.05, 0.015, 1), ac.x + s * 0.6, 0.28 + i * 0.14, ac.z + 0.7, '#9C7FC0');
      add(new THREE.TorusGeometry(0.42, 0.045, 8, 28).rotateX(Math.PI / 2), ac.x + s * 0.6, 1.06, ac.z, P.black);
    }
    // Vent
    add(cyl(0.3, 0.3, 0.66, 20), vent.x, 0.33, vent.z, '#D8C6EA'); add(cyl(0.42, 0.42, 0.16, 20), vent.x, 0.7, vent.z, P.pink); add(new THREE.SphereGeometry(0.36, 18, 8, 0, 7, 0, 1.5), vent.x, 0.7, vent.z, P.pink);
    // Pipes hugging the outside of the back edge
    for (const [y, r, c] of [[-0.28, 0.13, '#FF7847'], [-0.62, 0.1, '#D8C6EA']]) add(cyl(r, r, 7, 14).rotateZ(Math.PI / 2), 0.2, y, -D / 2 - 0.16, c);

    // Striped kerbs
    for (const b of ARENA.barriers) {
      const long = b.hx > b.hz, L = (long ? b.hx : b.hz) * 2, n = Math.round(L / 0.55), s = L / n;
      for (let i = 0; i < n; i++) {
        const o = -L / 2 + s * (i + 0.5);
        add(box(long ? s : b.hx * 2, b.hy * 2, long ? b.hz * 2 : s, 0.035, 1), b.x + (long ? o : 0), b.hy, b.z + (long ? 0 : o), i % 2 ? P.ivory : P.purple);
      }
    }

    // Neighbouring roof with a water tower, back left
    const nx = -14.5, nz = -17, ny = -5.6;
    add(box(9, 30, 8, 0.1, 1), nx, ny - 15, nz, '#7A35B5'); add(box(9.4, 0.7, 8.4, 0.1, 1), nx, ny, nz, '#5A1F96');
    for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(cyl(0.11, 0.11, 3.4, 8), nx + dx * 1.15, ny + 1.9, nz + dz * 1.15, P.black);
    add(cyl(0.05, 0.05, 3.2, 6).rotateZ(0.75), nx, ny + 1.9, nz + 1.15, P.black); add(cyl(0.05, 0.05, 3.2, 6).rotateZ(-0.75), nx, ny + 1.9, nz + 1.15, P.black);
    add(cyl(1.75, 1.75, 2.6, 26), nx, ny + 4.8, nz, '#FF7847');
    for (const y of [3.8, 4.8, 5.8]) add(new THREE.TorusGeometry(1.76, 0.07, 8, 30).rotateX(Math.PI / 2), nx, ny + y, nz, P.black);
    add(new THREE.ConeGeometry(2.05, 1.25, 26), nx, ny + 6.7, nz, P.purple); add(ball(0.16), nx, ny + 7.4, nz, P.yellow);

    // Billboard frame, back right
    this.board = { x: 11.5, y: 1.0, z: -19, w: 9.6, h: 4.1, ry: -0.28 };
    const B = this.board, bb = [];
    bb.push(paint(box(B.w + 0.4, B.h + 0.4, 0.35, 0.08), P.black));
    for (const s of [-0.36, 0.36]) bb.push(paint(at(cyl(0.16, 0.16, 26, 10), B.w * s, -14.5, -0.3), P.black));
    bb.push(paint(at(box(B.w * 0.9, 0.12, 0.9, 0.03), 0, -B.h / 2 - 0.35, 0.4), '#5A1F96'));
    for (let i = -2; i <= 2; i++) bb.push(paint(at(ball(0.13, 1, 0.8, 1.2), i * 1.9, -B.h / 2 - 0.12, 0.75), P.yellow));
    q.push(merge(bb).rotateY(B.ry).translate(B.x, B.y, B.z));
    this._add(merge(q), mat);
  }

  _billboard() {
    const B = this.board;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(B.w, B.h), new THREE.MeshBasicMaterial({ map: billboardTexture() }));
    m.position.set(B.x + Math.sin(B.ry) * 0.2, B.y, B.z + Math.cos(B.ry) * 0.2); m.rotation.y = B.ry;
    this.group.add(m);
  }

  _fans(mat) {
    const parts = [];
    for (let i = 0; i < 4; i++) parts.push(paint(at(box(0.36, 0.02, 0.15, 0.01, 1).rotateX(0.35), 0.19, 0, 0).rotateY(i * Math.PI / 2), P.black));
    parts.push(paint(cyl(0.07, 0.07, 0.06, 12), P.yellow));
    const g = merge(parts), ac = ARENA.solids[1];
    this.fans = [-1, 1].map((s) => { const m = new THREE.Mesh(g, mat); m.position.set(ac.x + s * 0.6, 1.07, ac.z); this.group.add(m); return m; });
    this.beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshBasicMaterial({ color: '#ff2a55' }));
    const hut = ARENA.solids[0]; this.beacon.position.set(hut.x - 0.9, 4.2, hut.z - 0.4);
    this.group.add(this.beacon);
  }

  _props() {
    this.propMat = comicMaterial({ vertexColors: true, halftone: 0.3, gloss: 0.6, rim: 0.3 });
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
    const t = SHARED.uTime.value;
    for (const f of this.fans) f.rotation.y += dt * 9;
    this.beacon.material.color.setScalar(0).setRGB(Math.sin(t * 3) > 0 ? 1 : 0.25, 0.05, 0.12);
  }
}
