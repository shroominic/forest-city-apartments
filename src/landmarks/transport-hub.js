// Transportation Hub: two curved tensile-membrane canopies (white fabric barrel vaults with scalloped
// eaves and arched ends) wrapped around a bus roundabout, with a row of single-storey shops under each.
import * as THREE from 'three';

export const match = (b) => b.label === 'Transportation Hub';

// Which footprint vertices form the outer and the inner edge, both listed from the north end to the south end.
const EDGES = {
  A: { outer: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], inner: [19, 18, 17, 16, 15, 14, 13, 12, 11] },
  B: { outer: [0, 21, 20, 19, 18, 17, 16, 15, 14, 13, 12], inner: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
};
const ISLAND = { e: -208.2, n: -137.5, r: 16.2 }; // inside the roundabout road

const C = {
  roofA: [0.8, 0.8, 0.78], roofB: [0.71, 0.72, 0.71], seam: [0.5, 0.52, 0.52], edge: [0.46, 0.48, 0.49],
  under: [0.84, 0.6, 0.34], steel: [0.5, 0.52, 0.53], render: [0.7, 0.68, 0.62], fascia: [0.74, 0.72, 0.66],
  timber: [0.5, 0.23, 0.07], glass: [0.025, 0.065, 0.1], warm: [0.5, 0.31, 0.11], red: [0.85, 0.035, 0.02],
  paving: [0.4, 0.35, 0.28], curb: [0.62, 0.61, 0.57], lawn: [0.07, 0.17, 0.035], leaf: [0.045, 0.14, 0.025],
  leaf2: [0.09, 0.22, 0.04], palm: [0.12, 0.25, 0.05], trunk: [0.16, 0.11, 0.065], line: [0.72, 0.72, 0.7],
  asphalt: [0.2, 0.213, 0.23], tyre: [0.015, 0.015, 0.017], white: [0.78, 0.79, 0.8], silver: [0.45, 0.46, 0.47], lime: [0.5, 0.55, 0.03],
};

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const W = (e, y, n) => new THREE.Vector3(e, y, -n);

/** Smooth curve through some footprint vertices, as a function of arc length 0..1. */
function chain(ring, idx) {
  const pts = idx.map((i) => new THREE.Vector3(ring[i * 2], ring[i * 2 + 1], 0));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  curve.arcLengthDivisions = 400;
  return (f) => { const p = curve.getPointAt(THREE.MathUtils.clamp(f, 0, 1)); return new THREE.Vector2(p.x, p.y); };
}

/** Piecewise smooth height profile across the vault (t: 0 inner eave .. 1 outer eave), as a fraction of the crown. */
const PROFILE = [[0, 0.6], [0.07, 0.73], [0.18, 0.88], [0.32, 0.975], [0.46, 1], [0.62, 0.95], [0.76, 0.82], [0.88, 0.62], [1, 0.3]];
function profile(t) {
  let i = 0;
  while (i < PROFILE.length - 2 && t > PROFILE[i + 1][0]) i++;
  const p0 = PROFILE[Math.max(0, i - 1)], p1 = PROFILE[i], p2 = PROFILE[i + 1], p3 = PROFILE[Math.min(PROFILE.length - 1, i + 2)];
  const d = p2[0] - p1[0], u = (t - p1[0]) / d;
  const m1 = ((p2[1] - p0[1]) / (p2[0] - p0[0])) * d, m2 = ((p3[1] - p1[1]) / (p3[0] - p1[0])) * d;
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * p1[1] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2[1] + (u3 - u2) * m2;
}

export function build({ buildings, part, scenery, groundAt, random }) {
  const shapes = {};
  for (const b of buildings) {
    const key = b.blk === 'B' ? 'B' : 'A';
    shapes[key] = canopy(b, EDGES[key], part(b), key, groundAt);
    paving(b, scenery, groundAt);
  }
  forecourt(shapes, scenery, groundAt, random(buildings[0]));
}

// ---------------------------------------------------------------------------------------------------------------

