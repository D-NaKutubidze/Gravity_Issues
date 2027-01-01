import * as THREE from 'three';
import { ROOF } from './liveRoof.js';
import { hull, merge, paint } from './geometry.js';
import { INK, SHARED } from './materials.js';
import { BREAK } from './city/cityPlan.js';

const THICK = 0.55;
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

/**
 * The roof coming apart. Watches ROOF and turns its numbers into slabs that
 * crack, rattle and drop, together with everything that stood on them.
 */
export class Crumble {
  /** @param pieces {sides: number[], spot?: {x, z}, objects: Object3D[]}[] things that go when one of their sides goes, or the slab under their spot */
  constructor(arena, floor, pieces, intact) {
    this.arena = arena; this.L = arena.layout; this.floor = floor; this.pieces = pieces; this.intact = intact; this.group = arena.group;
    this.side = new THREE.MeshLambertMaterial({ color: '#a27fcb' });
    this.falling = []; this.slabs = []; this.rim = null; this.n = 0; this.strip = null; this.gone = [false, false, false, false];
    /** Hooks for dust and noise, set by whoever owns the effects. */
    this.onDust = null;
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.alarm = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, uniforms: { uTime: SHARED.uTime, uK: { value: 0 } },
      vertexShader: 'varying vec2 vP; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vP = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */`varying vec2 vP; uniform float uTime, uK;
        vec3 s2l(vec3 c){ return pow(c, vec3(2.2)); }
        vec2 h2(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
        void main(){
          vec2 q = vP * .95, i = floor(q), f = fract(q); float a = 9., b = 9.; // cracks run between the cells
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)), r = o + h2(i + o) - f; float d = dot(r, r); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
          float crack = 1. - smoothstep(.0, .02 + uK * .09, sqrt(b) - sqrt(a));
          float beat = step(.45, fract(uTime * (1.8 + uK * 3.5)));
          float bar = step(.5, fract((vP.x + vP.y) * .55 - uTime * .5));
          vec3 c = mix(s2l(vec3(1., .30, .20)), s2l(vec3(1., .86, .0)), bar); float al = (.16 + .30 * beat) * (.55 + .45 * uK);
          c = mix(c, vec3(.012, .0, .03), crack * step(.08, uK)); al = max(al, crack * step(.08, uK));
          gl_FragColor = vec4(c, al);
          #include <colorspace_fragment>
        }`,
    }));
    this.alarm.visible = false; this.alarm.position.y = 0.014; this.alarm.renderOrder = 1; this.group.add(this.alarm);
    this._floor(ROOF);
  }

  /** The solid part of the floor: one quad, cut to size. */
  _floor(b) {
    const { halfX: HX, halfZ: HZ } = this.L, p = this.floor.geometry.attributes.position, u = this.floor.geometry.attributes.uv;
    [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]].forEach(([x, z], i) => { p.setXYZ(i, x, 0, z); u.setXY(i, (x + HX) / (2 * HX), 1 - (z + HZ) / (2 * HZ)); });
    p.needsUpdate = u.needsUpdate = true; this.floor.geometry.computeBoundingSphere();
  }

  reset() {
    this._clearSlabs(); for (const f of this.falling) this._park(f); this.falling.length = 0;
    if (this.rim) { this.group.remove(this.rim); this.rim.geometry.dispose(); this.rim.children[0].geometry.dispose(); this.rim = null; }
    this.n = 0; this.strip = null; this.alarm.visible = false; this.gone.fill(false); this.apart = false;
    this.intact.forEach((o) => { o.visible = true; });
    for (const p of this.pieces) { p.down = false; for (const o of p.objects) { o.visible = !p.hidden; o.position.copy(o.userData.home ??= o.position.clone()); o.rotation.copy(o.userData.turn ??= o.rotation.clone()); } }
    this._floor(ROOF);
  }

  /** From one merged roof to its parts. Nobody can tell the difference. */
  _takeApart() {
    if (this.apart) return; this.apart = true;
    this.intact.forEach((o) => { o.visible = false; });
    for (const p of this.pieces) for (const o of p.objects) if (!p.down) o.visible = true;
  }

  _clearSlabs() { for (const s of this.slabs) { this.group.remove(s); s.geometry.dispose(); } this.slabs.length = 0; }

  /** Slabs of a strip as things of their own, exactly where the floor was. */
  _loosen(s) {
    const { slabX: SX, slabZ: SZ, halfX: HX, halfZ: HZ } = this.L;
    this._clearSlabs(); this._takeApart();
    for (let x = s.x0; x < s.x1 - 0.1; x += SX) for (let z = s.z0; z < s.z1 - 0.1; z += SZ) {
      const g = new THREE.BoxGeometry(SX, THICK, SZ).translate(0, -THICK / 2, 0), uv = g.attributes.uv, p = g.attributes.position, cx = x + SX / 2, cz = z + SZ / 2;
      for (let i = 8; i < 12; i++) uv.setXY(i, (cx + p.getX(i) + HX) / (2 * HX), 1 - (cz + p.getZ(i) + HZ) / (2 * HZ)); // the top keeps its paint
      const m = new THREE.Mesh(g, [this.side, this.side, this.floor.material, this.side, this.side, this.side]); m.position.set(cx, 0, cz); m.receiveShadow = m.castShadow = true; m.userData.seed = hash(cx, cz);
      this.group.add(m); this.slabs.push(m);
    }
  }

  _drop(o, delay, out, spin = 1) {
    const r = () => Math.random() - 0.5;
    this.falling.push({ o, delay, vx: out.x * (0.4 + Math.random() * 1.1), vy: -0.5 - Math.random(), vz: out.z * (0.4 + Math.random() * 1.1), rx: (out.z * 0.9 + r() * 0.7) * spin, ry: r() * 0.4 * spin, rz: (-out.x * 0.9 + r() * 0.7) * spin });
  }

  /** Puts something that fell back into storage. Slabs are thrown away. */
  _park(f) { f.o.visible = false; if (f.slab) { this.group.remove(f.o); f.o.geometry.dispose(); } }

  _fall(s) {
    const out = [{ x: 1, z: 0 }, { x: -1, z: 0 }, { x: 0, z: 1 }, { x: 0, z: -1 }][s.side]; this._takeApart();
    for (const m of this.slabs) { this._drop(m, m.userData.seed * 0.16, out); this.falling.at(-1).slab = true; }
    this.slabs.length = 0; this.gone[s.side] = true;
    for (const p of this.pieces) if (!p.down && (p.spot ? !ROOF.has(p.spot.x, p.spot.z) : p.sides.includes(s.side))) { p.down = true; for (const o of p.objects) this._drop(o, Math.random() * 0.12, out, p.light ? 2 : 0.6); }
    this.alarm.visible = false; this._floor(ROOF); this._brokenEdges();
    if (this.onDust) for (let i = 0; i < 26; i++) this.onDust(s.x0 + Math.random() * (s.x1 - s.x0), -0.2 - Math.random() * 3, s.z0 + Math.random() * (s.z1 - s.z0), 2.4);
  }

  /** Crumbled concrete and bent steel along every edge that used to be the middle. */
  _brokenEdges() {
    if (this.rim) { this.group.remove(this.rim); this.rim.geometry.dispose(); this.rim.children[0].geometry.dispose(); }
    const parts = [], tones = ['#d9c6ec', '#b898d8', '#9a78c4', '#c7aee2'];
    this.gone.forEach((on, k) => {
      if (!on) return;
      const a = k < 2 ? ROOF.z0 : ROOF.x0, b = k < 2 ? ROOF.z1 : ROOF.x1, at = [ROOF.x1, ROOF.x0, ROOF.z1, ROOF.z0][k], sg = k % 2 ? -1 : 1; let i = 0;
      const put = (g, along, off, y, c) => parts.push(paint(k < 2 ? g.translate(at + sg * off, y, along) : g.rotateY(Math.PI / 2).translate(along, y, at + sg * off), c));
      for (let t = a; t < b - 0.05; i++) { const w = Math.min(b - t, 0.32 + hash(i, k) * 0.55), dp = 0.16 + hash(i, k + 7) * 0.34, h = 0.28 + hash(i, k + 3) * 0.3; put(new THREE.BoxGeometry(dp, h, w * 0.97), t + w / 2, dp / 2 - 0.13, -h / 2 + 0.018, tones[Math.floor(hash(i, k + 5) * 4)]); if (hash(i, k + 9) < 0.42) put(new THREE.CylinderGeometry(0.025, 0.025, 0.7, 5).rotateZ(Math.PI / 2 + (hash(i, 2) - 0.7) * 0.9), t + w / 2, 0.36, -0.24 - hash(i, 4) * 0.2, '#7a2f4f'); t += w; }
      put(new THREE.BoxGeometry(0.07, 0.012, b - a), (a + b) / 2, -0.16, 0.012, '#2a0f4a'); // a crack to mark the line
    });
    const g = merge(parts.map((q) => { const n = q.index ? q.toNonIndexed() : q; n.deleteAttribute('uv'); return n; }));
    this.rim = new THREE.Mesh(g, this.arena.decorMat); this.rim.castShadow = this.rim.receiveShadow = true; this.rim.add(new THREE.Mesh(hull(g), INK)); this.group.add(this.rim);
  }

  update(dt) {
    if (ROOF.n < this.n || (ROOF.phase === 'whole' && this.apart)) this.reset();
    if (ROOF.phase === 'warn' && this.strip !== ROOF.strip && ROOF.n === this.n) { this.strip = ROOF.strip; this._loosen(this.strip); this._floor(this._inner(this.strip)); const s = this.strip; this.alarm.visible = true; this.alarm.scale.set(s.x1 - s.x0, 1, s.z1 - s.z0); this.alarm.position.x = (s.x0 + s.x1) / 2; this.alarm.position.z = (s.z0 + s.z1) / 2; }
    if (ROOF.n > this.n) { const known = this.strip && ROOF.n === this.n + 1 ? this.strip : null; this.n = ROOF.n; if (known) this._fall(known); else this._catchUp(); this.strip = null; }
    if (this.slabs.length) {
      const calm = ROOF.phase !== 'warn'; // the match ended first: everything settles
      const k = calm ? 0 : Math.min(1, Math.max(0, 1 - ROOF.t / 2.4)), t = SHARED.uTime.value; this.alarm.material.uniforms.uK.value = k;
      if (calm) { this._clearSlabs(); this._floor(ROOF); this.alarm.visible = false; this.strip = null; }
      for (const m of this.slabs) { const s = m.userData.seed * 40, j = 0.004 + k * k * 0.035; m.position.y = -0.002 - k * k * 0.05 + Math.sin(t * 47 + s) * j; m.rotation.x = Math.sin(t * 41 + s * 3) * j * 0.35; m.rotation.z = Math.sin(t * 37 + s * 5) * j * 0.35; }
      if (this.onDust && this.strip && Math.random() < dt * (6 + k * 26)) { const s = this.strip; this.onDust(s.x0 + Math.random() * (s.x1 - s.x0), 0.05, s.z0 + Math.random() * (s.z1 - s.z0), 0.6); }
    }
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i]; if ((f.delay -= dt) > 0) continue;
      f.vy -= 18 * dt; const p = f.o.position, r = f.o.rotation; p.x += f.vx * dt; p.y += f.vy * dt; p.z += f.vz * dt; r.x += f.rx * dt; r.y += f.ry * dt; r.z += f.rz * dt;
      if (p.y > BREAK - 0.5 && p.y > (f.o.userData.home?.y ?? 0) + BREAK) continue;
      if (this.onDust) for (let k = 0; k < 3; k++) this.onDust(p.x + (Math.random() - 0.5) * 2.4, BREAK + 0.8, p.z + (Math.random() - 0.5) * 2.4, 2.8);
      this._park(f); this.falling.splice(i, 1);
    }
  }

  _inner(s) { const b = { x0: ROOF.x0, x1: ROOF.x1, z0: ROOF.z0, z1: ROOF.z1 }; if (s.side === 0) b.x1 = s.x0; else if (s.side === 1) b.x0 = s.x1; else if (s.side === 2) b.z1 = s.z0; else b.z0 = s.z1; return b; }

  /** Somebody joined, or came back, after the fact: no show, just the result. */
  _catchUp() {
    const { halfX: HX, halfZ: HZ } = this.L;
    this._clearSlabs(); this._takeApart(); this.alarm.visible = false; this.gone = [ROOF.x1 < HX, ROOF.x0 > -HX, ROOF.z1 < HZ, ROOF.z0 > -HZ];
    for (const p of this.pieces) if (p.spot ? !ROOF.has(p.spot.x, p.spot.z) : p.sides.some((s) => this.gone[s])) { p.down = true; for (const o of p.objects) o.visible = false; }
    this._floor(ROOF); this._brokenEdges();
  }
}
