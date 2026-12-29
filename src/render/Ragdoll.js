import * as THREE from 'three';
import { ARENA } from '../sim/arenaLayout.js';
import { clamp } from '../sim/math.js';

const STEP = 1 / 120, V = () => new THREE.Vector3();
const a = V(), b = V(), d = V(), axis = V();
/** arm, arm, leg, leg: upper and lower length, radius of what hangs at the end */
const SPEC = [[0.34, 0.34, 0.17], [0.34, 0.34, 0.17], [0.2, 0.22, 0.14], [0.2, 0.22, 0.14]];
const BOXES = [...ARENA.solids, ...ARENA.barriers.map((q) => ({ x: q.x, y: q.hy, z: q.z, hx: q.hx, hy: q.hy, hz: q.hz }))];

/** Shoulder/hip (carried by the body), elbow/knee and hand/foot, as two swinging weights. */
class Limb {
  constructor([l1, l2, r]) {
    this.l1 = l1; this.l2 = l2; this.r = r;
    this.root = V(); this.mid = V(); this.end = V(); this.vm = V(); this.ve = V();
    this.root0 = V(); this.goal = V(); this.goal0 = V(); this.knee = V(); this.knee0 = V();
    /** 0 = pure animation, 1 = pure physics */
    this.limp = 0;
    /** seconds until the muscles answer again after a knock */
    this.numb = 0;
    this.pinned = false;
  }
}

/**
 * Partial active ragdoll. The rigid body in the simulation carries the torso;
 * every arm and leg is a small physical chain of its own, pulled towards the
 * animated pose by muscles. Strong muscles reproduce the animation exactly,
 * weak ones let gravity, momentum, the floor and other people's fists win.
 *
 * Pure presentation: it reads the match and never writes to it, so it costs
 * the server nothing and cannot disagree between players.
 */
export class Ragdoll {
  constructor() { this.limbs = SPEC.map((s) => new Limb(s)); this.first = true; }

  reset() { this.first = true; for (const l of this.limbs) { l.limp = l.numb = 0; l.pinned = false; } }

  /** Something hit the body at world point p with velocity change (x, y, z): the closest limbs fly furthest. */
  knock(p, x, y, z, numb) {
    for (const l of this.limbs) {
      const k = Math.exp(-l.end.distanceToSquared(p) * 1.6), w = 0.35 + 0.65 * k;
      l.ve.x += x * w * 1.5; l.ve.y += y * w * 1.5; l.ve.z += z * w * 1.5; l.vm.x += x * w; l.vm.y += y * w; l.vm.z += z * w;
      l.numb = Math.max(l.numb, numb * (0.45 + 0.55 * k));
    }
  }

  /**
   * @param dt       seconds
   * @param strength muscle strength per limb, 0..1
   * @param g        gravity {x, y, z}: sideways gravity pulls loose arms sideways too
   * @param body     {pos, up, half, r} the torso as a capsule
   * Roots, goals and knees of all limbs must be set (world space) before the call.
   */
  step(dt, strength, g, body) {
    if (this.first) {
      for (const l of this.limbs) { l.mid.copy(l.knee); l.end.copy(l.goal); l.vm.set(0, 0, 0); l.ve.set(0, 0, 0); l.root0.copy(l.root); l.goal0.copy(l.goal); l.knee0.copy(l.knee); }
      this.first = false;
    }
    const n = clamp(Math.ceil(dt / STEP), 1, 10), h = dt / n;
    this.limbs.forEach((l, i) => {
      l.numb = Math.max(0, l.numb - dt);
      const want = 1 - strength[i] * (1 - 0.92 * Math.min(1, l.numb / 0.22));
      l.limp += (want - l.limp) * (want > l.limp ? 1 - Math.exp(-dt * 45) : 1 - Math.exp(-dt * 7)); // gives way at once, recovers slowly
      if (l.root.distanceToSquared(l.root0) > 4) { l.mid.copy(l.knee); l.end.copy(l.goal); l.root0.copy(l.root); l.goal0.copy(l.goal); l.knee0.copy(l.knee); l.vm.set(0, 0, 0); l.ve.set(0, 0, 0); } // respawned
      if (l.pinned || l.limp < 0.03) { // animation is in charge; remember the speed for when it is not
        if (dt > 1e-4) { l.ve.subVectors(l.goal, l.end).multiplyScalar(1 / dt).clampLength(0, 16); l.vm.subVectors(l.knee, l.mid).multiplyScalar(1 / dt).clampLength(0, 12); }
        l.end.copy(l.goal); l.mid.copy(l.knee);
      } else if (dt > 1e-4) this._simulate(l, h, n, dt, g, body);
      l.root0.copy(l.root); l.goal0.copy(l.goal); l.knee0.copy(l.knee);
    });
  }

