import * as THREE from 'three';
import { BTN, makeCommand } from '../sim/command.js';

const KEYS = { Space: BTN.JUMP, KeyJ: BTN.LIGHT, KeyK: BTN.HEAVY, KeyE: BTN.GRAB, ShiftLeft: BTN.DASH, ShiftRight: BTN.DASH, KeyQ: BTN.BLOCK };
const MOVE = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
const MOUSE = { 0: BTN.LIGHT, 2: BTN.HEAVY };

/** Turns keyboard + mouse into the same command structure the bots produce. */
export class InputManager {
  constructor(canvas, camera) {
    this.camera = camera; this.cmd = makeCommand();
    this.keys = new Set(); this.held = 0; this.latched = 0;
    this.mouse = new THREE.Vector2(); this.mouseMode = false; this.enabled = false;
    this.ray = new THREE.Raycaster(); this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.7); this.hit = new THREE.Vector3(); this.fwd = new THREE.Vector3();
    addEventListener('keydown', (e) => {
      if (!this.enabled || e.ctrlKey || e.metaKey) return;
      if (KEYS[e.code] || MOVE[e.code]) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      const b = KEYS[e.code];
      if (b) { this.latched |= b; if (b === BTN.LIGHT || b === BTN.HEAVY) this.mouseMode = false; }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('mousemove', (e) => {
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 1) this.mouseMode = true;
      this.mouse.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      this.mouseMode = true; this.latched |= MOUSE[e.button] ?? 0;
      e.preventDefault();
    });
    addEventListener('contextmenu', (e) => { if (e.target.tagName !== 'INPUT') e.preventDefault(); });
    addEventListener('blur', () => this.clear());
  }

  /** Which way is a direction on the ground, seen from the camera? x right, y up; and the keys that lead there. */
  toward(dx, dz) {
    this.camera.getWorldDirection(this.fwd);
    const l = Math.hypot(this.fwd.x, this.fwd.z) || 1, fx = this.fwd.x / l, fz = this.fwd.z / l, n = Math.hypot(dx, dz) || 1, x = (dz * fx - dx * fz) / n, y = (dx * fx + dz * fz) / n;
    return { x, y, keys: [y > 0.38 ? 'W' : y < -0.38 ? 'S' : '', x > 0.38 ? 'D' : x < -0.38 ? 'A' : ''].filter(Boolean) };
  }

  clear() { this.keys.clear(); this.latched = 0; }

  /** @param pos the controlled character's position, used for mouse aiming */
  sample(pos) {
    const c = this.cmd;
    let x = 0, y = 0;
    for (const k in MOVE) if (this.keys.has(k)) { x += MOVE[k][0]; y += MOVE[k][1]; }
    x = Math.sign(x); y = Math.sign(y);
    // Camera-relative on the ground plane
    this.camera.getWorldDirection(this.fwd);
    const l = Math.hypot(this.fwd.x, this.fwd.z) || 1, fx = this.fwd.x / l, fz = this.fwd.z / l, n = Math.hypot(x, y) || 1;
    c.mx = (fx * y - fz * x) / n; c.mz = (fz * y + fx * x) / n;
    c.aim = null;
    if (this.mouseMode && pos) {
      this.ray.setFromCamera(this.mouse, this.camera);
      if (this.ray.ray.intersectPlane(this.plane, this.hit)) {
        const dx = this.hit.x - pos.x, dz = this.hit.z - pos.z;
        if (dx * dx + dz * dz > 0.09) c.aim = Math.atan2(dx, dz);
      }
    }
    let b = this.latched; this.latched = 0;
    for (const k in KEYS) if (this.keys.has(k)) b |= KEYS[k];
    c.buttons = b;
    return c;
  }
}
