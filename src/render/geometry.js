import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const col = new THREE.Color();

/** Normalise a geometry for merging: non-indexed, position + normal + flat vertex colour. */
export function paint(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  col.set(color);
  for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
export const merge = (list) => mergeGeometries(list, false);

/** Geometry with welded positions and smooth normals, so ink hulls have no gaps at hard edges. */
export function hull(geo) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', geo.attributes.position.clone());
  if (geo.index) g.setIndex(geo.index.clone());
  const m = mergeVertices(g, 1e-3);
  m.computeVertexNormals();
  return m;
}

export const box = (w, h, d, r = 0.04, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
export const ball = (r, sx = 1, sy = 1, sz = 1, seg = 20) => {
  const g = new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7));
  g.scale(sx, sy, sz);
  return g;
};
export const cyl = (r0, r1, h, s = 20) => new THREE.CylinderGeometry(r0, r1, h, s);
export const at = (g, x, y, z) => g.translate(x, y, z);

/** Body silhouette as a surface of revolution that can be queried anywhere. */
export class Profile {
  constructor(points) {
    const curve = new THREE.CatmullRomCurve3(points.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'catmullrom', 0.5);
    this.table = curve.getPoints(240).map((p) => [Math.max(0, p.x), p.y]);
    this.y0 = this.table[0][1];
    this.y1 = this.table[this.table.length - 1][1];
  }

  /** -> [radius, normalR, normalY] at height y */
  sample(y) {
    const T = this.table;
    let i = 1;
    while (i < T.length - 1 && T[i][1] < y) i++;
    const a = T[i - 1], b = T[i];
    const k = b[1] === a[1] ? 0 : Math.min(1, Math.max(0, (y - a[1]) / (b[1] - a[1])));
    const dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1;
    return [a[0] + dr * k, dy / l, -dr / l];
  }

  /** World-ish point on the surface: phi 0 = front (+Z), positive phi = character's left (+X). */
  point(phi, y, offset = 0, out = new THREE.Vector3()) {
    const [r, nr, ny] = this.sample(y);
    const R = r + nr * offset;
    return out.set(Math.sin(phi) * R, y + ny * offset, Math.cos(phi) * R);
  }

  normal(phi, y, out = new THREE.Vector3()) {
    const [, nr, ny] = this.sample(y);
    return out.set(Math.sin(phi) * nr, ny, Math.cos(phi) * nr);
  }

  /** Mesh a band of the surface. colorAt(segment, v) -> css colour. */
  mesh({ y0 = this.y0, y1 = this.y1, offset = 0, rings = 24, segs = 48, phi0 = 0, phi1 = Math.PI * 2, colorAt = null, uv = false, cosine = false }) {
    const pos = [], nor = [], cols = [], uvs = [];
    const p = new THREE.Vector3(), n = new THREE.Vector3();
    const ys = [];
    for (let i = 0; i <= rings; i++) {
      let t = i / rings;
      if (cosine) t = (1 - Math.cos(t * Math.PI)) / 2;
      ys.push(y0 + (y1 - y0) * t);
    }
    const vert = (s, i) => {
      const phi = phi0 + ((phi1 - phi0) * s) / segs;
      this.point(phi, ys[i], offset, p); this.normal(phi, ys[i], n);
      pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z);
      if (uv) uvs.push(s / segs, i / rings);
    };
    for (let i = 0; i < rings; i++) {
      for (let s = 0; s < segs; s++) {
        vert(s, i); vert(s + 1, i); vert(s + 1, i + 1);
        vert(s, i); vert(s + 1, i + 1); vert(s, i + 1);
        if (colorAt) { col.set(colorAt(s, i / rings)); for (let k = 0; k < 6; k++) cols.push(col.r, col.g, col.b); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    if (colorAt) g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    return g;
  }
}
