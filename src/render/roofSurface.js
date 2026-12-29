import * as THREE from 'three';
import { ARENA } from '../sim/arenaLayout.js';
import { comicMaterial } from './materials.js';
import { LOOK } from './look.js';
import { PALETTE as P } from './palette.js';

const W = ARENA.halfX * 2, D = ARENA.halfZ * 2, K = 112; // pixels per metre
/** Standing water: x, z, radius, stretch, turn. Kept away from the spawn points. */
const PUDDLES = [[-6.4, -1.3, 0.78, 1.8, 0.25], [6.3, 1.0, 0.80, 1.7, -0.3], [1.7, -5.2, 0.72, 2.2, 0.1], [-1.4, 5.3, 0.55, 1.9, -0.15]];

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };
const seeded = (n) => () => ((n = (n * 16807) % 2147483647) / 2147483647);

/** Tileable value noise as a lookup, cheap enough to run for every pixel of the roof. */
function noiseField(seed, N = 256) {
  const r = seeded(seed), t = new Float32Array(N * N).map(() => r());
  return (x, y) => {
    const X = Math.floor(x), Y = Math.floor(y); let fx = x - X, fy = y - Y; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = (Y & 255) * N, b = ((Y + 1) & 255) * N, i = X & 255, j = (X + 1) & 255;
    return (t[a + i] * (1 - fx) + t[a + j] * fx) * (1 - fy) + (t[b + i] * (1 - fx) + t[b + j] * fx) * fy;
  };
}

/**
 * Paints the roof twice at once: colour, and height for relief. A third, small
 * texture holds how wet every spot is.
 */
