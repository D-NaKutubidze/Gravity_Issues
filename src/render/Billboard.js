import * as THREE from 'three';
import { LOOK } from './look.js';
import { SHARED } from './materials.js';
import { PALETTE as P } from './palette.js';

const W = 1024, H = 440, HOLD = 8, TURN = 1.1, SLATS = 26; // seconds per ad, seconds to turn

/** Everybody who bought space on the roof next door. Drawn, not loaded: a name, a line, a colour scheme. */
function posters() {
  const c = document.createElement('canvas'); c.width = W; c.height = H * ADS.length; const g = c.getContext('2d'); g.textAlign = 'center'; g.lineJoin = 'round';
  ADS.forEach((draw, i) => { g.save(); g.translate(0, H * i); g.beginPath(); g.rect(0, 0, W, H); g.clip(); draw(g); g.restore(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; return t;
}
const font = (g, size, w = 900) => { g.font = `italic ${w} ${size}px Kanit, Impact, sans-serif`; };
/** Slanted headline with an ink outline. */
function headline(g, text, x, y, size, fill, { ink = P.black, turn = -0.05, line = 24 } = {}) {
  g.save(); g.translate(x, y); g.rotate(turn); g.transform(1, 0, -0.08, 1, 0, 0); font(g, size); g.strokeStyle = ink; g.lineWidth = line + 10; g.strokeText(text, 6, 10); g.lineWidth = line; g.strokeText(text, 0, 0); g.fillStyle = fill; g.fillText(text, 0, 0); g.restore();
}
const line = (g, text, x, y, size, fill, turn = -0.05, w = 900) => { g.save(); g.translate(x, y); g.rotate(turn); font(g, size, w); g.fillStyle = fill; g.fillText(text, 0, 0); g.restore(); };
const dots = (g, color, max, rows = 28) => { g.fillStyle = color; for (let y = 0; y < rows; y++) for (let x = 0; x < 62; x++) { const r = Math.max(0, (y / rows) * max - 0.6); g.beginPath(); g.arc(x * 17 + (y % 2) * 8.5, y * 16.5, r, 0, 7); g.fill(); } };
const slab = (g, color, y0, y1) => { g.fillStyle = color; g.beginPath(); g.moveTo(0, H); g.lineTo(0, y0); g.lineTo(W, y1); g.lineTo(W, H); g.fill(); };

const ADS = [
  (g) => { // the landlord
    g.fillStyle = P.purple; g.fillRect(0, 0, W, H); dots(g, 'rgba(75,0,143,.6)', 7.5); slab(g, P.yellow, 336, 276);
    headline(g, 'SquadPlayz', 512, 186, 166, P.ivory); line(g, 'WHAT GOES UP… GETS PUNCHED', 512, 395, 62, P.black, -0.055);
  },
  (g) => { // an insurance company that has met the players
    g.fillStyle = '#F4E6D2'; g.fillRect(0, 0, W, H); dots(g, 'rgba(0,160,190,.20)', 7); g.fillStyle = '#0B8FA8'; g.fillRect(0, 0, W, 26); g.fillRect(0, H - 118, W, 118);
    g.save(); g.translate(150, 170); g.strokeStyle = P.black; g.lineWidth = 12; g.fillStyle = P.pink; g.beginPath(); g.arc(0, 0, 92, Math.PI, 0); g.quadraticCurveTo(69, -28, 46, 0); g.quadraticCurveTo(23, -28, 0, 0); g.quadraticCurveTo(-23, -28, -46, 0); g.quadraticCurveTo(-69, -28, -92, 0); g.fill(); g.stroke(); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 92); g.arc(-18, 92, 18, 0, Math.PI); g.stroke();
    g.beginPath(); g.moveTo(30, -84); g.lineTo(10, -52); g.lineTo(34, -40); g.lineTo(16, -14); g.stroke(); g.restore(); // umbrella, cracked
    headline(g, 'GRAVITY', 600, 145, 128, '#0B8FA8', { ink: P.black, turn: -0.03, line: 16 }); headline(g, 'INSURANCE', 618, 268, 108, P.ivory, { turn: -0.03, line: 20 }); line(g, 'WE DON’T COVER THIS.', 512, 402, 74, P.ivory, 0);
  },
  (g) => { // lampra.io
    const s = g.createRadialGradient(210, 200, 10, 210, 200, 620); s.addColorStop(0, '#FFE98A'); s.addColorStop(0.22, '#FF9A3D'); s.addColorStop(0.6, '#5B1E8C'); s.addColorStop(1, '#240A4A'); g.fillStyle = s; g.fillRect(0, 0, W, H); dots(g, 'rgba(20,4,48,.35)', 6);
    g.save(); g.translate(205, 205); g.strokeStyle = P.black; g.lineWidth = 12; g.fillStyle = '#FFF6C8'; g.beginPath(); g.arc(0, -18, 84, Math.PI * 0.82, Math.PI * 0.18); g.lineTo(34, 92); g.lineTo(-34, 92); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#C9BEDA'; g.fillRect(-34, 92, 68, 44); g.strokeRect(-34, 92, 68, 44); g.beginPath(); g.moveTo(-30, 0); g.lineTo(-12, 40); g.lineTo(0, 4); g.lineTo(12, 40); g.lineTo(30, 0); g.stroke(); g.restore();
    headline(g, 'Lampra.io', 655, 225, 136, '#FFF6C8', { turn: -0.03, line: 20 }); line(g, 'LOOK IT UP. NOT DOWN.', 650, 340, 60, P.yellow, -0.03);
  },
  (g) => { // Kavkaz Rally
    g.fillStyle = '#7CCBE8'; g.fillRect(0, 0, W, H); [['#A9B8D8', 210, 118, 0], ['#5F7FA8', 262, 92, 1], ['#2F4F6E', 318, 66, 0]].forEach(([c, y, up, odd], k) => { // three ranges, snow on the first
      const peaks = []; for (let i = -1; i <= 9; i++) peaks.push([i * 128 + k * 34, i % 2 ? y : y - up * (0.72 + 0.28 * Math.sin(i * 2.3 + k))]);
      g.fillStyle = c; g.beginPath(); g.moveTo(-200, H); for (const [x, h] of peaks) g.lineTo(x + (odd ? 60 : 0), h); g.lineTo(W + 200, H); g.fill();
      if (!k) for (const [x, h] of peaks) if (h < y - 60) { g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(x, h); g.lineTo(x + 34, h + 32); g.lineTo(x + 10, h + 24); g.lineTo(x - 8, h + 38); g.lineTo(x - 34, h + 32); g.fill(); }
    });
    slab(g, '#E8432E', 352, 330); g.save(); g.translate(835, 300); g.rotate(-0.12); g.strokeStyle = P.black; g.lineWidth = 11; g.fillStyle = P.yellow; g.beginPath(); g.moveTo(-122, 14); g.lineTo(-112, -30); g.lineTo(-56, -40); g.lineTo(-26, -84); g.lineTo(54, -84); g.lineTo(84, -36); g.lineTo(122, -22); g.lineTo(122, 14); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#BDF0FF'; g.beginPath(); g.moveTo(-34, -42); g.lineTo(-14, -72); g.lineTo(44, -72); g.lineTo(62, -42); g.closePath(); g.fill(); g.stroke(); for (const x of [-68, 72]) { g.fillStyle = P.black; g.beginPath(); g.arc(x, 18, 34, 0, 7); g.fill(); g.fillStyle = P.ivory; g.beginPath(); g.arc(x, 18, 14, 0, 7); g.fill(); } g.restore();
    headline(g, 'KAVKAZ RALLY', 470, 178, 122, P.ivory, { turn: -0.05, line: 22 }); line(g, 'SAME GRAVITY. MORE WHEELS.', 430, 418, 56, P.ivory, -0.018);
  },
  (g) => { // a drink that should not exist
    g.fillStyle = '#B6FF3D'; g.fillRect(0, 0, W, H); dots(g, 'rgba(40,140,60,.38)', 7.5); slab(g, P.black, 350, 318);
    g.save(); g.translate(170, 205); g.rotate(0.2); g.strokeStyle = P.black; g.lineWidth = 12; g.fillStyle = P.pink; g.beginPath(); g.roundRect(-66, -140, 132, 280, 22); g.fill(); g.stroke(); g.fillStyle = '#D8D0E6'; g.fillRect(-56, -152, 112, 20); g.strokeRect(-56, -152, 112, 20); g.fillStyle = P.yellow; g.beginPath(); for (const [x, y] of [[14, -84], [-36, 14], [-2, 14], [-18, 90], [40, -20], [6, -20], [30, -84]]) g.lineTo(x, y); g.closePath(); g.fill(); g.stroke(); g.restore();
    headline(g, 'WOBBLE JUICE', 628, 196, 99, P.pink, { turn: -0.05, line: 24 }); line(g, 'ENERGY DRINK', 640, 278, 48, P.black, -0.05); line(g, 'NOW WITH 0% BALANCE', 560, 410, 62, '#B6FF3D', -0.03);
  },
];

/** The poster itself: slats that turn over to the next customer, like the big ones by the motorway. */
export class Billboard {
  constructor(w, h) {
    this.u = { uMap: { value: posters() }, uA: { value: 0 }, uB: { value: 1 }, uK: { value: 0 }, uLight: { value: LOOK.board.brightness } };
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */`varying vec2 vU; uniform sampler2D uMap; uniform float uA, uB, uK, uLight;
        void main(){
          float n = ${SLATS.toFixed(1)}, i = floor(vU.x * n), f = fract(vU.x * n) - .5, k = clamp(uK * 1.7 - i / n * .7, 0., 1.); k = k * k * (3. - 2. * k);
          float turn = k < .5 ? k * 2. : 2. - k * 2., c = cos(turn * 1.5), x = f / max(c, .02), page = k < .5 ? uA : uB;
          vec2 q = vec2((i + .5 + x) / n, (${(ADS.length - 1).toFixed(1)} - page + vU.y) / ${ADS.length.toFixed(1)});
          vec3 col = abs(x) > .5 ? vec3(.03, .012, .05) : textureGrad(uMap, q, dFdx(vU) * vec2(1., ${(1 / ADS.length).toFixed(4)}), dFdy(vU) * vec2(1., ${(1 / ADS.length).toFixed(4)})).rgb * (1. - turn * .45);
          gl_FragColor = vec4(col * uLight, 1.);
          #include <colorspace_fragment>
        }`,
    }));
    this.t = 0; this.dim = 1;
  }

  /** @param calm the menu: the logo and the toys come first */
  update(dt, calm) {
    this.t += dt; const n = ADS.length, page = Math.floor(this.t / HOLD), k = (this.t - page * HOLD - (HOLD - TURN)) / TURN;
    this.u.uA.value = page % n; this.u.uB.value = (page + 1) % n; this.u.uK.value = Math.max(0, Math.min(1, k));
    this.dim += ((calm ? LOOK.board.menu : 1) - this.dim) * Math.min(1, dt * 3); this.u.uLight.value = LOOK.board.brightness * this.dim;
  }
}
