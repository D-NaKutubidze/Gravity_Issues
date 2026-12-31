import * as THREE from 'three';
import { SHARED } from '../materials.js';
import { ATMOS, GROUND } from './atmosphere.js';
import { CityKit, SKIN } from './CityKit.js';

/** Everything outside the arena that moves. All of it is scenery: nothing here touches the match. */
export class CityLife {
  constructor(material, spots) {
    this.group = new THREE.Group(); this.mat = material; this.spots = spots;
    this._train(); this._crane(); this._wheel(); this._copter(); this._mist(); this._steam(); this._litter();
  }

  _add(kit, x = 0, y = 0, z = 0) { const m = kit.build(this.mat); m.position.set(x, y, z); this.group.add(m); return m; }

  _train() {
    const k = new CityKit(), L = 11.5, n = 6;
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * L;
      k.box(x, 0, L - 0.7, 2.7, 0.2, 3.1, { color: '#ffe23d' }); k.box(x, 0, L - 1.1, 2.3, 3.1, 3.4, { color: '#fff3d0' }); k.box(x, 0, L - 0.65, 2.76, 0.55, 0.95, { color: '#8a22ff' }); k.box(x, 0, L - 1.6, 2.1, 0, 0.2, { color: '#1b0c33' });
      for (let w = 0; w < 5; w++) k.box(x - 4.2 + w * 2.1, 0, 1.5, 2.8, 1.45, 2.6, { skin: SKIN.GLOW, color: '#fff2b8', seed: 0.2 });
      if (i < n - 1) k.box(x + L / 2, 0, 0.8, 1.8, 0.5, 2.8, { color: '#3a1f66' });
    }
    this.train = this._add(k, 0, this.spots.rail.y, this.spots.rail.z);
  }

  _crane() {
    const [x, y, z] = this.spots.crane, base = new CityKit(), k = new CityKit(), c = '#ffd23d', lattice = (kit, a, b, t, n, w) => { // two rails and a zigzag
      const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), P = (f, s) => { const p = A.clone().lerp(B, f); return [p.x + w[0] * s, p.y + w[1] * s, p.z + w[2] * s]; };
      for (const s of [-1, 1]) kit.beam(P(0, s), P(1, s), t, { color: c }); for (let i = 0; i < n; i++) kit.beam(P(i / n, i % 2 ? 1 : -1), P((i + 1) / n, i % 2 ? -1 : 1), t * 0.7, { color: c });
    };
    lattice(base, [0, 0, 0], [0, 24, 0], 0.4, 12, [0.8, 0, 0]); lattice(base, [0, 0, 0.01], [0, 24, 0.01], 0.4, 12, [0, 0, 0.8]);
    lattice(k, [-11, 0.6, 0], [30, 0.6, 0], 0.34, 20, [0, 0.7, 0]); k.box(0.4, 0.9, 1.9, 1.8, -1.6, 0.6, { color: '#8a22ff' }); k.box(-10, 0, 3, 1.8, -1.6, 0.4, { color: '#d9b6ec' });
    k.beam([0, 1, 0], [0, 6, 0], 0.4, { color: c }); k.beam([0, 6, 0], [24, 1.4, 0], 0.16); k.beam([0, 6, 0], [-10, 1.4, 0], 0.16);
    k.beam([21, 0, 0], [21, -13, 0], 0.12); k.box(21, 0, 3.4, 1.2, -14.4, -13, { color: '#ff7847' }); k.box(29.6, 0, 0.6, 0.6, 1.4, 2, { skin: SKIN.GLOW, color: '#ff2f5c', seed: 0.93 }); k.box(0, 0, 0.6, 0.6, 6, 6.6, { skin: SKIN.GLOW, color: '#ff2f5c', seed: 0.96 });
    this._add(base, x, y, z); this.crane = this._add(k, x, y + 24, z);
  }

  _wheel() {
    const [x, z] = this.spots.wheel, R = 27, stand = new CityKit(), k = new CityKit(), n = 20, P = (i, r, zz) => [Math.cos(i / n * Math.PI * 2) * r, Math.sin(i / n * Math.PI * 2) * r, zz];
    for (const s of [-1, 1]) for (const zz of [-3, 3]) stand.beam([s * 15, GROUND, zz], [0, 0, zz], 1.3, { color: '#fff0e0' });
    stand.box(0, 0, 40, 14, GROUND, GROUND + 7, { skin: SKIN.PUNCHED, color: '#ff8fb8', seed: 0.4 });
    const neon = ['#ff3d9a', '#33d6ff', '#ffe23d', '#ff8a3d'];
    for (let i = 0; i < n; i++) {
      for (const zz of [-1.8, 1.8]) { k.beam(P(i, R, zz), P(i + 1, R, zz), 0.8, { color: '#ffe9f4' }); k.beam(P(i, R * 0.62, zz), P(i + 1, R * 0.62, zz), 0.5, { skin: SKIN.GLOW, color: neon[i % 4], seed: 0.3 }); }
      if (i % 2 === 0) k.beam([0, 0, 0], P(i, R, 0), 0.42, { color: '#ffd0e6' });
      const c = P(i, R + 0.6, 0); k.box(c[0], 0, 3, 3, c[1] - 1.5, c[1] + 1.5, { skin: SKIN.GLOW, color: neon[(i * 3) % 4], seed: 0.2 });
    }
    k.box(0, 0, 4, 5, -2, 2, { color: '#8a22ff' });
    this._add(stand, x, 0, z); this.wheel = this._add(k, x, 0, z); // the hub sits at the height of our roof
  }

  _copter() {
    const k = new CityKit(), r = new CityKit();
    k.box(0, 0, 4.4, 2, -1, 1, { color: '#ff358d' }); k.box(1.9, 0, 1.3, 1.7, -0.5, 0.9, { skin: SKIN.GLOW, color: '#9ae8ff', seed: 0.2 }); k.box(-4.2, 0, 4.6, 0.5, 0.2, 0.8, { color: '#ff358d' }); k.box(-6.4, 0, 0.8, 0.24, 0, 2.2, { color: '#ffe23d' });
    for (const s of [-1, 1]) k.box(0.2, s * 1.1, 4.4, 0.18, -1.7, -1.5, { color: '#1b0c33' }); k.box(-0.2, 0, 0.4, 0.4, 1, 1.6, { color: '#1b0c33' }); k.box(-6.5, 0, 0.4, 0.4, 2.2, 2.6, { skin: SKIN.GLOW, color: '#ff2f5c', seed: 0.95 });
    r.box(0, 0, 11, 0.4, 0, 0.08, { color: '#2a1348' }); r.box(0, 0, 0.4, 11, 0, 0.08, { color: '#2a1348' });
    this.copter = this._add(k); this.rotor = r.build(this.mat); this.rotor.position.set(-0.2, 1.6, 0); this.copter.add(this.rotor);
  }

  /** Thin cloud between the roof and the street. Seeing it from above is what makes the drop feel deep. */
  _mist() {
    const spec = [[-60, -20, -70, 110, 44], [70, -24, -80, 120, 46], [0, -30, -150, 170, 60], [-52, -38, 6, 70, 40], [54, -40, 0, 70, 40], [-120, -26, -190, 180, 70], [130, -28, -200, 180, 70], [4, -48, 26, 60, 26], [6, -34, -60, 60, 26]];
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), M = new THREE.Matrix4(), seed = new Float32Array(spec.length);
    const m = this.mist = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: SHARED.uTime, uLift: SHARED.uLift },
      vertexShader: 'attribute float aS; varying vec2 vU; varying vec3 vW; varying float vS; void main(){ vU = uv; vS = aS; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */`varying vec2 vU; varying vec3 vW; varying float vS; uniform float uTime; ${ATMOS}
        void main(){ vec2 p = vW.xz * vec2(.030, .050) + vec2(uTime * .020 * (1. + vS), vS * 31.);
          float n = vnoise(p) * .55 + vnoise(p * 2.1 + 4.) * .28 + vnoise(p * 4.3 - uTime * .02) * .17;
          vec2 q = vU * 2. - 1.; float a = smoothstep(.44, .74, n) * smoothstep(1., .35, length(q));
          vec3 v = normalize(vW - cameraPosition); vec3 c = mix(s2l(vec3(.93,.60,.88)), s2l(vec3(1.,.72,.62)), sunward(v)); c *= .92 + .35 * smoothstep(.5, .85, n);
          a *= .62 * smoothstep(8., 40., length(vW - cameraPosition));
          gl_FragColor = vec4(c, a);
          #include <colorspace_fragment>
        }` }), spec.length);
    spec.forEach(([x, y, z, w, d], i) => { m.setMatrixAt(i, M.makeScale(w, 1, d).setPosition(x, y, z)); seed[i] = (i * 0.37) % 1; });
    g.setAttribute('aS', new THREE.InstancedBufferAttribute(seed, 1)); m.frustumCulled = false; m.renderOrder = 1;
    this.group.add(m);
  }

  _steam() {
    const near = this.spots.vents.slice().sort((a, b) => Math.hypot(a[0], a[2] + 10) - Math.hypot(b[0], b[2] + 10)).slice(0, 7), per = 9, N = near.length * per;
    const g = new THREE.PlaneGeometry(1, 1), a = new Float32Array(N * 4); near.forEach((v, i) => { for (let k = 0; k < per; k++) a.set([...v, k / per + i * 0.31], (i * per + k) * 4); });
    const geo = new THREE.InstancedBufferGeometry(); geo.index = g.index; geo.attributes.position = g.attributes.position; geo.attributes.uv = g.attributes.uv; geo.setAttribute('aV', new THREE.InstancedBufferAttribute(a, 4)); geo.instanceCount = N;
    const m = this.steam = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTime: SHARED.uTime },
      vertexShader: 'attribute vec4 aV; uniform float uTime; varying vec2 vU; varying float vA; void main(){ vU = uv * 2. - 1.; float t = fract(uTime * .11 + aV.w); vA = smoothstep(0., .12, t) * (1. - t); vec3 p = aV.xyz + vec3(t * t * 4.5 + sin(t * 9. + aV.w * 9.) * .4, t * 8.5, t * 1.2); vec4 mv = modelViewMatrix * vec4(p, 1.); mv.xy += position.xy * (1.1 + t * 4.2); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `varying vec2 vU; varying float vA; void main(){ float r = length(vU); if (r > 1.) discard; vec3 c = mix(vec3(.72,.42,.78), vec3(1.,.72,.70), smoothstep(-.4, .7, vU.y + vU.x * .4)); gl_FragColor = vec4(c, vA * .55 * (1. - smoothstep(.80, 1., r))); }`,
    }));
    m.frustumCulled = false; m.renderOrder = 1; this.group.add(m);
  }

  /** Paper and leaves blowing over the roof and down past the edge. */
  _litter() {
    const N = 26, g = new THREE.PlaneGeometry(0.2, 0.15, 2, 1), a = new Float32Array(N * 4); let s = 31; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647); for (let i = 0; i < N; i++) a.set([R(), R(), R(), R()], i * 4);
    const geo = new THREE.InstancedBufferGeometry(); geo.index = g.index; geo.attributes.position = g.attributes.position; geo.setAttribute('aL', new THREE.InstancedBufferAttribute(a, 4)); geo.instanceCount = N;
    const m = this.litter = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { uTime: SHARED.uTime },
      vertexShader: /* glsl */`attribute vec4 aL; uniform float uTime; varying float vC, vL;
        void main(){ float t = uTime * (.045 + aL.w * .035) + aL.x, k = fract(t), x = mix(-24., 26., k), z = mix(-15., 12., aL.y) + sin(t * 21. + aL.z * 6.) * 1.4;
          float over = max(abs(x) - 9., abs(z) - 7.); float y = .25 + aL.z * 2.6 + abs(sin(t * 34. + aL.x * 20.)) * 1.1 - smoothstep(0., 14., over) * 16.;
          float r = t * 55. + aL.z * 9., q = t * 38.; vec3 p = position; p.y += abs(p.x) * .5; p.xz = mat2(cos(r), sin(r), -sin(r), cos(r)) * p.xz; p.yz = mat2(cos(q), sin(q), -sin(q), cos(q)) * p.yz;
          vC = aL.w; vL = .75 + .25 * sin(q); gl_Position = projectionMatrix * viewMatrix * vec4(p * (.8 + aL.y * .7) + vec3(x, y, z), 1.); }`,
      fragmentShader: 'varying float vC, vL; void main(){ vec3 c = vC < .45 ? vec3(1.,.95,.88) : vC < .65 ? vec3(1.,.72,.05) : vC < .82 ? vec3(1.,.12,.32) : vec3(.55,.18,1.); gl_FragColor = vec4(c * vL, 1.);\n#include <colorspace_fragment>\n}',
    }));
    m.frustumCulled = false; this.group.add(m);
  }

  setQuality(name) { this.rich = name !== 'low'; this._show(); }
  /** Thin cloud belongs far below a high roof. Around a low one it would hang in everybody's face. */
  setHeight(h) { this.cloudy = h >= 60; this._show(); }
  _show() { this.steam.visible = this.litter.visible = this.rich !== false; this.mist.visible = this.rich !== false && this.cloudy !== false; }

  update(t) {
    const w = 21, k = Math.floor(t / w), f = (t % w) / w, dir = k % 2 ? 1 : -1; // a train every 21 seconds
    this.train.position.x = dir * (f * 2.4 - 0.7) * 170; this.train.visible = Math.abs(this.train.position.x) < 215;
    this.crane.rotation.y = 2.5 + Math.sin(t * 0.06) * 0.9;
    this.wheel.rotation.z = t * 0.07;
    const a = t * 0.13, c = this.copter; c.position.set(-34 + Math.cos(a) * 44, 5 + Math.sin(t * 0.5) * 1.6, -118 + Math.sin(a) * 34);
    c.rotation.set(0, -a - Math.PI / 2, 0); c.rotateZ(-0.12); c.rotateX(0.16); this.rotor.rotation.y = t * 31;
  }
}