function paintRoof() {
  const cw = W * K, ch = D * K, [c, g] = canvas(cw, ch), [hc, h] = canvas(cw / 2, ch / 2), rnd = seeded(77), n = noiseField(5), X = (x) => (x + W / 2) * K, Z = (z) => (z + D / 2) * K;
  h.scale(0.5, 0.5); // same coordinates on both
  // --- slabs
  const cols = 6, rows = 5, sx = cw / cols, sy = ch / rows, tones = ['#c3a6de', '#bb9dd9', '#caafe2', '#bfa1db', '#cdb4e4', '#b899d6'];
  h.fillStyle = '#808080'; h.fillRect(0, 0, cw, ch);
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { g.fillStyle = tones[Math.floor(rnd() * 6)]; g.fillRect(i * sx, j * sy, sx, sy); const k = 122 + Math.floor(rnd() * 14); h.fillStyle = `rgb(${k},${k},${k})`; h.fillRect(i * sx, j * sy, sx, sy); }
  // --- repairs: poured bitumen, never quite square
  for (const [x, z, w, d, a] of [[-2.7, -4.5, 2.1, 1.1, 0.08], [5.2, 4.3, 1.5, 1.7, -0.12], [3.3, -2.0, 1.1, 0.7, 0.5]]) {
    const pts = []; for (let k = 0; k < 14; k++) { const t = (k / 14) * 6.283, q = 1 / Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t))) * (0.80 + rnd() * 0.22); pts.push([Math.cos(t) * q * w * K / 2, Math.sin(t) * q * d * K / 2]); }
    for (const [t, f, l] of [[g, 'rgba(96,60,150,.34)', 'rgba(84,44,138,.42)'], [h, '#8a8a8a', '#9c9c9c']]) {
      t.save(); t.translate(X(x), Z(z)); t.rotate(a); t.beginPath(); pts.forEach(([px, py], k) => { const [nx, ny] = pts[(k + 1) % 14]; if (!k) t.moveTo((px + nx) / 2, (py + ny) / 2); const [mx, my] = pts[(k + 2) % 14]; t.quadraticCurveTo(nx, ny, (nx + mx) / 2, (ny + my) / 2); }); t.closePath(); t.fillStyle = f; t.fill(); t.lineWidth = 6; t.strokeStyle = l; t.stroke(); t.restore();
    }
  }
  // --- joints: sealed with tar, lit on one side
  const joint = (x0, y0, x1, y1) => {
    g.lineCap = 'butt'; g.strokeStyle = 'rgba(62,22,108,.82)'; g.lineWidth = 9; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    const v = x0 === x1; g.strokeStyle = 'rgba(255,226,246,.42)'; g.lineWidth = 4; g.beginPath(); g.moveTo(x0 + (v ? 7 : 0), y0 + (v ? 0 : 7)); g.lineTo(x1 + (v ? 7 : 0), y1 + (v ? 0 : 7)); g.stroke();
    h.strokeStyle = '#303030'; h.lineWidth = 11; h.beginPath(); h.moveTo(x0, y0); h.lineTo(x1, y1); h.stroke();
  };
  for (let i = 1; i < cols; i++) joint(i * sx, 0, i * sx, ch);
  for (let j = 1; j < rows; j++) joint(0, j * sy, cw, j * sy);
  // --- cracks
  for (let i = 0; i < 15; i++) {
    let x = rnd() * cw, y = rnd() * ch, a = rnd() * 6.3; const pts = [[x, y]];
    for (let k = 0; k < 9; k++) { a += (rnd() - 0.5) * 1.5; x += Math.cos(a) * 27; y += Math.sin(a) * 27; pts.push([x, y]); }
    pts.forEach(([px, py], k) => { if (!k) return; const w = (1 - k / pts.length) * 6.5 + 1.2; for (const [t, col, lw, o] of [[g, 'rgba(46,12,84,.85)', w, 0], [g, 'rgba(255,230,250,.34)', w * 0.5, 3.5], [h, '#383838', w + 3, 0]]) { t.strokeStyle = col; t.lineWidth = lw; t.lineCap = 'round'; t.beginPath(); t.moveTo(pts[k - 1][0] + o, pts[k - 1][1] + o); t.lineTo(px + o, py + o); t.stroke(); } });
    if (rnd() < 0.5) { const [px, py] = pts[3], b = a + 1.2; g.strokeStyle = 'rgba(46,12,84,.75)'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(b) * 46, py + Math.sin(b) * 46); g.stroke(); }
  }
  // --- markings, on their own layer so they can wear off
  const [pc, p] = canvas(cw, ch); p.lineJoin = 'round';
  p.save(); p.translate(cw / 2, ch / 2);
  p.lineWidth = 27; p.strokeStyle = 'rgba(255,245,229,.92)'; p.beginPath(); p.arc(0, 0, 255, 0, 7); p.stroke();
  p.lineWidth = 9; p.setLineDash([38, 26]); p.beginPath(); p.arc(0, 0, 298, 0, 7); p.stroke(); p.setLineDash([]);
  p.rotate(-0.08); p.fillStyle = 'rgba(255,236,0,.96)'; p.beginPath();
  for (const [x, y] of [[-58, -150], [58, -165], [58, 0], [140, -8], [0, 160], [-140, 8], [-58, 4]]) p.lineTo(x, y);
  p.closePath(); p.fill(); p.restore();
  p.textAlign = 'center'; p.textBaseline = 'middle'; p.fillStyle = 'rgba(255,245,229,.80)';
  const text = (t, x, y, a, size = 94) => { p.save(); p.translate(cw * x, ch * y); p.rotate(a); p.font = `italic 900 ${size}px Kanit, Impact, sans-serif`; p.fillText(t, 0, 0); p.restore(); };
  text('MIND THE GAP', 0.2, 0.8, -0.06); text('NO REFUNDS', 0.8, 0.21, 0.05);
  text('72 M ↓', 0.90, 0.62, -Math.PI / 2, 84); text('72 M ↓', 0.10, 0.40, Math.PI / 2, 84);
  // somebody was here
  p.save(); p.translate(cw * 0.655, ch * 0.845); p.rotate(-0.5); p.strokeStyle = 'rgba(255,250,255,.85)'; p.lineWidth = 7; p.setLineDash([22, 9]);
  p.beginPath(); p.ellipse(0, 0, 62, 78, 0, 0, 7); p.stroke(); for (const [x, y, r] of [[-104, -52, 30], [96, -78, 30], [-44, 118, 25], [52, 112, 25]]) { p.beginPath(); p.arc(x, y, r, 0, 7); p.stroke(); } p.restore(); p.setLineDash([]);
  text('HE JUMPED. SURE.', 0.655, 0.955, -0.02, 34);
  // --- grain, stains and wear, pixel by pixel
  const img = g.getImageData(0, 0, cw, ch), a = img.data, pi = p.getImageData(0, 0, cw, ch), b = pi.data, hi = h.getImageData(0, 0, cw / 2, ch / 2), q = hi.data;
  for (let y = 0, i = 0; y < ch; y++) for (let x = 0; x < cw; x++, i += 4) {
    const big = n(x * 0.0052, y * 0.0052), mid = n(x * 0.021 + 40, y * 0.021), fine = n(x * 0.17, y * 0.17 + 9), grit = n(x * 0.61 + 3, y * 0.61);
    const stain = Math.max(0, big * 0.75 + mid * 0.25 - 0.50) * 1.1, l = 1 + (mid - 0.5) * 0.10 + (fine - 0.5) * 0.09 + (grit - 0.5) * 0.07;
    a[i] = a[i] * l * (1 - stain * 0.34); a[i + 1] = a[i + 1] * l * (1 - stain * 0.42); a[i + 2] = a[i + 2] * l * (1 - stain * 0.20);
    if (grit > 0.93) { a[i] += 24; a[i + 1] += 22; a[i + 2] += 16; } else if (grit < 0.055) { a[i] *= 0.80; a[i + 1] *= 0.74; a[i + 2] *= 0.84; }
    if (b[i + 3]) { const wear = mid * 0.55 + fine * 0.45; b[i + 3] *= wear > 0.60 ? 0.34 : wear > 0.55 ? 0.72 : 1; if (b[i + 3] > 20 && !(x & 1) && !(y & 1)) { const o = ((y >> 1) * (cw >> 1) + (x >> 1)) * 4; q[o] += 7; } }
  }
  for (let y = 0, i = 0; y < ch / 2; y++) for (let x = 0; x < cw / 2; x++, i += 4) { const v = q[i] + (n(x * 0.33, y * 0.33 + 9) - 0.5) * 20 + (n(x * 1.21 + 3, y * 1.21) - 0.5) * 16; q[i] = q[i + 1] = q[i + 2] = v; }
  g.putImageData(img, 0, 0); p.putImageData(pi, 0, 0); h.setTransform(1, 0, 0, 1, 0, 0); h.putImageData(hi, 0, 0); h.scale(0.5, 0.5);
  g.drawImage(pc, 0, 0);
  // --- contact shade: where things meet the floor, light does not reach
  g.save(); g.shadowColor = 'rgba(40,8,84,.95)'; g.fillStyle = 'rgba(40,8,84,.55)';
  for (const s of [...ARENA.solids, ...ARENA.barriers]) for (const blur of [70, 26]) { g.shadowBlur = blur; g.fillRect(X(s.x - s.hx), Z(s.z - s.hz), s.hx * 2 * K, s.hz * 2 * K); }
  g.restore();
  // --- drains
  for (const [x, z] of [[-3.2, -6.0], [8.0, 0.9]]) {
    g.save(); g.translate(X(x), Z(z)); g.shadowColor = 'rgba(40,8,84,.8)'; g.shadowBlur = 22; g.fillStyle = '#4d2584'; g.beginPath(); g.roundRect(-36, -36, 72, 72, 10); g.fill(); g.shadowBlur = 0; g.strokeStyle = P.black; g.lineWidth = 5; g.stroke();
    g.fillStyle = '#190a30'; for (let k = 0; k < 5; k++) g.fillRect(-26, -25 + k * 11.5, 52, 6); g.restore(); h.fillStyle = '#5a5a5a'; h.fillRect(X(x) - 30, Z(z) - 30, 60, 60);
  }
  // --- hazard border, scuffed by everybody who tried to stay
  const e = 50; const stripe = (x, y, w, d, along) => { g.save(); g.beginPath(); g.rect(x, y, w, d); g.clip(); g.fillStyle = '#ffdf00'; g.fillRect(x, y, w, d); g.fillStyle = P.black; const L = along ? w : d; for (let k = -92; k < L + 92; k += 92) { g.beginPath(); if (along) { g.moveTo(x + k, y + d); g.lineTo(x + k + 46, y + d); g.lineTo(x + k + 46 + e, y); g.lineTo(x + k + e, y); } else { g.moveTo(x, y + k); g.lineTo(x + w, y + k - e); g.lineTo(x + w, y + k - e + 46); g.lineTo(x, y + k + 46); } g.fill(); } g.restore(); };
  stripe(0, 0, cw, e, true); stripe(0, ch - e, cw, e, true); stripe(0, e, e, ch - 2 * e, false); stripe(cw - e, e, e, ch - 2 * e, false);
  for (let i = 0; i < 260; i++) { const s = rnd() < 0.5, x = s ? rnd() * cw : rnd() < 0.5 ? rnd() * e : cw - rnd() * e, y = s ? (rnd() < 0.5 ? rnd() * e : ch - rnd() * e) : rnd() * ch; g.fillStyle = rnd() < 0.6 ? 'rgba(160,122,200,.62)' : 'rgba(40,14,72,.45)'; g.beginPath(); g.ellipse(x, y, 2 + rnd() * 11, 1.5 + rnd() * 4, rnd() * 3, 0, 7); g.fill(); }
  g.strokeStyle = P.black; g.lineWidth = 7; g.strokeRect(e, e, cw - 2 * e, ch - 2 * e);
  g.save(); g.shadowColor = 'rgba(48,10,96,.75)'; g.shadowBlur = 46; g.lineWidth = 3; g.strokeStyle = 'rgba(48,10,96,.5)'; for (let k = 0; k < 2; k++) g.strokeRect(e + 2, e + 2, cw - 2 * e - 4, ch - 2 * e - 4); g.restore();
  // --- water
  const [wc, w] = canvas(cw / 4, ch / 4); w.fillStyle = '#000'; w.fillRect(0, 0, cw, ch); w.scale(0.25, 0.25); w.globalCompositeOperation = 'lighten';
  for (const [x, z, r, st, turn] of PUDDLES) for (const [dx, dz, k] of [[0, 0, 1], [0.75, 0.25, 0.62], [-0.7, -0.2, 0.55]]) { w.save(); w.translate(X(x), Z(z)); w.rotate(turn); w.translate(dx * r * st * K, dz * r * K); w.scale(st, 1); const G = w.createRadialGradient(0, 0, 0, 0, 0, r * k * K * 1.35); G.addColorStop(0, '#fff'); G.addColorStop(1, '#000'); w.fillStyle = G; w.beginPath(); w.arc(0, 0, r * k * K * 1.35, 0, 7); w.fill(); w.restore(); }
  const tex = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  return { map: tex(c, true), bump: tex(hc, false), wet: tex(wc, false) };
}

