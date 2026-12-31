import * as THREE from 'three';
import { SHARED } from '../materials.js';
import { ATMOS, GROUND } from './atmosphere.js';
import { PLAN } from './cityPlan.js';

/** The ground, 72 metres down: roads, crossings, lamps, parks and traffic, drawn by one shader on one plane. */
export function buildStreets() {
  const P = PLAN;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1700, 1300).rotateX(-Math.PI / 2).translate(0, 0, -420), new THREE.ShaderMaterial({
    uniforms: { uTime: SHARED.uTime, uPx: SHARED.uPx, uLift: SHARED.uLift },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */`
      varying vec3 vW; uniform float uTime, uPx;
      ${ATMOS}
      /** Road running along z next to x: offset from its centre, half width, number */
      vec3 alongZ(vec2 p){
        if (p.y < ${P.z.toFixed(1)}) {
          if (p.x > ${P.bx0.toFixed(1)} && p.x < ${P.bx1.toFixed(1)}) return vec3(p.x - ${((P.bx0 + P.bx1) / 2).toFixed(1)}, ${((P.bx1 - P.bx0) / 2).toFixed(1)}, 0.);
          float s = p.x > 0. ? p.x - ${P.bx1.toFixed(1)} : ${P.bx0.toFixed(1)} - p.x, i = floor(s / 40.), a = s - i * 40. - 35.; return vec3(a * sign(p.x), 5., (i + 1.) * sign(p.x));
        }
        float s = abs(p.x), sg = sign(p.x); if (s < 21.) return vec3((s - 15.5) * sg, 5.5, 40. * sg);
        s -= 21.; float i = floor(s / 41.); return vec3((s - i * 41. - 35.5) * sg, 5.5, (41. + i) * sg);
      }
      vec3 alongX(vec2 p){
        if (p.y > -7.5) return p.y < 19.5 ? vec3(p.y - 13.5, 5.5, 90.) : vec3(p.y - 52., 5.5, 91.);
        if (p.y > ${P.z.toFixed(1)}) return vec3(p.y + 11.5, 4., 89.);
        float s = ${P.z.toFixed(1)} - p.y, i = floor(s / 38.); return vec3(s - i * 38. - 33., 5., i);
      }
      /** Traffic on one road. s: metres along it, a: metres across. Returns light and body. */
      vec4 traffic(float s, float a, float half_, float road, vec2 px){
        vec3 glow = vec3(0.); vec3 body = vec3(0.); float solid = 0.;
        float lanes = half_ > 7. ? 2. : 1., blur = max(px.x, px.y);
        for (float k = 0.; k < 2.; k++) {
          if (k >= lanes) break;
          float dir = sign(a), lane = 1.75 + k * 3.1, da = abs(a) - lane; if (abs(da) > 3.) continue;
          float L = 13., v = 8. + 5. * h11(road * 3.1 + k + dir * 7.), t = s * dir - uTime * v, id = floor(t / L), c = h21(vec2(id, road * 13. + k * 5. + dir));
          if (c < .34) continue;
          float x = t - id * L - L * .5 - (h11(id * 1.7 + road) - .5) * 5.;
          vec2 q = abs(vec2(x, da)) - vec2(2.1, .85); float inside = 1. - smoothstep(-.1, .1 + blur, max(q.x, q.y));
          vec3 paint = c < .5 ? vec3(1.,.90,.12) : c < .62 ? vec3(1.,.25,.55) : c < .74 ? vec3(.2,.8,1.) : c < .87 ? vec3(.95,.9,1.) : vec3(.35,.2,.65);
          paint = mix(paint, vec3(.14,.08,.28), step(abs(x + .2), 1.15) * step(abs(da), .68) * .75 + 0.);
          body = mix(body, s2l(paint), inside); solid = max(solid, inside);
          float r = .55 + blur * 1.35; // never smaller than a pixel, or streams of cars would flicker
          float head = exp(-dot(vec2(max(0., x - 2.4) * .22 + max(0., 2.4 - x) * 1.8, da * .75), vec2(max(0., x - 2.4) * .22 + max(0., 2.4 - x) * 1.8, da * .75)) / (r * r * 1.6));
          float tail = exp(-(pow(x + 2.3, 2.) * 1.2 + da * da * .8) / (r * r));
          glow += s2l(vec3(1.,.92,.66)) * head * 1.9 + s2l(vec3(1.,.12,.28)) * tail * 2.6;
        }
        // from far away single cars blur into two rivers: white coming, red going
        float far = smoothstep(.9, 2.6, blur), pulse = vnoise(vec2((s * sign(a) - uTime * 10.) * .09, road * 7. + sign(a))) * .7 + vnoise(vec2((s * sign(a) - uTime * 10.) * .27, road)) * .5;
        vec3 river = (a < 0. ? s2l(vec3(1.,.90,.66)) : s2l(vec3(1.,.16,.30)) * 1.5) * smoothstep(.35, .95, pulse) * smoothstep(half_ - 1., half_ * .55, abs(a)) * smoothstep(.2, 1.2, abs(a));
        glow = mix(glow, river * 1.15, far); solid *= 1. - far;
        return vec4(mix(glow, body * .55 + glow, solid), max(solid, clamp(dot(glow, vec3(.5)), 0., 1.)));
      }
      void main(){
        vec2 p = vW.xz; vec3 v = alongZ(p), h = alongX(p); vec2 fw = max(fwidth(p), 1e-3); float a = max(fw.x, fw.y);
        float inV = 1. - smoothstep(-a, a, abs(v.x) - v.y), inH = 1. - smoothstep(-a, a, abs(h.x) - h.y), road = max(inV, inH), near = 1. - smoothstep(.5, 1.6, a);
        // blocks: courtyards and one park
        vec3 c = mix(s2l(vec3(.20,.09,.38)), s2l(vec3(.28,.13,.46)), vnoise(p * .3));
        vec2 pk = p - vec2(-62., -105.5); float park = 1. - smoothstep(14., 15., max(abs(pk.x), abs(pk.y)));
        vec2 tr = pk / 4.2, ti = floor(tr), tf = fract(tr) - .5 - (vec2(h21(ti), h21(ti + 7.)) - .5) * .4; float tree = 1. - smoothstep(.34, .42, length(tf));
        vec3 green = mix(s2l(vec3(.14,.42,.40)), mix(s2l(vec3(.98,.50,.70)), s2l(vec3(.32,.70,.42)), step(.35, h21(ti + 2.))) * (.75 + .5 * smoothstep(.3, -.3, tf.y - tf.x)), tree * step(.14, h21(ti)));
        green = mix(green, s2l(vec3(.96,.74,.70)), 1. - smoothstep(1., 1.3, abs(abs(pk.x + sin(pk.y * .3) * 3.) - .5)));
        c = mix(c, green, park);
        // asphalt, kerbs, markings
        vec3 tar = s2l(vec3(.15,.08,.29)) * (.85 + .3 * vnoise(p * 1.7)), pave = s2l(vec3(.44,.27,.62));
        float bothRoads = inV * inH;
        vec3 r = tar;
        float walkV = smoothstep(v.y - 1.7 - a, v.y - 1.7 + a, abs(v.x)) * inV * (1. - inH), walkH = smoothstep(h.y - 1.7 - a, h.y - 1.7 + a, abs(h.x)) * inH * (1. - inV);
        r = mix(r, pave * (.86 + .14 * step(.08, fract(p.x * .5)) * step(.08, fract(p.y * .5))), max(walkV, walkH));
        float lineV = (1. - smoothstep(.10, .10 + a, abs(abs(v.x) - .22))) * inV * (1. - inH), lineH = (1. - smoothstep(.10, .10 + a, abs(abs(h.x) - .22))) * inH * (1. - inV);
        r = mix(r, s2l(vec3(1.,.80,.15)), max(lineV, lineH) * near);
        float dash = (1. - smoothstep(.1, .1 + a, abs(abs(v.x) - 3.35))) * step(.45, fract(p.y / 5.)) * step(7., v.y) * inV * (1. - inH); r = mix(r, s2l(vec3(.9,.85,1.)), dash * near);
        float ez = abs(h.x) - h.y, ex = abs(v.x) - v.y; // distance to the crossing road
        float zebraV = inV * step(.5, ez) * step(ez, 3.4) * step(abs(v.x), v.y - 1.7) * step(.5, fract(v.x / 1.25)), zebraH = inH * step(.5, ex) * step(ex, 3.4) * step(abs(h.x), h.y - 1.7) * step(.5, fract(h.x / 1.25));
        r = mix(r, s2l(vec3(.95,.88,1.)), max(zebraV, zebraH) * near * .9);
        c = mix(c, r, road);
        // lamps every twelve metres along the pavement
        float lv = exp(-(pow(abs(v.x) - v.y + .9, 2.) + pow((fract(p.y / 12.) - .5) * 12., 2.)) / 7.) * (1. - inH), lh = exp(-(pow(abs(h.x) - h.y + .9, 2.) + pow((fract(p.x / 12.) - .5) * 12., 2.)) / 7.) * (1. - inV);
        c += s2l(vec3(1.,.70,.40)) * (lv + lh) * mix(.34, .62, near);
        c += s2l(vec3(1.,.45,.55)) * road * .035;
        // street trees between the lamps: from up here, little pom-poms
        vec2 kv = vec2(abs(v.x) - v.y + .7, (fract(p.y / 12. + .5) - .5) * 12.), kh = vec2(abs(h.x) - h.y + .7, (fract(p.x / 12. + .5) - .5) * 12.);
        float tv = (1. - smoothstep(1.5 - a, 1.5 + a, length(kv) + vnoise(p * 1.6) * .5)) * (1. - inH) * step(ez, 200.) * step(4., ez), th = (1. - smoothstep(1.5 - a, 1.5 + a, length(kh) + vnoise(p * 1.6) * .5)) * (1. - inV) * step(4., ex);
        float t = max(tv, th); vec3 leaf = mix(s2l(vec3(.16,.44,.42)), s2l(vec3(.44,.74,.46)), smoothstep(.2, .9, vnoise(p * 1.9 + 3.))); leaf = mix(leaf, s2l(vec3(.98,.52,.74)), step(.6, h21(floor(p / 12. + .5)))); c = mix(c, leaf * .8, t * mix(.5, 1., near));
        vec4 t1 = traffic(-p.y, v.x, v.y, v.z, fw.yx), t2 = traffic(p.x, h.x, h.y, h.z + 50., fw);
        c = mix(c, t1.rgb, t1.a * inV); c = mix(c, t2.rgb, t2.a * inH * (1. - t1.a * bothRoads));
        gl_FragColor = vec4(scenery(air(c, vW, cameraPosition), distance(vW, cameraPosition)), 1.);
        #include <colorspace_fragment>
      }`,
  }));
  m.position.y = GROUND; m.frustumCulled = false;
  return m;
}
