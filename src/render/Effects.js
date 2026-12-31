import * as THREE from 'three';
import { ARENA } from '../sim/arenaLayout.js';
import { BlackHole } from './BlackHole.js';
import { LOOK } from './look.js';
import { ROOF } from './liveRoof.js';
import { hull } from './geometry.js';
import { INK, SHARED } from './materials.js';
import { PALETTE as P } from './palette.js';

/** Atlas cells */
export const FX = { BURST: 0, BURST2: 1, PUFF: 2, STAR: 3, STREAK: 4, DROP: 5, OOPS: 6, SQUISH: 7, BONK: 8, POW: 9, WHAM: 10, YEET: 11, BLOCK: 12, PARRY: 13, SMACK: 14, NOPE: 15 };
const N = 360;

function atlas() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S * 4;
  const g = c.getContext('2d'); g.lineJoin = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const cell = (i, f) => { g.save(); g.translate((i % 4) * S + S / 2, Math.floor(i / 4) * S + S / 2); f(); g.restore(); };
  const burst = (n, r0, r1, seed) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2, j = Math.sin(i * 12.9 + seed) * 0.5 + 0.5, r = i % 2 ? r0 * (0.85 + j * 0.25) : r1 * (0.74 + j * 0.26); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); };
  const dots = (col, max, k) => { g.fillStyle = col; for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) { const px = x * 13 + (y % 2) * 6.5, py = y * 12, d = Math.hypot(px, py); const r = Math.min(6, Math.max(0, (d - k) / max * 6)); g.beginPath(); g.arc(px, py, r, 0, 7); g.fill(); } };
  const star = (fill, dot, seed) => { burst(13, 58, 120, seed); g.fillStyle = P.black; g.fill(); g.save(); g.scale(0.86, 0.86); burst(13, 58, 120, seed); g.fillStyle = fill; g.fill(); g.clip(); dots(dot, 60, 26); g.restore(); g.save(); g.scale(0.4, 0.4); burst(9, 60, 118, seed + 3); g.fillStyle = '#fff'; g.fill(); g.restore(); };
  cell(0, () => star(P.yellow, '#FFB300', 1)); cell(1, () => star('#FFFFFF', P.pink, 5));
  cell(2, () => { const b = [[-34, 12, 44], [30, 16, 48], [0, -22, 52], [-4, 24, 44]]; g.fillStyle = P.black; for (const [x, y, r] of b) { g.beginPath(); g.arc(x, y, r + 8, 0, 7); g.fill(); } g.fillStyle = '#fff'; for (const [x, y, r] of b) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } g.fillStyle = 'rgba(150,100,200,.35)'; g.beginPath(); g.arc(4, 40, 40, 0, 7); g.fill(); });
  cell(3, () => { g.rotate(-0.3); const p = (k) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, r = (i % 2 ? 44 : 100) * k; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); }; p(1); g.fillStyle = g.strokeStyle = P.black; g.lineWidth = 22; g.stroke(); g.fill(); p(1); g.fillStyle = '#fff'; g.fill(); });
  cell(4, () => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-126, 0); g.lineTo(60, -24); g.lineTo(126, 0); g.lineTo(40, 22); g.closePath(); g.fill(); });
  cell(5, () => { g.beginPath(); g.moveTo(0, -100); g.bezierCurveTo(60, -10, 62, 80, 0, 84); g.bezierCurveTo(-62, 80, -60, -10, 0, -100); g.strokeStyle = P.black; g.lineWidth = 22; g.stroke(); g.fillStyle = '#fff'; g.fill(); });
  const word = (i, t, fill, back) => cell(i, () => {
    burst(12, 84, 124, i); g.fillStyle = P.black; g.fill(); g.save(); g.scale(0.9, 0.9); burst(12, 84, 124, i); g.fillStyle = back; g.fill(); g.clip(); dots('rgba(16,11,22,.16)', 50, 50); g.restore();
    g.rotate(-0.16); g.transform(1, 0, -0.12, 1, 0, 0);
    let fs = 100; do { fs -= 2; g.font = `italic 900 ${fs}px Kanit, Impact, sans-serif`; } while (g.measureText(t).width > 208);
    g.strokeStyle = P.black; g.lineWidth = 26; g.strokeText(t, 4, 10); g.lineWidth = 20; g.strokeText(t, 0, 4); g.fillStyle = fill; g.fillText(t, 0, 4);
  });
  word(6, 'OOPS!', P.yellow, P.orange); word(7, 'CRUNCH', '#fff', P.pink);
  word(8, 'BONK!', P.yellow, P.purple); word(9, 'POW!', '#fff', P.pink); word(10, 'WHAM!', P.yellow, P.orange); word(11, 'YEET!', '#fff', P.purple);
  word(12, 'BLOCK', '#fff', P.cyan); word(13, 'PARRY!', P.yellow, P.deepPurple); word(14, 'SMACK!', '#fff', P.purple); word(15, 'NOPE', P.yellow, P.pink);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

