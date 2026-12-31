import * as THREE from 'three';
import { ATMOS } from './city/atmosphere.js';

/** Uniforms shared by every material in the game (one write per frame). */
export const SHARED = {
  uTime: { value: 0 },
  uPx: { value: 1 },          // device pixel ratio, keeps halftone dots a constant size
  uShade: { value: new THREE.Color(0.62, 0.44, 0.78) }, // multiplicative shadow colour
  uLit: { value: new THREE.Color(1.04, 1.0, 0.95) },
  uLift: { value: 0 },        // metres the city stands higher than it does around the online roof, see CityView.move
};

const HEAD = /* glsl */`
uniform float uTime, uPx, uFlash, uHalftone, uGloss, uRim;
uniform vec3 uShade, uLit, uRimColor;
float dots(vec2 p, float size){
  p = mat2(.7071,-.7071,.7071,.7071) * p / size;
  return length(fract(p) - .5);
}
`;

/**
 * Comic lighting: Phong gives us N, shadows and light colour; this block throws the
 * physically-correct response away and re-lights with a soft terminator, tinted
 * shadows, printed halftone dots, a studio softbox highlight and a rim light.
 */
const LIGHT = /* glsl */`
{
  vec3 base = diffuseColor.rgb;
  float lit = dot(reflectedLight.directDiffuse, vec3(1.)) / max(dot(base, vec3(1.)), 1e-3);
  float k = smoothstep(.04, .5, lit);
  vec3 V = normalize(vViewPosition);
  float d = dots(gl_FragCoord.xy, 5.5 * uPx);
  float ink = (1. - smoothstep(-.05, .06, d - (1. - k) * .5)) * uHalftone * (1. - k * .7);
  vec3 col = base * mix(uShade, uLit, k);
  col = mix(col, col * uShade, ink);
  vec3 R = reflect(-V, normal);
  float h = dot(R, normalize(vec3(-.45, .74, .5)));
  col += uGloss * (smoothstep(.925, .97, h) * .5 + smoothstep(.55, 1., h) * .12) * mix(.35, 1., k);
  #ifdef SUNSET
    // the real sun is behind the arena: warm light on everything that turns towards it, bounce from the roof below
    vec3 Nw = inverseTransformDirection(normal, viewMatrix);
    col += base * vec3(1., .42, .16) * smoothstep(.12, 1., dot(Nw, vec3(.17, .42, -.89))) * .60;
    col += base * vec3(.42, .16, .62) * smoothstep(.2, -1., Nw.y) * .35;
  #endif
  float fr = pow(1. - clamp(dot(normal, V), 0., 1.), 2.6);
  col += uRimColor * fr * uRim * (.45 + .55 * smoothstep(-.3, .6, normal.x * .7 + normal.y * .5));
  //@SURFACE
  outgoingLight = mix(col, vec3(1., .98, .9), uFlash) + totalEmissiveRadiance;
}
#include <opaque_fragment>
`;

/**
 * Every lit surface in the game goes through here.
 * @param o.sunset  add the backlight of the low sun (scenery, not characters)
 * @param o.surface {name, head, body} extra GLSL that may change `col` before output
 */
export function comicMaterial({
  halftone = 0.35, gloss = 1, rim = 0.55, rimColor = '#ff9ad0', vertexColors = false, color = '#ffffff', map = null, sunset = false, surface = null, uniforms = null, ...rest
} = {}) {
  const m = new THREE.MeshPhongMaterial({ color, vertexColors, map, shininess: 1, specular: 0x000000, ...rest });
  const own = {
    uFlash: { value: 0 }, uHalftone: { value: halftone }, uGloss: { value: gloss }, uRim: { value: rim },
    uRimColor: { value: new THREE.Color(rimColor) },
  };
  if (sunset) m.defines = { ...m.defines, SUNSET: '' };
  m.userData.uniforms = own;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, SHARED, own, uniforms);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${HEAD}${surface ? ATMOS + surface.head : ''}`)
      .replace('#include <opaque_fragment>', LIGHT.replace('//@SURFACE', surface ? surface.body : ''));
  };
  m.customProgramCacheKey = () => `comic${surface ? surface.name : ''}`;
  return m;
}

/** Inverted-hull ink line. Width is roughly constant on screen. */
export function outlineMaterial(width = 0.026, color = '#100B16') {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { uW: { value: width }, uC: { value: new THREE.Color(color) } },
    vertexShader: /* glsl */`
      uniform float uW;
      void main(){
        vec3 p = position; vec3 n = normal;
        #ifdef USE_INSTANCING
          p = (instanceMatrix * vec4(p, 1.)).xyz; n = mat3(instanceMatrix) * n;
        #endif
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        mv.xyz += normalize(normalMatrix * n) * uW * clamp(-mv.z * .085, .55, 2.);
        gl_Position = projectionMatrix * mv;
        // Push the hull slightly away so it only shows at silhouettes, never through creases.
        vec4 far = projectionMatrix * vec4(mv.xy, mv.z - .075, 1.);
        gl_Position.z = far.z / far.w * gl_Position.w;
      }`,
    fragmentShader: 'uniform vec3 uC; void main(){ gl_FragColor = vec4(uC, 1.);\n#include <colorspace_fragment>\n}',
  });
}
export const INK = outlineMaterial(0.028);
export const INK_THIN = outlineMaterial(0.016);
