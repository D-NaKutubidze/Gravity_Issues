import * as THREE from 'three';
import { SHARED } from '../materials.js';
import { ATMOS, GROUND } from './atmosphere.js';

/** What a surface is made of. The shader draws all of it, so a whole city is one draw call. */
export const SKIN = { PUNCHED: 0, GLASS: 1, RIBBON: 2, PIERS: 3, PLAIN: 4, ROOF: 5, GLOW: 6 };
/** What is painted, planted or parked on a flat roof. */
export const TOP = { GRAVEL: 0, HELIPAD: 1, POOL: 2, GARDEN: 3, SOLAR: 4, COURT: 5, SKYLIGHT: 6 };

const col = new THREE.Color();

/** Collects boxes and prisms into one static mesh, with everything the facade shader needs per vertex. */
export class CityKit {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.dim = []; this.info = []; this.col = []; this.idx = []; }

  /** Four corners counter-clockwise seen from outside, starting top-left. `w`, `h` in metres; w <= 0 leaves out the side edges. */
  quad(a, b, c, d, n, w, h, skin, seed, color, extra = 0, u0 = 0) {
    const i = this.pos.length / 3, W = Math.abs(w);
    for (const [p, u, v] of [[a, 0, 0], [b, 0, h], [c, W, h], [d, W, 0]]) { this.pos.push(...p); this.nor.push(...n); this.uv.push(u0 + u, v); this.dim.push(w, h); this.info.push(skin, seed, extra); }
    col.set(color); for (let k = 0; k < 4; k++) this.col.push(col.r, col.g, col.b);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  /** Axis-aligned block standing on y0. */
  box(x, z, w, d, y0, y1, { skin = SKIN.PLAIN, color = '#8a5cc8', seed = 0, top = TOP.GRAVEL, roof = null, lid = true } = {}) {
    const X0 = x - w / 2, X1 = x + w / 2, Z0 = z - d / 2, Z1 = z + d / 2, h = y1 - y0;
    this.quad([X0, y1, Z1], [X0, y0, Z1], [X1, y0, Z1], [X1, y1, Z1], [0, 0, 1], w, h, skin, seed, color);
    this.quad([X1, y1, Z1], [X1, y0, Z1], [X1, y0, Z0], [X1, y1, Z0], [1, 0, 0], d, h, skin, seed + 0.13, color);
    this.quad([X0, y1, Z0], [X0, y0, Z0], [X0, y0, Z1], [X0, y1, Z1], [-1, 0, 0], d, h, skin, seed + 0.29, color);
    this.quad([X1, y1, Z0], [X1, y0, Z0], [X0, y0, Z0], [X0, y1, Z0], [0, 0, -1], w, h, skin, seed + 0.41, color);
    if (lid) this.quad([X0, y1, Z0], [X0, y1, Z1], [X1, y1, Z1], [X1, y1, Z0], [0, 1, 0], w, d, skin === SKIN.PLAIN || skin === SKIN.GLOW ? skin : SKIN.ROOF, seed, roof ?? color, top);
  }

  /** Round or tapering tower: `n` sides, radius r0 at the bottom, r1 at the top. */
  prism(x, z, r0, r1, y0, y1, n, { skin = SKIN.PLAIN, color = '#8a5cc8', seed = 0, roof = null, turn = 0, flat = n <= 8, squash = 1 } = {}) {
    const P = (i, r, y) => { const a = turn + (i / n) * Math.PI * 2; return [x + Math.sin(a) * r, y, z + Math.cos(a) * r * squash]; };
    const h = y1 - y0, side = 2 * Math.max(r0, r1) * Math.sin(Math.PI / n), ny = (r0 - r1) / Math.max(h, 0.01);
    for (let i = 0; i < n; i++) {
      const a = turn + ((i + 0.5) / n) * Math.PI * 2, l = Math.hypot(1, ny);
      this.quad(P(i, r1, y1), P(i, r0, y0), P(i + 1, r0, y0), P(i + 1, r1, y1), [Math.sin(a) / l, ny / l, Math.cos(a) / l], flat ? side : -side, h, skin, seed + (flat ? i * 0.07 : 0), color, 0, flat ? 0 : i * side);
    }
    if (r1 > 0.05) for (let i = 0; i < n; i++) { const c = [x, y1, z]; this.quad(c, P(i, r1, y1), P(i + 1, r1, y1), c, [0, 1, 0], -1, 0, SKIN.PLAIN, seed, roof ?? color); }
  }

  /** Square bar from a to b, any direction. */
  beam(a, b, t, o = {}) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = A.distanceTo(B), dir = B.clone().sub(A).normalize();
    const s = new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize(), u = new THREE.Vector3().crossVectors(s, dir);
    for (const [n, v] of [[s, u], [u, s.clone().negate()], [s.clone().negate(), u.clone().negate()], [u.clone().negate(), s]]) {
      const c = (e, k) => { const q = e.clone().addScaledVector(n, t / 2).addScaledVector(v, k * t / 2); return [q.x, q.y, q.z]; };
      this.quad(c(A, 1), c(A, -1), c(B, -1), c(B, 1), [n.x, n.y, n.z], l, t, o.skin ?? SKIN.PLAIN, o.seed ?? 0, o.color ?? '#3a1f66');
    }
  }

  /** Block whose roof leans: high at the back, low towards the viewer. */
  wedge(x, z, w, d, y0, y1, y2, o) {
    this.box(x, z, w, d, y0, y1, { ...o, lid: false });
    const X0 = x - w / 2, X1 = x + w / 2, Z0 = z - d / 2, Z1 = z + d / 2, l = Math.hypot(d, y2 - y1), s = o.seed ?? 0;
    this.quad([X0, y2, Z0], [X0, y1, Z1], [X1, y1, Z1], [X1, y2, Z0], [0, d / l, (y2 - y1) / l], w, l, SKIN.GLASS, s, o.color);
    this.quad([X1, y2, Z0], [X1, y1, Z1], [X1, y1, Z0], [X1, y2, Z0], [1, 0, 0], -d, y2 - y1, SKIN.PLAIN, s, o.color);
    this.quad([X0, y2, Z0], [X0, y1, Z0], [X0, y1, Z1], [X0, y2, Z0], [-1, 0, 0], -d, y2 - y1, SKIN.PLAIN, s, o.color);
    this.quad([X1, y2, Z0], [X1, y1, Z0], [X0, y1, Z0], [X0, y2, Z0], [0, 0, -1], w, y2 - y1, SKIN.PLAIN, s, o.color);
  }

  build(material) {
    const g = new THREE.BufferGeometry(), f = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
    f('position', this.pos, 3); f('normal', this.nor, 3); f('aUv', this.uv, 2); f('aDim', this.dim, 2); f('aInfo', this.info, 3); f('aCol', this.col, 3);
    g.setIndex(this.idx); g.computeBoundingSphere();
    return new THREE.Mesh(g, material);
  }
}