function canopy(b, edges, s, key, groundAt) {
  const ring = b.r[0];
  const outer = chain(ring, edges.outer), inner = chain(ring, edges.inner);
  const P = (f, t) => inner(f).lerp(outer(f), t); // plan point: f along the block, t across it
  let length = 0;
  for (let i = 1; i <= 100; i++) length += P(i / 100, 0.5).distanceTo(P((i - 1) / 100, 0.5));
  let gy = 0;
  for (let i = 0; i <= 10; i++) gy += groundAt(...P(i / 10, 0.5).toArray()) / 11;
  const H = key === 'A' ? 11.5 : 9.5; // crown of the vault (record: A 12.5, B 9.1)

  const bays = Math.max(5, Math.round(length / 12.5)); // wide arches along the inner eave
  const ribs = bays * 2;
  const arch = (f, n) => { const x = f * n - Math.floor(f * n + 1e-9); return Math.pow(Math.max(0, Math.sin(Math.PI * x)), 0.55); };
  /** Height above ground of the membrane's top face. */
  const roofY = (f, t) => {
    let y = profile(t);
    const wi = t < 0.34 ? Math.pow(1 - t / 0.34, 2) : 0;
    y += wi * (lerp(0.47, 0.67, arch(f, bays)) - PROFILE[0][1]);
    const wo = t > 0.7 ? Math.pow((t - 0.7) / 0.3, 2) : 0;
    y += wo * (lerp(0.24, 0.36, arch(f, bays * 3)) - PROFILE[PROFILE.length - 1][1]);
    // the fabric sags a little between the steel ribs
    const sag = Math.sin(Math.PI * (f * ribs - Math.floor(f * ribs + 1e-9)));
    // both ends are pulled down to form a rounded mouth
    const end = Math.min(1, (Math.min(f, 1 - f) * length) / 9);
    return y * H * lerp(0.9, 1, smooth(end)) - 0.17 * Math.max(0, sag) * Math.sin(Math.PI * Math.min(1, t * 1.15));
  };

  // ---- membrane: top, underside and edge hem ----------------------------------------------------------------
  const fs = [], kind = []; // stations along the block and the colour of the strip that starts at each
  const seamHalf = 0.17 / length;
  for (let r = 0; r < ribs; r++) {
    const f0 = r / ribs, f1 = (r + 1) / ribs, a = f0 + (r ? seamHalf : 0), z = f1 - (r < ribs - 1 ? seamHalf : 0);
    const steps = 6;
    for (let k = 0; k < steps; k++) { fs.push(lerp(a, z, k / steps)); kind.push(Math.floor(r / 2) % 2 ? 'roofB' : 'roofA'); }
    if (r < ribs - 1) { fs.push(z); kind.push('seam'); }
  }
  fs.push(1);
  const ts = [0, 0.05, 0.12, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.78, 0.85, 0.91, 0.96, 1];
  const NI = fs.length, NJ = ts.length;
  // does (along x across) point up in world space?
  const probe = (() => {
    const a = P(0.5, 0.4), u = P(0.52, 0.4).sub(a), v = P(0.5, 0.6).sub(a);
    return u.x * v.y - u.y * v.x > 0;
  })();

  const sheet = (drop, up) => {
    const pos = new Float32Array(NI * NJ * 3), all = [], groups = {};
    fs.forEach((f, i) => ts.forEach((t, j) => {
      const p = P(f, t);
      pos.set([p.x, gy + roofY(f, t) - drop, -p.y], (i * NJ + j) * 3);
    }));
    const flip = probe !== up;
    for (let i = 0; i < NI - 1; i++) {
      const list = (groups[up ? kind[i] : 'under'] ||= []);
      for (let j = 0; j < NJ - 1; j++) {
        const a = i * NJ + j, bb = a + NJ, c = bb + 1, d = a + 1;
        const tris = flip ? [a, c, bb, a, d, c] : [a, bb, c, a, c, d];
        list.push(...tris); all.push(...tris);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(all); g.computeVertexNormals();
    for (const [name, index] of Object.entries(groups)) {
      // only the vertices this colour uses
      const map = new Map(), p = [], nr = [], idx = [];
      const src = g.getAttribute('normal');
      for (const v of index) {
        if (!map.has(v)) {
          map.set(v, map.size);
          p.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
          nr.push(src.getX(v), src.getY(v), src.getZ(v));
        }
        idx.push(map.get(v));
      }
      const part = new THREE.BufferGeometry();
      part.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      part.setAttribute('normal', new THREE.Float32BufferAttribute(nr, 3));
      part.setIndex(idx);
      s.add(part, { color: C[name], rough: 0.65 });
    }
  };
  const THICK = 0.22;
  sheet(0, true);
  sheet(THICK, false);

  /** Quad that faces the side given by `out` (a world-space direction). */
  const quad = (p0, p1, p2, p3, out, o) => {
    const n = new THREE.Vector3().subVectors(p2, p0).cross(new THREE.Vector3().subVectors(p3, p1));
    if (n.dot(out) < 0) { s.tri(p0, p2, p1, o); s.tri(p0, p3, p2, o); } else { s.tri(p0, p1, p2, o); s.tri(p0, p2, p3, o); }
  };
  const R = (f, t, dy = 0) => { const p = P(f, t); return W(p.x, gy + roofY(f, t) + dy, p.y); };
  const away = (a, b2) => { const p = P(...a), q = P(...b2); return W(p.x - q.x, 0, p.y - q.y); };
  const hem = { color: C.edge, rough: 0.6 };
  for (let i = 0; i < NI - 1; i++) {
    for (const [t, tin] of [[0, 0.1], [1, 0.9]]) {
      quad(R(fs[i], t, 0.03), R(fs[i + 1], t, 0.03), R(fs[i + 1], t, -THICK - 0.1), R(fs[i], t, -THICK - 0.1), away([fs[i], t], [fs[i], tin]), hem);
    }
  }
  for (let j = 0; j < NJ - 1; j++) {
    for (const [f, fin] of [[0, 0.03], [1, 0.97]]) {
      quad(R(f, ts[j], 0.03), R(f, ts[j + 1], 0.03), R(f, ts[j + 1], -THICK - 0.1), R(f, ts[j], -THICK - 0.1), away([f, 0.5], [fin, 0.5]), hem);
    }
  }

  // ---- steel: arched ribs under the fabric, columns on both eaves ---------------------------------------------
  const tube = (points, radius, segments, o) => s.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), segments, radius, 5, false), o);
  const steel = { color: C.steel, rough: 0.45, metal: 0.2 };
  for (let r = 0; r <= ribs; r++) {
    const f = THREE.MathUtils.clamp(r / ribs, 0.2 / length, 1 - 0.2 / length);
    tube([0.015, 0.09, 0.2, 0.34, 0.48, 0.62, 0.76, 0.88, 0.985].map((t) => R(f, t, -THICK - 0.17)), 0.16, 12, steel);
  }
  const post = (f, t, radius) => {
    // the vault is steep near its eaves: stay below the fabric on both sides of the shaft
    const p = P(f, t), dt = radius / P(f, 0).distanceTo(P(f, 1)), base = gy - 0.5;
    const top = gy + Math.min(roofY(f, t), roofY(f, t - dt), roofY(f, t + dt)) - THICK - 0.06;
    const g = new THREE.CylinderGeometry(radius * 0.8, radius, top - base, 6, 1, true);
    g.translate(p.x, (top + base) / 2, -p.y);
    s.add(g, steel);
  };
  for (let k = 0; k <= bays; k++) {
    const f = THREE.MathUtils.clamp(k / bays, 0.6 / length, 1 - 0.6 / length);
    post(f, 0.045, 0.3);
    post(f, 0.955, 0.24);
  }
  for (let k = 0; k < bays; k++) post((k + 0.5) / bays, 0.955, 0.17);

  // ---- shops under the vault, facing the bus lane -------------------------------------------------------------
  const f0 = 8 / length, f1 = 1 - 8 / length;
  const units = Math.round(((f1 - f0) * length) / 6.4);
  const FRONT = 0.56, BACK = 0.87, y0 = gy - 0.8, head = gy + 3.05;
  const topY = gy + Math.min(4.35, H * 0.46);
  const at = (f, t, y) => { const p = P(f, t); return W(p.x, y, p.y); };
  // a closed prism between two stations and two depths, split along f so it follows the curve
  const prism = (fa, fb, ta, tb, ya, yb, o, split = 3) => {
    const line = (t) => Array.from({ length: split + 1 }, (_, k) => P(lerp(fa, fb, k / split), t));
    s.slab([...line(ta), ...line(tb).reverse()], ya, yb, o);
  };
  const mart = key === 'B' ? Math.round(units * 0.66) : -9; // the convenience store at the bus stop
  for (let u = 0; u < units; u++) {
    const a = lerp(f0, f1, u / units), z = lerp(f0, f1, (u + 1) / units);
    const store = u === mart || u === mart + 1;
    const inward = away([(a + z) / 2, FRONT], [(a + z) / 2, BACK]);
    // shop box, set back behind the glazing
    prism(a, z, FRONT + 0.055, BACK, y0, head, { color: C.render, rough: 0.85 });
    // glass front: three panes, one of them a lit doorway
    const gt = FRONT + 0.035;
    const door = u % 3 === 1 || store;
    for (let k = 0; k < 3; k++) {
      const pa = lerp(a, z, k / 3), pz = lerp(a, z, (k + 1) / 3), lit = door && (k === 1 || store);
      quad(at(pa, gt, gy), at(pz, gt, gy), at(pz, gt, head), at(pa, gt, head), inward,
        lit ? { color: store ? [0.62, 0.6, 0.5] : C.warm, rough: 0.5 } : { color: C.glass, rough: 0.12, metal: 0.25 });
    }
    // slim frames between the panes
    for (let k = 1; k < 3; k++) {
      const m = lerp(a, z, k / 3), w = 0.07 / length;
      quad(at(m - w, gt - 0.006, gy), at(m + w, gt - 0.006, gy), at(m + w, gt - 0.006, head), at(m - w, gt - 0.006, head), inward, { color: C.curb, rough: 0.7 });
    }
    // fascia and flat roof of the unit (the store has a red band, no lettering)
    prism(a, z, FRONT - 0.015, BACK + 0.012, head, topY, store ? { color: C.red, rough: 0.7, bottom: true } : { color: u % 4 === 2 ? C.timber : C.fascia, rough: 0.8, bottom: true });
    prism(a, z, FRONT - 0.03, BACK + 0.02, topY, topY + 0.18, { color: C.fascia, rough: 0.8, bottom: true });
    // back windows towards the garden side
    const back = away([(a + z) / 2, BACK], [(a + z) / 2, FRONT]);
    quad(at(lerp(a, z, 0.22), BACK + 0.006, gy + 1.2), at(lerp(a, z, 0.78), BACK + 0.006, gy + 1.2), at(lerp(a, z, 0.78), BACK + 0.006, gy + 2.5), at(lerp(a, z, 0.22), BACK + 0.006, gy + 2.5), back, { color: C.glass, rough: 0.12, metal: 0.25 });
  }
  // timber piers between the units
  for (let u = 0; u <= units; u++) {
    const f = lerp(f0, f1, u / units), w = 0.3 / length;
    prism(f - w, f + w, FRONT, FRONT + 0.075, y0, head - 0.01, { color: C.timber, rough: 0.75 }, 1);
  }

  return { P, length, gy, bays, key };
}

