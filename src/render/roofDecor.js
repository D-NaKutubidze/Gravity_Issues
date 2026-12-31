import * as THREE from 'three';
import { at, ball, box, cyl, merge, paint } from './geometry.js';
import { PALETTE as P } from './palette.js';
import { RoofSign } from './RoofSign.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/**
 * What stands on each roof. `build` adds painted geometry in parts, each with the
 * sides it goes down with (0 right, 1 left, 2 front, 3 back); `behind` is on the
 * roof next door and stays; `extras` are things that move or glow.
 */
export const DECOR = {
  home: {
    lip: '#8A4FC0', kerb: [P.purple, P.ivory],
    build({ add, part, solids: [hut, ac, vent], D }) {
      // Stair hut
      part(1, 3);
      add(box(hut.hx * 2 - 0.1, hut.hy * 2 - 0.2, hut.hz * 2 - 0.1, 0.05), hut.x, hut.y - 0.08, hut.z, '#C77BD6');
      add(box(hut.hx * 2 + 0.12, 0.24, hut.hz * 2 + 0.12, 0.06), hut.x, hut.hy * 2 - 0.12, hut.z, '#8A4FC0');
      add(box(0.98, 1.62, 0.1, 0.03), hut.x - 0.35, 0.82, hut.z + hut.hz - 0.02, '#4B008F'); add(box(0.8, 1.45, 0.12, 0.03), hut.x - 0.35, 0.76, hut.z + hut.hz, P.yellow);
      add(ball(0.055), hut.x - 0.06, 0.78, hut.z + hut.hz + 0.08, P.black);
      add(box(0.5, 0.26, 0.06, 0.02), hut.x + 0.72, 1.55, hut.z + hut.hz - 0.01, P.pink); add(cyl(0.07, 0.1, 0.12, 12), hut.x - 0.35, 1.86, hut.z + hut.hz + 0.04, '#FFD93B');
      // Dish + antennas on the hut
      add(cyl(0.035, 0.035, 1.9, 8), hut.x - 0.9, 3.2, hut.z - 0.4, P.black); add(cyl(0.025, 0.025, 0.7, 8).rotateZ(Math.PI / 2), hut.x - 0.9, 3.7, hut.z - 0.4, P.black); add(cyl(0.025, 0.025, 0.45, 8).rotateZ(Math.PI / 2), hut.x - 0.9, 3.95, hut.z - 0.4, P.black);
      add(new THREE.SphereGeometry(0.42, 20, 10, 0, 7, 0, 1.15).rotateX(-0.9).rotateY(0.5), hut.x + 0.55, 2.62, hut.z - 0.15, P.ivory); add(cyl(0.05, 0.05, 0.4, 8), hut.x + 0.55, 2.5, hut.z - 0.2, P.black);

      // AC units
      part(0, 3);
      for (const s of [-1, 1]) {
        add(box(1.14, 0.98, 1.4, 0.06), ac.x + s * 0.6, 0.56, ac.z, '#E9DDF5'); add(box(1.0, 0.1, 1.2, 0.02), ac.x + s * 0.6, 0.06, ac.z, P.black);
        for (let i = 0; i < 5; i++) add(box(0.9, 0.06, 0.05, 0.015, 1), ac.x + s * 0.6, 0.28 + i * 0.14, ac.z + 0.7, '#9C7FC0');
        add(new THREE.TorusGeometry(0.42, 0.045, 8, 28).rotateX(Math.PI / 2), ac.x + s * 0.6, 1.06, ac.z, P.black);
      }
      // Vent
      part(1, 2);
      add(cyl(0.3, 0.3, 0.66, 20), vent.x, 0.33, vent.z, '#D8C6EA'); add(cyl(0.42, 0.42, 0.16, 20), vent.x, 0.7, vent.z, P.pink); add(new THREE.SphereGeometry(0.36, 18, 8, 0, 7, 0, 1.5), vent.x, 0.7, vent.z, P.pink);
      // Pipes hugging the outside of the back edge
      part(3);
      for (const [y, r, c] of [[-0.28, 0.13, '#FF7847'], [-0.62, 0.1, '#D8C6EA']]) add(cyl(r, r, 7, 14).rotateZ(Math.PI / 2), 0.2, y, -D / 2 - 0.16, c);
    },
    behind({ v, add, push }) {
      // Water tower on the roof next door, back left
      const nx = -14.5, nz = -19, ny = -5.4, foot = 7.6;
      for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(cyl(0.11, 0.14, foot + 3.5, 8), nx + dx * 1.2, ny + 3.5 - (foot + 3.5) / 2, nz + dz * 1.2, P.black);
      for (let i = 0; i < 4; i++) for (const s of [-1, 1]) add(cyl(0.05, 0.05, 3.3, 6).rotateZ(0.75 * s), nx, ny + 1.9 - i * 2.4, nz + 1.2, P.black);
      add(cyl(1.75, 1.75, 2.6, 26), nx, ny + 4.8, nz, '#FF7847');
      for (const y of [3.8, 4.8, 5.8]) add(new THREE.TorusGeometry(1.76, 0.07, 8, 30).rotateX(Math.PI / 2), nx, ny + y, nz, P.black);
      add(new THREE.ConeGeometry(2.05, 1.25, 26), nx, ny + 6.7, nz, P.purple); add(ball(0.16), nx, ny + 7.4, nz, P.yellow);

      // Billboard frame, back right
      v.board = { x: 11.7, y: 0.8, z: -19, w: 8, h: 3.44, ry: -0.28 };
      const B = v.board, bb = [];
      bb.push(paint(box(B.w + 0.4, B.h + 0.4, 0.35, 0.08), P.black));
      for (const s of [-0.36, 0.36]) bb.push(paint(at(cyl(0.16, 0.16, 14.6, 10), B.w * s, -9.3, -0.3), P.black));
      bb.push(paint(at(box(B.w * 0.9, 0.12, 0.9, 0.03), 0, -B.h / 2 - 0.35, 0.4), '#5A1F96'));
      for (let i = -2; i <= 2; i++) bb.push(paint(at(ball(0.13, 1, 0.8, 1.2), i * B.w * 0.198, -B.h / 2 - 0.12, 0.75), P.yellow));
      push(merge(bb).rotateY(B.ry).translate(B.x, B.y, B.z));
    },
    extras(v, mat) {
      const hut = v.layout.solids[0];
      v.billboard(); v.party(V(hut.x + 1.1, 2.55, hut.z - 0.9), V(4.7, 2.2, -7.2)); // stops short of the billboard
      const parts = [];
      for (let i = 0; i < 4; i++) parts.push(paint(at(box(0.36, 0.02, 0.15, 0.01, 1).rotateX(0.35), 0.19, 0, 0).rotateY(i * Math.PI / 2), P.black));
      parts.push(paint(cyl(0.07, 0.07, 0.06, 12), P.yellow));
      const g = merge(parts), ac = v.layout.solids[1];
      v.fans = [-1, 1].map((s) => { const m = new THREE.Mesh(g, mat); m.position.set(ac.x + s * 0.6, 1.07, ac.z); v.group.add(m); return m; });
      v.beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshBasicMaterial({ color: '#ff2a55' }));
      v.beacon.position.set(hut.x - 0.9, 4.2, hut.z - 0.4);
      v.group.add(v.beacon); v.pieces.push({ sides: [1, 3], objects: [v.beacon] }, { sides: [0, 3], objects: v.fans });
    },
    update(v, dt, t) {
      for (const f of v.fans) f.rotation.y += dt * 9;
      v.beacon.material.color.setRGB(Math.sin(t * 3) > 0 ? 1 : 0.25, 0.05, 0.12);
    },
  },

  /** A ticket booth, somebody's car with a boot on it, and an exit nobody uses. */
  garage: {
    lip: '#5a63c8', kerb: [P.black, P.yellow],
    build({ add, part, solids: [booth, car], D }) {
      part(1, 3);
      const { x, z } = booth, w = booth.hx * 2, d = booth.hz * 2, f = z + booth.hz;
      add(box(w - 0.1, 0.95, d - 0.1, 0.05), x, 0.48, z, '#ff8a5c'); add(box(w - 0.3, 0.8, d - 0.3, 0.04), x, 1.3, z, '#8fe9ff'); for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(box(0.14, 0.9, 0.14, 0.02, 1), x + sx * (w / 2 - 0.12), 1.32, z + sz * (d / 2 - 0.12), P.black);
      add(box(w + 0.3, 0.3, d + 0.3, 0.07), x, 1.88, z, P.yellow); add(box(w + 0.34, 0.1, d + 0.34, 0.03), x, 1.8, z, P.black); add(box(1.1, 0.34, 0.08, 0.03), x, 0.62, f, P.ivory); add(box(0.86, 0.07, 0.1, 0.02, 1), x, 0.68, f, P.black); add(box(0.56, 0.07, 0.1, 0.02, 1), x - 0.15, 0.56, f, P.black);
      add(cyl(0.09, 0.12, 0.95, 12), x + w / 2 + 0.34, 0.47, f - 0.2, P.black); for (let i = 0; i < 7; i++) add(box(0.13, 0.4, 0.09, 0.02, 1), x + w / 2 + 0.34, 1.12 + i * 0.4, f - 0.2, i % 2 ? P.ivory : '#ff2f55'); // the barrier is up. It is always up
      part(0, 3);
      const cx = car.x, cz = car.z, R = '#ff4f7e'; // facing left
      add(box(3.2, 0.52, 1.6, 0.2, 4), cx, 0.56, cz, R); add(box(1.75, 0.56, 1.38, 0.22, 4), cx + 0.22, 0.98, cz, R); add(box(1.8, 0.36, 1.12, 0.1, 3), cx + 0.22, 1.0, cz, '#8fe9ff'); add(box(1.42, 0.36, 1.42, 0.1, 3), cx + 0.22, 1.0, cz, '#8fe9ff');
      for (const s of [-1, 1]) { for (const o of [-1, 1]) { add(cyl(0.33, 0.33, 0.26, 20).rotateX(Math.PI / 2), cx + s * 1.0, 0.33, cz + o * 0.72, P.black); add(cyl(0.16, 0.16, 0.3, 14).rotateX(Math.PI / 2), cx + s * 1.0, 0.33, cz + o * 0.73, P.ivory); } add(ball(0.13, 0.6, 1, 1, 14), cx - 1.58, 0.6, cz + s * 0.52, '#fff2a0'); add(ball(0.1, 0.5, 1, 1.3, 12), cx + 1.58, 0.62, cz + s * 0.55, '#ff2a55'); }
      add(box(0.1, 0.14, 1.5, 0.04), cx - 1.6, 0.36, cz, P.ivory); add(box(0.1, 0.14, 1.5, 0.04), cx + 1.6, 0.36, cz, P.ivory);
      add(box(0.62, 0.2, 0.2, 0.04).rotateZ(0.8), cx - 1.0, 0.42, cz + 0.92, P.yellow); add(cyl(0.2, 0.2, 0.12, 14).rotateX(Math.PI / 2), cx - 1.0, 0.33, cz + 0.92, P.yellow); add(box(0.3, 0.02, 0.4, 0.01, 1).rotateX(0.5), cx - 0.72, 1.02, cz + 0.42, P.ivory); // the boot, and the ticket
      part(3); for (const [y, r, c] of [[-0.28, 0.13, '#ffb14a'], [-0.62, 0.1, '#c9c4f0']]) add(cyl(r, r, 9, 14).rotateZ(Math.PI / 2), 0.2, y, -D / 2 - 0.16, c);
    },
    extras(v) {
      v.sign = new RoofSign(v, { x: 0.4, y: 3.05, w: 7.6, h: 1.9, back: '#2f39c8', lines: [['CAR PARK', 1, P.ivory]], badge: 'P', legs: 3.1 });
    },
    update(v, dt, t) { v.sign.update(t); },
  },

  /** A penthouse with a bell on top, palms, warm lights. */
  hotel: {
    lip: '#c9538f', kerb: ['#e3204c', P.ivory],
    build({ add, part, solids: [house, ...palms], D }) {
      part(1, 3);
      const { x, z } = house, w = house.hx * 2, d = house.hz * 2, f = z + house.hz;
      add(box(w - 0.1, house.hy * 2 - 0.2, d - 0.1, 0.05), x, house.hy - 0.08, z, '#ffe9cf'); add(box(w + 0.24, 0.26, d + 0.24, 0.06), x, house.hy * 2 - 0.1, z, '#8a2f63'); add(box(w + 0.1, 0.1, d + 0.1, 0.03), x, house.hy * 2 - 0.32, z, '#ffcf52');
      add(box(0.98, 1.62, 0.1, 0.03), x + 0.4, 0.82, f - 0.02, '#8a2f63'); add(box(0.8, 1.45, 0.12, 0.03), x + 0.4, 0.76, f, '#ff2f86'); add(ball(0.055), x + 0.68, 0.78, f + 0.08, '#ffcf52'); for (const o of [-1.05]) { add(box(0.7, 0.8, 0.1, 0.03), x + o, 1.15, f - 0.02, '#8a2f63'); add(box(0.54, 0.64, 0.12, 0.03), x + o, 1.15, f, '#fff0a8'); }
      for (let i = 0; i < 6; i++) add(box(0.25, 0.07, 0.62, 0.02, 1).rotateX(0.42), x - 0.22 + i * 0.25, 1.83, f + 0.26, i % 2 ? P.ivory : '#ff2f86'); // awning
      add(cyl(0.34, 0.4, 0.12, 22), x - 0.9, house.hy * 2 + 0.08, z, P.black); add(new THREE.SphereGeometry(0.36, 22, 10, 0, 7, 0, 1.57), x - 0.9, house.hy * 2 + 0.14, z, '#ffcf52'); add(ball(0.07), x - 0.9, house.hy * 2 + 0.53, z, P.black); // ring for service
      for (const [i, p] of palms.entries()) {
        part(0, i ? 2 : 3); add(box(p.hx * 2, 0.62, p.hz * 2, 0.08), p.x, 0.33, p.z, '#ff9a66'); add(box(p.hx * 2 + 0.12, 0.16, p.hz * 2 + 0.12, 0.05), p.x, 0.68, p.z, P.ivory); add(cyl(0.44, 0.44, 0.06, 18), p.x, 0.77, p.z, '#6a3a2a');
        for (let k = 0; k < 6; k++) add(cyl(0.115, 0.15, 0.36, 10), p.x + Math.sin(k * 0.25) * 0.1, 0.94 + k * 0.33, p.z, k % 2 ? '#c98a55' : '#a86a3e');
        for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283 + i; add(ball(0.5, 1.35, 0.14, 0.42, 14).translate(0.62, 0, 0).rotateZ(-0.42).rotateY(a), p.x + 0.12, 2.98, p.z, k % 2 ? '#3fc98a' : '#2aa572'); } add(ball(0.13), p.x + 0.2, 2.78, p.z + 0.1, '#8a4a2a'); add(ball(0.13), p.x, 2.76, p.z + 0.16, '#8a4a2a');
      }
      part(3); for (const [y, r, c] of [[-0.28, 0.13, '#ffcf52'], [-0.62, 0.1, '#ffe3c8']]) add(cyl(r, r, 9, 14).rotateZ(Math.PI / 2), 0.6, y, -D / 2 - 0.16, c);
    },
    extras(v) {
      const h = v.layout.solids[0];
      v.sign = new RoofSign(v, { x: 1.7, y: 3.2, w: 7.0, h: 1.9, back: '#4a1240', lines: [['GRAND HOTEL', 1, '#ff7fc4']], legs: 3.2, glow: '#ff5fb4' });
      v.party(V(h.x + 1.3, 2.5, h.z - 1.0), V(6.6, 2.0, -7.3), 21, 0);
    },
    update(v, dt, t) { v.sign.update(t); },
  },

  /** Popcorn the size of a toy, a projector, searchlights. */
  cinema: {
    lip: '#3d1f86', kerb: [P.black, '#ffcf2e'],
    build({ add, part, solids: [corn, proj], D }) {
      part(1, 3);
      const n = 16, r0 = 0.62, r1 = 0.86, h = 1.5;
      for (let i = 0; i < n; i++) add(new THREE.CylinderGeometry(r1, r0, h, 2, 1, false, (i / n) * 6.2832, 6.2832 / n), corn.x, h / 2, corn.z, i % 2 ? P.ivory : '#ff2a45');
      add(new THREE.TorusGeometry(r1, 0.06, 10, 30).rotateX(Math.PI / 2), corn.x, h, corn.z, P.ivory); let s = 7; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 30; i++) { const a = R() * 6.283, q = Math.sqrt(R()) * 0.72; add(ball(0.17 + R() * 0.07, 1, 0.85, 1, 9), corn.x + Math.cos(a) * q, h + 0.42 - q * 0.42 + R() * 0.12, corn.z + Math.sin(a) * q, R() < 0.4 ? '#ffe27a' : '#fff6da'); }
      part(0, 3);
      add(box(proj.hx * 2, 0.72, proj.hz * 2, 0.08), proj.x, 0.4, proj.z, '#2c2150'); add(box(proj.hx * 2 + 0.06, 0.08, proj.hz * 2 + 0.06, 0.03), proj.x, 0.76, proj.z, '#ffcf2e'); add(cyl(0.2, 0.26, 0.4, 18).rotateX(Math.PI / 2), proj.x - 0.4, 0.44, proj.z + proj.hz + 0.12, P.black); add(cyl(0.16, 0.16, 0.42, 18).rotateX(Math.PI / 2), proj.x - 0.4, 0.44, proj.z + proj.hz + 0.13, '#8fe9ff');
      for (const [o, r] of [[-0.42, 0.5], [0.5, 0.42]]) { add(cyl(r, r, 0.16, 26).rotateX(Math.PI / 2), proj.x + o, 0.86 + r, proj.z, '#c9c0e6'); for (let k = 0; k < 5; k++) add(cyl(r * 0.2, r * 0.2, 0.2, 10).rotateX(Math.PI / 2), proj.x + o + Math.cos(k * 1.257) * r * 0.58, 0.86 + r + Math.sin(k * 1.257) * r * 0.58, proj.z, P.black); }
      part(3); for (const [y, r, c] of [[-0.28, 0.13, '#ff5f7e'], [-0.62, 0.1, '#c9b4f0']]) add(cyl(r, r, 6, 14).rotateZ(Math.PI / 2), 0.2, y, -D / 2 - 0.16, c);
    },
    extras(v) {
      v.sign = new RoofSign(v, { x: 0, y: 3.35, w: 7.4, h: 2.3, back: P.ivory, lines: [['MOVIE PALACE', 0.62, '#e3204c'], ['TODAY: YOU, FALLING', 0.36, P.black]], legs: 3.4, bulbs: true, frame: '#e3204c' });
      // two searchlights with nothing better to do
      const g = cyl(2.6, 0.22, 34, 24).toNonIndexed().translate(0, 17, 0), m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        vertexShader: 'varying float vY; varying vec3 vN, vV; void main(){ vY = position.y / 34.; vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'varying float vY; varying vec3 vN, vV; void main(){ float e = pow(abs(dot(vN, vV)), 1.6); gl_FragColor = vec4(vec3(1., .93, .74) * e * pow(1. - vY, 1.5) * .34, 1.); }' });
      v.beams = [[-7.6, -9.5], [7.4, -10]].map(([x, z]) => { const b = new THREE.Mesh(g, m); b.position.set(x, -4, z); b.renderOrder = 3; v.group.add(b); return b; });
    },
    update(v, dt, t) { v.sign.update(t); v.beams.forEach((b, i) => b.rotation.set(-0.42 + Math.sin(t * 0.37 + i * 2) * 0.16, 0, (i ? 0.28 : -0.28) + Math.sin(t * 0.5 + i * 2.4) * 0.38)); },
  },

  /** Two desks, a copier with opinions, water. And paper, everywhere. */
  office: {
    lip: '#3a4aa8', kerb: ['#2b3a94', P.ivory],
    build({ add, part, solids: [a, b, cooler, copier], D }) {
      for (const [i, d] of [a, b].entries()) {
        part(i ? 0 : 1); const s = i ? -1 : 1, t = d.hy * 2; // the screens face the middle
        add(box(d.hx * 2, 0.09, d.hz * 2, 0.03), d.x, t - 0.045, d.z, '#ffb870'); add(box(d.hx * 2 - 0.1, 0.05, d.hz * 2 - 0.1, 0.02), d.x, t - 0.11, d.z, '#c97b45');
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(box(0.1, t - 0.1, 0.1, 0.02, 1), d.x + sx * (d.hx - 0.08), (t - 0.1) / 2, d.z + sz * (d.hz - 0.08), P.black);
        add(box(0.5, 0.56, 0.8, 0.05), d.x, 0.32, d.z + 0.62, '#dfe4ff'); for (const y of [0.18, 0.42]) add(box(0.04, 0.05, 0.24, 0.015, 1), d.x + s * 0.27, y, d.z + 0.62, P.black);
        add(cyl(0.05, 0.13, 0.16, 12), d.x - s * 0.18, t + 0.07, d.z - 0.25, P.black); add(box(0.1, 0.62, 0.98, 0.05), d.x - s * 0.18, t + 0.44, d.z - 0.25, P.black); add(box(0.04, 0.5, 0.86, 0.02), d.x - s * 0.13, t + 0.44, d.z - 0.25, '#7fe6ff');
        for (const [k, h] of [0.16, 0.24, 0.12, 0.34].entries()) add(box(0.03, h, 0.12, 0.01, 1), d.x - s * 0.105, t + 0.24 + h / 2, d.z - 0.52 + k * 0.18, k === 3 ? P.pink : '#2b3a94'); // figures are up
        add(box(0.24, 0.04, 0.6, 0.015), d.x + s * 0.24, t + 0.02, d.z - 0.25, P.ivory); add(cyl(0.075, 0.075, 0.15, 14), d.x + s * 0.2, t + 0.08, d.z + 0.45, P.pink); add(new THREE.TorusGeometry(0.05, 0.016, 6, 14), d.x + s * 0.2, t + 0.08, d.z + 0.55, P.pink);
        for (let k = 0; k < 5; k++) add(box(0.34, 0.028, 0.26, 0.006, 1).rotateY(k * 0.23), d.x - s * 0.1, t + 0.015 + k * 0.03, d.z + 0.8, k % 2 ? '#ffffff' : '#e8e4f6');
      }
      part(1, 3);
      add(box(0.94, 1.12, 0.94, 0.09), cooler.x, 0.57, cooler.z, '#f4f0ff'); add(box(0.6, 0.34, 0.1, 0.03), cooler.x, 0.8, cooler.z + 0.47, '#2b3a94'); for (const [o, c] of [[-0.14, '#ff3d5e'], [0.14, '#35c9f0']]) add(box(0.1, 0.12, 0.16, 0.03), cooler.x + o, 0.86, cooler.z + 0.53, c);
      add(cyl(0.2, 0.3, 0.16, 20), cooler.x, 1.2, cooler.z, '#8fe9ff'); add(cyl(0.4, 0.4, 0.66, 24), cooler.x, 1.6, cooler.z, '#49cdf5'); for (const y of [1.42, 1.62, 1.82]) add(new THREE.TorusGeometry(0.405, 0.03, 8, 26).rotateX(Math.PI / 2), cooler.x, y, cooler.z, '#d6f6ff'); add(new THREE.SphereGeometry(0.4, 22, 8, 0, 7, 0, 1.57).scale(1, 0.4, 1), cooler.x, 1.93, cooler.z, '#49cdf5');
      part(0, 3);
      const { x, z } = copier; add(box(1.86, 0.74, 1.36, 0.08), x, 0.4, z, '#e9e6fa'); add(box(1.94, 0.12, 1.44, 0.05), x, 0.82, z, '#2b3a94'); add(box(1.5, 0.16, 1.1, 0.05).rotateX(-0.5), x - 0.1, 1.12, z - 0.26, '#cfcbea'); add(box(1.2, 0.03, 0.86, 0.01), x - 0.1, 0.9, z + 0.02, '#8fffe0'); // left open, still scanning
      add(box(0.36, 0.06, 0.3, 0.02), x + 0.68, 0.91, z + 0.42, P.black); add(ball(0.045), x + 0.62, 0.95, z + 0.42, '#2ee6a0'); add(ball(0.045), x + 0.75, 0.95, z + 0.42, '#ff3d5e'); for (const y of [0.22, 0.48]) add(box(1.5, 0.04, 0.06, 0.015, 1), x, y, z + 0.68, '#2b3a94');
      add(box(0.62, 0.05, 0.8, 0.02), x - 1.0, 0.56, z, P.black); for (let k = 0; k < 4; k++) add(box(0.5, 0.02, 0.62, 0.005, 1).rotateY(k * 0.09), x - 1.02, 0.6 + k * 0.022, z, '#ffffff');
      part(3); for (const [y, r, c] of [[-0.28, 0.13, '#35c9f0'], [-0.62, 0.1, '#dfe4ff']]) add(cyl(r, r, 9, 14).rotateZ(Math.PI / 2), 0.2, y, -D / 2 - 0.16, c);
    },
    extras(v, mat) {
      v.sign = new RoofSign(v, { x: 0.9, y: 3.2, w: 7.4, h: 2.1, back: '#2b3a94', lines: [['HEAD OFFICE', 0.62, P.ivory], ['EMPLOYEE OF THE MONTH: THE BOSS', 0.34, '#ffd23a']], legs: 3.2, frame: P.black });
      // a clock that is in more of a hurry than anybody else
      const face = v._add(merge([paint(cyl(1.02, 1.02, 0.22, 34).rotateX(Math.PI / 2), P.black), paint(at(cyl(0.88, 0.88, 0.24, 34).rotateX(Math.PI / 2), 0, 0, 0.02), P.ivory), ...Array.from({ length: 12 }, (_, i) => paint(box(i % 3 ? 0.05 : 0.09, i % 3 ? 0.1 : 0.18, 0.05, 0.01, 1).translate(0, 0.72, 0.15).rotateZ(-i * Math.PI / 6), i % 3 ? '#2b3a94' : '#ff3d5e')), paint(at(cyl(0.08, 0.08, 3, 10), 0, -2.4, -0.05), P.black)]), mat); face.position.set(-5.2, 3.1, -v.layout.halfZ - 0.75);
      v.hands = [[0.075, 0.46], [0.05, 0.68]].map(([w, l]) => { const m = new THREE.Mesh(paint(box(w, l, 0.04, 0.015, 1).translate(0, l / 2 - 0.06, 0), P.black), mat); m.position.copy(face.position); m.position.z += 0.19; v.group.add(m); return m; });
      v.pieces.push({ sides: [3], objects: [face, ...v.hands] }); v.back.push(face, ...v.hands);
      // paper on the wind
      const n = 16; v.paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.34, 0.46), new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide, emissive: '#6d64a8' }), n); v.paper.frustumCulled = false; v.group.add(v.paper);
      v.sheets = Array.from({ length: n }, (_, i) => ({ k: i / n, z: -9 + ((i * 7.3) % 18), y: 1.1 + ((i * 2.7) % 4), s: 0.7 + ((i * 1.9) % 1) * 0.6, r: i * 1.7 })); v._o = new THREE.Object3D();
    },
    update(v, dt, t) {
      v.sign.update(t); v.hands[0].rotation.z = -t * 0.5; v.hands[1].rotation.z = -t * 6;
      v.sheets.forEach((q, i) => { const k = (q.k + t * 0.035 * q.s) % 1, o = v._o; o.position.set(-16 + k * 32, q.y + Math.sin(t * 1.3 * q.s + q.r) * 0.7, q.z + Math.sin(t * 0.7 + q.r) * 1.1); o.rotation.set(t * 1.9 * q.s + q.r, t * 1.2 + q.r, Math.sin(t * 2.1 + q.r)); o.updateMatrix(); v.paper.setMatrixAt(i, o.matrix); }); v.paper.instanceMatrix.needsUpdate = true;
    },
  },
};
