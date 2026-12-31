import * as THREE from 'three';
import { SHARED } from './materials.js';
import { PALETTE as P } from './palette.js';
import { ball, merge, paint } from './geometry.js';
import { comicMaterial, INK } from './materials.js';
import { hull, box, at } from './geometry.js';
import { ATMOS } from './city/atmosphere.js';
import { cityMaterial } from './city/CityKit.js';
import { buildCity } from './city/cityPlan.js';
import { buildStreets } from './city/streets.js';
import { CityLife } from './city/CityLife.js';
import { TowerTop } from './TowerTop.js';
import { BUILDINGS } from '../career/buildings.js';
import { CareerBlock, TOWERS } from './city/CareerBlock.js';
import { HOME_HEIGHT } from './liveRoof.js';

/** Sky dome, sun, layered skyline, birds and one very slow blimp. */
export class CityView {
  constructor() {
    this.group = new THREE.Group();
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(400, 40, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: { uTime: SHARED.uTime, uPx: SHARED.uPx },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = (projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.)).xyww; }',
      fragmentShader: /* glsl */`
        varying vec3 vD; uniform float uTime, uPx; ${ATMOS}
        void main(){
          vec3 d = normalize(vD);
          float y = d.y, az = atan(d.x, -d.z), near = sunward(d);
          vec3 c = airColor(d);
          c = mix(c, s2l(vec3(1.,.80,.42)), near * (1. - smoothstep(-.02,.10,y)) * .55);
          c = mix(c, s2l(vec3(.78,.24,.90)), smoothstep(.03,.17,y));
          c = mix(c, s2l(vec3(.36,.08,.80)), smoothstep(.12,.42,y));
          c = mix(c, s2l(vec3(.17,.05,.50)), smoothstep(.38,.95,y));
          // hills behind the last towers
          float hill = .012 + .020 * vnoise(vec2(az * 5., 3.)) + .010 * vnoise(vec2(az * 17., 9.));
          c = mix(c, mix(s2l(vec3(.70,.30,.74)), s2l(vec3(.98,.60,.50)), near), (1. - smoothstep(hill - .0015, hill + .0015, y)) * .75);
          // two decks of slanted clouds: lit from below by the sun, darker on top
          vec2 q = vec2(az * 4.6 + y * 5. + uTime * .010, y * 27. - az * 3.);
          float cl = vnoise(q) * .62 + vnoise(q * 2.3 + 7.) * .28 + vnoise(q * 5.1 - uTime * .02) * .10;
          float under = vnoise(q + vec2(.0, .42)) * .62 + vnoise((q + vec2(.0, .42)) * 2.3 + 7.) * .28 + vnoise((q + vec2(0., .42)) * 5.1 - uTime * .02) * .10;
          float room = smoothstep(.03,.11,y) * (1. - smoothstep(.45,.8,y)), body = smoothstep(.535,.575,cl) * room;
          vec3 top = mix(s2l(vec3(.62,.24,.86)), s2l(vec3(.93,.42,.72)), near), belly = mix(s2l(vec3(1.,.56,.78)), s2l(vec3(1.,.72,.62)), near);
          c = mix(c, mix(top, belly, smoothstep(-.03, .10, cl - under)), body * .72);
          vec2 q2 = vec2(az * 9. + uTime * .022, y * 62. - az * 5.); float wisp = smoothstep(.62,.74, vnoise(q2) * .7 + vnoise(q2 * 2.7) * .3) * smoothstep(.02,.06,y) * (1. - smoothstep(.16,.30,y));
          c = mix(c, s2l(vec3(1.,.74,.72)), wisp * .45);
          // sun with cut-out stripes
          vec2 s = vec2((az - .16), (y - .050)) / .108;
          float r = length(s);
          float cut = step(.0, s.y + .15) + step(.5, fract(s.y * 5.5 + uTime * .05));
          float sun = (1. - smoothstep(.985, 1.0, r)) * min(1., cut) * smoothstep(hill - .001, hill + .001, y);
          float ray = .75 + .25 * sin(atan(s.y, s.x) * 22. + sin(uTime * .1) * 3.);
          c = mix(c, s2l(vec3(1.,.90,.40)), exp(-max(0., r - 1.) * 1.5) * .60 * ray);
          c = mix(c, mix(s2l(vec3(1.,.72,.08)), s2l(vec3(1.,.97,.42)), smoothstep(-1.,1.,s.y)), sun);
          // printed dots
          vec2 g = mat2(.7071,-.7071,.7071,.7071) * gl_FragCoord.xy / (6. * uPx);
          float dt = length(fract(g) - .5);
          float amt = smoothstep(.04,.4,y) * .44;
          c = mix(c, c * .72, (1. - smoothstep(-.03,.05,dt - amt)) * .55);
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    }));
    this.sky.renderOrder = 4; this.sky.frustumCulled = false; // last and at infinity, so hidden sky costs nothing
    this.group.add(this.sky);
    this._city(); this._birds(); this._blimp();
  }

  _city() {
    this.material = cityMaterial();
    const { mesh, own, sides, spots, units } = buildCity(this.material);
    this.own = own; this.sides = sides; this.career = null;
    this.tower = new TowerTop(this.material, units);
    this.city = mesh; this.spots = spots; this.streets = buildStreets();
    this.life = new CityLife(this.material, spots);
    mesh.renderOrder = 1; this.streets.renderOrder = 3; // nearest first: the arena hides much of the city
    for (const m of [this.life.train, this.life.crane, this.life.wheel, this.life.copter]) m.renderOrder = 2;
    /** Everything that stands on the street: goes up and down with it. */
    this.block = new THREE.Group(); this.block.add(mesh, own, sides, this.streets, this.life.group);
    this.group.add(this.tower.group, this.block);
  }

  _birds() {
    const N = 26, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.25, 1.5, 0, 0.1, 0, 0, 0.3, 0, 0, -0.25, 0, 0, 0.3, -1.5, 0, 0.1], 3));
    const a = new Float32Array(N * 4); for (let i = 0; i < N; i++) a.set([Math.random() * 6.3, 30 + Math.random() * 40, i % 2 ? 7 + Math.random() * 11 : -9 - Math.random() * 16, 0.03 + Math.random() * 0.03], i * 4);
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

  setQuality(name) { this.life.setQuality(name); }

  /** Around another roof: a career building, or none for the one everybody meets on. Career buildings already climbed stand next door. */
  move(building = null) {
    const h = building?.height ?? HOME_HEIGHT, lift = SHARED.uLift.value = HOME_HEIGHT - h, known = building ? BUILDINGS.slice(0, BUILDINGS.indexOf(building)) : [];
    this.block.position.y = lift; this.own.visible = !building; this.sides.visible = !known.length; this.life.setHeight(h);
    if (this.career) { this.group.remove(this.career.group); this.career.dispose(); this.career = null; }
    if (building) { this.career = new CareerBlock(this.material, building, known); this.group.add(this.career.group); }
    this.tower.move(building?.arena, building ? TOWERS[building.theme] : null);
  }

  update() {
    const t = SHARED.uTime.value;
    this.life.update(t); this.tower.build();
    this.blimp.position.x = -46 + ((t * 0.55 + 20) % 110); this.blimp.position.y = 13 + Math.sin(t * 0.4) * 0.6;
    this.blimp.rotation.z = Math.sin(t * 0.3) * 0.04;
  }
}
