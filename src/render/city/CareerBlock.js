import * as THREE from 'three';
import { CityKit, SKIN, TOP } from './CityKit.js';
import { BREAK } from './cityPlan.js';
import { PALETTE as P } from '../palette.js';

/** What the career buildings are made of, from the street up. `at`: which side the next one stands on, as seen from up there. */
export const TOWERS = {
  garage: { skin: SKIN.RIBBON, color: '#8fa6ea', trim: '#4a3aa8', seed: 0.31, belt: '#ffe23d', sign: ['CAR', 'PARK'], paint: [P.yellow, P.black], at: -1 },
  hotel: { skin: SKIN.PIERS, color: '#f3a7b4', trim: '#8a2f63', seed: 0.77, belt: '#ffe3b8', sign: ['H', 'O', 'T', 'E', 'L'], paint: ['#ff2f86', P.ivory], at: 1 },
  cinema: { skin: SKIN.GLASS, color: '#7a52cc', trim: '#ffcf52', seed: 0.52, belt: '#ff5f7e', sign: ['M', 'O', 'V', 'I', 'E', 'S'], paint: ['#ff2a55', P.yellow], at: -1 },
  office: { skin: SKIN.GLASS, color: '#4f8cf4', trim: '#2b3a94', seed: 0.19, belt: '#dfe7ff', sign: ['O', 'F', 'F', 'I', 'C', 'E'], paint: ['#2b3a94', P.ivory], at: 1 },
  site: { skin: SKIN.PUNCHED, color: '#d6b9c6', trim: '#ff8a2a', seed: 0.63, belt: '#ff9a4a', sign: ['S', 'I', 'T', 'E'], paint: ['#ff8a2a', P.black], at: -1 },
  lab: { skin: SKIN.RIBBON, color: '#bdeedd', trim: '#1f8f6a', seed: 0.44, belt: '#57e08c', sign: ['MAD', 'LAB'], paint: ['#0f3a33', '#7dffb0'], at: 1 },
  hq: { skin: SKIN.PIERS, color: '#8f4bea', trim: '#ffc21f', seed: 0.08, belt: '#ffd23a', sign: ['S', 'Q', 'U', 'A', 'D'], paint: [P.deepPurple, P.yellow], at: -1 },
};
const FLOOR = 3.3;

/** Letters down the front of a house, lit from behind. The only text you can read on the way down. */
function signPlane(look) {
  const n = look.sign.length, wide = n < 4, W = wide ? 512 : 192, H = wide ? 256 : 192 * n, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), [back, front] = look.paint;
  g.fillStyle = P.black; g.fillRect(0, 0, W, H); g.fillStyle = back; g.fillRect(12, 12, W - 24, H - 24);
  g.fillStyle = front; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `italic 900 ${wide ? 118 : 158}px Kanit, Impact, sans-serif`;
  look.sign.forEach((t, i) => g.fillText(t, W / 2, H * (i + 0.5) / n + 8));
  g.fillStyle = '#fff6c8'; const dot = (x, y) => { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); }; for (let x = 24; x < W - 12; x += 30) { dot(x, 24); dot(x, H - 24); } for (let y = 24; y < H - 12; y += 30) { dot(24, y); dot(W - 24, y); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const h = wide ? 3.2 : 1.9 * n; return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(h * W / H, h), new THREE.MeshBasicMaterial({ map: t })), h };
}

/** Our own career building from the street to where TowerTop takes over, and the ones that came before it, right next door and further down. */
export class CareerBlock {
  constructor(material, building, known) {
    this.group = new THREE.Group(); this.mine = [];
    const kit = new CityKit(), G = -building.height; this.building = building;
    this._tower(kit, 0, building, G, BREAK, false);
    /** Roofs a falling toy could meet on the way: x0, x1, z0, z1, y. */
    this.roofs = [];
    known.slice(-2).forEach((b) => {
      const side = TOWERS[b.theme].at, x = side * (building.arena.halfX + 8 + b.arena.halfX), y = G + b.height; this._tower(kit, x, b, G, y, true);
      this.roofs.push({ x0: x - b.arena.halfX, x1: x + b.arena.halfX, z0: -b.arena.halfZ, z1: b.arena.halfZ, y });
    });
    const m = kit.build(material); this.group.add(m); this.mine.push(m.geometry);
  }

