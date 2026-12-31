import { PALETTE as P } from './palette.js';

const WHITE = 'rgba(255,245,229,.88)';
/** A comic star, `n` points. */
const star = (g, x, y, r, n = 5, turn = -Math.PI / 2, k = 0.46) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = turn + (i / n) * Math.PI, q = i % 2 ? r * k : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); };

/**
 * What is painted on each roof. `lay` goes on the slabs before the joints, `mark`
 * onto a layer of its own that wears off. Positions: X(x), Z(z) take metres.
 * repairs: x, z, width, depth, turn. puddles: x, z, radius, stretch, turn; kept away from the spawn points.
 */
export const ROOF_STYLES = {
  home: {
    seed: 77, cols: 6, rows: 5, tones: ['#c3a6de', '#bb9dd9', '#caafe2', '#bfa1db', '#cdb4e4', '#b899d6'], border: ['#ffdf00', P.black],
    repairs: [[-2.7, -4.5, 2.1, 1.1, 0.08], [5.2, 4.3, 1.5, 1.7, -0.12], [3.3, -2.0, 1.1, 0.7, 0.5]], drains: [[-3.2, -6.0], [8.0, 0.9]],
    puddles: [[-6.4, -1.3, 0.78, 1.8, 0.25], [6.3, 1.0, 0.80, 1.7, -0.3], [1.7, -5.2, 0.72, 2.2, 0.1], [-1.4, 5.3, 0.55, 1.9, -0.15]],
    mark(p, { cw, ch, text }) {
      p.save(); p.translate(cw / 2, ch / 2);
      p.lineWidth = 27; p.strokeStyle = 'rgba(255,245,229,.92)'; p.beginPath(); p.arc(0, 0, 255, 0, 7); p.stroke();
      p.lineWidth = 9; p.setLineDash([38, 26]); p.beginPath(); p.arc(0, 0, 298, 0, 7); p.stroke(); p.setLineDash([]);
      p.rotate(-0.08); p.fillStyle = 'rgba(255,236,0,.96)'; p.beginPath();
      for (const [x, y] of [[-58, -150], [58, -165], [58, 0], [140, -8], [0, 160], [-140, 8], [-58, 4]]) p.lineTo(x, y);
      p.closePath(); p.fill(); p.restore();
      p.fillStyle = 'rgba(255,245,229,.80)';
      text('MIND THE GAP', 0.2, 0.8, -0.06); text('NO REFUNDS', 0.8, 0.21, 0.05);
      text('72 M ↓', 0.90, 0.62, -Math.PI / 2, 84); text('72 M ↓', 0.10, 0.40, Math.PI / 2, 84);
      // somebody was here
      p.save(); p.translate(cw * 0.655, ch * 0.845); p.rotate(-0.5); p.strokeStyle = 'rgba(255,250,255,.85)'; p.lineWidth = 7; p.setLineDash([22, 9]);
      p.beginPath(); p.ellipse(0, 0, 62, 78, 0, 0, 7); p.stroke(); for (const [x, y, r] of [[-104, -52, 30], [96, -78, 30], [-44, 118, 25], [52, 112, 25]]) { p.beginPath(); p.arc(x, y, r, 0, 7); p.stroke(); } p.restore(); p.setLineDash([]);
      text('HE JUMPED. SURE.', 0.655, 0.955, -0.02, 34);
    },
  },

  /** Top deck: bays left and right, arrows down the middle. */
  garage: {
    seed: 31, cols: 6, rows: 5, tones: ['#a9a6d8', '#a19dd2', '#b0addc', '#a5a1d5', '#b6b2e0', '#9d98cd'], border: ['#ffdf00', P.black],
    repairs: [[-1.6, 4.4, 1.9, 1.0, 0.1], [2.6, -3.4, 1.2, 0.8, -0.3]], drains: [[-3.4, -5.6], [3.6, 5.9]], puddles: [[-6.2, 2.9, 0.62, 1.7, 0.1], [2.9, 4.6, 0.6, 1.8, -0.2]],
    mark(p, { X, Z, text }) {
      p.strokeStyle = WHITE; p.lineWidth = 15; p.lineCap = 'round';
      for (const s of [-1, 1]) { for (let i = 0; i <= 4; i++) { const z = -4.2 + i * 2.5; p.beginPath(); p.moveTo(X(s * 8.3), Z(z)); p.lineTo(X(s * 4.9), Z(z)); p.stroke(); } p.beginPath(); p.moveTo(X(s * 8.3), Z(-4.2)); p.lineTo(X(s * 8.3), Z(5.8)); p.stroke(); }
      p.fillStyle = 'rgba(255,236,0,.95)';
      for (const [x, z, a] of [[-1.5, -2.2, 0], [1.5, 2.2, Math.PI]]) { p.save(); p.translate(X(x), Z(z)); p.rotate(a); p.beginPath(); for (const [px, py] of [[-34, 130], [34, 130], [34, -30], [92, -30], [0, -150], [-92, -30], [-34, -30]]) p.lineTo(px, py); p.closePath(); p.fill(); p.restore(); }
      p.lineWidth = 13; p.setLineDash([64, 44]); p.beginPath(); p.moveTo(X(0), Z(-5.6)); p.lineTo(X(0), Z(5.8)); p.stroke(); p.setLineDash([]);
      p.fillStyle = 'rgba(255,245,229,.80)'; for (const [i, t] of ['P1', 'P2', 'P3', 'P4'].entries()) { text(t, (6.6 + 9) / 18, (-2.95 + i * 2.5 + 7) / 14, -Math.PI / 2, 92); text(['P5', 'P6', 'VIP', 'P8'][i], (-6.6 + 9) / 18, (-2.95 + i * 2.5 + 7) / 14, Math.PI / 2, 92); }
      p.fillStyle = 'rgba(255,245,229,.78)'; text('NO PUNCHING ZONE', 0.5, 0.945, 0, 58); text('18 M ↓', 0.5, 0.055, Math.PI, 58);
      // tyre marks: somebody left in a hurry
      p.strokeStyle = 'rgba(44,22,90,.42)'; p.lineWidth = 24; for (const o of [0, 118]) { p.beginPath(); p.moveTo(X(-3.9) + o, Z(6)); p.bezierCurveTo(X(-3.7) + o, Z(3), X(-2.6) + o, Z(1.2), X(-3.2) + o, Z(-3.6)); p.stroke(); }
     
    },
  },

  /** Terrace: tiles, a red carpet, the crest of the house. */
  hotel: {
    seed: 53, cols: 6, rows: 5, tones: ['#eec6c4', '#e7bcbf', '#f3cfca', '#eac1c0', '#f5d5cd', '#e3b6bb'], border: ['#ff5f9e', P.ivory],
    repairs: [[5.6, 2.2, 1.0, 0.7, 0.2]], drains: [[6.4, -3.2], [-8.0, 2.6]], puddles: [[5.4, -2.0, 0.6, 1.8, 0.2], [-5.9, 2.2, 0.66, 1.7, -0.2]],
    lay(g, h, { cw, ch, K, X }) {
      const t = K * 0.7; g.fillStyle = 'rgba(178,92,140,.26)'; for (let i = 0; i * t < cw; i++) for (let j = 0; j * t < ch; j++) if ((i + j) % 2) g.fillRect(i * t, j * t, t, t);
      h.strokeStyle = '#6c6c6c'; h.lineWidth = 5; for (let i = 1; i * t < cw; i++) { h.beginPath(); h.moveTo(i * t, 0); h.lineTo(i * t, ch); h.stroke(); } for (let j = 1; j * t < ch; j++) { h.beginPath(); h.moveTo(0, j * t); h.lineTo(cw, j * t); h.stroke(); }
      const w = 2.5 * K, x = X(0) - w / 2; g.fillStyle = '#e3204c'; g.fillRect(x, 0, w, ch); g.fillStyle = '#b8123c'; for (let k = 0; k < ch; k += 26) g.fillRect(x, k, w, 6); // the carpet
      g.fillStyle = '#ffcf52'; g.fillRect(x + 16, 0, 15, ch); g.fillRect(x + w - 31, 0, 15, ch); h.fillStyle = '#959595'; h.fillRect(x, 0, w, ch);
    },
    mark(p, { cw, ch, text }) {
      p.fillStyle = '#ffcf52'; p.beginPath(); p.arc(cw / 2, ch / 2, 250, 0, 7); p.fill(); p.fillStyle = '#e3204c'; p.beginPath(); p.arc(cw / 2, ch / 2, 216, 0, 7); p.fill(); p.strokeStyle = '#ffcf52'; p.lineWidth = 9; p.beginPath(); p.arc(cw / 2, ch / 2, 188, 0, 7); p.stroke();
      p.fillStyle = '#ffcf52'; text('GH', 0.5, 0.507, -0.06, 210); for (const a of [-0.75, 0, 0.75]) { star(p, cw / 2 + Math.sin(a) * 150, ch / 2 - Math.cos(a) * 150, 26); p.fill(); }
      p.fillStyle = 'rgba(122,30,84,.70)'; text('PLEASE DO NOT FALL', 0.21, 0.9, -0.03, 66); text('CHECK-OUT ↓ 42 M', 0.8, 0.9, 0.03, 66); text('NO DIVING', 0.8, 0.13, 0.04, 78);
    },
  },

  /** A premiere on a roof that is too small for it. */
  cinema: {
    seed: 19, cols: 4, rows: 5, tones: ['#8d6fd0', '#8667ca', '#9677d6', '#8a6bcd', '#9d7fda', '#8061c4'], border: [P.ivory, P.black],
    repairs: [[3.4, 3.4, 1.0, 0.8, 0.2]], drains: [[-2.4, -5.9], [3.0, 5.8]], puddles: [[-4.0, 2.7, 0.5, 1.6, 0.2]],
    lay(g, h, { X, Z }) {
      g.save(); g.translate(X(0), Z(0)); g.fillStyle = 'rgba(255,190,60,.20)'; for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 1300, (i / 12) * 6.283, ((i + 0.5) / 12) * 6.283); g.fill(); } g.restore(); void h; // rays from the middle
    },
    mark(p, { cw, ch, X, Z, text }) {
      p.fillStyle = 'rgba(16,11,22,.55)'; star(p, cw / 2 + 12, ch / 2 + 16, 330); p.fill(); p.fillStyle = '#ffcf2e'; star(p, cw / 2, ch / 2, 326); p.fill(); p.strokeStyle = P.black; p.lineWidth = 13; p.lineJoin = 'round'; p.stroke(); p.strokeStyle = '#fff2b0'; p.lineWidth = 8; star(p, cw / 2, ch / 2, 262); p.stroke();
      p.fillStyle = P.black; text('YOU', 0.5, 0.515, -0.04, 118);
      const names = [['BONK', -3.7, 4.3], ['ZIP', 3.7, 4.6], ['BRUISER', 3.6, -3.4], ['BUBBLE', -3.6, -3.2]]; for (const [n, x, z] of names) { p.fillStyle = 'rgba(255,125,170,.92)'; star(p, X(x), Z(z), 128); p.fill(); p.strokeStyle = 'rgba(16,11,22,.7)'; p.lineWidth = 7; p.stroke(); p.fillStyle = P.black; text(n, (x + 6) / 12, (z + 0.08 + 7) / 14, 0, 38); }
      p.fillStyle = 'rgba(255,245,229,.82)'; text('66 M ↓', 0.93, 0.5, -Math.PI / 2, 62); text('DO YOUR OWN STUNTS', 0.5, 0.945, 0, 56);
    },
  },
};
