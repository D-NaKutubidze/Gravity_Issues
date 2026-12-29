import * as THREE from 'three';
import { ROOF } from './liveRoof.js';
import { clamp } from '../sim/math.js';

const want = new THREE.Vector3(), look = new THREE.Vector3(), aim = new THREE.Vector3();
/** A strong throw: seconds to zoom in, until when to stay, to widen again. */
const CHASE_IN = 0.14, CHASE_HOLD = 0.5, CHASE_OUT = 0.45;

/**
 * Shared arena camera. Heading never changes during play, so WASD always means
 * the same thing. Only framing and distance react to the fight.
 */
export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.focus = new THREE.Vector3(); this.dist = 15; this.pos = new THREE.Vector3(0, 8, 14); this.look = new THREE.Vector3();
    this.shakeOn = true; this.trauma = 0; this.kick = new THREE.Vector3(); this.distScale = 1; this.t = 0;
    this.shot = null; this.nextShot = null;
    /** Position of the local player while they are falling: the camera leans out after them. */
    this.fall = null;
    this.lean = new THREE.Vector3(); // how much of the drop to show, by direction; y = overall
    this.fov = 44; // before the short effects below
    /** Two fighters left: come closer. */
    this.duel = false;
    this.see = { x: 0, z: 0 }; // towards the strip that is about to fall
    this.high = 0; // how far above the roof everybody is
    this.jolt = 0; this.joltX = 0; this.joltZ = 0;
    this.chase = null;
  }

  /** Forget every short effect, for a new match or a new screen. */
  calm() { this.duel = false; this.high = 0; this.see.x = this.see.z = 0; this.jolt = 0; this.chase = null; this.fall = null; this.lean.set(0, 0, 0); }

  /** A heavy blow landed at x, z: the lens snaps in and lets go again, a third of a second in all. */
  punch(k, x, z) {
    if (!this.shakeOn || k <= this.jolt) return;
    this.jolt = k; this.joltX = clamp(x - this.look.x, -4, 4) * 0.16; this.joltZ = clamp(z - this.look.z, -4, 4) * 0.16;
  }

  /** Zoom in on something that flies, stay with it for a moment, then widen. `pos` is read live. */
  follow(pos, k) { if (this.shakeOn && !(this.chase && this.chase.k > k && this.chase.t < 0.5)) this.chase = { pos, k, t: 0 }; }

  /** Cinematic shot {pos, look, fov?, rate?}; null returns to gameplay framing. */
  setShot(shot, cut = false) {
    this.shot = shot; this.nextShot = null;
    if (cut && shot) { this.pos.copy(shot.pos); this.look.copy(shot.look); if (shot.fov) this.fov = shot.fov; }
  }

  /** Follow the current shot with another one after `delay` seconds. */
  thenShot(shot, delay) { this.nextShot = { shot, t: delay }; }

  /** The closer the local player gets to an edge, the more of the abyss behind it comes into view. */
  _leanTo(c, dt) {
    let x = 0, z = 0;
    if (c && c.active) {
      const near = (d) => { const k = clamp(1 - (d - 0.5) / 2.6, 0, 1); return k * k * (3 - 2 * k); };
      x = near(ROOF.x1 - c.pos.x) - near(c.pos.x - ROOF.x0); z = near(ROOF.z1 - c.pos.z) - near(c.pos.z - ROOF.z0);
    }
    const k = 1 - Math.exp(-dt * 3), L = this.lean;
    L.x += (x - L.x) * k; L.z += (z - L.z) * k; L.y += (Math.max(Math.abs(x), Math.abs(z)) - L.y) * k;
  }

  shake(amount, dx = 0, dz = 0) {
    if (!this.shakeOn) return;
    this.trauma = Math.min(1, this.trauma + amount);
    this.kick.x += dx * amount * 0.5; this.kick.z += dz * amount * 0.5;
  }

  update(dt, chars, focusId) {
    this.t += dt;
    let fov = 44, rate = 4.5;
    if (this.nextShot && (this.nextShot.t -= dt) <= 0) this.setShot(this.nextShot.shot);
    if (this.shot) {
      want.copy(this.shot.pos); look.copy(this.shot.look); fov = this.shot.fov ?? 40; rate = this.shot.rate ?? 2.6;
    } else if (chars && this.fall && this.shakeOn) {
      const p = this.fall, back = p.z < ROOF.z0 + 0.5;
      want.set(p.x * 1.02, 9.4, p.z + (back ? 1.3 : 2.8)); look.set(p.x, Math.min(p.y, -2), p.z);
      fov = 54; rate = 3.6;
    } else if (chars) {
      this._leanTo(chars[focusId], dt);
      let sx = 0, sz = 0, w = 0, n = 0, x0 = 99, x1 = -99, z0 = 99, z1 = -99, top = 0, high = 0;
      const wide = this.duel || this.high > 0.5 ? 3 : 0; // the last two are worth a look past the edge
      for (const c of chars) {
        if (!c.active || c.pos.y < -1.2) continue; // eliminated and falling players leave the frame
        const k = c.id === focusId && !this.duel ? 2.2 + Math.min(this.high, 5) * 0.9 : 1; n++;
        const x = clamp(c.pos.x, -9 - wide, 9 + wide), z = clamp(c.pos.z, -7 - wide, 7 + wide);
        top = Math.max(top, c.pos.y - 1.5); high += Math.max(0, c.pos.y - 2.4) * k;
        sx += x * k; sz += z * k; w += k; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      }
      if (w) {
        const f = 1 - Math.exp(-dt * 3.2);
        this.focus.x += (clamp(sx / w, -4.5 - wide, 4.5 + wide) - this.focus.x) * f;
        // Close up, whoever stands nearer to the camera is the first to drop out of the picture.
        this.focus.z += ((this.duel ? clamp(sz / w * 0.4 + z1 * 0.6, -4.5, 7) : clamp(sz / w, -3.2, 3.2)) - this.focus.z) * f;
        const aspect = this.camera.aspect;
        const need = Math.max((x1 - x0) / Math.min(1.9, aspect) * 0.98, (z1 - z0) * 1.15) + (this.duel ? 4.9 + Math.min(top, 3) * 1.5 : 6.6);
        // One of two is on the way back: wait for them instead of closing in on the other.
        const d = clamp(need, this.duel ? (n > 1 ? 8 : 11) : 10.6, 16.6) * (aspect < 1.4 ? 1.4 / aspect : 1);
        this.dist += (d - this.dist) * (1 - Math.exp(-dt * (this.duel && d > this.dist ? 5 : 1.6))); // close in slowly, back off at once
      }
      // A part of the roof is about to go: whoever looks at the screen has to see which one.
      const s = ROOF.phase === 'warn' ? ROOF.strip : null, see = this.see, ks = 1 - Math.exp(-dt * (s ? 4 : 1.8)), side = s ? s.side : -1;
      see.x += ((side === 0 ? 1 : side === 1 ? -1 : 0) - see.x) * ks; see.z += ((side === 2 ? 1 : side === 3 ? -1 : 0) - see.z) * ks;
      this.high += ((w ? (high / w) * 0.45 + Math.max(0, top - 0.9) * 0.75 : 0) - this.high) * (1 - Math.exp(-dt * 3.4));
      const D = this.dist * this.distScale + this.high * 1.05, H = this.high; // the whole party in the air: back off, rise, and keep the roof in sight for the landing
      want.set(this.focus.x * 0.9, D * 0.46 + 0.6, this.focus.z + D * 0.88);
      look.set(this.focus.x * 0.96, 1.15 + D * 0.04, this.focus.z - 1.2);
      want.y += H * 0.62; look.y += H * 0.6;
      const front = Math.max(0, see.z), far = Math.max(0, -see.z), beside = Math.abs(see.x);
      want.x += see.x * 1.1; look.x += see.x * 1.7; want.y += front * 2.2 + beside * 0.9 + far * 0.4; want.z += front * 3.3 + beside * 1.5 + far * 0.6; look.z += front * 1.9; look.y -= front * 0.4;
      const L = this.lean, back = Math.max(0, -L.z), near = Math.max(0, L.z), out = Math.abs(L.x);
      want.x += L.x * 1.5; look.x += L.x * 1.9; want.y += L.y * 1.1 + back * 1.6; want.z -= back * 1.4;
      look.y -= out * 0.7 + back * 1.5 + near * 0.5; look.z += near * 1.7;
      rate = 7;
    } else return;
    const k = 1 - Math.exp(-dt * rate);
    this.pos.lerp(want, k); this.look.lerp(look, k);
    this.fov += (fov - this.fov) * k;
    const cam = this.camera; let lens = 1;
    aim.copy(this.look);
    if (this.jolt > 0) {
      lens -= this.jolt * 0.1; aim.x += this.joltX * this.jolt; aim.z += this.joltZ * this.jolt;
      this.jolt = this.jolt < 0.02 ? 0 : this.jolt * Math.exp(-dt * 11);
    }
    const c = this.chase;
    if (c) {
      c.t += dt;
      const e = c.t < CHASE_IN ? c.t / CHASE_IN : 1 - clamp((c.t - CHASE_HOLD) / CHASE_OUT, 0, 1), s = c.k * e * e * (3 - 2 * e);
      lens *= 1 - 0.24 * s; aim.x += clamp(c.pos.x - aim.x, -8, 8) * 0.42 * s; aim.y += clamp(c.pos.y - aim.y, -3, 3) * 0.3 * s; aim.z += clamp(c.pos.z - aim.z, -6, 6) * 0.3 * s;
      if (c.t > CHASE_HOLD + CHASE_OUT || this.shot) this.chase = null;
    }
    if (Math.abs(cam.fov - this.fov * lens) > 0.02) { cam.fov = this.fov * lens; cam.updateProjectionMatrix(); }
    cam.position.copy(this.pos); cam.lookAt(aim);
    if (this.trauma > 0 || this.kick.lengthSq() > 1e-6) {
      const s = this.trauma * this.trauma * 0.34, t = this.t * 38;
      cam.position.x += Math.sin(t * 1.1) * s + this.kick.x; cam.position.y += Math.sin(t * 1.37 + 2) * s; cam.position.z += this.kick.z;
      cam.rotation.z += Math.sin(t * 0.93 + 4) * s * 0.06;
      this.trauma = Math.max(0, this.trauma - dt * 2.6); this.kick.multiplyScalar(Math.exp(-dt * 11));
    }
  }
}
