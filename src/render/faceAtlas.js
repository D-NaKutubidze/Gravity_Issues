import * as THREE from 'three';

export const MOUTH = { SMILE: 0, SMIRK: 1, TEETH: 2, OH: 3, SCREAM: 4, DIZZY: 5, LAUGH: 6, PAIN: 7 };
/** Physical size (cm) of the face patch one atlas cell is projected on. */
export const CELL = { w: 62, h: 46 };
const S = 256, K = '#100B16', TONGUE = '#FF6F91', DARK = '#3A0A22', IV = '#FFF5E5';

/** Eight hand-drawn mouths in one texture shared by the whole cast. */
export function createMouthAtlas() {
  const c = document.createElement('canvas');
  c.width = S * 4; c.height = S * 2;
  const g = c.getContext('2d');
  const cell = (i, draw) => {
    g.save();
    g.translate((i % 4) * S + S / 2, Math.floor(i / 4) * S + S / 2);
    g.beginPath(); g.rect(-S / 2, -S / 2, S, S); g.clip();
    g.scale(S / CELL.w, S / CELL.h);
    g.lineCap = g.lineJoin = 'round'; g.strokeStyle = K; g.lineWidth = 2.6;
    draw();
    g.restore();
  };
  const open = (path, tongue) => {
    path(); g.fillStyle = DARK; g.fill();
    g.save(); path(); g.clip(); g.fillStyle = TONGUE; g.beginPath(); tongue(); g.fill();
    g.restore();
  };
  cell(0, () => { g.beginPath(); g.moveTo(-9, -2); g.quadraticCurveTo(0, 7, 9, -2); g.stroke(); });
  cell(1, () => {
    const p = () => { g.beginPath(); g.moveTo(-9, 1); g.quadraticCurveTo(4, 3, 13, -6); g.quadraticCurveTo(11, 9, 0, 8); g.quadraticCurveTo(-7, 7, -9, 1); g.closePath(); };
    p(); g.fillStyle = IV; g.fill(); p(); g.stroke();
    g.lineWidth = 1.2; g.beginPath(); g.moveTo(-5, 5); g.quadraticCurveTo(4, 6, 11, 0); g.stroke();
  });
  cell(2, () => {
    const p = () => { g.beginPath(); g.moveTo(-15, 5); g.quadraticCurveTo(-15, -7, 0, -8); g.quadraticCurveTo(15, -7, 15, 5); g.quadraticCurveTo(8, 9, 0, 8); g.quadraticCurveTo(-8, 9, -15, 5); g.closePath(); };
    p(); g.fillStyle = IV; g.fill();
    g.save(); p(); g.clip(); g.lineWidth = 1.5;
    for (const x of [-9, -3, 3, 9]) { g.beginPath(); g.moveTo(x, -10); g.lineTo(x * 1.08, 10); g.stroke(); }
    g.beginPath(); g.moveTo(-16, 0.4); g.quadraticCurveTo(0, -1.5, 16, 0.4); g.stroke();
    g.restore(); p(); g.stroke();
  });
  cell(3, () => { const p = () => { g.beginPath(); g.ellipse(0, 0, 5.5, 7.5, 0, 0, 7); }; open(p, () => g.ellipse(0, 7, 5, 4.5, 0, 0, 7)); p(); g.stroke(); });
  cell(4, () => {
    const p = () => { g.beginPath(); g.moveTo(-12, -8); g.bezierCurveTo(-8, -19, 12, -18, 14, -5); g.bezierCurveTo(16, 9, 11, 18, 2, 18); g.bezierCurveTo(-6, 18, -8, 9, -12, 5); g.bezierCurveTo(-16, 1, -14, -4, -12, -8); g.closePath(); };
    open(p, () => g.ellipse(2, 13, 9, 9, 0.2, 0, 7)); g.lineWidth = 2.8; p(); g.stroke();
  });
  cell(5, () => {
    g.beginPath(); g.moveTo(-13, 0); g.bezierCurveTo(-9, -7, -7, 6, -3, 0); g.bezierCurveTo(0, -6, 3, 6, 6, 0); g.bezierCurveTo(8, -5, 10, 3, 13, -1); g.stroke();
    g.beginPath(); g.moveTo(2, 1.5); g.quadraticCurveTo(2, 12, 6.5, 11); g.quadraticCurveTo(10, 10, 8.5, 1); g.fillStyle = TONGUE; g.fill(); g.lineWidth = 1.8; g.stroke();
  });
  cell(6, () => {
    const p = () => { g.beginPath(); g.moveTo(-15, -7); g.quadraticCurveTo(0, -3, 15, -7); g.bezierCurveTo(16, 8, 8, 16, 0, 16); g.bezierCurveTo(-8, 16, -16, 8, -15, -7); g.closePath(); };
    open(p, () => g.ellipse(0, 14, 9, 7, 0, 0, 7));
    g.save(); p(); g.clip(); g.fillStyle = IV; g.fillRect(-20, -12, 40, 10.5); g.restore(); p(); g.stroke();
  });
  cell(7, () => {
    const p = () => { g.beginPath(); g.moveTo(-12, -4); g.lineTo(-5, -7); g.lineTo(1, -4); g.lineTo(7, -7); g.lineTo(13, -3); g.lineTo(11, 6); g.lineTo(5, 4); g.lineTo(-1, 7); g.lineTo(-7, 4); g.lineTo(-12, 6); g.closePath(); };
    p(); g.fillStyle = IV; g.fill(); g.lineWidth = 1.4;
    for (const x of [-6, 0, 6]) { g.beginPath(); g.moveTo(x, -6); g.lineTo(x, 5); g.stroke(); }
    g.lineWidth = 2.6; p(); g.stroke();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.repeat.set(0.25, 0.5);
  return t;
}

/** Spiral pupils for a character who has seen better days. */
export function createSpiral() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.translate(64, 64); g.lineWidth = 9; g.lineCap = 'round'; g.strokeStyle = K; g.beginPath();
  for (let a = 0; a < 15; a += 0.15) { const r = 3 + a * 3.3; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