const colr = new THREE.Color();

/** All transient visuals. One instanced draw call for sprites, a few pooled meshes for the rest. */
export class Effects {
  constructor() {
    this.group = new THREE.Group();
    /** Below 1 while something has to be read: comic lettering steps back. */
    this.quiet = 1;
    this._sprites(); this._rings(); this._ground(); this._debris(); this._shadows();
    this.hole = new BlackHole(); this.group.add(this.hole.group);
  }

  // --------------------------------------------------------------- sprites ---
  _sprites() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const attr = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.aP = attr(4); this.aC = attr(4); this.aD = attr(4);
    g.setAttribute('aP', this.aP); g.setAttribute('aC', this.aC); g.setAttribute('aD', this.aD);
    g.instanceCount = 0;
    this.pool = Array.from({ length: N }, () => ({ life: 0 }));
    this.next = 0; this.geo = g;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uMap: { value: atlas() } },
      vertexShader: /* glsl */`
        attribute vec4 aP, aC, aD; varying vec2 vU; varying vec4 vC;
        void main(){
          vec4 mv = viewMatrix * vec4(aP.xyz, 1.); vec2 p = position.xy * aP.w;
          float len = length(aD.xyz);
          if (len > .001) { // stretched along a world direction
            vec2 d = (viewMatrix * vec4(aD.xyz, 0.)).xy; float l = length(d); d = l > .0001 ? d / l : vec2(1., 0.);
            p = d * position.x * len + vec2(-d.y, d.x) * position.y * aP.w;
          } else { float c = cos(aD.w), s = sin(aD.w); p = mat2(c, s, -s, c) * p; }
          mv.xy += p; mv.z += .55;
          float cell = floor(aC.w + .5); vU = (vec2(mod(cell, 4.), 3. - floor(cell / 4.)) + uv2()) / 4.; vC = vec4(aC.rgb, 1.);
          gl_Position = projectionMatrix * mv;
        }`.replace('uv2()', '(position.xy + .5)'),
      fragmentShader: 'uniform sampler2D uMap; varying vec2 vU; varying vec4 vC; void main(){ vec4 t = texture2D(uMap, vU); if (t.a < .4) discard; gl_FragColor = vec4(t.rgb * vC.rgb, t.a);\n#include <colorspace_fragment>\n}',
    }));
    m.frustumCulled = false; m.renderOrder = 5;
    this.group.add(m);
  }

  /** Spawn one pooled sprite. */
  sprite(cell, x, y, z, o = {}) {
    const p = this.pool[this.next]; this.next = (this.next + 1) % N;
    p.cell = cell; p.x = x; p.y = y; p.z = z;
    p.vx = o.vx ?? 0; p.vy = o.vy ?? 0; p.vz = o.vz ?? 0;
    p.size = o.size ?? 0.4; p.life = p.max = o.life ?? 0.5; p.g = o.g ?? 0; p.drag = o.drag ?? 0; p.pop = o.pop ?? 0;
    p.rot = o.rot ?? Math.random() * 6.28; p.vr = o.vr ?? 0; p.dx = o.dx ?? 0; p.dy = o.dy ?? 0; p.dz = o.dz ?? 0;
    colr.set(o.color ?? '#ffffff'); p.r = colr.r; p.gr = colr.g; p.b = colr.b;
  }

  update(dt, gravity) {
    const pull = this.hole.update(dt, gravity);
    if (pull > 0.3 && Math.random() < dt * 46) { // crumbs on their way in
      const p = this.hole.group.position, a = Math.random() * 6.28, r = 1.8 + Math.random() * 5, c = Math.cos(a), s = Math.sin(a), y = 0.15 + Math.random() * 2.6;
      this.streak(p.x + c * r, y, p.z + s * r, -c * 13 - s * 5, (p.y - y) * 2, -s * 13 + c * 5, Math.random() < 0.6 ? '#FFF5E5' : '#100B16');
    }
    let n = 0;
    const gx = gravity ? gravity.vector.x : 0, gy = gravity ? gravity.vector.y : -18, gz = gravity ? gravity.vector.z : 0;
    for (const p of this.pool) {
      if (p.life <= 0) continue;
      p.life -= dt; if (p.life <= 0) continue;
      p.vx += gx * p.g * dt; p.vy += gy * p.g * dt; p.vz += gz * p.g * dt;
      const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy *= d; p.vz *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.vr * dt;
      if (p.g > 0 && p.y < 0.06 && p.y > -0.4 && ROOF.has(p.x, p.z)) { p.y = 0.06; p.vy *= -0.4; p.vx *= 0.7; p.vz *= 0.7; }
      const t = 1 - p.life / p.max; // 0..1
      const s = p.pop ? (t < 0.16 ? 0.4 + (t / 0.16) * 0.85 : t < 0.3 ? 1.25 - ((t - 0.16) / 0.14) * 0.25 : t > 0.8 ? (1 - t) * 5 : 1) : Math.min(1, (1 - t) * 2.2);
      this.aP.setXYZW(n, p.x, p.y, p.z, p.size * s); this.aC.setXYZW(n, p.r, p.gr, p.b, p.cell); this.aD.setXYZW(n, p.dx * s, p.dy * s, p.dz * s, p.rot); n++;
    }
    this.geo.instanceCount = n;
    if (n) for (const a of [this.aP, this.aC, this.aD]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
    this._updateRings(dt); this._updateGround(dt, gravity); this._updateDebris(dt, gravity);
  }

  // ----------------------------------------------------------- compositions ---
  /** @param k size of the comic lettering */
  impact(e, k = 1) {
    k *= this.quiet; const big = e.kind !== 'light' && e.kind !== 'dash', { x, y, z, dx, dz } = e;
    if (e.blocked) {
      this.sprite(e.perfect ? FX.PARRY : FX.BLOCK, x, y + 0.75, z, { size: (e.perfect ? 1.35 : 0.95) * k, life: 0.55, pop: 1, rot: 0, vy: 0.8 });
      for (let i = 0; i < 6; i++) { const a = Math.random() * 6.28; this.sprite(FX.STAR, x, y, z, { size: 0.17, life: 0.35, vx: Math.cos(a) * 5, vz: Math.sin(a) * 5, vy: Math.random() * 4, g: 0.6, color: P.cyan, vr: 9 }); }
      return;
    }
    this.sprite(big ? FX.BURST : FX.BURST2, x, y, z, { size: big ? 1.9 : 1.0, life: big ? 0.26 : 0.17, pop: 1 });
    if (big) this.sprite([FX.BONK, FX.POW, FX.WHAM, FX.SMACK][Math.floor(Math.random() * 4)], x - dx * 0.3, y + 1.15, z - dz * 0.3, { size: (1.55 + Math.min(0.6, e.power * 0.03)) * k, life: 0.62, pop: 1, rot: (Math.random() - 0.5) * 0.3, vy: 0.9 });
    const n = big ? 11 : 5;
    for (let i = 0; i < n; i++) {
      const s = 3 + Math.random() * (big ? 9 : 4), a = (Math.random() - 0.5) * 1.5, c = Math.cos(a), q = Math.sin(a);
      this.sprite(i % 3 ? FX.STAR : FX.DROP, x, y, z, { size: 0.12 + Math.random() * 0.16, life: 0.35 + Math.random() * 0.3, vx: (dx * c - dz * q) * s, vz: (dz * c + dx * q) * s, vy: 1 + Math.random() * 5, g: 0.8, vr: 8, color: i % 2 ? P.yellow : P.white });
    }
    for (let i = 0; i < (big ? 6 : 3); i++) { // ink streaks in the hit direction
      const o = (Math.random() - 0.5) * 0.9, l = big ? 1.5 : 0.8;
      this.sprite(FX.STREAK, x - dz * o, y + (Math.random() - 0.5) * 0.8, z + dx * o, { size: 0.13, life: 0.16 + Math.random() * 0.08, dx: dx * l, dz: dz * l, vx: dx * 11, vz: dz * 11, color: i % 2 ? P.black : P.white });
    }
  }

  dust(x, y, z, n, s = 1) {
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.28 + Math.random(), v = (1.4 + Math.random() * 1.6) * s; this.sprite(FX.PUFF, x + Math.cos(a) * 0.25, y + 0.1, z + Math.sin(a) * 0.25, { size: (0.22 + Math.random() * 0.2) * s, life: 0.32 + Math.random() * 0.2, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: 0.5 + Math.random() * 0.8, drag: 4, color: '#F3DDFB' }); }
  }

  streak(x, y, z, vx, vy, vz, color = P.black) {
    const l = Math.hypot(vx, vy, vz) || 1, k = Math.min(1.6, l * 0.11) / l;
    this.sprite(FX.STREAK, x + (Math.random() - 0.5) * 0.8, y + (Math.random() - 0.5) * 0.9, z + (Math.random() - 0.5) * 0.5, { size: 0.085, life: 0.22, dx: vx * k, dy: vy * k, dz: vz * k, color });
  }

  sparkle(x, y, z, color, n = 10) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = 2 + Math.random() * 3.5; this.sprite(FX.STAR, x, y, z, { size: 0.12 + Math.random() * 0.16, life: 0.5 + Math.random() * 0.4, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: 2 + Math.random() * 5, g: 0.5, vr: 7, color }); }
  }

  word(cell, x, y, z, size = 1.5) { this.sprite(cell, x, y, z, { size: size * this.quiet, life: 0.75, pop: 1, rot: (Math.random() - 0.5) * 0.3, vy: 1.1 }); }

  // ----------------------------------------------------------------- rings ---
  _rings() {
    const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.rings = Array.from({ length: 6 }, () => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, uniforms: { uA: { value: 1 }, uW: { value: 0.2 }, uC: { value: new THREE.Color() } },
        vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: /* glsl */`varying vec2 vU; uniform float uA, uW; uniform vec3 uC; void main(){
          float r = length(vU), a = atan(vU.y, vU.x), z = abs(fract(a * 5.09) - .5) * .06 * uA;
          float o = step(1. - uW * uA - z, r) * step(r, .97 - z); if (o < .5) discard;
          float ink = step(.94 - z, r) + step(r, 1. - uW * uA - z + .025);
          gl_FragColor = vec4(mix(uC, vec3(.005,.003,.008), min(ink, 1.)), 1.);
          #include <colorspace_fragment>
        }`,
      }));
      m.visible = false; m.renderOrder = 3; m.userData = { t: 1, d: 1, r: 1 };
      this.group.add(m); return m;
    });
    this.ringI = 0;
  }

  ring(x, y, z, radius, time, color, width = 0.25) {
    const m = this.rings[this.ringI++ % this.rings.length];
    m.position.set(x, y, z); m.userData.t = 0; m.userData.d = time; m.userData.r = radius; m.visible = true;
    m.material.uniforms.uC.value.set(color); m.material.uniforms.uW.value = width;
  }

  _updateRings(dt) {
    for (const m of this.rings) {
      if (!m.visible) continue;
      const u = m.userData; u.t += dt / u.d;
      if (u.t >= 1) { m.visible = false; continue; }
      const k = 1 - (1 - u.t) ** 2.4; m.scale.setScalar(Math.max(0.01, u.r * k)); m.material.uniforms.uA.value = 1 - u.t;
    }
  }

  // --------------------------------------------- gravity floor telegraphing ---
  _ground() {
    this.gm = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
      uniforms: { uTime: SHARED.uTime, uA: { value: 0 }, uMode: { value: 0 }, uDir: { value: new THREE.Vector2() }, uPt: { value: new THREE.Vector2() }, uK: { value: 0 } },
      vertexShader: 'varying vec2 vP; void main(){ vP = (modelMatrix * vec4(position, 1.)).xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */`varying vec2 vP; uniform float uTime, uA, uMode, uK; uniform vec2 uDir, uPt;
        vec3 s2l(vec3 c){ return pow(c, vec3(2.2)); }
        void main(){
          float a = 0.; vec3 c = vec3(1.);
          if (uMode < 1.5) { // side: marching chevrons
            float u = dot(vP, uDir), v = dot(vP, vec2(-uDir.y, uDir.x));
            float row = floor(v / 2.4 + .5), lv = v - row * 2.4;
            float w = fract((u + abs(lv) * .95) / 2.6 - uTime * (.55 + uK));
            float s = step(abs(lv), .85); a = step(.62, w) * s; float ink = step(.62, w) * s * (step(w, .66) + step(.955, w) + step(.80, abs(lv)));
            c = mix(s2l(vec3(1.,.47,.28)), vec3(.006), min(1., ink)); a *= .82;
          } else if (uMode < 2.5) { // pulse: rings collapsing on the epicentre
            float r = length(vP - uPt); float R = mix(9.5, .9, uK);
            a = step(abs(r - R), .11) + step(abs(r - .9), .07); a += step(r, .9) * step(.5, fract(uTime * 5.)) * .75;
            float an = atan(vP.y - uPt.y, vP.x - uPt.x); a += step(r, 9.5) * step(.9, r) * step(.86, fract(an * 2.546)) * step(.5, fract(r * .8 - uTime * -1.6)) * .55;
            a = min(a, 1.); c = s2l(vec3(1.,.21,.55));
          } else if (uMode < 3.5) { // low: rising bubbles
            vec2 q = vP * 1.1 + vec2(sin(uTime + vP.y) * .1, 0.); vec2 f = fract(q) - .5; float ph = fract(sin(dot(floor(q), vec2(12.9, 78.2))) * 43758.5);
            float r = length(f), g = fract(uTime * .55 + ph); a = step(r, g * .36) * step(g * .36 - .06, r) * (1. - g); c = s2l(vec3(.0,.85,1.)); a *= 1.25;
          } else if (uMode > 6.5) { // black hole at work: the floor swirls towards it
            vec2 d = vP - uPt; float r = length(d), s = fract(atan(d.y, d.x) / 6.28318 * 5. + log(r + .4) * 1.7 + uTime * .9); a = step(s, .30) * smoothstep(9., 2., r) * .8 + step(s, .30) * .10; c = mix(s2l(vec3(.45,.10,.85)), s2l(vec3(1.,.96,.9)), step(s, .07));
          } else if (uMode > 5.5) { // about to open: a cross here, and the way it is going to take
            vec2 d = vP - uPt; float r = length(d), l = length(uDir), u = dot(d, uDir) / l, v = abs(dot(d, vec2(-uDir.y, uDir.x)) / l), R = .9 + .5 * fract(uTime * 1.4);
            a = step(abs(r - R), .09) + step(r, .45 + uK * .4); float w = fract(u * .55 - uTime * 1.2), tip = step(v, (1. - w) * .62) * step(.3, w) * step(1.2, u) * step(u, l); a = min(1., a + tip * .85); c = mix(s2l(vec3(1.,.96,.9)), vec3(.01,.0,.03), step(r, .45 + uK * .4));
          } else if (uMode > 4.5) { // flip: the floor gives way to arrows, pointing out of it
            vec2 q = vP * .52; q.x += step(1., mod(floor(q.y), 2.)) * .5; vec2 f = fract(q) - .5; float g = fract(uTime * 1.3 + floor(q.y) * .17), s = .35 + g * .75; f /= s;
            float head = step(abs(f.x), (f.y + .34) * .8) * step(f.y, .06), stem = step(abs(f.x), .13) * step(.0, f.y) * step(f.y, .36); a = max(head, stem) * (1. - g * g) * 1.1; c = s2l(vec3(1.,.93,.0));
          } else { // heavy: pressing grid
            vec2 f = abs(fract(vP * .75) - .5); float m = max(f.x, f.y), p = fract(uTime * .9); a = step(abs(m - (.5 - p * .4)), .03) * (1. - p) * .9; c = s2l(vec3(.29,0.,.56));
          }
          gl_FragColor = vec4(c, clamp(a, 0., 1.) * uA); if (gl_FragColor.a < .02) discard;
          #include <colorspace_fragment>
        }`,
    });
    const m = this.groundFx = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.gm);
    m.position.y = 0.012; m.renderOrder = 1; m.visible = false;
    this.group.add(m);
  }

  _updateGround(dt, g) {
    const u = this.gm.uniforms, modes = { side: 1, pulse: 2, low: 3, heavy: 4, flip: 5, hole: 6 };
    let a = 0;
    if (g && g.kind) {
      u.uMode.value = modes[g.kind];
      if (g.phase === 'warn') { a = 0.95; u.uK.value = Math.max(0, 1 - g.t / g.warningTime); } else if (g.phase === 'active' && g.kind !== 'pulse') { a = 0.75; u.uK.value = 1; }
      u.uDir.value.set(g.dir.x, g.dir.z); u.uPt.value.set(g.point.x, g.point.z);
      if (g.kind === 'hole' && g.phase !== 'warn') { u.uMode.value = 7; u.uPt.value.set(g.hole.x, g.hole.z); }
    }
    u.uA.value += (a - u.uA.value) * (1 - Math.exp(-dt * 8));
    this.groundFx.visible = u.uA.value > 0.02;
    this.groundFx.scale.set(ROOF.x1 - ROOF.x0 - 1, 1, ROOF.z1 - ROOF.z0 - 1); this.groundFx.position.x = (ROOF.x0 + ROOF.x1) / 2; this.groundFx.position.z = (ROOF.z0 + ROOF.z1) / 2;
  }

  // -------------------------------------------------------- floating debris ---
  _debris() {
    const n = this.debrisN = 34;
    const g = new THREE.IcosahedronGeometry(0.13, 0);
    this.debris = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: '#D9B6F2', flatShading: true }), n);
    this.debris.frustumCulled = false; this.debris.visible = false;
    this.rocks = Array.from({ length: n }, () => ({ x: (Math.random() - 0.5) * 17, y: -0.2, z: (Math.random() - 0.5) * 13, vx: 0, vy: 0, vz: 0, s: 0.5 + Math.random() * 1.1, r: Math.random() * 6, h: 0.8 + Math.random() * 3.6 }));
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3();
    this.group.add(this.debris);
  }

  _updateDebris(dt, g) {
    const flip = g && g.rising, low = flip || (g && g.kind === 'low' && g.phase === 'active');
    let any = low;
    for (const r of this.rocks) if (r.y > -0.18) { any = true; break; }
    this.debris.visible = any; if (!any) return;
    this.rocks.forEach((r, i) => {
      if (low) { r.vy += ((r.h * (flip ? 4 : 1) - r.y) * 1.6 - r.vy * 1.4) * dt; r.r += dt * 0.9; } else if (r.y > -0.18) { r.vy += (g ? g.vector.y : -18) * dt; r.y < 0.08 && (r.vy = -0.6); r.r += dt * 4; }
      r.x += (g ? g.vector.x * 0.05 : 0) * dt; r.y = Math.max(-0.2, r.y + r.vy * dt); if (r.y <= -0.2) r.vy = 0;
      this._m.compose(this._v.set(r.x, r.y, r.z), this._q.setFromEuler(this._e.set(r.r, r.r * 1.3, i)), this._s.setScalar(r.s)); this.debris.setMatrixAt(i, this._m);
    });
    this.debris.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------- contact shadows, player marker, aim ---
  _shadows() {
    const g = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2);
    this.blobs = Array.from({ length: 4 }, () => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#2a0a4d', transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 })); m.renderOrder = 2; m.visible = false; this.group.add(m); return m; });
    const shape = new THREE.Shape(); shape.absarc(0, 0, 0.78, 0, Math.PI * 2); const hole = new THREE.Path(); hole.absarc(0, 0, 0.66, 0, Math.PI * 2, true); shape.holes.push(hole);
    const tri = new THREE.Shape(); tri.moveTo(-0.24, -0.84); tri.lineTo(0.24, -0.84); tri.lineTo(0, -1.22); tri.closePath();
    const mk = (s, c, k) => { const m = new THREE.Mesh(new THREE.ShapeGeometry(s, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: c, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4 - k * 2 })); m.renderOrder = 3 + k; return m; };
    this.marker = new THREE.Group();
    const inkRing = mk(shape, P.black, 0); inkRing.scale.set(1.045, 1, 1.045);
    const inkTri = mk(tri, P.black, 0); inkTri.scale.set(1.3, 1, 1.06); 
    this.marker.add(inkRing, inkTri, mk(shape, P.yellow, 1), mk(tri, P.yellow, 1));
    this.marker.rotation.order = 'YXZ'; this.marker.visible = false;
    this.group.add(this.marker);
    // a career boss: the same ring in pink, with teeth
    const teeth = new THREE.Shape(); for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, r = i % 2 ? 0.8 : 1.02; teeth[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } teeth.closePath(); const gap = new THREE.Path(); gap.absarc(0, 0, 0.68, 0, Math.PI * 2, true); teeth.holes.push(gap);
    this.throne = new THREE.Group(); const inkTeeth = mk(teeth, P.black, 0); inkTeeth.scale.set(1.07, 1, 1.07); this.throne.add(inkTeeth, mk(teeth, P.pink, 1)); this.throne.visible = false; this.group.add(this.throne);
    this.pointer = new THREE.Group();
    const cone = new THREE.ConeGeometry(0.26, 0.4, 24).rotateX(Math.PI);
    const inkCone = new THREE.Mesh(hull(cone), INK);
    this.pointer.add(new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: P.yellow })), inkCone); this.pointer.visible = false;
    this.group.add(this.pointer);
    // From high up it is hard to tell what is underneath: a plumb line answers that.
    this.plumb = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1, 6).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: P.yellow, transparent: true, opacity: 0.75, depthWrite: false }));
    this.plumb.visible = false; this.group.add(this.plumb);
  }

  /** views: CharacterView[], chars: sim characters, me: human slot or -1, boss: slot of a career boss or -1 */
  updateMarkers(chars, views, me, time, boss = -1) {
    this.throne.visible = this.marker.visible = this.pointer.visible = this.plumb.visible = false;
    for (let i = 0; i < 4; i++) {
      const b = this.blobs[i], c = chars && chars[i];
      if (!c || !c.active) { b.visible = false; continue; }
      const p = views[i].pos, over = ROOF.has(p.x, p.z) && p.y > 0;
      b.visible = over;
      const h = Math.max(0, p.y - 0.8), s = 0.56 * (1 - Math.min(0.55, h * 0.12));
      b.position.set(p.x, 0.015, p.z); b.scale.set(s, 1, s); b.material.opacity = (0.42 - Math.min(0.2, h * 0.04)) * LOOK.character.contact;
      if (i === boss) { this.throne.visible = over; this.throne.position.set(p.x, 0.018, p.z); this.throne.rotation.y = time * 0.8; this.throne.scale.setScalar(1 + Math.min(0.8, Math.max(0, h - 1) * 0.14)); }
      if (i === me) {
        this.marker.visible = over; this.marker.position.set(p.x, 0.02, p.z); this.marker.rotation.y = c.facing;
        this.pointer.visible = p.y > -1; this.pointer.position.set(p.x, p.y + 1.38 + Math.sin(time * 5) * 0.07, p.z); this.pointer.rotation.y = time * 2.4;
        const up = p.y - 1.7, foot = over ? 0 : -7; this.marker.scale.setScalar(1 + Math.min(1, Math.max(0, up - 1) * 0.16));
        if (up > 1.2) { this.plumb.visible = true; this.plumb.position.set(p.x, foot, p.z); this.plumb.scale.y = p.y - 0.8 - foot; this.plumb.material.color.set(over ? P.yellow : '#ff2a55'); }
      }
    }
  }

  clear() {
    for (const p of this.pool) p.life = 0;
    for (const m of this.rings) m.visible = false;
    for (const r of this.rocks) { r.y = -0.2; r.vy = 0; }
    this.gm.uniforms.uA.value = 0; this.hole.hide();
    this.updateMarkers(null, null, -1, 0);
  }
}