  _simulate(l, h, n, dt, g, body) {
    const m = 1 - l.limp, k = 1500 * Math.pow(m, 2.1), c = 1.15 * Math.sqrt(k) + 1.4, give = 1.12 + 0.5 * m;
    const gx = (l.goal.x - l.goal0.x) / dt, gy = (l.goal.y - l.goal0.y) / dt, gz = (l.goal.z - l.goal0.z) / dt; // the pose itself moves
    for (let s = 1; s <= n; s++) {
      const f = s / n; a.lerpVectors(l.root0, l.root, f);
      for (const [p, v, from, to] of [[l.mid, l.vm, l.knee0, l.knee], [l.end, l.ve, l.goal0, l.goal]]) {
        b.lerpVectors(from, to, f);
        v.x += (g.x + k * (b.x - p.x) - c * (v.x - gx * m)) * h; v.y += (g.y + k * (b.y - p.y) - c * (v.y - gy * m)) * h; v.z += (g.z + k * (b.z - p.z) - c * (v.z - gz * m)) * h;
        v.clampLength(0, 30);
      }
      const mx = l.mid.x, my = l.mid.y, mz = l.mid.z, ex = l.end.x, ey = l.end.y, ez = l.end.z;
      l.mid.addScaledVector(l.vm, h); l.end.addScaledVector(l.ve, h);
      for (let it = 0; it < 3; it++) {
        // rubber bones: free to fold, reluctant to stretch
        d.subVectors(l.mid, a); let len = d.length(); if (len > l.l1 * give) l.mid.copy(a).addScaledVector(d, l.l1 * give / len); else if (len < l.l1 * 0.5 && len > 1e-4) l.mid.copy(a).addScaledVector(d, l.l1 * 0.5 / len);
        d.subVectors(l.end, l.mid); len = d.length(); const max = l.l2 * give, min = l.l2 * 0.55;
        if (len > max) { const q = (len - max) / len; l.end.addScaledVector(d, -q * 0.75); l.mid.addScaledVector(d, q * 0.25); } else if (len < min && len > 1e-4) { const q = (len - min) / len; l.end.addScaledVector(d, -q * 0.6); l.mid.addScaledVector(d, q * 0.4); }
      }
      const hit = this._collide(l.end, l.r, body); this._collide(l.mid, 0.09, body);
      l.vm.set((l.mid.x - mx) / h, (l.mid.y - my) / h, (l.mid.z - mz) / h); l.ve.set((l.end.x - ex) / h, (l.end.y - ey) / h, (l.end.z - ez) / h);
      if (hit) { l.ve.x *= 0.72; l.ve.z *= 0.72; } // hands and feet drag along the floor
    }
  }

  /** Roof, walls, kerbs and the owner's own belly. */
  _collide(p, r, body) {
    let floor = false;
    if (Math.abs(p.x) < ARENA.halfX && Math.abs(p.z) < ARENA.halfZ && p.y < r && p.y > -0.5) { p.y = r; floor = true; }
    if (p.y < 2.6) for (const s of BOXES) {
      const x = p.x - s.x, y = p.y - s.y, z = p.z - s.z, ox = s.hx + r - Math.abs(x), oy = s.hy + r - Math.abs(y), oz = s.hz + r - Math.abs(z);
      if (ox <= 0 || oy <= 0 || oz <= 0) continue;
      if (oy < ox && oy < oz) p.y += Math.sign(y) * oy; else if (ox < oz) p.x += Math.sign(x) * ox; else p.z += Math.sign(z) * oz;
      floor = true;
    }
    d.subVectors(p, body.pos); const t = clamp(d.dot(body.up), -body.half, body.half); axis.copy(body.pos).addScaledVector(body.up, t);
    d.subVectors(p, axis); const l = d.length(), R = body.r + r * 0.55;
    if (l < R && l > 1e-4) p.addScaledVector(d, (R - l) / l);
    return floor;
  }
}