/** Walkway slab under one canopy. */
function paving(b, scenery, groundAt) {
  const key = b.blk === 'B' ? 'B' : 'A', ring = b.r[0], e = EDGES[key];
  const outer = chain(ring, e.outer), inner = chain(ring, e.inner);
  const N = 36, a = [], z = [];
  for (let i = 0; i <= N; i++) {
    const p = inner(i / N), q = outer(i / N), d = q.clone().sub(p).normalize();
    a.push(p.addScaledVector(d, -0.9));
    z.push(q.addScaledVector(d, 0.7));
  }
  const y = groundAt(ring[0], ring[1]);
  scenery.slab([...a, ...z.reverse()], y - 0.6, y + 0.24, { color: C.paving, rough: 0.9 });
}

// ---------------------------------------------------------------------------------------------------------------

function forecourt(shapes, s, groundAt, rand) {
  const box = (sx, sy, sz, e, y, n, heading, o) => {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    g.rotateY(heading); g.translate(e, y, -n);
    s.add(g, o);
  };
  const cyl = (r0, r1, h, seg, e, y, n, o, open = true) => {
    const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, open);
    g.translate(e, y, -n);
    s.add(g, o);
  };
  const blob = (e, y, n, r, color, squash = 0.8) => {
    const g = new THREE.IcosahedronGeometry(r, 1);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), yy = p.getY(i), z = p.getZ(i);
      const k = 1 + 0.2 * Math.sin(x * 4.1 + e) * Math.sin(yy * 3.7 + n) * Math.sin(z * 4.5 + 1);
      p.setXYZ(i, x * k, yy * k * squash, z * k);
    }
    g.computeVertexNormals();
    g.rotateY(rand() * 6); g.translate(e, y, -n);
    s.add(g, { color, rough: 0.95 });
  };
  const palm = (e, y, n, h, spread) => {
    cyl(0.28, 0.18, h, 5, e, y + h / 2, n, { color: C.trunk, rough: 0.95 });
    const top = W(e, y + h, n), turn = rand() * 6;
    for (let k = 0; k < 9; k++) {
      const a = turn + (k / 9) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), w = spread * 0.19;
      const lift = k % 2 ? 0.34 : 0.12;
      const mid = top.clone().add(new THREE.Vector3(dx * spread * 0.55, spread * lift, dz * spread * 0.55));
      const tip = top.clone().add(new THREE.Vector3(dx * spread, -spread * (k % 2 ? 0.1 : 0.38), dz * spread));
      const l = mid.clone().add(new THREE.Vector3(-dz * w, -0.15, dx * w)), r = mid.clone().add(new THREE.Vector3(dz * w, -0.15, -dx * w));
      const o = { color: k % 3 ? C.palm : C.leaf2, rough: 0.9 };
      for (const [p0, p1, p2] of [[top, l, mid], [top, mid, r], [mid, l, tip], [mid, tip, r]]) { s.tri(p0, p1, p2, o); s.tri(p0, p2, p1, o); }
    }
    blob(e, y + h, n, 0.55, C.leaf, 1);
  };
  const circle = (e, n, r, k = 40, sx = 1, a = 0) => Array.from({ length: k }, (_, i) => {
    const t = (i / k) * Math.PI * 2, x = Math.cos(t) * r * sx, y = Math.sin(t) * r;
    return [e + x * Math.cos(a) - y * Math.sin(a), n + x * Math.sin(a) + y * Math.cos(a)];
  });

  // planted island in the middle of the roundabout
  const gy = groundAt(ISLAND.e, ISLAND.n);
  s.wall(circle(ISLAND.e, ISLAND.n, ISLAND.r), gy - 0.5, gy + 0.55, { color: C.curb, rough: 0.9 });
  s.cap(circle(ISLAND.e, ISLAND.n, ISLAND.r), gy + 0.55, { color: C.curb, rough: 0.9, holes: [circle(ISLAND.e, ISLAND.n, ISLAND.r - 0.7)] });
  s.cap(circle(ISLAND.e, ISLAND.n, ISLAND.r - 0.7), gy + 0.5, { color: C.lawn, rough: 0.95 });
  s.wall(circle(ISLAND.e, ISLAND.n, ISLAND.r - 0.7), gy + 0.48, gy + 0.55, { color: C.curb, rough: 0.9, inward: true });
  const spot = (r, a) => [ISLAND.e + Math.cos(a) * r, ISLAND.n + Math.sin(a) * r];
  for (let i = 0; i < 9; i++) { // broadleaf core
    const [e, n] = i ? spot(4 + rand() * 3, (i / 8) * Math.PI * 2 + rand() * 0.4) : spot(0, 0);
    const r = i ? 2.4 + rand() * 1.2 : 4;
    blob(e, gy + 0.5 + r * 0.75, n, r, i % 2 ? C.leaf : C.leaf2);
  }
  for (let i = 0; i < 11; i++) { // ring of date palms
    const [e, n] = spot(9.8 + rand() * 1.5, (i / 11) * Math.PI * 2 + rand() * 0.25);
    palm(e, gy + 0.4, n, 3.6 + rand() * 2.4, 2.7 + rand() * 0.7);
  }
  for (let i = 0; i < 24; i++) { // shrubs along the curb
    const [e, n] = spot(13.2, (i / 24) * Math.PI * 2);
    blob(e, gy + 0.85, n, 0.8 + rand() * 0.4, i % 3 ? C.leaf2 : C.leaf, 0.7);
  }

  // position and direction at the inner eave of a canopy, `out` metres into the lane
  const lane = (c, f, out) => {
    const p = c.P(f, 0), d = p.clone().sub(c.P(f, 1)).normalize();
    const t = c.P(f + 0.02, 0).sub(c.P(f - 0.02, 0)).normalize();
    return { e: p.x + d.x * out, n: p.y + d.y * out, d, t, heading: Math.atan2(t.y, t.x) };
  };

  // asphalt forecourt from each walkway to the roundabout road (kept below the road surface)
  const fromIsland = (q) => Math.hypot(q.e - ISLAND.e, q.n - ISLAND.n);
  for (const c of Object.values(shapes)) {
    const N = 40, near = [], far = [];
    for (let i = 0; i <= N; i++) {
      const f = lerp(0.05, 0.95, i / N), reach = lerp(2, 11, smooth(Math.min(1, Math.min(f - 0.05, 0.95 - f) / 0.12)));
      let out = 0.8;
      while (out < reach && fromIsland(lane(c, f, out + 0.1)) > 22.1) out += 0.1;
      const a = lane(c, f, 0.7), z = lane(c, f, out);
      near.push([a.e, a.n]); far.push([z.e, z.n]);
    }
    s.cap([...near, ...far.reverse()], groundAt(near[20][0], near[20][1]) + 0.07, { color: C.asphalt, rough: 0.92 });
  }

  // planters with palm clumps at the edge of the lane, as in the drone views
  for (const [key, f] of [['A', 0.2], ['B', 0.46]]) {
    const c = shapes[key];
    if (!c) continue;
    const q = lane(c, f, 3.1), y = groundAt(q.e, q.n);
    const bed = circle(q.e, q.n, 2.3, 20, 2.5, q.heading);
    s.wall(bed, y - 0.4, y + 0.45, { color: C.curb, rough: 0.9 });
    s.cap(bed, y + 0.45, { color: C.lawn, rough: 0.95 });
    for (let i = -2; i <= 2; i++) {
      const e = q.e + q.t.x * i * 2.1, n = q.n + q.t.y * i * 2.1;
      if (i % 2 === 0) palm(e, y + 0.4, n, 3 + rand() * 1.6, 2.5);
      else blob(e, y + 1.4, n, 1.3, C.leaf, 0.8);
    }
  }

  // bus bay markings
  for (const [key, from, to] of [['A', 0.33, 0.7], ['B', 0.58, 0.86], ['B', 0.12, 0.36]]) {
    const c = shapes[key];
    if (!c) continue;
    const count = Math.round(((to - from) * c.length) / 4);
    for (let i = 0; i <= count; i++) {
      const q = lane(c, lerp(from, to, i / count), 3.2);
      const dir = q.d.clone().addScaledVector(q.t, 0.5).normalize();
      box(4.2, 0.06, 0.3, q.e, groundAt(q.e, q.n) + 0.09, q.n, Math.atan2(dir.y, dir.x), { color: C.line, rough: 0.8 });
    }
  }

  const bus = (e, n, heading, body, length = 11) => {
    const y = groundAt(e, n), cos = Math.cos(heading), sin = Math.sin(heading);
    const rel = (along, side) => [e + cos * along - sin * side, n + sin * along + cos * side];
    const b = (sx, sy, sz, along, h, o, side = 0) => { const [x, z] = rel(along, side); box(sx, sy, sz, x, y + h, z, heading, o); };
    b(length, 1.15, 2.55, 0, 1.0, { color: body, rough: 0.35, metal: 0.1 });
    b(length - 0.15, 1.15, 2.5, 0, 2.15, { color: C.glass, rough: 0.1, metal: 0.25 });
    b(length, 0.42, 2.55, 0, 2.93, { color: body, rough: 0.35, metal: 0.1 });
    b(length * 0.45, 0.22, 1.9, -0.6, 3.25, { color: C.silver, rough: 0.5 });
    for (const along of [-length * 0.34, -length * 0.06, length * 0.22]) b(0.35, 1.15, 2.57, along, 2.15, { color: body, rough: 0.35 });
    for (const along of [-length * 0.3, length * 0.32]) {
      for (const side of [-1.17, 1.17]) {
        const [x, z] = rel(along, side);
        const g = new THREE.CylinderGeometry(0.52, 0.52, 0.34, 10);
        g.rotateX(Math.PI / 2); g.rotateY(heading); g.translate(x, y + 0.55, -z);
        s.add(g, { color: C.tyre, rough: 0.9 });
      }
    }
  };
  const car = (e, n, heading, color) => {
    const y = groundAt(e, n);
    box(4.3, 0.7, 1.85, e, y + 0.65, n, heading, { color, rough: 0.3, metal: 0.2 });
    box(2.3, 0.62, 1.7, e - Math.cos(heading) * 0.3, y + 1.29, n - Math.sin(heading) * 0.3, heading, { color: C.glass, rough: 0.1, metal: 0.25 });
    box(1.8, 0.1, 1.72, e - Math.cos(heading) * 0.35, y + 1.63, n - Math.sin(heading) * 0.35, heading, { color, rough: 0.3, metal: 0.2 });
    for (const along of [-1.35, 1.35]) box(0.65, 0.55, 1.92, e + Math.cos(heading) * along, y + 0.32, n + Math.sin(heading) * along, heading, { color: C.tyre, rough: 0.9 });
  };
  if (shapes.B) {
    let q = lane(shapes.B, 0.69, 1.7);
    bus(q.e, q.n, q.heading + Math.PI, C.white);            // the coach waiting in front of the store
    q = lane(shapes.B, 0.24, 2.4);
    bus(q.e, q.n, q.heading + Math.PI, C.lime, 10);
    for (let i = 0; i < 4; i++) {                           // scooters parked by the store
      q = lane(shapes.B, 0.8 + i * 0.012, -1.6);
      const y = groundAt(q.e, q.n), h = Math.atan2(q.d.y, q.d.x);
      box(1.5, 0.45, 0.4, q.e, y + 0.75, q.n, h, { color: i % 2 ? C.tyre : C.red, rough: 0.4 });
      box(0.18, 0.55, 0.55, q.e + q.d.x * 0.65, y + 1.0, q.n + q.d.y * 0.65, h, { color: C.tyre, rough: 0.5 });
      box(1.75, 0.38, 0.14, q.e, y + 0.43, q.n, h, { color: C.tyre, rough: 0.9 });
    }
  }
  if (shapes.A) {
    for (const [f, color] of [[0.4, C.silver], [0.47, C.white], [0.6, C.tyre]]) {
      const q = lane(shapes.A, f, 2.6);
      const dir = q.d.clone().addScaledVector(q.t, 0.5).normalize();
      car(q.e, q.n, Math.atan2(dir.y, dir.x), color);
    }
  }
}