/** Facades, roofs and neon. All of it is computed, nothing is a texture. */
export function cityMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: SHARED.uTime, uPx: SHARED.uPx, uLift: SHARED.uLift },
    vertexShader: /* glsl */`
      attribute vec2 aUv, aDim; attribute vec3 aInfo, aCol;
      varying vec2 vUv2; flat varying vec2 vDim; flat varying vec3 vInfo; varying vec3 vCol, vW, vN;
      void main(){
        vUv2 = aUv; vDim = aDim; vInfo = aInfo; vCol = aCol;
        vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vUv2; flat varying vec2 vDim; flat varying vec3 vInfo; varying vec3 vCol, vW, vN; uniform float uTime, uPx;
      ${ATMOS}
      /** 1 inside [a, b], antialiased by w */
      float band(float x, float a, float b, float w){ return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }

      void main(){
        int skin = int(vInfo.x + .5); float seed = vInfo.y;
        vec3 N = normalize(vN), toCam = cameraPosition - vW; float dist = length(toCam); vec3 V = toCam / dist;
        vec2 u = vUv2, fw = max(fwidth(u), 1e-4);
        if (skin == 6) { // neon and lamps: light, not lit
          float fl = step(.04, fract(sin(floor(uTime * 9. + seed * 71.) * 12.9 + seed) * 437.5)) * .85 + .15;
          float blink = seed > .9 ? step(.5, fract(uTime * .55 + seed * 7.)) * .95 + .05 : mix(1., fl, step(.7, seed));
          vec3 c = vCol * (blink * 1.25);
          gl_FragColor = vec4(mix(c, airColor(-V), (1. - exp(-pow(dist / 420., 1.6))) * .6), 1.);
          #include <colorspace_fragment>
          return;
        }

        // --- light: cool sky from above, the low sun on everything that faces the boulevard
        float down = smoothstep(-4. + uLift, GROUND, vW.y);
        vec3 toSun = normalize(vec3((62. - vW.x) * 3., 85., -300.));
        float edge = mix(-52., -13., h11(seed * 91.7 + 3.)) + (abs(N.x) > .5 ? vW.z : vW.x) * .55 * (h11(seed * 17.) - .5);
        float sun = max(0., dot(N, toSun)) * smoothstep(-.7, .7, vW.y - uLift - edge);
        vec3 cool = mix(s2l(vec3(.76,.64,.96)), s2l(vec3(.42,.28,.74)), down) * (.62 + .38 * N.y);
        vec3 light = cool + s2l(vec3(1.,.66,.44)) * sun * 1.35;
        vec3 base = vCol, glow = vec3(0.);

        if (skin <= 3) {
          vec2 cell = skin == 0 ? vec2(2.5, 3.3) : skin == 1 ? vec2(1.7, 3.3) : skin == 2 ? vec2(3.1, 3.5) : vec2(1.9, 3.3);
          float W = abs(vDim.x), pad = vDim.x > 0. ? .9 : 0.; // corners stay solid
          float n = max(1., floor((W - pad * 2.) / cell.x)); if (vDim.x > 0.) cell.x = (W - pad * 2.) / n;
          vec2 q = vec2(u.x - pad, u.y - 1.7) / cell, id = floor(q), f = fract(q), w = fw / cell * .8;
          f.y = 1. - f.y; // 0 = floor, 1 = ceiling
          float keep = 1. - smoothstep(.34, .8, max(w.x, w.y)); // far away the pattern melts into its average
          float wall = step(0., q.y) * (vDim.x > 0. ? step(0., q.x) * step(q.x, n) : 1.);
          vec4 r = skin == 0 ? vec4(.24, .76, .24, .78) : skin == 1 ? vec4(.045, .955, .16, .97) : skin == 2 ? vec4(.0, 1., .30, .80) : vec4(.26, .74, .12, .94);
          float glass = band(f.x, r.x, r.y, w.x) * band(f.y, r.z, r.w, w.y); if (skin == 2) glass = band(f.y, r.z, r.w, w.y);
          float frame = band(f.x, r.x - .055, r.y + .055, w.x) * band(f.y, r.z - .05, r.w + .04, w.y) - glass;
          float bar = smoothstep(.022 - w.x, .022 + w.x, abs(f.x - .5)); // mullion
          float seedB = floor(seed * 977.);
          float hw = h21(id + seedB), hc = h21(id * 1.7 + seedB + 11.), slow = floor(uTime * .07 + hc * 9.);
          float rate = mix(.22, .50, h11(seedB + .7)) * (skin == 1 ? .8 : 1.);
          if (hc > .93) hw = h21(id + seedB + slow); // somebody comes home, somebody goes out
          float on = step(1. - rate, hw);
          vec3 lamp = hc < .62 ? vec3(1.,.80,.34) : hc < .84 ? vec3(1.,.60,.28) : hc < .93 ? vec3(1.,.93,.72) : hc < .965 ? vec3(.45,.86,1.) : vec3(1.,.42,.70);
          float inside = (.62 + .5 * f.y) * (1. - .35 * step(.62, h21(id + 3.7)) * step(f.y, mix(r.z, r.w, .45))); // furniture, blinds
          vec3 refl = skyMirror(reflect(-V, N)); float fres = .16 + .5 * pow(1. - abs(dot(N, V)), 3.) + (skin == 1 ? .26 : 0.);
          vec3 dark = mix(s2l(vec3(.17,.08,.36)), refl, fres) + (skin == 1 ? s2l(vec3(1.,.62,.4)) * sun * .5 : vec3(0.));
          vec3 pane = mix(dark, s2l(lamp) * inside, on * (skin == 1 ? .86 : 1.));
          // depth: a reveal that throws shade on the glass, a sill that catches light, courses between floors
          float reveal = (1. - smoothstep(.0, .13, r.w - f.y)) * .55 + (skin == 2 ? 0. : (1. - smoothstep(.0, .10, f.x - r.x)) * .35);
          pane *= 1. - reveal * (1. - on * .45);
          if (skin == 0 || skin == 3) pane = mix(s2l(vec3(.10,.05,.22)), pane, bar);
          vec3 stone = base * (1. + (skin == 3 ? .16 * band(f.x, -.1, .14, w.x) + .16 * band(f.x, .86, 1.1, w.x) - .30 * band(f.x, .15, .25, w.x) : 0.));
          stone *= 1. - (skin == 1 ? .45 : .22) * band(f.y, -.02, .055, w.y); stone *= 1. + .20 * band(f.y, r.z - .11, r.z - .045, w.y) * (skin == 0 ? band(f.x, .17, .83, w.x) : 1.);
          vec3 c = mix(stone * light, s2l(vec3(.13,.06,.27)), clamp(frame, 0., 1.) * .8);
          c = mix(c, pane, glass);
          vec3 far = mix(stone * light, mix(dark, s2l(vec3(1.,.72,.34)) * .8, rate * .8), skin == 1 ? .72 : skin == 2 ? .46 : .30);
          c = mix(far, c, keep);
          base = mix(base * light, c, wall);
          // shop fronts and the glow of the street climbing the walls
          float hs = vW.y - GROUND; float shop = step(hs, 5.) * step(.6, hs);
          vec3 sign = hc < .3 ? vec3(1.,.25,.6) : hc < .55 ? vec3(.2,.85,1.) : hc < .8 ? vec3(1.,.85,.2) : vec3(1.,.5,.2);
          base = mix(base, s2l(sign) * 1.1, shop * .75 * keep);
          glow = s2l(vec3(1.,.55,.38)) * exp(-max(0., hs) / 8.) * .55;
        } else if (skin == 5) {
          int top = int(vInfo.z + .5); vec2 D = vDim, m = min(u, D - u); float e = min(m.x, m.y), a = max(fw.x, fw.y);
          vec3 deck = base * (.80 + .22 * vnoise(u * .7 + seed * 40.) + .10 * vnoise(u * 3.1));
          deck *= 1. - .30 * smoothstep(1.6, .55, e); // shade behind the parapet
          vec2 k = u - D * .5; float R = min(D.x, D.y) * .5; vec3 ink = s2l(vec3(.12,.05,.25));
          if (top == 1) { float r = length(k), q = R * .78; deck = mix(deck, s2l(vec3(.36,.20,.62)), 1. - smoothstep(q - a, q + a, r)); deck = mix(deck, s2l(vec3(1.,.93,.2)), band(r, q * .84, q * .94, a)); float H = max(band(abs(k.x), q * .2, q * .36, a) * band(abs(k.y), -1., q * .46, a), band(abs(k.x), -1., q * .3, a) * band(abs(k.y), -1., q * .09, a)); deck = mix(deck, s2l(vec3(1.,.96,.9)), H); }
          else if (top == 2) { vec2 b = D * .5 - vec2(2.2, 2.4); float p = max(abs(k.x) - b.x * .8, abs(k.y) - b.y * .62); deck = mix(deck, s2l(vec3(.98,.86,.78)), 1. - smoothstep(.7 - a, .7 + a, p)); vec2 rp = k * 1.3 + vec2(sin(uTime * .9 + k.y * 2.), cos(uTime * .7 + k.x * 2.)) * .3; float ca = smoothstep(.55, .9, 1. - abs(vnoise(rp) * 2. - 1.)); deck = mix(deck, s2l(vec3(.10,.78,.98)) * (.95 + ca * .7), 1. - smoothstep(-a, a, p)); }
          else if (top == 3) { float g = vnoise(k * .55 + seed * 9.) + .35 * vnoise(k * 2.1); vec3 leaf = mix(s2l(vec3(.16,.48,.42)), s2l(vec3(.46,.78,.42)), smoothstep(.45, 1., g)); leaf = mix(leaf, s2l(vec3(1.,.55,.75)), smoothstep(.80, .84, h21(floor(k * .8) + seed)) * .8 * band(length(fract(k * .8) - .5), -1., .33, a)); float path = band(abs(k.x + sin(k.y * .5) * 1.1), -1., .7, a); deck = mix(deck, mix(leaf, s2l(vec3(.93,.76,.74)), path), smoothstep(1.4, 1.5, e)); }
          else if (top == 4) { vec2 g = fract(k / vec2(2.4, 1.7)); float p = band(g.x, .07, .93, a * .4) * band(g.y, .12, .80, a * .6) * step(1.8, e); vec2 s = fract(g * vec2(4., 2.)); deck = mix(deck, mix(s2l(vec3(.16,.14,.50)), s2l(vec3(.55,.35,.95)), smoothstep(.2, 1., g.x + g.y - .5)) * (1. - .3 * step(.9, max(s.x, s.y))), p); }
          else if (top == 5) { vec2 b = D * .5 - 1.6; float p = max(abs(k.x) - b.x, abs(k.y) - b.y), l = a + .07; deck = mix(deck, s2l(vec3(1.,.50,.32)), 1. - smoothstep(-a, a, p)); float ln = band(abs(p + .25), -1., .08, l) + band(abs(k.x), -1., .08, l) * step(p, 0.) + band(abs(length(k) - 1.8), -1., .08, l) + band(abs(length(vec2(abs(k.x) - b.x, k.y)) - 2.9), -1., .08, l) * step(p, 0.); deck = mix(deck, s2l(vec3(1.,.95,.88)), min(1., ln)); }
          else if (top == 6) { vec2 g = fract(k / vec2(3., 3.) + .5); float p = band(max(abs(g.x - .5), abs(g.y - .5)), -1., .33, a * .3) * step(2., e); deck = mix(deck, s2l(vec3(1.,.80,.40)) * (1. - .4 * step(.92, 1. - abs(g.x - .5) * 2.)), p); }
          else { deck = mix(deck, deck * .72, smoothstep(.62, .66, vnoise(u * .28 + seed * 31.))); }
          deck = mix(deck, base * 1.22, 1. - smoothstep(.42 - a, .42 + a, e)); deck = mix(deck, ink, band(e, .42, .55, a) * .75);
          base = deck * (light * .92 + .12);
        } else base *= light;

        // --- ink on the edges, thinner with distance
        float eu = vDim.x > 0. ? min(u.x, vDim.x - u.x) / fw.x : 1e3, ev = vDim.y > 0. ? min(u.y, vDim.y - u.y) / fw.y : 1e3;
        float ink = (1. - smoothstep(.55, 1.45, min(eu, ev) / uPx)) * mix(.85, .0, smoothstep(30., 210., dist));
        // printed shade on the near blocks ties them to the characters' look
        float shade = 1. - clamp(dot(light, vec3(.45)), 0., 1.);
        base *= 1. - (1. - smoothstep(-.05, .06, printDots(gl_FragCoord.xy, 5.5 * uPx) - shade * .42)) * .16 * (1. - smoothstep(40., 130., dist));
        base = mix(base + glow, s2l(vec3(.09,.04,.18)), ink);
        gl_FragColor = vec4(scenery(air(base, vW, cameraPosition), dist), 1.);
        #include <colorspace_fragment>
      }`,
  });
}
