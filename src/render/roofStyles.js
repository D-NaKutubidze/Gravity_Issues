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

  /** Open plan, in every direction. Carpet tiles, and last quarter's figures. */
  office: {
    seed: 23, fresh: 0.16, cols: 6, rows: 5, tones: ['#a7b4e0', '#9fadda', '#b0bce6', '#a3b1dd', '#b8c3ea', '#98a6d4'], border: [P.ivory, '#2b3a94'],
    repairs: [[2.4, 4.6, 1.3, 0.9, 0.2]], drains: [[-6.6, -2.6], [6.4, 4.0]], puddles: [[-2.6, -4.4, 0.42, 1.3, 0.3], [6.5, 1.6, 0.5, 1.6, -0.2]], // coffee, probably
    lay(g, h, { cw, ch, K }) {
      const t = K * 1; for (let i = 0; i * t < cw; i++) for (let j = 0; j * t < ch; j++) { g.fillStyle = (i + j) % 2 ? 'rgba(70,84,170,.20)' : 'rgba(255,255,255,.07)'; g.fillRect(i * t, j * t, t, t); g.strokeStyle = 'rgba(60,70,150,.18)'; g.lineWidth = 3; for (let k = 14; k < t; k += 22) { g.beginPath(); if ((i + j) % 2) { g.moveTo(i * t + k, j * t + 6); g.lineTo(i * t + k, (j + 1) * t - 6); } else { g.moveTo(i * t + 6, j * t + k); g.lineTo((i + 1) * t - 6, j * t + k); } g.stroke(); } }
      h.strokeStyle = '#707070'; h.lineWidth = 5; for (let i = 1; i * t < cw; i++) { h.beginPath(); h.moveTo(i * t, 0); h.lineTo(i * t, ch); h.stroke(); } for (let j = 1; j * t < ch; j++) { h.beginPath(); h.moveTo(0, j * t); h.lineTo(cw, j * t); h.stroke(); }
    },
    mark(p, { cw, ch, X, Z, text }) {
      const cx = cw / 2, cy = ch / 2, R = 268; let a0 = -Math.PI / 2; p.lineJoin = 'round'; // where the day goes
      for (const [k, c, t, r] of [[0.62, '#ff4f7e', 'FALLING', 0.52], [0.26, '#ffd23a', 'COFFEE', 0.62], [0.12, '#35c9f0', 'WORK', 0.66]]) { const a1 = a0 + k * Math.PI * 2, m = (a0 + a1) / 2; p.beginPath(); p.moveTo(cx, cy); p.arc(cx, cy, R, a0, a1); p.closePath(); p.fillStyle = c; p.fill(); p.strokeStyle = P.black; p.lineWidth = 11; p.stroke(); p.fillStyle = P.black; text(t, (cx + Math.cos(m) * R * r) / cw, (cy + Math.sin(m) * R * r) / ch, 0, k > 0.5 ? 58 : k > 0.2 ? 48 : 38); a0 = a1; }
      p.fillStyle = 'rgba(255,245,229,.86)'; for (const [x, z, a, t] of [[-6.6, 4.9, 0, '← EXIT'], [6.7, -2.9, 0, 'EXIT →'], [4.5, 5.6, 0, 'EXIT ↓'], [-2.6, -5.7, 0, '↑ EXIT']]) text(t, X(x) / cw, Z(z) / ch, a, 66);
      p.fillStyle = 'rgba(43,58,148,.74)'; text('MIND THE DEADLINE', 0.5, 0.945, 0, 58); text('90 M ↓', 0.045, 0.32, Math.PI / 2, 62); text('HR IS DOWNSTAIRS', 0.955, 0.66, -Math.PI / 2, 50);
    },
  },

  /** Bare concrete, and a clear idea of where it will break. */
  site: {
    seed: 41, fresh: 0.07, cols: 6, rows: 5, tones: ['#d3bdd0', '#cbb3ca', '#dac6d6', '#cfb8cd', '#d6c1d3', '#c6adc6'], border: ['#ff8a2a', P.black],
    repairs: [[-4.4, 2.0, 1.5, 0.9, 0.2], [4.9, -4.6, 1.2, 0.8, -0.3]], drains: [], puddles: [[5.4, 2.6, 0.6, 1.7, 0.2], [-6.9, 2.0, 0.55, 1.4, -0.3]],
    lay(g, h, { K, X, Z }) { // somebody has run out of floor and used what was there
      const plank = (x, z, w, n, a) => { for (const t of [g, h]) { t.save(); t.translate(X(x), Z(z)); t.rotate(a); for (let i = 0; i < n; i++) { const y = (i - n / 2) * 0.3 * K, o = ((i * 37) % 11) * 2 - 10; t.fillStyle = t === g ? ['#f0b56e', '#e6a55c', '#f6c283'][i % 3] : '#a6a6a6'; t.fillRect(-w * K / 2 + o, y + 2, w * K, 0.3 * K - 5); if (t === g) { t.fillStyle = 'rgba(90,40,70,.8)'; for (const s of [-1, 1]) { t.beginPath(); t.arc(s * (w * K / 2 - 20) + o, y + 0.15 * K, 4.5, 0, 7); t.fill(); } } } t.restore(); } };
      plank(-1.9, -4.9, 2.5, 5, 0.06); plank(3.3, 5.2, 2.9, 4, -0.05); plank(-4.6, 4.9, 2.1, 5, 1.5);
    },
    mark(p, { cw, ch, K, X, Z, text }) {
      p.strokeStyle = 'rgba(255,92,30,.95)'; p.lineWidth = 11; p.setLineDash([46, 30]); for (const s of [-1, 1]) { p.beginPath(); p.moveTo(X(s * 6), 0); p.lineTo(X(s * 6), ch); p.stroke(); p.beginPath(); p.moveTo(0, Z(s * 4.2)); p.lineTo(cw, Z(s * 4.2)); p.stroke(); } p.setLineDash([]);
      p.fillStyle = 'rgba(255,92,30,.95)'; text('✂', X(-6) / cw, Z(0.5) / ch, -Math.PI / 2, 90); text('✂', X(1.6) / cw, Z(4.2) / ch, 0, 90); text('BREAKS HERE', X(-1.0) / cw, Z(3.78) / ch, 0, 58); text('AND HERE', X(6.42) / cw, Z(-1.2) / ch, Math.PI / 2, 58);
      p.lineWidth = 15; p.strokeStyle = 'rgba(43,120,255,.9)'; p.beginPath(); p.arc(cw / 2, ch / 2, 250, 0, 7); p.stroke(); p.beginPath(); p.moveTo(cw / 2 - 165, ch / 2 - 165); p.lineTo(cw / 2 + 165, ch / 2 + 165); p.moveTo(cw / 2 + 165, ch / 2 - 165); p.lineTo(cw / 2 - 165, ch / 2 + 165); p.stroke(); // X marks the spot where it will probably hold
      p.fillStyle = 'rgba(43,120,255,.9)'; text('PROBABLY SAFE', 0.5, Z(2.62) / ch, 0, 56); p.fillStyle = 'rgba(70,40,90,.78)'; text('120 M ↓', 0.045, 0.66, Math.PI / 2, 66); text('120 M ↓', 0.955, 0.3, -Math.PI / 2, 66); text('WET CONCRETE', X(-4.4) / cw, Z(2.85) / ch, 0, 50);
      for (let i = 0; i < 7; i++) { p.save(); p.translate(X(-5.2 + i * 0.42), Z(1.5 + (i % 2) * 0.3 + i * 0.07)); p.rotate(0.3); p.beginPath(); p.ellipse(0, 0, 21, 13, 0, 0, 7); p.ellipse(27, 0, 11, 11, 0, 0, 7); p.fill(); p.restore(); } // somebody did not read it
    },
  },

  /** Clean, white, and nobody is allowed to stand on any of it. */
  lab: {
    seed: 67, fresh: 0.14, cols: 5, rows: 5, tones: ['#cdeee6', '#c3e8e0', '#d7f3ec', '#c8ebe4', '#d2f0ea', '#bfe4dd'], border: ['#3bdc7c', P.black],
    repairs: [[3.4, 4.7, 1.1, 0.8, 0.3]], drains: [[0, 5.6]], puddles: [[-3.6, -4.0, 0.5, 1.5, 0.4], [5.2, 3.0, 0.45, 1.6, -0.2]], // it glows a little. That is normal
    lay(g, h, { cw, ch, K }) { const r = 0.62 * K, w = r * 1.732; h.strokeStyle = '#686868'; h.lineWidth = 5; for (let j = 0; j * r * 1.5 < ch + r; j++) for (let i = 0; i * w < cw + w; i++) { const x = i * w + (j % 2 ? w / 2 : 0), y = j * r * 1.5; for (const t of [g, h]) { t.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + Math.PI / 6; t.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } t.closePath(); } if ((i * 7 + j * 3) % 5 === 0) { g.fillStyle = 'rgba(120,90,200,.16)'; g.fill(); } g.strokeStyle = 'rgba(70,130,140,.42)'; g.lineWidth = 4; g.stroke(); h.stroke(); } },
    mark(p, { cw, ch, X, Z, text }) {
      const cx = cw / 2, cy = ch / 2; p.fillStyle = 'rgba(25,12,45,.94)'; p.beginPath(); p.arc(cx, cy, 118, 0, 7); p.fill(); // the atom, with what is left of it in the middle
      for (let k = 0; k < 3; k++) { p.save(); p.translate(cx, cy); p.rotate(k * Math.PI / 3 + 0.26); p.strokeStyle = ['#8a3dff', '#1fbf74', '#ff4f9e'][k]; p.lineWidth = 17; p.beginPath(); p.ellipse(0, 0, 312, 112, 0, 0, 7); p.stroke(); p.fillStyle = p.strokeStyle; p.beginPath(); p.arc(Math.cos(k * 2 + 0.6) * 312, Math.sin(k * 2 + 0.6) * 112, 31, 0, 7); p.fill(); p.restore(); }
      p.fillStyle = 'rgba(255,245,229,.95)'; text('OOPS', 0.5, 0.5, -0.06, 82);
      p.fillStyle = 'rgba(28,110,84,.85)'; text('IF FOUND, DO NOT TOUCH', 0.5, Z(-4.3) / ch, 0, 54); text('DO NOT LICK', X(-4.7) / cw, Z(4.3) / ch, -0.1, 58); text('160 M ↓', 0.055, 0.42, Math.PI / 2, 64); text('160 M ↓', 0.945, 0.62, -Math.PI / 2, 64);
      p.strokeStyle = 'rgba(28,110,84,.85)'; p.lineWidth = 10; p.setLineDash([26, 20]); p.beginPath(); p.arc(cx, cy, 380, 0, 7); p.stroke(); p.setLineDash([]); text('PLEASE HOLD ON TO SOMETHING', 0.5, 0.945, 0, 54);
    },
  },

  /** The top. Somebody paid for all of this. */
  hq: {
    seed: 13, fresh: 0.15, cols: 6, rows: 5, tones: ['#a06be8', '#9862e0', '#a873ee', '#9c66e4', '#ad7af1', '#935cdb'], border: [P.yellow, P.deepPurple],
    repairs: [], drains: [], puddles: [[-5.0, 3.9, 0.5, 1.6, 0.3], [5.6, -2.4, 0.45, 1.5, -0.3]],
    lay(g, h, { cw, ch }) { // rays from the middle, like on the cover
      const n = 32, R = cw; for (let i = 0; i < n; i += 2) { g.beginPath(); g.moveTo(cw / 2, ch / 2); g.lineTo(cw / 2 + Math.cos(i / n * 6.2832) * R, ch / 2 + Math.sin(i / n * 6.2832) * R); g.lineTo(cw / 2 + Math.cos((i + 1) / n * 6.2832) * R, ch / 2 + Math.sin((i + 1) / n * 6.2832) * R); g.closePath(); g.fillStyle = 'rgba(70,0,150,.30)'; g.fill(); }
    },
    mark(p, { cw, ch, Z, text }) {
      const cx = cw / 2, cy = ch / 2; p.lineJoin = 'round';
      ['#FFE600', '#ff4fa0', '#35c9f0', '#7a2cff'].forEach((c, k) => { p.beginPath(); p.moveTo(cx, cy); p.arc(cx, cy, 330, k * Math.PI / 2 - Math.PI / 4, (k + 1) * Math.PI / 2 - Math.PI / 4); p.closePath(); p.fillStyle = c; p.fill(); }); // one colour for everybody who fell for this place
      p.strokeStyle = P.black; p.lineWidth = 16; p.beginPath(); p.arc(cx, cy, 330, 0, 7); p.stroke(); star(p, cx, cy + 10, 262); p.fillStyle = P.ivory; p.fill(); p.lineWidth = 15; p.stroke();
      p.fillStyle = P.deepPurple; text('#1', 0.5, 0.507, 0, 150);
      p.fillStyle = 'rgba(255,240,0,.94)'; text('SQUADPLAYZ', 0.5, Z(5.55) / ch, 0, 190); p.fillStyle = WHITE; text('220 M ↓', 0.045, 0.5, Math.PI / 2, 70); text('220 M ↓', 0.955, 0.5, -Math.PI / 2, 70);
      for (const [x, y, r, a] of [[0.2, 0.3, 46, 0.2], [0.8, 0.3, 46, -0.2], [0.15, 0.66, 34, 0.5], [0.85, 0.66, 34, -0.5], [0.3, 0.16, 26, 0], [0.7, 0.16, 26, 0.3]]) { star(p, cw * x, ch * y, r, 5, a - Math.PI / 2); p.fillStyle = 'rgba(255,240,0,.9)'; p.fill(); }
    },
  },
};
