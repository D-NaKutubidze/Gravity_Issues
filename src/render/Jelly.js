import * as THREE from 'three';

const N = 3, V = () => new THREE.Vector3();
const p0 = V(), q = V(), dir = V();

/** Vertex code: craters where fists land, the displaced rubber welling up around them, and a body that bends like a pudding. */
const HEAD = /* glsl */`
uniform vec4 uDent[${N}]; uniform vec3 uDentDir[${N}]; uniform vec3 uBend;
vec3 jelly(vec3 p){
  vec3 o = p; float swell = 0.;
  for (int i = 0; i < ${N}; i++) {
    vec3 d = o - uDent[i].xyz; float r = dot(d, d);
    p += uDentDir[i] * uDent[i].w * exp(-r * 8.);
    swell += uDent[i].w * r * 8. * exp(-r * 3.4) * .34;
  }
  p += normalize(o + vec3(0., 1e-3, 0.)) * swell;
  float h = clamp(p.y + .5, 0., 1.4); h *= h;
  p.xz += uBend.xz * h; p.y -= dot(uBend.xz, uBend.xz) * h * .45;
  return p;
}
`;

/**
 * Soft-body look for one torso. A handful of numbers on springs drives the
 * shader; the same function runs on the CPU for the eyes, which are separate
 * objects and have to stay on the face while the face caves in.
 */
export class Jelly {
  constructor() {
    this.uniforms = {
      uDent: { value: Array.from({ length: N }, () => new THREE.Vector4()) }, uDentDir: { value: Array.from({ length: N }, V) }, uBend: { value: V() },
    };
    this.dents = Array.from({ length: N }, () => ({ x: 0, v: 0 })); this.next = 0;
    this.bend = { x: 0, z: 0, vx: 0, vz: 0 };
  }

  reset() { for (const d of this.dents) d.x = d.v = 0; Object.assign(this.bend, { x: 0, z: 0, vx: 0, vz: 0 }); this._write(); }

  /** Local contact point, local direction of the blow, depth in metres. */
  dent(p, n, depth) {
    const i = this.next; this.next = (i + 1) % N;
    this.uniforms.uDent.value[i].set(p.x, p.y, p.z, 0); this.uniforms.uDentDir.value[i].copy(n);
    this.dents[i].x = depth * 0.55; this.dents[i].v = depth * 16;
  }
  /** Whip the upper body. */
  whip(x, z) { this.bend.vx += x; this.bend.vz += z; }

  /** ax, az: local acceleration, the top of the body lags behind it */
  step(dt, ax, az, floppy) {
    const n = Math.max(1, Math.ceil(dt * 140)), h = dt / n, B = this.bend, k = 330 - 190 * floppy, c = 2 * (0.24 - 0.1 * floppy) * Math.sqrt(k), tx = -ax * 0.0042 * (1 + floppy), tz = -az * 0.0042 * (1 + floppy);
    for (let s = 0; s < n; s++) {
      for (const d of this.dents) { d.v += (-520 * d.x - 9.5 * d.v) * h; d.x += d.v * h; }
      B.vx += (k * (tx - B.x) - c * B.vx) * h; B.x += B.vx * h; B.vz += (k * (tz - B.z) - c * B.vz) * h; B.z += B.vz * h;
    }
    this._write();
  }

  _write() {
    this.dents.forEach((d, i) => { this.uniforms.uDent.value[i].w = Math.max(-0.16, Math.min(0.34, d.x)); });
    const l = Math.hypot(this.bend.x, this.bend.z), m = l > 0.42 ? 0.42 / l : 1; this.uniforms.uBend.value.set(this.bend.x * m, 0, this.bend.z * m);
  }

  /** CPU twin of the shader. */
  apply(p, out) {
    p0.copy(p); out.copy(p); let swell = 0;
    for (let i = 0; i < N; i++) {
      const D = this.uniforms.uDent.value[i], r = (p0.x - D.x) ** 2 + (p0.y - D.y) ** 2 + (p0.z - D.z) ** 2;
      out.addScaledVector(this.uniforms.uDentDir.value[i], D.w * Math.exp(-r * 8)); swell += D.w * r * 8 * Math.exp(-r * 3.4) * 0.34;
    }
    q.copy(p0).normalize(); out.addScaledVector(q, swell);
    const b = this.uniforms.uBend.value; let h = Math.min(1.4, Math.max(0, out.y + 0.5)); h *= h;
    out.x += b.x * h; out.z += b.z * h; out.y -= (b.x * b.x + b.z * b.z) * h * 0.45;
    return out;
  }

  /** Teach a material to wobble. Works for the comic material, the mouth and the ink hull. */
  attach(m, key) {
    const U = this.uniforms;
    if (m.isShaderMaterial) { Object.assign(m.uniforms, U); m.vertexShader = m.vertexShader.replace('void main(){', `${HEAD}\nvoid main(){`).replace('vec3 p = position;', 'vec3 p = jelly(position);'); return m; }
    const before = m.onBeforeCompile, name = m.customProgramCacheKey?.() ?? '';
    m.onBeforeCompile = (s, r) => {
      before?.call(m, s, r); Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEAD}`).replace('#include <begin_vertex>', 'vec3 transformed = jelly(position);')
        // bend the light with the surface, or a crater looks like a sticker
        .replace('#include <beginnormal_vertex>', `vec3 objectNormal = normal; { vec3 up = abs(normal.y) < .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.), t1 = normalize(cross(up, normal)), t2 = cross(normal, t1); vec3 j0 = jelly(position); objectNormal = normalize(cross(jelly(position + t1 * .02) - j0, jelly(position + t2 * .02) - j0)); }`);
    };
    m.customProgramCacheKey = () => `${name}jelly${key}`;
    return m;
  }
}
