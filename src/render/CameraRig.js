import * as THREE from 'three';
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
    this.shot = null;
  }

  /** Cinematic shot {pos, look, fov?, rate?}; null returns to gameplay framing. */
  setShot(shot, cut = false) {
    this.shot = shot;
    if (cut && shot) { this.pos.copy(shot.pos); this.look.copy(shot.look); if (shot.fov) { this.camera.fov = shot.fov; this.camera.updateProjectionMatrix(); } }
  }

  shake(amount, dx = 0, dz = 0) {
    if (!this.shakeOn) return;
    this.trauma = Math.min(1, this.trauma + amount);
    this.kick.x += dx * amount * 0.5; this.kick.z += dz * amount * 0.5;
  }

  update(dt, chars, focusId) {
    this.t += dt;
    let fov = 44, rate = 4.5;
    if (this.shot) {
      want.copy(this.shot.pos); look.copy(this.shot.look); fov = this.shot.fov ?? 40; rate = this.shot.rate ?? 2.6;
    } else if (chars) {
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
