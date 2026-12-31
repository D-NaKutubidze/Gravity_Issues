import { LOOK } from '../look.js';

/** Street level below the online roof. A roof is always y = 0, so this is how far down it goes. For lower buildings the whole city moves up by uLift. */
export const GROUND = -72;

/**
 * GLSL shared by everything outside the arena. One definition of the air keeps
 * sky, skyline, facades and streets in the same light at any distance.
 */
export const ATMOS = /* glsl */`
#define LOOK_SAT ${LOOK.city.saturation.toFixed(3)}
#define LOOK_FAR ${LOOK.city.farContrast.toFixed(3)}
uniform float uLift;
#define GROUND (${GROUND.toFixed(1)} + uLift)
vec3 s2l(vec3 c){ return pow(c, vec3(2.2)); }
float h11(float p){ p = fract(p * .1031); p *= p + 33.33; return fract(p * (p + p)); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float printDots(vec2 p, float size){ p = mat2(.7071,-.7071,.7071,.7071) * p / size; return length(fract(p) - .5); }
/** How close a heading is to the sun, 0..1 */
float sunward(vec3 d){ float az = atan(d.x, -d.z) - .16; return exp(-az * az * 2.2); }
/** Colour of the air right at the horizon */
vec3 airColor(vec3 d){ return mix(s2l(vec3(.88,.40,.82)), s2l(vec3(1.,.70,.52)), sunward(d)); }
/** Aerial perspective: distance takes colours towards the horizon, depth takes them into the glow of the streets. */
vec3 air(vec3 c, vec3 wp, vec3 cam){
  vec3 v = wp - cam; float d = length(v); v /= d;
  float low = smoothstep(-26. + uLift, GROUND, wp.y);
  c = mix(c, s2l(vec3(.36,.13,.60)), low * .24);
  // violet to pink first, gold only at the very end: mixed directly they would turn brown
  c = mix(c, s2l(vec3(.90,.40,.76)), (1. - exp(-pow(d / 210., 1.7))) * .55);
  return mix(c, airColor(v), (1. - exp(-pow(d / 370., 2.1))) * .96);
}
/** Scenery steps back behind the toys: less colour everywhere, less contrast far away. */
vec3 scenery(vec3 c, float d){
  float far = smoothstep(${LOOK.city.near.toFixed(1)}, ${LOOK.city.far.toFixed(1)}, d);
  c = mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, mix(LOOK_SAT, ${LOOK.city.farSaturation.toFixed(3)}, far)); // the air has already taken some out there
  return mix(s2l(vec3(.66, .50, .58)), c, mix(1., LOOK_FAR, far));
}
/** What a shiny thing sees when it looks at this sky */
vec3 skyMirror(vec3 r){
  vec3 c = mix(airColor(r), s2l(vec3(.62,.20,.88)), smoothstep(.0, .30, r.y));
  c = mix(c, s2l(vec3(.30,.10,.66)), smoothstep(.2, .8, r.y));
  return mix(c, s2l(vec3(.30,.10,.42)), smoothstep(.02, -.25, r.y));
}
`;
