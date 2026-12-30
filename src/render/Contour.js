import * as THREE from 'three';
import { outlineMaterial } from './materials.js';

const WIDTH = 0.028, LINE = 0.075; // the ink line everybody has, and how far the coloured one reaches

const mark = () => Object.assign(outlineMaterial(WIDTH), { colorWrite: false, depthTest: false, depthWrite: false, transparent: true, stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp });
const line = (color) => Object.assign(outlineMaterial(LINE, color), { depthFunc: THREE.GreaterDepth, depthWrite: false, transparent: true, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc });

/**
 * A thin line in the toy's own colour around whatever part of it is hidden behind
 * something else. First the whole shape is marked in the stencil buffer, then a
 * wider one is drawn around it, but only where something is in front.
 */
export class Contour {
  /** @param parts [parent, hull geometry][], the first one being the wobbling body */
  constructor(parts, jelly, color) {
    const M = mark(), N = line(color), softM = jelly.attach(mark()), softN = jelly.attach(line(color)); this.materials = [M, N, softM, softN];
    this.meshes = parts.flatMap(([parent, geo], i) => [i ? M : softM, i ? N : softN].map((m, k) => { const x = new THREE.Mesh(geo, m); x.renderOrder = 60 + k; x.frustumCulled = false; x.visible = false; parent.add(x); return x; }));
    this.on = false; this.hold = 0;
  }

  /** Comes at once, stays for a moment: no flicker when somebody walks past. */
  update(hidden, dt) {
    this.hold = hidden ? 0.18 : this.hold - dt; const on = this.hold > 0;
    if (on !== this.on) { this.on = on; for (const m of this.meshes) m.visible = on; }
  }
  dispose() { for (const m of this.materials) m.dispose(); }
}

/** Does the line from a to b pass through the box (centre, half sizes)? */
function crosses(a, b, x, y, z, hx, hy, hz) {
  let t0 = 0, t1 = 1;
  for (const [p, q, c, h] of [[a.x, b.x, x, hx], [a.y, b.y, y, hy], [a.z, b.z, z, hz]]) {
    const d = q - p; if (Math.abs(d) < 1e-6) { if (Math.abs(p - c) > h) return false; continue; }
    const u = (c - h - p) / d, v = (c + h - p) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); if (t0 > t1) return false;
  }
  return true;
}

/**
 * Is somebody or something between the camera and the toy at `me`?
 * @param toys positions of the others  @param props positions of loose things  @param roof the live roof with its solid boxes
 */
export function isHidden(cam, me, toys, props, roof) {
  const dx = me.x - cam.x, dy = me.y - cam.y, dz = me.z - cam.z, l = Math.hypot(dx, dy, dz);
  const near = (p, r) => { const t = ((p.x - cam.x) * dx + (p.y - cam.y) * dy + (p.z - cam.z) * dz) / l; return t > 1 && t < l - 0.35 && Math.hypot(p.x - cam.x - dx * t / l, (p.y - cam.y - dy * t / l) * 0.72, p.z - cam.z - dz * t / l) < r; };
  if (toys.some((p) => near(p, 0.62)) || props.some((p) => near(p, 0.5))) return true;
  if (roof.boxes.some((b) => crosses(cam, me, b.x, b.y, b.z, b.hx, b.hy, b.hz))) return true;
  return me.y < -0.3 && crosses(cam, me, (roof.x0 + roof.x1) / 2, -25.05, (roof.z0 + roof.z1) / 2, (roof.x1 - roof.x0) / 2, 25, (roof.z1 - roof.z0) / 2); // hanging or falling behind the building
}