export function roofMaterial() {
  const { map, bump, wet } = paintRoof();
  return comicMaterial({
    map, bumpMap: bump, bumpScale: 1.2, halftone: 0.6, gloss: 0, rim: 0, uniforms: { uWet: { value: wet } },
    surface: {
      name: 'roof',
      head: 'uniform sampler2D uWet;',
      body: /* glsl */`
        vec3 toEye = inverseTransformDirection(V, viewMatrix), wp = cameraPosition - toEye * length(vViewPosition), Nr = inverseTransformDirection(normal, viewMatrix);
        // clouds passing over
        float cloud = smoothstep(.44, .66, vnoise(wp.xz * .11 + vec2(uTime * .055, uTime * .02)) * .7 + vnoise(wp.xz * .27 + uTime * .05) * .3);
        col *= mix(vec3(1.), vec3(.86, .80, .93), cloud);
        // the low sun skims the concrete
        vec3 sunDir = vec3(.158, .055, -.986), Rr = reflect(-toEye, normalize(mix(vec3(0., 1., 0.), Nr, .55)));
        col += base * vec3(1., .50, .24) * pow(max(dot(Rr, sunDir), 0.), 5.) * .55;
        // puddles: a dark damp rim, then the sky with its clouds and the sun in it
        float depth = texture2D(uWet, vMapUv).r + (vnoise(wp.xz * 3.1) - .5) * .13 + (vnoise(wp.xz * 9.) - .5) * .04;
        float damp = smoothstep(.22, .46, depth), pool = smoothstep(.470, .492, depth);
        col *= mix(vec3(1.), vec3(.74, .66, .80), damp);
        vec2 rip = vec2(vnoise(wp.xz * 4. + uTime * .6), vnoise(wp.xz * 4. + 31. - uTime * .5)) - .5;
        vec3 Rw = reflect(-toEye, normalize(vec3(rip.x * .07, 1., rip.y * .07)));
        vec2 up = Rw.xz / max(Rw.y, .15); // where the reflected ray meets the clouds
        vec3 sky = mix(s2l(vec3(.82, .44, .92)), s2l(vec3(.40, .22, .86)), smoothstep(.25, .75, Rw.y));
        float deck = vnoise(up * vec2(1.3, 2.6) + vec2(uTime * .04, 5.)) * .7 + vnoise(up * vec2(3.4, 6.5) + 3.) * .3;
        sky = mix(sky, s2l(vec3(1., .66, .86)), smoothstep(.54, .58, deck) * .8);
        sky = mix(sky, s2l(vec3(1., .90, .62)), smoothstep(.20, .14, length((up - vec2(.16 + rip.x * .3, -1.5)) * vec2(1.6, .55))) * .9);
        col = mix(col, sky, pool * .86 * mix(.62, 1., k));
        // a dark lip and a bright meniscus give it an edge
        float lip = smoothstep(.470, .480, depth) * (1. - smoothstep(.492, .502, depth)); col = mix(col, s2l(vec3(.28, .10, .52)), lip * .65);
        col = mix(col, vec3(1., .94, .97), smoothstep(.520, .528, depth) * (1. - smoothstep(.540, .548, depth)) * smoothstep(.45, .62, vnoise(wp.xz * 1.3 + 7.)));
        col = mix(vec3(dot(col, vec3(.2126, .7152, .0722))), col, ${LOOK.roof.saturation.toFixed(3)});`,
    },
  });
}
