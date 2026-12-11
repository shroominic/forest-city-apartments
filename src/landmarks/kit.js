// Geometry kit for the hand-made landmark models. Read README.md in this folder first.
// Plan coordinates are [east, north] in metres (as in scene.json); y is up. three.js world = (east, y, -north).
import * as THREE from 'three';

// shader surfaces of src/buildings.js: 'plain' uses only your colour; the others draw windows by themselves
export const FACADE = { plain: 8, windows: 4, tower: 1, curtain: 6, ribbon: 7, custom: 9 };

export const soup = () => ({ P: [], N: [], UV: [], C: [], M: [], I: [] });

const v2 = (p) => (Array.isArray(p) ? new THREE.Vector2(p[0], p[1]) : p.clone());
const toRing = (ring) => {
  if (typeof ring[0] === 'number') { const a = []; for (let i = 0; i < ring.length; i += 2) a.push(new THREE.Vector2(ring[i], ring[i + 1])); return a; }
  return ring.map(v2);
};
const signedArea = (r) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2;
const ccw = (r) => (signedArea(r) < 0 ? r.slice().reverse() : r);
const centroid = (ring) => toRing(ring).reduce((a, p) => a.add(p), new THREE.Vector2()).multiplyScalar(1 / toRing(ring).length);

export const geom2d = {
  ring: toRing,                       // accepts flat [e,n,e,n,...] (scene.json), [[e,n],...] or Vector2[]
  area: (r) => Math.abs(signedArea(toRing(r))),
  centroid,
  scale(ring, k, about) { const r = toRing(ring), c = about ? v2(about) : centroid(r); return r.map((p) => p.sub(c).multiplyScalar(k).add(c)); },
  /** Mitred offset in metres: positive grows the ring, negative shrinks it. Keep |d| small on tight corners. */
  offset(ring, d) {
    const r = ccw(toRing(ring)), n = r.length;
    return r.map((p, i) => {
      const a = p.clone().sub(r[(i - 1 + n) % n]).normalize(), b = r[(i + 1) % n].clone().sub(p).normalize();
      const na = new THREE.Vector2(a.y, -a.x), nb = new THREE.Vector2(b.y, -b.x);
      const m = na.clone().add(nb).normalize(), k = Math.max(0.35, m.dot(na));
      return p.clone().addScaledVector(m, d / k);
    });
  },
  /** Evenly spaced points along a closed ring. */
  resample(ring, step) {
    const r = toRing(ring), out = [];
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], k = Math.max(1, Math.round(a.distanceTo(b) / step));
      for (let j = 0; j < k; j++) out.push(a.clone().lerp(b, j / k));
    }
    return out;
  },
};

