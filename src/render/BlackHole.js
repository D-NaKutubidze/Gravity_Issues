import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { SHARED } from './materials.js';

const S2L = 'vec3 s2l(vec3 c){ return pow(c, vec3(2.2)); }';

/** A pocket-sized black hole: a hole with a bright rim, a spinning disk of whatever it ate, and a glow that faces the camera. */
export class BlackHole {
  constructor() {
    const g = this.group = new THREE.Group(); g.visible = false; this.k = 0; this.v = 0;
    this.core = new THREE.Mesh(new THREE.SphereGeometry(0.78, 32, 20), new THREE.ShaderMaterial({
      uniforms: { uTime: SHARED.uTime },
      vertexShader: 'varying vec3 vN, vV; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-m.xyz); gl_Position = projectionMatrix * m; }',
      fragmentShader: `varying vec3 vN, vV; ${S2L} void main(){ float f = 1. - max(0., dot(normalize(vN), normalize(vV))); vec3 c = mix(vec3(.004, 0., .012), s2l(vec3(.35, .05, .75)), smoothstep(.45, .8, f)); c = mix(c, s2l(vec3(1., .96, .86)), smoothstep(.82, .9, f)); gl_FragColor = vec4(c, 1.);\n#include <colorspace_fragment>\n}`,
    }));
    this.disk = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 6.4).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: SHARED.uTime },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vP; uniform float uTime; ${S2L}
        void main(){
          float r = length(vP), a = atan(vP.y, vP.x) / 6.28318; if (r < .8 || r > 3.1) discard;
          float s = fract(a * 3. + log(r) * 1.5 + uTime * 1.5), w = .74 - (r - .8) * .23, band = step(s, w), edge = band - step(s + .055, w) + step(s, .05) * band;
          float t = fract(a * 2. - r * .35 + uTime * .8);
          vec3 c = t < .3 ? s2l(vec3(1., .96, .9)) : t < .55 ? s2l(vec3(1., .47, .28)) : t < .8 ? s2l(vec3(1., .21, .55)) : s2l(vec3(1., .94, .0));
          c = mix(c, vec3(.006, .0, .012), clamp(edge, 0., 1.)); float al = band * (1. - smoothstep(2.5, 3.1, r)); if (al < .03) discard;
          gl_FragColor = vec4(c, al);
          #include <colorspace_fragment>
        }`,
    }));
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 5.4), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTime: SHARED.uTime },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; vec4 m = modelViewMatrix * vec4(0., 0., 0., 1.); float s = length(modelMatrix[0].xyz); m.xy += position.xy * s; gl_Position = projectionMatrix * m; }',
      fragmentShader: `varying vec2 vP; uniform float uTime; ${S2L} void main(){ float r = length(vP), a = atan(vP.y, vP.x), ray = .5 + .5 * sin(a * 9. + uTime * 3. + sin(a * 4.) * 2.); float g = pow(max(0., 1. - (r - .8) / 1.8), 2.2) * step(.76, r) * (.35 + .35 * ray), ring = smoothstep(.07, .02, abs(r - .93)); vec3 c = mix(s2l(vec3(.72, .30, 1.)), s2l(vec3(1., .95, .85)), ring); float al = max(g, ring); if (al < .02) discard; gl_FragColor = vec4(c, al);\n#include <colorspace_fragment>\n}`,
    }));
    this.core.renderOrder = 5; this.disk.renderOrder = 6; this.halo.renderOrder = 4; this.halo.frustumCulled = false; g.add(this.core, this.disk, this.halo);
  }

  /** @returns strength 0..1 of what is visible, for sparks around it */
  update(dt, gravity) {
    const on = gravity && gravity.kind === 'hole' && gravity.phase === 'active' ? 1 : 0;
    for (let n = Math.min(12, Math.max(1, Math.ceil(dt * 90))), h = Math.min(dt, 12 / 90) / n; n > 0; n--) { this.v += ((on - this.k) * (on ? 90 : 190) - this.v * (on ? 9 : 17)) * h; this.k += this.v * h; } // opens with a wobble, shuts with a snap
    if (!on && this.k < 0.03) { this.k = Math.max(0, this.k); if (this.k < 0.03) { this.k = 0; this.v = 0; this.group.visible = false; return 0; } }
    const t = SHARED.uTime.value, G = this.group; G.visible = this.k > 0.02;
    if (gravity && gravity.kind === 'hole') G.position.set(gravity.hole.x, CONFIG.gravity.hole.y + Math.sin(t * 2.2) * 0.12, gravity.hole.z);
    G.scale.setScalar(Math.max(0.01, this.k * (1 + Math.sin(t * 9) * 0.025)));
    this.disk.rotation.set(0.42 + Math.sin(t * 0.9) * 0.12, 0, Math.sin(t * 1.3) * 0.16);
    return this.k;
  }
  hide() { this.k = this.v = 0; this.group.visible = false; }
}
