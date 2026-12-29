import * as THREE from 'three';
import { ARENA } from '../sim/arenaLayout.js';
import { clamp } from '../sim/math.js';

const want = new THREE.Vector3(), look = new THREE.Vector3();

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
  }

  /** Cinematic shot {pos, look, fov?, rate?}; null returns to gameplay framing. */
  setShot(shot, cut = false) {
    this.shot = shot; this.nextShot = null;
    if (cut && shot) { this.pos.copy(shot.pos); this.look.copy(shot.look); if (shot.fov) { this.camera.fov = shot.fov; this.camera.updateProjectionMatrix(); } }
  }

  /** Follow the current shot with another one after `delay` seconds. */
  thenShot(shot, delay) { this.nextShot = { shot, t: delay }; }

  /** The closer the local player gets to an edge, the more of the abyss behind it comes into view. */
  _leanTo(c, dt) {
    let x = 0, z = 0;
    if (c && c.active) {
      const near = (d) => { const k = clamp(1 - (d - 0.5) / 2.6, 0, 1); return k * k * (3 - 2 * k); };
      x = near(ARENA.halfX - c.pos.x) - near(ARENA.halfX + c.pos.x); z = near(ARENA.halfZ - c.pos.z) - near(ARENA.halfZ + c.pos.z);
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
      const p = this.fall, back = p.z < -ARENA.halfZ + 0.5;
      want.set(p.x * 1.02, 9.4, p.z + (back ? 1.3 : 2.8)); look.set(p.x, Math.min(p.y, -2), p.z);
      fov = 54; rate = 3.6;
    } else if (chars) {
      this._leanTo(chars[focusId], dt);
      let sx = 0, sz = 0, w = 0, x0 = 99, x1 = -99, z0 = 99, z1 = -99;
      for (const c of chars) {
        if (!c.active || c.pos.y < -1.2) continue; // eliminated and falling players leave the frame
        const k = c.id === focusId ? 2.2 : 1;
        const x = clamp(c.pos.x, -9, 9), z = clamp(c.pos.z, -7, 7);
        sx += x * k; sz += z * k; w += k; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      }
      if (w) {
        const f = 1 - Math.exp(-dt * 3.2);
        this.focus.x += (clamp(sx / w, -4.5, 4.5) - this.focus.x) * f; this.focus.z += (clamp(sz / w, -3.2, 3.2) - this.focus.z) * f;
        const aspect = this.camera.aspect;
        const need = Math.max((x1 - x0) / Math.min(1.9, aspect) * 0.98, (z1 - z0) * 1.15) + 6.6;
        const d = clamp(need, 10.6, 16.6) * (aspect < 1.4 ? 1.4 / aspect : 1);
        this.dist += (d - this.dist) * (1 - Math.exp(-dt * 1.6));
      }
      const D = this.dist * this.distScale;
      want.set(this.focus.x * 0.9, D * 0.46 + 0.6, this.focus.z + D * 0.88);
      look.set(this.focus.x * 0.96, 1.15 + D * 0.04, this.focus.z - 1.2);
      const L = this.lean, back = Math.max(0, -L.z), front = Math.max(0, L.z), side = Math.abs(L.x);
      want.x += L.x * 1.5; look.x += L.x * 1.9; want.y += L.y * 1.1 + back * 1.6; want.z -= back * 1.4;
      look.y -= side * 0.7 + back * 1.5 + front * 0.5; look.z += front * 1.7;
      rate = 7;
    } else return;
    const k = 1 - Math.exp(-dt * rate);
    this.pos.lerp(want, k); this.look.lerp(look, k);
    const cam = this.camera;
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * k; cam.updateProjectionMatrix(); }
    cam.position.copy(this.pos); cam.lookAt(this.look);
    if (this.trauma > 0 || this.kick.lengthSq() > 1e-6) {
      const s = this.trauma * this.trauma * 0.34, t = this.t * 38;
      cam.position.x += Math.sin(t * 1.1) * s + this.kick.x; cam.position.y += Math.sin(t * 1.37 + 2) * s; cam.position.z += this.kick.z;
      cam.rotation.z += Math.sin(t * 0.93 + 4) * s * 0.06;
      this.trauma = Math.max(0, this.trauma - dt * 2.6); this.kick.multiplyScalar(Math.exp(-dt * 11));
    }
  }
}