/** Writes triangles into one soup. Colours are linear RGB arrays [r,g,b] (0..1) or a hex number (sRGB). */
export function surface(s) {
  const rgb = (c) => (Array.isArray(c) ? c : new THREE.Color(c ?? 0xcccccc).toArray());
  const style = (o) => {
    const kind = FACADE[o.facade || 'plain'];
    // plain: aMeta = (roughness, kind, metalness, h); shader facades: (seed, kind, roofFlag, h)
    return { c: rgb(o.color), kind, a: kind === 8 ? (o.rough ?? 0.8) : (o.seed ?? 0.37), b: kind === 8 ? (o.metal ?? 0) : 0 };
  };
  const vert = (x, y, z, nx, ny, nz, u, v, st, h) => {
    s.P.push(x, y, z); s.N.push(nx, ny, nz); s.UV.push(u, v); s.C.push(st.c[0], st.c[1], st.c[2]); s.M.push(st.a, st.kind, st.b, h);
    return s.P.length / 3 - 1;
  };
  const api = {
    // These attached details can disappear together when the building is small on screen.
    nearOnly(draw) {
      const start = s.I.length;
      draw();
      if (s.I.length > start) (s.nearRanges ??= []).push([start, s.I.length]);
    },
    /** One flat triangle; points are THREE.Vector3 in world space, counter-clockwise seen from the front. */
    tri(p0, p1, p2, o = {}) {
      const st = style({ ...o, facade: 'plain' });
      const n = new THREE.Vector3().subVectors(p1, p0).cross(new THREE.Vector3().subVectors(p2, p0)).normalize();
      s.I.push(...[p0, p1, p2].map((p) => vert(p.x, p.y, p.z, n.x, n.y, n.z, p.x, -p.z, st, 0)));
    },
    /** Surface between two rings with the SAME number of points (walls, tapers, sloped roofs). Faces outward. */
    loft(ring0, y0, ring1, y1, o = {}) {
      let a = toRing(ring0), b = toRing(ring1);
      if (signedArea(a) < 0) { a = a.slice().reverse(); b = b.slice().reverse(); }
      if (o.inward) { a = a.slice().reverse(); b = b.slice().reverse(); }
      const st = style(o), n = a.length, vBase = o.vBase ?? 0;
      let u = 0;
      for (let i = 0; i < (o.open ? n - 1 : n); i++) {
        const p = a[i], q = a[(i + 1) % n], P = b[i], Q = b[(i + 1) % n];
        const L = p.distanceTo(q);
        if (L < 0.02 && P.distanceTo(Q) < 0.02) continue;
        const A = new THREE.Vector3(p.x, y0, -p.y), B = new THREE.Vector3(q.x, y0, -q.y), C = new THREE.Vector3(Q.x, y1, -Q.y), D = new THREE.Vector3(P.x, y1, -P.y);
        const nr = new THREE.Vector3().subVectors(C, A).cross(new THREE.Vector3().subVectors(D, B)).normalize(); // outward
        const h = Math.abs(y1 - y0);
        const i0 = vert(A.x, A.y, A.z, nr.x, nr.y, nr.z, u, vBase, st, h), i1 = vert(B.x, B.y, B.z, nr.x, nr.y, nr.z, u + L, vBase, st, h);
        const i2 = vert(C.x, C.y, C.z, nr.x, nr.y, nr.z, u + L, vBase + h, st, h), i3 = vert(D.x, D.y, D.z, nr.x, nr.y, nr.z, u, vBase + h, st, h);
        s.I.push(i0, i1, i2, i0, i2, i3);
        u += L;
      }
    },
    /** Vertical wall around a ring. o: { color, facade, rough, metal, open, inward, vBase } */
    wall(ring, y0, y1, o = {}) { api.loft(ring, y0, ring, y1, o); },
    /** Horizontal (or warped) cover. y: number or (i, point) => number. o: { color, rough, metal, holes: [rings], down } */
    cap(ring, y, o = {}) {
      const contour = toRing(ring), holes = (o.holes || []).map(toRing);
      const tris = THREE.ShapeUtils.triangulateShape(contour, holes), all = contour.concat(...holes);
      const st = style({ ...o, facade: 'plain' });
      const ys = all.map((p, i) => (typeof y === 'function' ? y(i, p) : y));
      const base = s.P.length / 3;
      all.forEach((p, i) => vert(p.x, ys[i], -p.y, 0, o.down ? -1 : 1, 0, p.x, p.y, st, 0));
      for (const t of tris) {
        const a = all[t[0]], b = all[t[1]], c = all[t[2]];
        const up = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0;
        if (up !== !!o.down) s.I.push(base + t[0], base + t[1], base + t[2]); else s.I.push(base + t[0], base + t[2], base + t[1]);
      }
    },
    /** Solid plate from y0 to y1: side wall plus top (and bottom when o.bottom). */
    slab(ring, y0, y1, o = {}) {
      api.wall(ring, y0, y1, o);
      api.cap(ring, y1, o);
      if (o.bottom) api.cap(ring, y0, { ...o, down: true });
    },
    /** Any THREE.BufferGeometry (box, cylinder, tube, ...), already moved to world space. */
    add(geometry, o = {}) {
      const g = geometry.index ? geometry : geometry.clone();
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      const p = g.getAttribute('position'), n = g.getAttribute('normal'), st = style({ ...o, facade: 'plain' });
      const base = s.P.length / 3;
      for (let i = 0; i < p.count; i++) vert(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), p.getX(i), -p.getZ(i), st, 0);
      if (g.index) for (let i = 0; i < g.index.count; i++) s.I.push(base + g.index.getX(i));
      else for (let i = 0; i < p.count; i++) s.I.push(base + i);
    },
  };
  return api;
}
