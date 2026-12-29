import * as THREE from 'three';
import { SHARED } from './materials.js';
import { PALETTE as P } from './palette.js';
import { ball, merge, paint } from './geometry.js';
import { comicMaterial, INK } from './materials.js';
import { hull, box, at } from './geometry.js';

const srgb = 'vec3 s2l(vec3 c){ return pow(c, vec3(2.2)); }';

/** Sky dome, sun, layered skyline, birds and one very slow blimp. */
export class CityView {
  constructor() {
    this.group = new THREE.Group();
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(400, 40, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: { uTime: SHARED.uTime, uPx: SHARED.uPx },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); }',
      fragmentShader: /* glsl */`
        varying vec3 vD; uniform float uTime, uPx; ${srgb}
        float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){
          vec3 d = normalize(vD);
          float y = d.y, az = atan(d.x, -d.z);
          float near = exp(-pow((az - .16) * 1.25, 2.));
          vec3 c = mix(s2l(vec3(1.,.50,.42)), s2l(vec3(.96,.32,.72)), smoothstep(-.02,.1,y));
          c = mix(c, s2l(vec3(1.,.74,.30)), near * (1. - smoothstep(-.03,.12,y)) * .75);
          c = mix(c, s2l(vec3(.66,.18,.93)), smoothstep(.03,.17,y));
          c = mix(c, s2l(vec3(.33,.06,.78)), smoothstep(.12,.48,y));
          c = mix(c, s2l(vec3(.78,.26,.72)), smoothstep(-.02,-.2,y));
          // slanted comic clouds
          vec2 q = vec2(az * 5. + y * 5. + uTime * .012, y * 30. - az * 3.);
          float cl = n(q) * .65 + n(q * 2.3 + 7.) * .35;
          float band = smoothstep(.56,.60,cl) * smoothstep(.02,.1,y) * (1. - smoothstep(.42,.75,y));
          c = mix(c, c * 1.18 + s2l(vec3(.52,.24,.40)), band * .62);
          float band2 = smoothstep(.62,.64,cl) * smoothstep(.04,.12,y) * (1. - smoothstep(.4,.6,y));
          c = mix(c, s2l(vec3(1.,.68,.82)), band2 * .5);
          // sun with cut-out stripes
          vec2 s = vec2((az - .16), (y - .045)) / .1;
          float r = length(s);
          float cut = step(.0, s.y + .15) + step(.5, fract(s.y * 5.5 + uTime * .05));
          float sun = (1. - smoothstep(.985, 1.0, r)) * min(1., cut);
          c = mix(c, s2l(vec3(1.,.90,.35)), exp(-max(0., r - 1.) * 1.7) * .55);
          c = mix(c, mix(s2l(vec3(1.,.82,.05)), s2l(vec3(1.,.96,.25)), smoothstep(-1.,1.,s.y)), sun);
          // printed dots
          vec2 g = mat2(.7071,-.7071,.7071,.7071) * gl_FragCoord.xy / (6. * uPx);
          float dt = length(fract(g) - .5);
          float amt = smoothstep(.04,.4,y) * .44;
          c = mix(c, c * .72, (1. - smoothstep(-.03,.05,dt - amt)) * .55);
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    }));
    this.sky.renderOrder = -10; this.sky.frustumCulled = false;
    this.group.add(this.sky);
    this._city(); this._birds(); this._blimp();
  }

  _city() {
    let s = 9; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const list = [];
    const put = (x, z, w, d, top, layer) => list.push([x, z, w, d, top, layer]);
    // Three rings behind and beside, tops around eye level; low blocks all around for depth.
    for (let i = 0; i < 46; i++) { const a = -1.75 + (i / 45) * 3.5, r = 92 + R() * 20; put(Math.sin(a) * r, -Math.cos(a) * r, 6 + R() * 7, 7, -13 + R() * 13 + (R() < 0.18 ? 7 : 0), 2); }
    for (let i = 0; i < 34; i++) { const a = -2 + (i / 33) * 4, r = 58 + R() * 14; put(Math.sin(a) * r, -Math.cos(a) * r, 5 + R() * 5, 6, -15 + R() * 9.5, 1); }
    for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2, r = 29 + R() * 11; put(Math.sin(a) * r, -Math.cos(a) * r, 5 + R() * 3.5, 5 + R() * 3, -19 + R() * 8, 0); }
    const g = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: SHARED.uTime, uPx: SHARED.uPx },
      vertexShader: /* glsl */`
        attribute vec3 aData; varying vec3 vP, vN; flat varying vec3 vD; varying float vY, vZ;
        void main(){
          vec3 sc = vec3(length(instanceMatrix[0]), length(instanceMatrix[1]), length(instanceMatrix[2]));
          vP = (position + vec3(.5, -.5, .5)) * sc; vN = normal; vD = aData;
          vec4 w = instanceMatrix * vec4(position, 1.); vY = w.y;
          vec4 mv = modelViewMatrix * w; vZ = -mv.z; gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vP, vN; flat varying vec3 vD; varying float vY, vZ; uniform float uTime, uPx; ${srgb}
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.98, 78.23))) * 43758.5); }
        void main(){
          float L = vD.x;
          vec3 base = L < .5 ? vec3(.40,.13,.66) : L < 1.5 ? vec3(.50,.17,.76) : vec3(.68,.25,.80);
          base *= .9 + .2 * vD.y;
          if (vN.y > .5) base *= 1.25; else if (abs(vN.x) > .5) base *= .74;
          vec3 c = s2l(base);
          if (vN.y < .5) {
            vec2 u = abs(vN.x) > .5 ? vP.zy : vP.xy;
            vec2 cell = vec2(1.5, 1.9), id = floor(u / cell), f = fract(u / cell);
            float on = step(.66, h(id + floor(vD.z * 97.)));
            float w = step(.24, f.x) * step(f.x, .76) * step(.24, f.y) * step(f.y, .74) * step(u.y, -1.4);
            vec3 lit = mix(vec3(1.,.83,.20), vec3(1.,.62,.30), h(id + 5. + floor(vD.z * 53.)));
            c = mix(c, on > .5 ? s2l(lit) : s2l(base * .62), w * (L > 1.5 ? .5 : L > .5 ? .62 : .8));
            c = mix(c, s2l(vec3(.10,.03,.20)), step(-.35, vP.y) * step(L, .5));
          }
          vec3 haze = s2l(vec3(.80,.30,.74));
          c = mix(c, haze, clamp((-vY - 8.) / 34., 0., .96));
          c = mix(c, s2l(vec3(.98,.46,.62)), L > 1.5 ? .34 : L > .5 ? .13 : 0.);
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    });
    const m = new THREE.InstancedMesh(g, mat, list.length), M = new THREE.Matrix4(), data = new Float32Array(list.length * 3);
    list.forEach(([x, z, w, d, top, l], i) => {
      const H = 70; M.compose(new THREE.Vector3(x, top - H / 2, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), l === 0 ? 0 : -Math.atan2(x, -z) * 0.6), new THREE.Vector3(w, H, d));
      m.setMatrixAt(i, M); data.set([l, R(), R()], i * 3);
    });
    g.setAttribute('aData', new THREE.InstancedBufferAttribute(data, 3));
    m.frustumCulled = false;
    this.group.add(m);
    // Glowing haze that swallows the streets
    const haze = new THREE.Mesh(new THREE.CircleGeometry(380, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#cc4dbd' }));
    haze.position.y = -46;
    this.group.add(haze);
  }

  _birds() {
    const N = 14, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.25, 1.5, 0, 0.1, 0, 0, 0.3, 0, 0, -0.25, 0, 0, 0.3, -1.5, 0, 0.1], 3));
    const a = new Float32Array(N * 4); for (let i = 0; i < N; i++) a.set([Math.random() * 6.3, 38 + Math.random() * 34, 7 + Math.random() * 11, 0.03 + Math.random() * 0.03], i * 4);
    g.setAttribute('aB', new THREE.InstancedBufferAttribute(a, 4));
    const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { uTime: SHARED.uTime },
      vertexShader: /* glsl */`attribute vec4 aB; uniform float uTime; void main(){
        float a = aB.x + uTime * aB.w; vec3 p = position; p.y += abs(p.x) * sin(uTime * 7. + aB.x * 9.) * .55; p *= .55;
        float c = cos(a), s = sin(a); vec3 w = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c) + vec3(s * aB.y, aB.z + sin(uTime * .5 + aB.x) * 1.5, -abs(c) * aB.y - 12.);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.); }`,
      fragmentShader: 'void main(){ gl_FragColor = vec4(.05,.01,.09,1.); }',
    }), N);
    const I = new THREE.Matrix4(); for (let i = 0; i < N; i++) m.setMatrixAt(i, I);
    m.frustumCulled = false;
    this.group.add(m);
  }

  _blimp() {
    const g = merge([
      paint(ball(2, 2.5, 1, 1, 28), P.yellow), paint(ball(2.02, 1.0, 1, 1, 28), P.ivory),
      paint(at(box(2, 0.7, 0.8, 0.2), 0, -2.1, 0), P.purple),
      paint(at(box(1.5, 1.9, 0.14, 0.06), -4.6, 1.0, 0).rotateX(0), P.pink), paint(at(box(1.5, 1.9, 0.14, 0.06), -4.6, -1.0, 0), P.pink), paint(at(box(1.5, 0.14, 3.6, 0.06), -4.6, 0, 0), P.pink),
    ]);
    const m = this.blimp = new THREE.Mesh(g, comicMaterial({ vertexColors: true, halftone: 0.4, gloss: 0.5 }));
    m.add(new THREE.Mesh(hull(g), INK));
    m.position.set(-24, 13, -58);
    this.group.add(m);
  }

  update() {
    const t = SHARED.uTime.value;
    this.blimp.position.x = -46 + ((t * 0.55 + 20) % 110); this.blimp.position.y = 13 + Math.sin(t * 0.4) * 0.6;
    this.blimp.rotation.z = Math.sin(t * 0.3) * 0.04;
  }
}
