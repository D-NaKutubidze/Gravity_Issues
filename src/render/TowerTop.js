import * as THREE from 'three';
import { ROOF } from './liveRoof.js';
import { CityKit, SKIN } from './city/CityKit.js';
import { BREAK } from './city/cityPlan.js';
import { ARENA } from '../sim/arenaLayout.js';
import { PALETTE as P } from './palette.js';

const FLOOR = 3.3, ROOMS = 6;

/** What the neighbours were up to when their wall went missing. Three floors of six rooms. */
function roomsTexture() {
  const W = 256, H = 282, c = document.createElement('canvas'); c.width = W * ROOMS; c.height = H * 3; const g = c.getContext('2d'); g.lineJoin = 'round';
  const walls = ['#ff9ec4', '#8fdcf2', '#ffd76a', '#b79af0', '#ffb08a', '#9be0b4', '#f2a0e8', '#a9b8ff', '#ffe3a3'];
  const box = (x, y, w, h, f, r = 6) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = f; g.fill(); g.lineWidth = 6; g.strokeStyle = P.black; g.stroke(); };
  const things = [
    () => { box(40, 170, 170, 60, P.pink, 18); box(28, 188, 34, 50, P.pink, 12); box(188, 188, 34, 50, P.pink, 12); box(90, 60, 80, 54, P.ivory); g.fillStyle = P.orange; g.beginPath(); g.arc(130, 92, 14, 0, 7); g.fill(); }, // sofa under a sunset
    () => { box(46, 168, 160, 66, '#ffffff', 26); g.fillStyle = '#8fe9ff'; for (const [x, y, r] of [[80, 164, 15], [110, 156, 20], [146, 160, 17], [172, 168, 12]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke(); } box(186, 90, 12, 70, '#c9c2d8'); }, // bath, occupied until recently
    () => { box(60, 120, 130, 84, P.black, 10); g.fillStyle = '#5fe0ff'; g.fillRect(72, 132, 106, 60); g.fillStyle = P.yellow; g.fillRect(96, 150, 20, 30); g.fillStyle = P.pink; g.fillRect(134, 144, 20, 36); box(80, 206, 90, 32, '#7a4fc0'); }, // television: this very match
    () => { box(36, 150, 180, 26, '#8a5a3c'); box(50, 176, 12, 60, '#8a5a3c', 2); box(190, 176, 12, 60, '#8a5a3c', 2); box(110, 112, 40, 38, P.yellow, 16); g.beginPath(); g.moveTo(130, 0); g.lineTo(130, 54); g.stroke(); box(100, 50, 60, 26, P.orange, 12); }, // dinner
    () => { box(150, 60, 66, 176, '#5a3a9a'); for (let i = 0; i < 4; i++) { g.fillStyle = [P.pink, P.yellow, P.cyan, P.ivory][i]; g.fillRect(160 + i * 12, 74, 9, 34); g.fillRect(162 + i * 11, 128, 8, 32); } box(40, 186, 60, 50, '#d06a4a', 10); g.fillStyle = '#58b368'; for (const a of [-0.7, -0.2, 0.3, 0.8]) { g.save(); g.translate(70, 188); g.rotate(a); g.beginPath(); g.ellipse(0, -36, 12, 38, 0, 0, 7); g.fill(); g.stroke(); g.restore(); } }, // books and a plant
    () => { box(34, 176, 186, 58, P.cyan, 14); box(34, 130, 26, 106, '#7a4fc0'); box(66, 160, 50, 26, '#fff', 12); box(120, 166, 96, 44, '#ff7eb0', 14); g.fillStyle = P.yellow; g.font = '900 40px Kanit, Impact, sans-serif'; g.fillText('Z z z', 90, 110); }, // still asleep
  ];
  for (let f = 0; f < 3; f++) for (let r = 0; r < ROOMS; r++) {
    g.save(); g.translate(r * W, f * H); g.beginPath(); g.rect(0, 0, W, H); g.clip();
    g.fillStyle = walls[(r * 4 + f * 5) % 9]; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(255,255,255,.2)';
    if ((r + f) % 2) for (let k = 0; k < 8; k++) g.fillRect(k * 34, 0, 15, H); else for (let y = 0; y < 8; y++) for (let x = 0; x < 7; x++) { g.beginPath(); g.arc(x * 40 + (y % 2) * 20, y * 38, 7, 0, 7); g.fill(); }
    g.lineWidth = 6; g.strokeStyle = P.black; things[(r * 5 + f * 2 + (f > 1 ? 1 : 0)) % 6]();
    const s = g.createLinearGradient(0, 0, 0, H); s.addColorStop(0, 'rgba(44,10,86,.62)'); s.addColorStop(0.5, 'rgba(44,10,86,.12)'); s.addColorStop(1, 'rgba(44,10,86,.34)'); g.fillStyle = s; g.fillRect(0, 0, W, H);
    g.fillStyle = '#4b2a80'; g.fillRect(0, H - 40, W, 40); g.fillStyle = P.black; g.fillRect(0, H - 44, W, 6); g.fillRect(0, 0, 9, H); g.fillRect(W - 9, 0, 9, H); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = THREE.RepeatWrapping; return t;
}

/** The upper three floors of our own building. They shrink together with the roof and show their insides where it broke. */
export class TowerTop {
  constructor(material, units) {
    this.group = new THREE.Group(); this.material = material; this.home = units; this.cuts = null;
    this.mesh = null; this.move();
  }

  /** @param look {skin, color, trim, seed}; without one it is the tower everybody knows from online */
  move(layout = ARENA, look = null) { this.L = layout; this.look = look; this.units = look ? [] : this.home; this.n = -1; this.build(); }

  build() {
    if (this.n === ROOF.n) return;
    this.n = ROOF.n;
    const { x0, x1, z0, z1 } = ROOF, kit = new CityKit(), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0 - 0.6, d = z1 - z0 - 0.6, { halfX: HX, halfZ: HZ } = this.L, gone = [x1 < HX, x0 > -HX, z1 < HZ, z0 > -HZ], K = this.look;
    kit.box(cx, cz, w, d, BREAK, -0.5, { skin: K?.skin ?? SKIN.PUNCHED, seed: K?.seed ?? 0.523, color: K?.color ?? '#a86bea', lid: false });
    for (const u of this.units) { const side = u.z > 6.5 ? 2 : u.x > 0 ? 0 : 1; if (!gone[side] && ROOF.has(Math.max(-8.9, Math.min(8.9, u.x)), Math.max(-6.9, Math.min(6.9, u.z)), 0.05)) kit.box(u.x, u.z, u.w, u.d, u.y, u.y + 0.8, { color: '#e8dcf6' }); }
    for (const x of [-HX + 0.8, HX - 0.8]) if (!gone[2] && x > x0 && x < x1) kit.box(x, HZ - 0.15, 0.3, 0.3, BREAK, -0.6, { color: K?.trim ?? '#6a35ac' });
    if (ROOF.n) { // broken floors stick out, and there is a mess on what is left below
      let s = 91; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let f = 1; f <= 3; f++) { const y = -0.5 - f * FLOOR; for (const [k, on] of gone.entries()) { if (!on) continue; const along = k < 2 ? d : w, n = Math.round(along / 1.1); for (let i = 0; i < n; i++) { const o = (i + 0.5) / n * along - along / 2, out = 0.1 + R() * 0.55, a = k === 0 ? [x1 - 0.3 + out / 2, cz + o, out, along / n] : k === 1 ? [x0 + 0.3 - out / 2, cz + o, out, along / n] : k === 2 ? [cx + o, z1 - 0.3 + out / 2, along / n, out] : [cx + o, z0 + 0.3 - out / 2, along / n, out]; kit.box(...a, y - 0.02, y + 0.42, { color: ['#e2cdf4', '#c9aee6', '#b592da'][i % 3] }); } } }
      for (let i = 0; i < 90; i++) { const x = (R() - 0.5) * (2 * HX - 1), z = (R() - 0.5) * (2 * HZ - 1); if (ROOF.has(x, z, -0.4)) continue; const a = 0.4 + R() * 1.3, h = 0.2 + R() * R() * 1.9; kit.box(x, z, a, a * (0.6 + R() * 0.7), BREAK, BREAK + h, { color: ['#cbb0e4', '#a784cc', '#8c63bb', '#e6d6f5', '#ff9ec4'][Math.floor(R() * 5)] }); }
    }
    if (this.mesh) { this.group.remove(this.mesh); this.mesh.geometry.dispose(); }
    this.mesh = kit.build(this.material); this.group.add(this.mesh);
    this._cuts(gone, cx, cz, w, d);
  }

  _cuts(gone, cx, cz, w, d) {
    for (const m of this.cuts ?? []) { this.group.remove(m); m.geometry.dispose(); }
    this.cuts = [];
    if (!gone.includes(true)) return;
    this.insides ??= new THREE.MeshBasicMaterial({ map: roomsTexture(), color: '#e6d3f2' });
    gone.forEach((on, k) => {
      if (!on) return;
      const along = k < 2 ? d : w, geo = new THREE.PlaneGeometry(along, FLOOR * 3), uv = geo.attributes.uv, m = new THREE.Mesh(geo, this.insides), out = 0.03;
      for (let i = 0; i < 4; i++) uv.setX(i, uv.getX(i) * along / (ROOMS * 3) + k * 0.33);
      m.position.set(k === 0 ? cx + w / 2 + out : k === 1 ? cx - w / 2 - out : cx, -0.5 - FLOOR * 1.5, k === 2 ? cz + d / 2 + out : k === 3 ? cz - d / 2 - out : cz); m.rotation.y = [Math.PI / 2, -Math.PI / 2, 0, Math.PI][k];
      this.group.add(m); this.cuts.push(m);
    });
  }
}