  _tower(kit, x, b, G, top, whole) {
    const L = TOWERS[b.theme], w = b.arena.halfX * 2 - 0.6, d = b.arena.halfZ * 2 - 0.6, front = d / 2;
    kit.box(x, 0, w, d, G, top, { skin: L.skin, color: L.color, seed: L.seed, top: TOP.GRAVEL });
    kit.box(x, 0, w + 0.9, d + 0.9, G, G + 4.6, { skin: SKIN.PUNCHED, color: L.belt, seed: 0.9, roof: L.trim }); // shops
    kit.box(x, front + 0.9, w * 0.5, 1.8, G + 3.6, G + 4.1, { color: L.trim }); // a canopy over the door
    for (let y = top - FLOOR * 3; y > G + 7; y -= FLOOR * 4) kit.box(x, 0, w + 0.5, d + 0.5, y, y + 0.5, { color: L.belt });
    for (const s of [-1, 1]) kit.box(x + s * (w / 2 - 0.5), front, 0.4, 0.3, G + 4.6, top, { color: L.trim });
    const { mesh, h } = signPlane(L), room = top - (G + 5), y = Math.max(G + 5 + h / 2, top - Math.min(room / 2, 4 + h / 2)); // on the front, high enough to be seen from above
    mesh.position.set(x + (L.sign.length < 4 ? 0 : w * 0.27), y, front + 0.42); this.group.add(mesh); this.mine.push(mesh.geometry, mesh.material, mesh.material.map);
    kit.box(mesh.position.x, front + 0.2, mesh.geometry.parameters.width + 0.3, 0.36, y - h / 2 - 0.15, y + h / 2 + 0.15, { color: '#1b0c33' });
    if (!whole) return;
    // the roof as we left it
    kit.box(x, 0, w + 0.7, d + 0.7, top - 0.5, top + 0.12, { color: L.belt, roof: '#b9a2d8' });
    if (b.id === 'garage') { // still wearing its bumpers
      const X = b.arena.halfX - 0.3, Z = b.arena.halfZ - 0.3; let i = 0;
      for (let k = -X; k < X; k += 1.5) for (const s of [-1, 1]) kit.box(x + k + 0.75, s * Z, 1.5, 0.8, top, top + 0.8, { color: i++ % 4 < 2 ? P.pink : P.ivory });
      for (let k = -Z + 0.4; k < Z - 0.4; k += 1.5) for (const s of [-1, 1]) kit.box(x + s * X, k + 0.7, 0.8, 1.5, top, top + 0.8, { color: i++ % 4 < 2 ? P.ivory : P.pink });
      kit.box(x + 5.6, -4.4, 3.2, 1.6, top + 0.2, top + 0.9, { color: '#ff5f7e' }); kit.box(x + 5.4, -4.4, 1.7, 1.3, top + 0.9, top + 1.4, { color: '#8fe9ff' });
    } else if (b.id === 'cinema') { // popcorn, projector, and the star in the middle
      kit.prism(x - 4.6, -5.4, 0.7, 0.95, top, top + 1.8, 12, { color: '#ff2a45', roof: '#fff0c0' }); kit.prism(x - 4.6, -5.4, 0.85, 0.3, top + 1.8, top + 2.4, 9, { color: '#fff0c0' }); kit.box(x + 4.4, -5.6, 1.9, 1.2, top, top + 0.9, { color: '#2c2150' }); kit.prism(x, 0, 2.5, 2.5, top + 0.12, top + 0.17, 5, { color: '#ffcf2e', roof: '#ffcf2e' });
      kit.box(x, -7.4, 7, 0.4, top + 2, top + 4.2, { skin: SKIN.GLOW, color: '#ffd0da', seed: 0.3 }); for (const s of [-1, 1]) kit.box(x + s * 2.6, -7.5, 0.25, 0.25, top, top + 2, { color: '#1b0c33' });
    } else if (b.id === 'office') { // the chart, both desks, and the sign
      kit.prism(x, 0, 2.5, 2.5, top + 0.12, top + 0.17, 20, { color: '#ff4f7e', roof: '#ff4f7e' }); for (const s of [-1, 1]) kit.box(x + s * 4.3, -s * 0.9, 1.3, 2.4, top + 0.5, top + 0.85, { color: '#ffb870' });
      kit.box(x + 7.2, -5.8, 2, 1.5, top, top + 1.2, { color: '#e9e6fa' }); kit.box(x + 0.9, -7.4, 7.4, 0.4, top + 2.1, top + 4.2, { skin: SKIN.GLOW, color: '#3f55c8', seed: 0.3 }); for (const s of [-1, 1]) kit.box(x + 0.9 + s * 2.6, -7.5, 0.25, 0.25, top, top + 2.1, { color: '#1b0c33' });
    } else if (b.id === 'site') { // the crane is still there. So is the piano
      kit.box(x + 7.6, -5.7, 1.3, 1.3, top, top + 2.4, { color: '#35b7e8' }); kit.box(x + 1.2, -2.2, 3.4, 0.8, top, top + 0.5, { color: '#ff5a3c' }); kit.prism(x - 7.1, -5.2, 0.6, 0.4, top + 0.5, top + 1.9, 10, { color: '#ffe23d' });
      kit.box(x - 7.6, -8.2, 0.9, 0.9, G, top + 8, { color: '#ffe23d' }); kit.box(x - 2.4, -8.2, 13, 0.7, top + 8, top + 8.7, { color: '#ffe23d' }); kit.box(x + 2.6, -8.2, 0.08, 0.08, top + 4.6, top + 8, { color: '#1b0c33' }); kit.box(x + 2.6, -8.2, 1.7, 0.7, top + 3.5, top + 4.6, { color: '#7a2f4a' });
    } else if (b.id === 'lab') {
      kit.prism(x - 5.9, -5.4, 0.85, 0.85, top, top + 2.6, 14, { skin: SKIN.GLOW, color: '#35f08c', roof: '#3a2a66' }); kit.box(x + 6.1, -5.6, 1.2, 1.2, top, top + 0.5, { color: '#3a2a66' }); kit.prism(x + 6.1, -5.6, 0.3, 0.22, top + 0.5, top + 2.1, 8, { color: '#ff8f3d' }); kit.prism(x + 6.1, -5.6, 0.6, 0.6, top + 2.1, top + 2.45, 12, { color: '#dfe4ff' });
      kit.prism(x, 0, 1.1, 1.1, top + 0.12, top + 0.17, 16, { color: '#1b0c33', roof: '#1b0c33' }); for (const s of [-1, 1]) kit.box(x + s * 3.9, -s * 0.9, 1, 2.2, top, top + 0.9, { color: '#f4f0ff' });
    } else {
      kit.box(x - 5.9, -4.6, 3.2, 2.2, top, top + 2.3, { color: '#ffe9cf' }); kit.box(x - 5.9, -4.6, 3.6, 2.6, top + 2.3, top + 2.55, { color: L.trim }); kit.box(x, 0, 1.8, d - 1, top + 0.12, top + 0.16, { color: '#ff2f55' });
      for (const s of [-1, 1]) { kit.box(x + 6.6, s * 5, 1.2, 1.2, top, top + 0.7, { color: '#ffb27a' }); kit.box(x + 6.6, s * 5, 0.25, 0.25, top + 0.7, top + 2.6, { color: '#a8643a' }); kit.prism(x + 6.6, s * 5, 1.5, 0.2, top + 2.4, top + 3.3, 7, { color: '#49c98a' }); }
    }
  }

  dispose() { for (const x of this.mine) x.dispose(); }
}
