import * as THREE from 'three';
import { at, box, cyl, merge, paint } from './geometry.js';
import { SHARED } from './materials.js';
import { PALETTE as P } from './palette.js';

/** The name of the house, on legs along the back edge. Goes down with the back strip. */
export class RoofSign {
  /**
   * @param v the ArenaView it belongs to
   * @param o x, y: middle of the board; w, h: size; back: colour; lines: [text, height 0..1, colour]; badge: a letter in a square of its own;
   *   legs: how far down they go; glow: letters as neon tubes in this colour; bulbs: running lights around the frame; frame: its colour
   */
  constructor(v, { x, y, w, h, back, lines, badge = null, legs, glow = null, bulbs = false, frame = P.black }) {
    const z = -v.layout.halfZ - 0.75, parts = [paint(box(w + 0.3, h + 0.3, 0.26, 0.07), frame)];
    for (const s of [-0.34, 0.34]) parts.push(paint(at(cyl(0.09, 0.09, legs, 10), w * s, -h / 2 - legs / 2 + 0.1, -0.06), P.black), paint(at(box(0.5, 0.12, 0.9, 0.03), w * s, -y - 0.12, 0.35), P.black));
    const board = v._add(merge(parts), v.decorMat); board.position.set(x, y, z);

    const px = 128, W = Math.round(w * px), H = Math.round(h * px), c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    g.fillStyle = back; g.fillRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    let left = 0; if (badge) { left = H; g.fillStyle = P.ivory; g.beginPath(); g.roundRect(H * 0.12, H * 0.12, H * 0.76, H * 0.76, H * 0.12); g.fill(); g.fillStyle = back; g.font = `italic 900 ${H * 0.78}px Kanit, Impact, sans-serif`; g.fillText(badge, H * 0.49, H * 0.54); }
    let top = (1 - lines.reduce((a, l) => a + l[1], 0)) * H / 2;
    for (const [text, k, color] of lines) {
      const room = (W - left) * (bulbs ? 0.86 : 0.9); let size = H * k * 0.86; g.font = `italic 900 ${size}px Kanit, Impact, sans-serif`; const long = g.measureText(text).width; if (long > room) { size *= room / long; g.font = `italic 900 ${size}px Kanit, Impact, sans-serif`; }
      const cx = left + (W - left) / 2, cy = top + H * k * 0.54; top += H * k;
      if (glow) { g.save(); g.shadowColor = glow; g.shadowBlur = 34; g.strokeStyle = glow; g.lineWidth = 11; for (let i = 0; i < 2; i++) g.strokeText(text, cx, cy); g.restore(); g.strokeStyle = '#fff0fa'; g.lineWidth = 4; g.strokeText(text, cx, cy); } else { g.fillStyle = color; g.fillText(text, cx, cy); }
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    this.face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, color: '#e9dcf0' })); this.face.position.set(x, y, z + 0.14); v.group.add(this.face);
    this.neon = !!glow; const objects = [board, this.face];
    if (bulbs) {
      const spots = [], n = Math.round(w / 0.42), m = Math.round(h / 0.42); for (let i = 0; i <= n; i++) for (const s of [-1, 1]) spots.push([-w / 2 + (i / n) * w, s * h / 2]); for (let i = 1; i < m; i++) for (const s of [-1, 1]) spots.push([s * w / 2, -h / 2 + (i / m) * h]);
      const geo = new THREE.SphereGeometry(0.085, 10, 8), mat = new THREE.ShaderMaterial({ uniforms: { uTime: SHARED.uTime },
        vertexShader: 'varying float vI; uniform float uTime; void main(){ vec4 p = instanceMatrix * vec4(position, 1.); vI = step(.5, fract((instanceMatrix[3].x + instanceMatrix[3].y) * .6 - uTime * .9)); gl_Position = projectionMatrix * modelViewMatrix * p; }',
        fragmentShader: 'varying float vI; void main(){ gl_FragColor = vec4(mix(vec3(.62, .30, .10), vec3(1., .93, .62), vI), 1.);\n#include <colorspace_fragment>\n}' });
      const b = new THREE.InstancedMesh(geo, mat, spots.length), M = new THREE.Matrix4(); spots.forEach(([a, e], i) => b.setMatrixAt(i, M.makeTranslation(a, e, 0))); b.frustumCulled = false; b.position.set(x, y, z + 0.2); v.group.add(b); objects.push(b);
    }
    v.pieces.push({ sides: [3], objects }); v.back.push(...objects);
  }

  /** Neon tubes have moods. */
  update(t) { if (!this.neon) return; const f = Math.sin(t * 1.7) * Math.sin(t * 13.1) > 0.86 ? 0.45 : 1; this.face.material.color.setRGB(0.93 * f, 0.87 * f, 0.94 * f); }
}
