import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { ARENA } from '../sim/arenaLayout.js';
import { PALETTE as P } from './palette.js';

const N = 168, M = 10, FLY = 1.5, STEP = 1 / 90; // pieces along and around, seconds until all the air is out

/** The inflatable ring around the roof: wobbles where somebody hits it, blinks and sags while it leaks, and flops over the edge once the air is out. */
export class Bumper {
  constructor(material) {
    this.group = new THREE.Group(); this.r = CONFIG.bumper.radius;
    // rounded rectangle, by arc length
    const X = ARENA.halfX - this.r, Z = ARENA.halfZ - this.r, R = 1.3, a = 2 * (X - R), b = 2 * (Z - R), q = Math.PI / 2 * R, total = 2 * a + 2 * b + 4 * q;
    this.at = Array.from({ length: N }, (_, i) => {
      let s = (i / N) * total; const turn = (cx, cz, from) => { const w = from + s / R; return { x: cx + Math.sin(w) * R, z: cz + Math.cos(w) * R, nx: Math.sin(w), nz: Math.cos(w) }; }, H = Math.PI / 2;
      if (s < a) return { x: -X + R + s, z: Z, nx: 0, nz: 1 }; s -= a; if (s < q) return turn(X - R, Z - R, 0); s -= q;
      if (s < b) return { x: X, z: Z - R - s, nx: 1, nz: 0 }; s -= b; if (s < q) return turn(X - R, -Z + R, H); s -= q;
      if (s < a) return { x: X - R - s, z: -Z, nx: 0, nz: -1 }; s -= a; if (s < q) return turn(-X + R, -Z + R, 2 * H); s -= q;
      if (s < b) return { x: -X, z: -Z + R + s, nx: -1, nz: 0 }; s -= b; return turn(-X + R, Z - R, 3 * H);
    });
    this.push = new Float32Array(N); this.vel = new Float32Array(N);
    const quads = N * M * 6, g = this.geo = new THREE.BufferGeometry(), col = new Float32Array(quads * 3), c = new THREE.Color(), tones = [P.pink, P.ivory];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(quads * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(quads * 3), 3));
    for (let i = 0, k = 0; i < N; i++) { c.set(tones[Math.floor(i / 4) % 2]); for (let j = 0; j < M * 6; j++, k += 3) { col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b; } }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.inkGeo = new THREE.BufferGeometry(); this.inkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(quads * 3), 3));
    this.mesh = new THREE.Mesh(g, material); this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.ink = new THREE.Mesh(this.inkGeo, new THREE.MeshBasicMaterial({ color: P.black, side: THREE.BackSide }));
    this.mesh.frustumCulled = this.ink.frustumCulled = false; this.group.add(this.mesh, this.ink); this.group.visible = false;
    this.air = 0; this.airV = 0; this.gone = -1; this.on = false; this.t = 0; this.leak = 0; this.leakT = 0;
  }

  reset() { this.on = false; this.air = this.airV = 0; this.gone = -1; this.group.visible = false; this.push.fill(0); this.vel.fill(0); this.group.position.set(0, 0, 0); this.group.rotation.set(0, 0, 0); this.group.scale.set(1, 1, 1); }

  /** Somebody bounced here. */
  hit(x, z, power) {
    let best = 0, bd = 1e9; this.at.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = i; } });
    for (let k = -9; k <= 9; k++) this.vel[(best + k + N) % N] += Math.exp(-k * k / 14) * Math.min(14, 3 + power * 1.3);
  }

  /** @param on should it be up?  @param leak 0..1, how much air has escaped already */
  update(dt, on, leak = 0) {
    this.leak = on ? leak : 0;
    if (on && !this.on) { this.reset(); this.on = true; this.group.visible = true; }
    if (!on && this.on) { this.on = false; this.gone = 0; this.spin = (Math.random() - 0.5) * 1.6; }
    if (!this.group.visible) return;
    // Stiff springs: with long steps, on a slow computer, they would tear the ring to shreds.
    const n = Math.min(12, Math.max(1, Math.ceil(dt / STEP))), h = Math.min(dt, 12 * STEP) / n;
    for (let i = 0; i < n && this.group.visible; i++) this._step(h);
    if (!this.group.visible) return;
    const blink = this.leak > 0 ? 0.5 - 0.5 * Math.cos(this.leakT * 15.7) : 0; // two and a half times a second: urgent, and safe to look at
    this.mesh.material.color.setRGB(1, 1 - blink * 0.42, 1 - blink * 0.95); this._shape();
  }

  _step(dt) {
    this.t += dt;
    this.leakT = this.leak > 0 ? this.leakT + dt : 0;
    if (this.on) {
      if (this.leak > 0) for (let i = 0; i < N; i++) this.vel[i] += Math.sin(i * 0.55 + this.t * 31) * 26 * dt * (0.5 + this.leak);
      this.airV += ((1 - this.leak * 0.3 - this.air) * 130 - this.airV * 11) * dt; this.air += this.airV * dt;
    } else { // out goes the air, over the edge goes the ring. Never up: it would pass right in front of the camera
      this.gone += dt; const k = this.gone / FLY; if (k >= 1) { this.reset(); return; }
      this.air = Math.max(0.12, (1 - Math.min(1, k * 2.2)) ** 0.7); const G = this.group, out = Math.min(1, k * 2.6), fall = Math.max(0, k - 0.3);
      G.scale.set(1 + out * 0.16, 1, 1 + out * 0.2); G.position.y = -fall * fall * 40 + Math.sin(this.t * 23) * 0.1 * (1 - k); G.rotation.y = this.spin * 0.05 * out;
      for (let i = 0; i < N; i++) this.vel[i] += Math.sin(i * 0.9 + this.t * 60) * 60 * dt * (0.4 + k);
    }
    const { push: u, vel: v } = this;
    for (let i = 0; i < N; i++) { const l = u[(i + N - 1) % N], r = u[(i + 1) % N]; v[i] += ((l + r - 2 * u[i]) * 420 - u[i] * 150 - v[i] * 6.5) * dt; }
    for (let i = 0; i < N; i++) u[i] = Math.max(-0.7, Math.min(1.1, u[i] + v[i] * dt));
  }

  _shape() {
    const p = this.geo.attributes.position, n = this.geo.attributes.normal, q = this.inkGeo.attributes.position, r = Math.max(0.02, this.r * this.air), ring = [];
    for (let i = 0; i < N; i++) { const a = this.at[i], w = this.push[i], fat = r * (1 + Math.abs(w) * 0.12), tall = r * (1 - Math.min(0.35, Math.abs(w) * 0.3)); for (let j = 0; j < M; j++) { const t = (j / M) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), off = c * fat + w; ring.push([a.x + a.nx * off, tall + s * tall, a.z + a.nz * off, a.nx * c, s, a.nz * c, a.x + a.nx * (off + c * 0.045), tall + s * (tall + 0.045), a.z + a.nz * (off + c * 0.045)]); } }
    let k = 0; const put = (v) => { p.array.set([v[0], v[1], v[2]], k); n.array.set([v[3], v[4], v[5]], k); q.array.set([v[6], v[7], v[8]], k); k += 3; };
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const A = ring[i * M + j], B = ring[((i + 1) % N) * M + j], C = ring[((i + 1) % N) * M + (j + 1) % M], D = ring[i * M + (j + 1) % M]; put(A); put(B); put(C); put(A); put(C); put(D); }
    p.needsUpdate = n.needsUpdate = q.needsUpdate = true;
  }
}
