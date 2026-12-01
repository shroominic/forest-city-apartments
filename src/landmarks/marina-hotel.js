// Forest City Marina (Phoenix) hotel: the tall curved wing with its stepped sea end (records "Marina Hotel", one record
// per floor slice), the lower curved wing with the round gym building (records "Gym & Wellness"), and the white wave
// roof of the lobby between them (the 3.2 m record). Plan shape from the OSM footprints, smoothed; look from open
// photos and drone video.
import * as THREE from 'three';

export const match = (b) => b.label === 'Marina Hotel' || b.label === 'Gym & Wellness';

const V2 = (x, y) => new THREE.Vector2(x, y);
const V3 = (p, y) => new THREE.Vector3(p.x, y, -p.y);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// linear RGB
const WHITE = [0.8, 0.8, 0.77];
const CREAM = [0.72, 0.68, 0.59];
const SOFFIT = [0.5, 0.48, 0.43];
const DECK = [0.56, 0.47, 0.36];
const TERRA = [0.45, 0.24, 0.17];
const TIMBER = [0.26, 0.095, 0.035];
const DARK = [0.035, 0.04, 0.045];
const GREY = [0.22, 0.25, 0.28];
const GREY_BAND = [0.15, 0.18, 0.21];
const TEAL = [0.09, 0.3, 0.27];
const GLASS = [[0.016, 0.036, 0.062], [0.024, 0.052, 0.084], [0.034, 0.068, 0.104]];
const RAIL = [0.1, 0.19, 0.24];
const GREENS = [[0.062, 0.145, 0.022], [0.085, 0.18, 0.03], [0.11, 0.215, 0.042], [0.048, 0.115, 0.02]];
const SOLAR = [0.012, 0.025, 0.085];
const SLOT = { color: [0.006, 0.03, 0.12], rough: 0.85, metal: 0 }; // blue curtain wall of the service towers
const SLOTLINE = { color: [0.1, 0.2, 0.34], rough: 0.7 };
const glassy = { rough: 0.16, metal: 0.2 };
const room = { rough: 0.62, metal: 0 }; // room windows sit deep under the slabs: no mirror-bright sky in them
const panel = { rough: 0.65, metal: 0.08 };

// ---- curved wing: a smooth centre line with a half width, from pairs [outer edge point, inner edge point]
function wing(pairs, side) {
  const mids = pairs.map(([o, i]) => new THREE.Vector3((o[0] + i[0]) / 2, 0, (o[1] + i[1]) / 2));
  const N = 400, dense = new THREE.CatmullRomCurve3(mids, false, 'centripetal').getSpacedPoints(N).map((p) => V2(p.x, p.z));
  const acc = [0];
  for (let i = 1; i <= N; i++) acc.push(acc[i - 1] + dense[i].distanceTo(dense[i - 1]));
  const L = acc[N];
  const project = (x, y) => {
    let best = 0, bd = Infinity;
    for (let i = 0; i <= N; i++) { const d = (dense[i].x - x) ** 2 + (dense[i].y - y) ** 2; if (d < bd) { bd = d; best = i; } }
    return acc[best];
  };
  const keys = pairs.map(([o, i], k) => ({ s: project(mids[k].x, mids[k].z), w: Math.hypot(o[0] - i[0], o[1] - i[1]) / 2 }));
  const hwAt = (s) => {
    if (s <= keys[0].s) return keys[0].w;
    for (let i = 1; i < keys.length; i++) if (s <= keys[i].s) return THREE.MathUtils.lerp(keys[i - 1].w, keys[i].w, (s - keys[i - 1].s) / Math.max(0.01, keys[i].s - keys[i - 1].s));
    return keys[keys.length - 1].w;
  };
  const at = (s) => {
    const c = clamp(s, 0, L);
    let lo = 0, hi = N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (acc[m] > c) hi = m; else lo = m; }
    const p = dense[lo].clone().lerp(dense[hi], (c - acc[lo]) / Math.max(1e-6, acc[hi] - acc[lo]));
    // tangent over a longer chord: calm normals
    const t = dense[Math.min(N, hi + 5)].clone().sub(dense[Math.max(0, lo - 5)]).normalize();
    p.addScaledVector(t, s - c);
    return { p, t, n: V2(t.y * side, -t.x * side), hw: hwAt(c) };
  };
  /** Point at station s, offset o toward the outer (convex) side. */
  const pt = (s, o) => { const a = at(s); return a.p.addScaledVector(a.n, o); };
  /** Closed outline of the part s0..s1. d: inset of the long sides, e0/e1: inset of the ends, r0/r1: corner radius.
      The number of points depends only on s0..s1, so rings with different insets can be lofted. */
  const outline = (s0, s1, { d = 0, e0 = d, e1 = d, r0 = 4, r1 = 4 } = {}) => {
    const a = s0 + e0, b = s1 - e1, K = 6, st = [];
    const R0 = Math.max(0.3, Math.min(r0, hwAt(a) - d - 0.3, (b - a) / 2.2)), R1 = Math.max(0.3, Math.min(r1, hwAt(b) - d - 0.3, (b - a) / 2.2));
    for (let i = 0; i <= K; i++) { const th = (i / K) * Math.PI / 2; st.push([a + R0 * (1 - Math.cos(th)), R0 * (Math.sin(th) - 1)]); }
    const m = Math.max(2, Math.ceil((s1 - s0) / 2.6));
    for (let i = 1; i < m; i++) st.push([a + R0 + ((b - R1 - a - R0) * i) / m, 0]);
    for (let i = K; i >= 0; i--) { const th = (i / K) * Math.PI / 2; st.push([b - R1 * (1 - Math.cos(th)), R1 * (Math.sin(th) - 1)]); }
    const outer = st.map(([s, k]) => pt(s, hwAt(s) - d + k)), inner = st.map(([s, k]) => pt(s, -(hwAt(s) - d + k)));
    const ring = outer.concat(inner.reverse());
    ring.stations = st.map(([s]) => s).concat(st.map(([s]) => s).reverse());
    return ring;
  };
  return { L, at, pt, project, outline, hwAt };
}

// ---- small geometry helpers
function quad(S, a, b, c, d, out, o) {
  const n = new THREE.Vector3().subVectors(c, a).cross(new THREE.Vector3().subVectors(d, b));
  if (n.dot(out) < 0) { S.tri(a, d, c, o); S.tri(a, c, b, o); } else { S.tri(a, b, c, o); S.tri(a, c, d, o); }
}
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
const out3 = (n) => new THREE.Vector3(n.x, 0, -n.y);

/** Box on a plan quad. */
function prism(S, corners, y0, y1, o, { top = true } = {}) {
  S.wall(corners, y0, y1, o);
  if (top) S.cap(corners, y1, o);
}
/** Box centred at c, axis = unit direction of its length. */
const rect = (c, axis, len, wid) => {
  const a = axis.clone().multiplyScalar(len / 2), b = V2(-axis.y, axis.x).multiplyScalar(wid / 2);
  return [c.clone().sub(a).sub(b), c.clone().add(a).sub(b), c.clone().add(a).add(b), c.clone().sub(a).add(b)];
};
function column(S, p, r, y0, y1, o, seg = 8) {
  const g = new THREE.CylinderGeometry(r, r, y1 - y0, seg, 1, true);
  g.translate(p.x, (y0 + y1) / 2, -p.y);
  S.add(g, o);
}
function bush(S, p, y, r, rnd, flat = 0.7) {
  const g = new THREE.IcosahedronGeometry(r, 0);
  g.scale(1, flat * (0.8 + rnd() * 0.5), 1);
  g.rotateY(rnd() * 6.3);
  g.translate(p.x, y, -p.y);
  S.add(g, { color: GREENS[(rnd() * 3) | 0], rough: 0.95 });
}
const area2 = (r) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p.x * q.y - q.x * p.y; }, 0);
/** Walk a polyline (closed or open) in equal steps. cb(p0, p1, outwardNormalFor CCW travel) */
function walk(path, step, closed, cb) {
  const r = closed && area2(path) < 0 ? path.slice().reverse() : path;
  const n = closed ? r.length : r.length - 1;
  let total = 0;
  for (let i = 0; i < n; i++) total += r[i].distanceTo(r[(i + 1) % r.length]);
  const k = Math.max(1, Math.round(total / step)), d = total / k;
  let seg = 0, done = 0;
  const sample = (u) => {
    let L = r[seg].distanceTo(r[(seg + 1) % r.length]);
    while (u > done + L && seg < n - 1) { done += L; seg++; L = r[seg].distanceTo(r[(seg + 1) % r.length]); }
    return r[seg].clone().lerp(r[(seg + 1) % r.length], clamp((u - done) / Math.max(L, 1e-6), 0, 1));
  };
  let prev = sample(0);
  for (let i = 1; i <= k; i++) {
    const p = sample(i * d), t = p.clone().sub(prev).normalize();
    cb(prev, p, V2(t.y, -t.x), i - 1);
    prev = p;
  }
}
/** Hanging planter along a slab edge: lip on top, a belly and an uneven curtain of leaves. y = top of the slab. */
function planting(S, path, y, rnd, { closed = true, step = 1.9, keep = () => 1, drop = 1, lift = 0 } = {}) {
  const seg = [];
  walk(path, step, closed, (a, b, n) => seg.push({ a, b, n }));
  const m = seg.length;
  // one set of values per vertex, so neighbouring pieces join into a continuous curtain
  const vtx = seg.map((q, i) => {
    const prev = seg[(i - 1 + m) % m];
    return { p: q.a, n: closed || i ? q.n.clone().add(prev.n).normalize() : q.n, top: y + lift + 0.3 + rnd() * 0.22, bulge: 0.28 + rnd() * 0.22, low: y - 0.2 - rnd() * rnd() * 1.15 * drop };
  });
  vtx.push(closed ? vtx[0] : { ...vtx[m - 1], p: seg[m - 1].b });
  let color = GREENS[1], run = 0;
  for (let i = 0; i < m; i++) {
    const u = vtx[i], v = vtx[i + 1];
    const k = keep(u.p.clone().add(v.p).multiplyScalar(0.5));
    if (--run <= 0) { run = 2 + ((rnd() * 4) | 0); color = GREENS[(rnd() * 3) | 0]; }
    if (k <= 0 || rnd() > k) continue;
    const o = { color, rough: 0.95 };
    const at = (w, off, h) => V3(w.p.clone().addScaledVector(w.n, off), h);
    const n = out3(seg[i].n);
    quad(S, at(u, -0.45, y + lift + 0.1), at(v, -0.45, y + lift + 0.1), at(v, 0.1, v.top), at(u, 0.1, u.top), UP, o);
    quad(S, at(u, 0.1, u.top), at(v, 0.1, v.top), at(v, v.bulge, y - 0.1), at(u, u.bulge, y - 0.1), n, o);
    quad(S, at(u, u.bulge, y - 0.1), at(v, v.bulge, y - 0.1), at(v, 0.14, v.low), at(u, 0.14, u.low), n, o);
  }
}
/** Glass balustrade (both faces) with a light top rail. */
function balustrade(S, path, y, { closed = false, h = 1.1, keep = () => true } = {}) {
  walk(path, 2.4, closed, (a, b, n) => {
    if (!keep(a.clone().add(b).multiplyScalar(0.5))) return;
    const o = { color: RAIL, rough: 0.12, metal: 0.3 };
    quad(S, V3(a, y), V3(b, y), V3(b, y + h), V3(a, y + h), out3(n), o);
    quad(S, V3(a, y), V3(b, y), V3(b, y + h), V3(a, y + h), out3(n).negate(), o);
    const a1 = a.clone().addScaledVector(n, 0.12), b1 = b.clone().addScaledVector(n, 0.12), a0 = a.clone().addScaledVector(n, -0.12), b0 = b.clone().addScaledVector(n, -0.12);
    quad(S, V3(a0, y + h + 0.04), V3(b0, y + h + 0.04), V3(b1, y + h + 0.04), V3(a1, y + h + 0.04), UP, { color: WHITE });
  });
}
/** Smooth band between two rows of 3D points; faces the side given by `out(i)`. */
function band(S, row0, row1, o, flip = false) {
  const P = [], I = [], n = row0.length;
  for (let i = 0; i < n; i++) P.push(row0[i].x, row0[i].y, row0[i].z, row1[i].x, row1[i].y, row1[i].z);
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2, b = a + 1, c = a + 3, d = a + 2;
    if (flip) I.push(a, c, d, a, b, c); else I.push(a, d, c, a, c, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  g.computeVertexNormals();
  S.add(g, o);
}
/** The curved white "visor" roof: a thick plate with a rounded rim whose height may vary along the wing. */
function visor(S, W, s0, s1, yOf, { over = 1.5, thick = 1.5, r0 = 6, r1 = 8, topColor = WHITE } = {}) {
  const prof = [[0.9, 0], [-over * 0.7, 0.18], [-over, 0.45], [-over, 0.68], [-over * 0.75, 0.9], [-0.1, 1]];
  const rings = prof.map(([d]) => W.outline(s0, s1, { d, r0, r1 }));
  const ccw = area2(rings[0]) > 0;
  const rows = rings.map((ring, k) => {
    const row = ring.map((p, i) => V3(p, yOf(ring.stations[i]) + prof[k][1] * thick));
    row.push(row[0].clone());
    return ccw ? row : row.reverse();
  });
  for (let k = 0; k < rows.length - 1; k++) band(S, rows[k], rows[k + 1], { color: WHITE, rough: 0.45, metal: 0.1 });
  // top and underside, station by station so that a varying height stays correct
  const lid = (ring, dy, color, up) => {
    const m = ring.length / 2;
    for (let i = 0; i < m - 1; i++) {
      const a = ring[i], b = ring[i + 1], c = ring[ring.length - 2 - i], d = ring[ring.length - 1 - i];
      const ya = yOf(ring.stations[i]) + dy, yb = yOf(ring.stations[i + 1]) + dy;
      quad(S, V3(a, ya), V3(b, yb), V3(c, yb), V3(d, ya), up ? UP : DOWN, { color, rough: 0.7 });
    }
  };
  lid(rings[5], thick, topColor, true);
  lid(rings[0], 0, SOFFIT, false);
}

export function build({ buildings, data, part, scenery, groundAt, random }) {
  const rec = (osm) => buildings.find((b) => b.id === 'osm:w' + osm);
  const G = groundAt(150, -30);
  const Y = (h) => G + h;
  const done = new Set();

  tallWing();
  lowWing();
  lobby();
  garden();

  // any record this file did not expect keeps a plain body, so nothing disappears
  for (const b of buildings) if (!done.has(b)) { const S = part(b); S.wall(b.r[0], Y(b.mh || -1), Y(b.h), { color: WHITE, facade: 'ribbon' }); S.cap(b.r[0], Y(b.h), { color: CREAM }); }

  /** One storey of a wing: recessed glass, floor slab on top, white piers between rooms. y0/y1 = floor / next floor. */
  function storey(S, W, s0, s1, y0, y1, rnd, o = {}) {
    const { d = 1.5, e0 = 2, e1 = 2.4, r0 = 4, r1 = 6, slab = 0.42, deck = DECK, piers = true, edge = CREAM, glass, grow = 0 } = o;
    const g = W.outline(s0, s1, { d, e0, e1, r0, r1: Math.max(1, r1 - 1.5) });
    // windows, bay by bay, with a drawn curtain here and there
    const ccw = area2(g) < 0 ? g.slice().reverse() : g;
    for (let i = 0; i < ccw.length; i++) {
      const p = ccw[i], q = ccw[(i + 1) % ccw.length];
      if (p.distanceTo(q) < 0.05) continue;
      const color = glass || (rnd() < 0.07 ? [0.2, 0.18, 0.14] : GLASS[(rnd() * 3) | 0]);
      const t = q.clone().sub(p).normalize();
      quad(S, V3(p, y0), V3(q, y0), V3(q, y1 - slab), V3(p, y1 - slab), out3(V2(t.y, -t.x)), { color, ...room });
    }
    const f = W.outline(s0, s1, { d: -grow, r0, r1 });
    S.wall(f, y1 - slab, y1, { color: edge, rough: 0.6 });
    S.cap(f, y1, { color: deck, rough: 0.85 });
    S.cap(f, y1 - slab, { color: SOFFIT, down: true });
    if (!piers) return f;
    // room dividers: same stations on every floor, so they read as a grid
    for (let k = 1, s = 3.2; s < s1 - 6.5; k++, s += 3.9) {
      if (s < s0 + 3) continue;
      for (const [sign, depth, every] of [[1, d, 1], [-1, d, 2]]) {
        if (k % every) continue;
        const hw = W.hwAt(s), a = hw - depth - 0.1, b = hw - 0.8;
        const q = [W.pt(s - 0.22, sign * a), W.pt(s + 0.22, sign * a), W.pt(s + 0.22, sign * b), W.pt(s - 0.22, sign * b)];
        S.wall(q, y0, y1 - slab, { color: [0.66, 0.64, 0.58], rough: 0.7 });
      }
    }
    return f;
  }
  /** Recessed glazed lobby with round columns under the first floor. */
  function lobbyStorey(S, W, s0, s1, y1, rnd) {
    S.wall(W.outline(s0, s1, { d: 3.2, e0: 3, e1: 5, r0: 3, r1: 4 }), Y(-1), y1 - 0.5, { color: GLASS[0], ...room });
    const f = W.outline(s0, s1, { r0: 4, r1: 6 });
    S.wall(f, y1 - 0.5, y1, { color: WHITE });
    S.cap(f, y1, { color: DECK });
    S.cap(f, y1 - 0.5, { color: SOFFIT, down: true });
    for (let s = s0 + 3; s < s1 - 2.5; s += 5.8) for (const sign of [1, -1]) column(S, W.pt(s, sign * (W.hwAt(s) - 1.3)), 0.48, Y(-1), y1 - 0.5, { color: WHITE, rough: 0.6 });
  }

  // ====================================================================== the tall wing (block B)
  function tallWing() {
    const W = wing([
      [[95.8, 52.6], [112.8, 57]], [[101, 34], [118.5, 41.5]], [[110, 17.8], [125.5, 30]], [[122, 6.6], [135.5, 19.3]],
      [[137, -3.6], [146.5, 13]], [[152, -10], [158, 7.2]], [[168, -12.2], [170, 5]], [[183, -12.8], [182.6, 4.4]],
      [[197, -10.4], [195, 6.4]], [[212, -8.2], [206.5, 9]], [[222.4, -4], [215, 12.8]], [[231, 1.8], [223.5, 17.6]],
      [[240.4, 8.8], [233, 24]], [[250.4, 18.6], [242.4, 31]],
    ], 1);
    // one record per floor slice, lowest first
    const ids = [550242650, 1279815352, 550242649, 550242651, 550242652, 550242653, 550242654, 550242655, 550242656, 550242657];
    const slices = ids.map((id) => rec(id)).filter(Boolean).map((b) => {
      let end = 0;
      for (let i = 0; i < b.r[0].length; i += 2) end = Math.max(end, W.project(b.r[0][i], b.r[0][i + 1]));
      // the true end of the footprint is a little past the centre line
      return { b, lo: b.mh || 0, hi: b.h, end: Math.min(W.L, end + 0.6) };
    });
    if (!slices.length) return;
    const sliceAt = (h) => slices.find((s) => h > s.lo && h <= s.hi + 1e-3) || slices[slices.length - 1];
    const top = slices[slices.length - 1];
    const gwEnd = 38; // green wall: first metres of the concave face, at the north-west end

    slices.forEach((sl, k) => {
      const { b, end } = sl;
      const S = part(b), rnd = random(b);
      done.add(b);
      const above = slices[k + 1];
      const levels = [];
      for (let h = Math.max(sl.lo, 0); h < sl.hi - 0.1; h += 3.2) levels.push(h);
      for (const h of levels) {
        const y0 = Y(h), y1 = Y(Math.min(sl.hi, h + 3.2));
        if (h < 3) { lobbyStorey(S, W, 0, end, Y(6.4), rnd); continue; }
        if (h < 6) continue; // double-height lobby
        if (b === top.b) { // glazed top floor under the visor, timber louvres above it
          S.wall(W.outline(0, end, { d: 1.7, e1: 3, r0: 5, r1: 6 }), y0, y0 + 2.1, { color: [0.035, 0.1, 0.18], ...glassy });
          S.wall(W.outline(0, end, { d: 1.9, e1: 3.2, r0: 5, r1: 6 }), y0 + 2.1, y1 - 0.1, { color: [0.09, 0.035, 0.018] });
          for (const dy of [2.2, 2.65]) {
            const ring = W.outline(0, end, { d: 1.35, e1: 2.6, r0: 5, r1: 6 });
            S.wall(ring, y0 + dy, y0 + dy + 0.27, { color: TIMBER });
            S.cap(ring, y0 + dy + 0.27, { color: TIMBER });
          }
          for (let s = 4; s < end - 3; s += 7.8) for (const sign of [1, -1]) column(S, W.pt(s, sign * (W.hwAt(s) - 0.9)), 0.32, y0, y1, { color: WHITE }, 6);
          continue;
        }
        const exposed = above && y1 >= Y(sl.hi) - 0.01;
        const f = storey(S, W, 0, end, y0, y1, rnd, { deck: exposed ? (above.b === top.b ? TERRA : [0.6, 0.5, 0.37]) : DECK, r1: 6.5, e1: 3.2 });
        // planting on every slab edge: lush on the sea side, thinner on the river side and on the stepped end
        planting(S, f, y1, rnd, {
          keep: (p) => {
            const s = W.project(p.x, p.y), a = W.at(s);
            const sea = p.clone().sub(a.p).dot(a.n) > 0;
            if (!sea && s < gwEnd) return 0;
            if (s > end - 6) return exposed ? 0.35 : 0.5;
            return sea ? 0.94 : Math.round((y1 - G) / 3.2) % 2 ? 0.9 : 0.15;
          },
        });
      }
      // stepped terrace at the sea end: balustrade and a few shrubs
      if (above) {
        const y = Y(sl.hi), from = above.end - 0.6;
        const edge = W.outline(0, end, { d: 0.55, r0: 4, r1: 6 });
        const open = (p) => W.project(p.x, p.y) > from;
        walk(W.outline(0, end, { d: 0.12, r0: 4, r1: 6.3 }), 2.2, true, (a, c, n) => {
          if (!open(a.clone().add(c).multiplyScalar(0.5))) return;
          const a1 = a.clone().addScaledVector(n, -0.35), c1 = c.clone().addScaledVector(n, -0.35), o = { color: WHITE, rough: 0.6 };
          quad(S, V3(a, y - 0.5), V3(c, y - 0.5), V3(c, y + 0.5), V3(a, y + 0.5), out3(n), o);
          quad(S, V3(a1, y), V3(c1, y), V3(c1, y + 0.5), V3(a1, y + 0.5), out3(n).negate(), o);
          quad(S, V3(a1, y + 0.5), V3(c1, y + 0.5), V3(c, y + 0.5), V3(a, y + 0.5), UP, o);
        });
        balustrade(S, edge, y + 0.5, { closed: true, h: 0.65, keep: open });
        for (let s = from + 2.4; s < end - 2.5; s += 3.2) for (const sign of [1, -1]) if (rnd() < 0.55) bush(S, W.pt(s, sign * (W.hwAt(s) - 1.6 - rnd())), y + 0.35, 0.7 + rnd() * 0.35, rnd);
        // the long top terrace: round feature, tables with parasols
        if (above.b === top.b) {
          const c = W.pt(from + 10, 1.2);
          column(S, c, 3.3, y, y + 0.55, { color: WHITE }, 24);
          S.cap(circle(c, 3.3, 24), y + 0.55, { color: WHITE });
          S.cap(circle(c, 2.3, 24), y + 0.62, { color: TERRA });
          for (let i = 0; i < 9; i++) {
            const p = W.pt(from + 15 + rnd() * Math.max(1, end - from - 20), (rnd() - 0.5) * 11);
            column(S, p, 0.12, y, y + 2.2, { color: DARK }, 5);
            const g = new THREE.ConeGeometry(1.25, 0.5, 8); g.translate(p.x, y + 2.4, -p.y);
            S.add(g, { color: i % 3 ? WHITE : TERRA });
          }
        }
      }
    });

    // the white visor roof over the highest part, curling over the end above the long terrace
    const T = part(top.b), rndT = random(top.b);
    const yTop = Y(top.hi);
    const vEnd = top.end + 2.2;
    visor(T, W, -0.6, vEnd, (s) => yTop - 0.35 + 0.9 * smooth(vEnd - 26, vEnd - 4, s), { over: 1.7, thick: 1.5, r0: 7, r1: 9, topColor: [0.68, 0.68, 0.66] });
    const roof = (s) => yTop - 0.35 + 0.9 * smooth(vEnd - 26, vEnd - 4, s) + 1.5;
    // solar panels (middle), plant rooms (north-west)
    for (let row = -2; row <= 2; row++) {
      const o = row * 2.5;
      for (let s = 52; s < top.end - 12; s += 3.4) {
        const s2 = Math.min(s + 3.15, top.end - 12);
        quad(T, V3(W.pt(s, o - 0.85), roof(s) + 0.2), V3(W.pt(s2, o - 0.85), roof(s2) + 0.2), V3(W.pt(s2, o + 0.85), roof(s2) + 0.55), V3(W.pt(s, o + 0.85), roof(s) + 0.55), UP, { color: SOLAR, rough: 0.25, metal: 0.4 });
      }
    }
    for (const [s, o, len, wid, h] of [[8, 1, 7, 6, 1.9], [17, -1.5, 6, 8, 1.2], [26, 1.5, 8, 7, 2.2], [35, -1, 5, 6, 1.4], [43, 2, 6, 5, 1.1]]) {
      const a = W.at(s);
      prism(T, rect(W.pt(s, o), a.t, len, wid), roof(s) - 0.1, roof(s) + h, { color: [0.45, 0.46, 0.46] });
    }
    for (let s = 5; s < top.end - 3; s += 4.2) for (const sign of [1, -1]) if (rndT() < 0.6) bush(T, W.pt(s + rndT(), sign * (W.hwAt(s) - 1.1)), roof(s) + 0.2, 0.6 + rndT() * 0.35, rndT);

    // two service towers on the river side: grey panel boxes with a tall blue glass slot
    const core = (quadPts, height, roofColor) => {
      const q = quadPts.map(([x, y]) => V2(x, y));
      const outFace = [q[3], q[2]]; // the river-side edge
      for (const sl of slices) {
        const lo = sl.lo === 0 ? -1 : sl.lo, hi = sl === top ? height : Math.min(sl.hi, height);
        if (lo >= height) continue;
        const S = part(sl.b);
        S.wall(q, Y(lo), Y(hi), { color: GREY, ...panel });
        // blue glass slot, a little proud of the grey face
        const [a, b] = outFace, t = b.clone().sub(a).normalize(), n = V2(-t.y, t.x);
        if (n.y < 0) n.negate();
        const p0 = a.clone().lerp(b, 0.2), p1 = a.clone().lerp(b, 0.72);
        const g0 = Y(Math.max(lo, 4)), g1 = Y(Math.min(hi, height - 2.4));
        if (g1 > g0) {
          const slot = [p0, p1, p1.clone().addScaledVector(n, 0.3), p0.clone().addScaledVector(n, 0.3)];
          S.wall(slot, g0, g1, SLOT);
          const line = [p0, p1, p1.clone().addScaledVector(n, 0.44), p0.clone().addScaledVector(n, 0.44)];
          for (let y = g0 + 1.6; y < g1 - 0.4; y += 3.2) prism(S, line, y, y + 0.22, SLOTLINE);
          if (g1 >= Y(height - 2.4) - 0.01) S.cap(slot, g1, { color: WHITE });
        }
        // panel joints
        for (let h = 3.2; h < height - 1; h += 3.2) if (h > lo && h <= hi) S.wall(scaleAbout(q, 1.025), Y(h) - 0.14, Y(h), { color: GREY_BAND });
      }
      const S = part(top.b);
      S.cap(q, Y(height), { color: roofColor, rough: 0.3 });
      S.wall(scaleAbout(q, 1.03), Y(height) - 0.5, Y(height) + 0.25, { color: [0.6, 0.62, 0.64] });
      S.cap(scaleAbout(q, 1.03), Y(height) + 0.25, { color: roofColor, rough: 0.3 });
    };
    core([[146.4, 4.8], [158.6, 2.4], [160.9, 12.8], [146.8, 17.8]], 48.2, TEAL);
    core([[196.4, 1.6], [206.4, 3.6], [205, 13.4], [196.4, 11.4]], 46.6, DARK);

    // vertical garden on the concave face at the north-west end
    const rg = random(top.b);
    const cols = Math.round((gwEnd - 3) / 1.9), rows = 14;
    const grid = [];
    for (let i = 0; i <= cols; i++) {
      const s = 3 + ((gwEnd - 3) * i) / cols, hTop = 41.4 - 20 * smooth(gwEnd * 0.45, gwEnd, s);
      const col = [];
      for (let j = 0; j <= rows; j++) {
        const h = 1 + ((hTop - 1) * j) / rows;
        const off = W.hwAt(s) + 0.35 + 2.4 * (1 - h / 41.4) ** 2 + rg() * 0.45;
        col.push({ v: V3(W.pt(s, -off), Y(h)), h });
      }
      grid.push(col);
    }
    for (let i = 0; i < cols; i++) {
      const n = W.at(3 + ((gwEnd - 3) * (i + 0.5)) / cols).n, face = out3(n).negate();
      for (let j = 0; j < rows; j++) {
        const a = grid[i][j], b = grid[i + 1][j], c = grid[i + 1][j + 1], d = grid[i][j + 1];
        const S = part(sliceAt((a.h + c.h) / 2).b);
        quad(S, a.v, b.v, c.v, d.v, face, { color: rg() < 0.12 ? [0.09, 0.19, 0.03] : (i + (j >> 1)) % 4 === 0 ? [0.12, 0.245, 0.04] : [0.105, 0.222, 0.035], rough: 0.95 });
      }
      // close the top of the garden back to the facade
      const s = 3 + ((gwEnd - 3) * i) / cols, s2 = 3 + ((gwEnd - 3) * (i + 1)) / cols;
      const a = grid[i][rows], b = grid[i + 1][rows];
      quad(part(sliceAt(a.h - 0.5).b), a.v, b.v, V3(W.pt(s2, -(W.hwAt(s2) - 0.4)), b.v.y + 0.3), V3(W.pt(s, -(W.hwAt(s) - 0.4)), a.v.y + 0.3), UP, { color: GREENS[1], rough: 0.95 });
    }
    for (const i of [0, cols]) {
      const s = 3 + ((gwEnd - 3) * i) / cols, t = out3(W.at(s).t).multiplyScalar(i ? 1 : -1);
      for (let j = 0; j < rows; j++) {
        const a = grid[i][j], d = grid[i][j + 1];
        quad(part(sliceAt((a.h + d.h) / 2).b), a.v, V3(W.pt(s, -(W.hwAt(s) - 0.4)), a.v.y), V3(W.pt(s, -(W.hwAt(s) - 0.4)), d.v.y), d.v, t, { color: GREENS[3], rough: 0.95 });
      }
    }
  }

  // ====================================================================== lower wing + round building (block A)
  function lowWing() {
    const W = wing([
      [[112.6, -28.4], [101.6, -39.6]], [[122.5, -38.8], [108, -50.5]], [[133, -50.8], [116, -62.6]], [[140.5, -62.6], [122.3, -69.8]],
      [[144.3, -75], [125.6, -77.4]], [[145.2, -89], [125.2, -89]], [[144.4, -103], [125.6, -102]], [[141.2, -115.2], [127.4, -112.8]],
    ], -1);
    const bA = rec(550242648), bDrum = rec(550242647), bPod = rec(549537041);
    const L = W.L;
    if (bA) {
      const S = part(bA), rnd = random(bA);
      done.add(bA);
      lobbyStorey(S, W, 0, L, Y(3.2), rnd);
      for (let h = 3.2; h < 22.3; h += 3.2) {
        const y1 = Y(h + 3.2);
        const terrace = h + 3.2 > 22.3;
        const f = storey(S, W, 0, L, Y(h), y1, rnd, { e1: 2.8, r0: 5, r1: 7, grow: 0, deck: terrace ? [0.62, 0.55, 0.44] : DECK, edge: WHITE, slab: 0.55 });
        planting(S, f, y1, rnd, {
          drop: 1.15,
          keep: (p) => {
            const s = W.project(p.x, p.y), a = W.at(s);
            if (s > L - 8) return 1;
            return p.clone().sub(a.p).dot(a.n) > 0 ? 0.95 : 0.5;
          },
        });
        // curved glass rails on the rounded sea end
        balustrade(S, W.outline(0, L, { d: 0.55, r0: 5, r1: 7 }), y1, { closed: true, h: 1.15, keep: (p) => W.project(p.x, p.y) > L - (terrace ? 14 : 10) });
      }
      // lower floor slab of the first storey also planted
      planting(S, W.outline(0, L, { r0: 4, r1: 6 }), Y(3.2), rnd, { keep: () => 0.8 });

      // glazed top floor; at the sea end it stops short and leaves an open terrace in front of timber louvres
      const back = L - 8.5;
      const yv = (s) => Y(24.65) + 1.75 * smooth(L - 30, L - 8, s); // underside of the roof
      S.wall(W.outline(0, back, { d: 1.8, e0: 2, e1: 0, r0: 4, r1: 1 }), Y(22.4), Y(24), { color: [0.035, 0.1, 0.18], ...glassy });
      const upper = W.outline(0, back, { d: 2, e0: 2.2, e1: 0.2, r0: 4, r1: 1 });
      const upperCcw = area2(upper) > 0;
      for (let i = 0; i < upper.length; i++) {
        const j = (i + 1) % upper.length, p = upper[i], q = upper[j];
        if (p.distanceTo(q) < 0.05) continue;
        const t = q.clone().sub(p).normalize(), n = V2(t.y, -t.x).multiplyScalar(upperCcw ? 1 : -1);
        quad(S, V3(p, Y(24)), V3(q, Y(24)), V3(q, yv(upper.stations[j]) + 0.05), V3(p, yv(upper.stations[i]) + 0.05), out3(n), { color: [0.09, 0.035, 0.018] });
      }
      const a = W.at(back);
      for (let h = 22.9; h < 26.6; h += 0.85) prism(S, rect(W.pt(back + 0.55, 0), a.n, 2 * (a.hw - 1.8), 0.5), Y(h), Y(h + 0.45), { color: TIMBER });
      // timber band along both long sides
      const timber = W.outline(0, back, { d: 1.35, e0: 1.5, e1: 0, r0: 4, r1: 1 });
      S.wall(timber, Y(24.05), Y(24.4), { color: TIMBER });
      S.cap(timber, Y(24.4), { color: TIMBER });
      // two round white columns carrying the roof over the terrace
      for (const sign of [1, -1]) {
        const s = L - 4.2;
        column(S, W.pt(s, sign * (W.hwAt(s) - 2.1)), 0.75, Y(22.4), yv(s) + 0.05, { color: WHITE, rough: 0.5 }, 14);
      }
      for (let s = 5; s < back - 3; s += 7.2) for (const sign of [1, -1]) column(S, W.pt(s, sign * (W.hwAt(s) - 0.9)), 0.3, Y(22.4), yv(s) + 0.05, { color: WHITE }, 6);
      // planter on the terrace corner
      for (let i = 0; i < 5; i++) bush(S, W.pt(L - 2.2 - rnd() * 1.5, -(W.hwAt(L - 3) - 2.2 - rnd() * 2)), Y(23) + rnd() * 0.4, 0.75, rnd, 1);

      // swooping roof: rises toward the sea end
      visor(S, W, -0.6, L + 0.9, yv, { over: 1.8, thick: 1.7, r0: 6.5, r1: 7.5, topColor: [0.72, 0.73, 0.72] });
      // roof garden / glazed teal deck on top, with white cross ribs
      const rt = (s) => yv(s) + 1.7;
      const s1 = L - 4, s0 = 13;
      for (let s = s0; s < s1 - 0.1; s += 3.0) {
        const s2 = Math.min(s + 2.65, s1);
        const w1 = W.hwAt(s) - 2.6, w2 = W.hwAt(s2) - 2.6;
        quad(S, V3(W.pt(s, -w1), rt(s) + 0.12), V3(W.pt(s2, -w2), rt(s2) + 0.12), V3(W.pt(s2, w2), rt(s2) + 0.12), V3(W.pt(s, w1), rt(s) + 0.12), UP, { color: TEAL, rough: 0.2, metal: 0.2 });
        if (rnd() < 0.75) bush(S, W.pt(s + 1.3, (rnd() - 0.5) * w1 * 1.4), rt(s + 1.3) + 0.2, 0.45 + rnd() * 0.3, rnd, 0.6);
      }
      prism(S, rect(W.pt(7.5, 0.5), W.at(7.5).t, 7, 8), rt(7.5) - 0.1, rt(7.5) + 1.2, { color: [0.45, 0.47, 0.48] });

      // grey pylon beside the sea end (river-garden face)
      const sp = L - 13, ap = W.at(sp);
      prism(S, rect(W.pt(sp, -(W.hwAt(sp) - 0.6)), ap.t, 3.2, 3.4), Y(-1), Y(27.2), { color: GREY, ...panel });
      for (let h = 3.2; h < 27; h += 3.2) S.wall(rect(W.pt(sp, -(W.hwAt(sp) - 0.6)), ap.t, 3.44, 3.64), Y(h) - 0.14, Y(h), { color: GREY_BAND });

      // grey service tower with the tall blue glass slot, between the wing and the round building
      const c = V2(109.5, -55.4), axis = V2(0.97, -0.24).normalize();
      const box = rect(c, axis, 11.5, 8.5);
      prism(S, box, Y(-1), Y(27.4), { color: GREY, ...panel }, { top: false });
      S.cap(box, Y(27.4), { color: [0.4, 0.42, 0.44] });
      for (let h = 3.2; h < 27; h += 3.2) S.wall(scaleAbout(box, 1.022), Y(h) - 0.14, Y(h), { color: GREY_BAND });
      const front = V2(axis.y, -axis.x); // faces the sea side (south)
      const slot = rect(c.clone().addScaledVector(front, 4.3).addScaledVector(axis, -0.6), axis, 6.4, 0.5);
      prism(S, slot, Y(6), Y(25.4), SLOT);
      const line = rect(c.clone().addScaledVector(front, 4.42).addScaledVector(axis, -0.6), axis, 6.4, 0.5);
      for (let h = 7.6; h < 25; h += 3.2) prism(S, line, Y(h), Y(h + 0.22), SLOTLINE);
      for (const off of [-1.6, 1.0]) prism(S, rect(c.clone().addScaledVector(front, 4.6).addScaledVector(axis, off - 0.6), axis, 0.2, 0.18), Y(6), Y(25.4), { color: [0.25, 0.32, 0.4] });
    }

    // ---- the round building (gym): white base, timber louvres, tall white parapet, planted rim, white hall roof
    const C = V2(103.2, -87.4), R = 27.9;
    // keep only the part of the circle that is outside the curved wing
    const inWing = (p) => {
      const s = W.project(p.x, p.y), a = W.at(s), o = p.clone().sub(a.p);
      return s > 0.5 && s < L - 0.5 && Math.abs(o.dot(a.n)) < a.hw - 1.7;
    };
    const N = 144, pts = [];
    for (let i = 0; i < N; i++) { const t = (i / N) * Math.PI * 2; pts.push(V2(C.x + Math.cos(t) * R, C.y + Math.sin(t) * R)); }
    let start = 0;
    for (let i = 0; i < N; i++) if (inWing(pts[(i - 1 + N) % N]) && !inWing(pts[i])) { start = i; break; }
    const arcIdx = [];
    for (let i = 0; i < N; i++) { const k = (start + i) % N; if (inWing(pts[k])) break; arcIdx.push(k); }
    arcIdx.unshift((start - 1 + N) % N);
    arcIdx.push((arcIdx[arcIdx.length - 1] + 1) % N);
    const ang = arcIdx.map((k) => (k / N) * Math.PI * 2);
    const arc = (r) => ang.map((t) => V2(C.x + Math.cos(t) * r, C.y + Math.sin(t) * r));
    // closing path along the centre line of the wing, from the end of the arc back to its start
    const sEnd = W.project(pts[arcIdx[arcIdx.length - 1]].x, pts[arcIdx[arcIdx.length - 1]].y), sStart = W.project(pts[arcIdx[0]].x, pts[arcIdx[0]].y);
    const inside = [];
    for (let i = 0; i <= 14; i++) inside.push(W.pt(sEnd + ((sStart - sEnd) * i) / 14, 0));
    const disc = (r) => arc(r).concat(inside);
    // arc() runs counter-clockwise, so a wall that goes along it faces outward
    const curved = (S, r, y0, y1, o) => {
      const p = arc(r);
      for (let i = 0; i < p.length - 1; i++) {
        const mid = p[i].clone().add(p[i + 1]).multiplyScalar(0.5).sub(C);
        quad(S, V3(p[i], y0), V3(p[i + 1], y0), V3(p[i + 1], y1), V3(p[i], y1), out3(mid.normalize()), typeof o === 'function' ? o(i) : o);
      }
    };
    const ringFlat = (S, r0, r1, y, o, up = true) => {
      const a = arc(r0), b = arc(r1);
      for (let i = 0; i < a.length - 1; i++) quad(S, V3(a[i], y), V3(a[i + 1], y), V3(b[i + 1], y), V3(b[i], y), up ? UP : DOWN, o);
    };
    const slat = (S, r, y, h, o) => { curved(S, r, y, y + h, o); ringFlat(S, r - 0.9, r, y + h, o); ringFlat(S, r - 0.9, r, y, o, false); };

    if (bDrum) {
      const S = part(bDrum), rnd = random(bDrum);
      done.add(bDrum);
      curved(S, R - 0.9, Y(-1), Y(4.4), { color: WHITE, rough: 0.75 });
      // doors and windows in the white base
      const p = arc(R - 0.78);
      for (let i = 6; i < p.length - 7; i += 9) {
        for (let j = i; j < i + 3; j++) {
          const n = p[j].clone().add(p[j + 1]).sub(C).sub(C).normalize();
          quad(S, V3(p[j], Y(0)), V3(p[j + 1], Y(0)), V3(p[j + 1], Y(3.3)), V3(p[j], Y(3.3)), out3(n), { color: GLASS[0], ...room });
        }
      }
      slat(S, R, Y(4.4), 0.35, { color: WHITE });
      curved(S, R - 0.8, Y(4.75), Y(6.4), { color: [0.05, 0.03, 0.022] });
      for (const h of [5.1, 5.85]) slat(S, R - 0.1, Y(h), 0.38, { color: TIMBER });
      for (const t of arc(R - 0.25).filter((_, i) => i % 4 === 2)) column(S, t, 0.16, Y(4.75), Y(6.4), { color: WHITE }, 5);
      // shrubs around the foot
      for (const q of arc(R + 0.6)) if (rnd() < 0.5) bush(S, q, Y(0.4), 0.8 + rnd() * 0.5, rnd, 0.8);
    }
    if (bPod) {
      const S = part(bPod), rnd = random(bPod);
      done.add(bPod);
      curved(S, R - 0.8, Y(6.4), Y(9), { color: [0.05, 0.03, 0.022] });
      for (const h of [6.6, 7.35, 8.1]) slat(S, R - 0.1, Y(h), 0.38, { color: TIMBER });
      for (const t of arc(R - 0.25).filter((_, i) => i % 4 === 2)) column(S, t, 0.16, Y(6.4), Y(9), { color: WHITE }, 5);
      slat(S, R + 0.55, Y(8.85), 0.45, { color: WHITE });
      // tall white band with panel joints
      curved(S, R + 0.15, Y(9.3), Y(12.3), (i) => ({ color: i % 2 ? WHITE : [0.73, 0.74, 0.73], rough: 0.5, metal: 0.1 }));
      ringFlat(S, R - 0.7, R + 0.15, Y(12.3), { color: WHITE });
      curved(S, R - 0.7, Y(11.2), Y(12.3), { color: CREAM });
      // inner side of the parapet must be visible from above
      const q = arc(R - 0.72);
      for (let i = 0; i < q.length - 1; i++) {
        const n = C.clone().sub(q[i]).normalize();
        quad(S, V3(q[i], Y(11.2)), V3(q[i + 1], Y(11.2)), V3(q[i + 1], Y(12.3)), V3(q[i], Y(12.3)), out3(n), { color: CREAM });
      }
      S.cap(disc(R - 0.7), Y(11.2), { color: [0.13, 0.11, 0.09] });
      // planted ring and the thin white inner ring
      for (const p of arc(R - 2.3)) if (!inWing(p) && rnd() < 0.75) bush(S, p, Y(11.55), 0.8 + rnd() * 0.5, rnd, 0.6);
      const r0 = arc(R - 4.3), r1 = arc(R - 3.6);
      for (let i = 0; i < r0.length - 1; i++) {
        quad(S, V3(r0[i], Y(11.55)), V3(r0[i + 1], Y(11.55)), V3(r1[i + 1], Y(11.55)), V3(r1[i], Y(11.55)), UP, { color: WHITE });
        quad(S, V3(r1[i], Y(11.2)), V3(r1[i + 1], Y(11.2)), V3(r1[i + 1], Y(11.55)), V3(r1[i], Y(11.55)), out3(r1[i].clone().sub(C).normalize()), { color: WHITE });
        quad(S, V3(r0[i], Y(11.2)), V3(r0[i + 1], Y(11.2)), V3(r0[i + 1], Y(11.55)), V3(r0[i], Y(11.55)), out3(C.clone().sub(r0[i]).normalize()), { color: WHITE });
      }
      // white rectangular hall roof in the middle, low gable
      const axis = V2(0.5, -0.866), mid = V2(98.2, -86.5), side = V2(-axis.y, axis.x);
      const hall = rect(mid, axis, 30, 15.5);
      S.wall(hall, Y(11.2), Y(12.5), { color: [0.6, 0.61, 0.6] });
      const eave = rect(mid, axis, 31, 16.6);
      const ridge = [mid.clone().addScaledVector(axis, -15.5), mid.clone().addScaledVector(axis, 15.5)];
      S.cap(eave, Y(12.5), { color: SOFFIT, down: true });
      quad(S, V3(eave[0], Y(12.5)), V3(eave[1], Y(12.5)), V3(ridge[1], Y(13.3)), V3(ridge[0], Y(13.3)), UP, { color: [0.82, 0.83, 0.82], rough: 0.5 });
      quad(S, V3(eave[3], Y(12.5)), V3(eave[2], Y(12.5)), V3(ridge[1], Y(13.3)), V3(ridge[0], Y(13.3)), UP, { color: [0.82, 0.83, 0.82], rough: 0.5 });
      S.tri(...orient([V3(eave[0], Y(12.5)), V3(eave[3], Y(12.5)), V3(ridge[0], Y(13.3))], out3(axis).negate()), { color: WHITE });
      S.tri(...orient([V3(eave[1], Y(12.5)), V3(eave[2], Y(12.5)), V3(ridge[1], Y(13.3))], out3(axis)), { color: WHITE });
      prism(S, rect(mid.clone().addScaledVector(side, 11.2).addScaledVector(axis, -3), axis, 8, 5), Y(11.2), Y(12.6), { color: [0.4, 0.43, 0.45] });
    }
  }

  // ====================================================================== lobby with the white wave roof
  function lobby() {
    const b = rec(549537042);
    // cross sections from the sea front (u = 0) to the back: north point, south point, ridge height, eave height
    const sec = [
      { n: [178.6, -14.5], s: [157.5, -51.5], ridge: 18.2, edge: 7.4 },
      { n: [166, -13], s: [148.5, -43.5], ridge: 14.2, edge: 7.2 },
      { n: [150, -10], s: [138, -35.5], ridge: 11.4, edge: 8.2 },
      { n: [135, -2.5], s: [121.5, -29], ridge: 13.8, edge: 8.8 },
      { n: [122, 7], s: [107, -23.5], ridge: 15.8, edge: 8.2 },
      { n: [112.4, 12.6], s: [97, -12], ridge: 10.6, edge: 6.4 },
    ];
    const spline = (key, i) => new THREE.CatmullRomCurve3(sec.map((s, k) => (i ? new THREE.Vector3(k, s[key], 0) : new THREE.Vector3(s[key][0], s[key][1], 0))), false, 'catmullrom', 0.5);
    const cn = spline('n'), cs = spline('s'), cr = spline('ridge', 1), ce = spline('edge', 1);
    const roofAt = (u, v) => { // u 0..1 front to back, v -1 (north) .. 1 (south)
      const n = cn.getPoint(u), s = cs.getPoint(u), t = (v + 1) / 2;
      const p = V2(n.x + (s.x - n.x) * t, n.y + (s.y - n.y) * t);
      const ridge = cr.getPoint(u).y, edge = ce.getPoint(u).y;
      const bell = Math.max(0, 1 - (v / 0.82) ** 2) ** 1.35;
      const ribs = u > 0.14 && u < 0.9 ? 0.34 * (Math.abs(Math.sin(u * Math.PI * 9)) ** 0.45 - 0.6) * Math.min(1, bell * 3) : 0;
      return { p, h: edge + (ridge - edge) * bell + ribs + 0.5 * smooth(0.82, 1, Math.abs(v)) };
    };
    const NU = 54, NV = 26;
    const row = (u, dy) => { const r = []; for (let j = 0; j <= NV; j++) { const q = roofAt(u, -1 + (2 * j) / NV); r.push(V3(q.p, Y(q.h + dy))); } return r; };
    const roofMat = { color: [0.82, 0.83, 0.83], rough: 0.42, metal: 0.12 };
    // pick the winding that makes the first top band face up
    const probe = (() => { const a = row(0, 0), c = row(1 / NU, 0), m = NV >> 1; return new THREE.Vector3().subVectors(c[m], a[m]).cross(new THREE.Vector3().subVectors(a[m + 1], a[m])).y < 0; })();
    for (let i = 0; i < NU; i++) {
      const u = (i + 0.5) / NU;
      const seam = u > 0.2 && u < 0.8 && Math.floor(i / 3) % 2 === 0;
      band(scenery, row(i / NU, 0), row((i + 1) / NU, 0), seam ? { ...roofMat, color: [0.66, 0.7, 0.74] } : roofMat, !probe);
      band(scenery, row(i / NU, -0.55), row((i + 1) / NU, -0.55), { color: SOFFIT, rough: 0.7 }, probe);
    }
    // thick white rim all around
    for (const [u, face] of [[0, 1], [1, -1]]) {
      const a = row(u, 0), c = row(u, -0.55);
      const dir = new THREE.Vector3().subVectors(row(0, 0)[NV >> 1], row(1, 0)[NV >> 1]).multiplyScalar(face);
      for (let j = 0; j < NV; j++) quad(scenery, c[j], c[j + 1], a[j + 1], a[j], dir, roofMat);
    }
    for (const v of [-1, 1]) {
      for (let i = 0; i < NU; i++) {
        const q0 = roofAt(i / NU, v), q1 = roofAt((i + 1) / NU, v), o = roofAt((i + 0.5) / NU, v).p.sub(roofAt((i + 0.5) / NU, 0).p);
        quad(scenery, V3(q0.p, Y(q0.h - 0.55)), V3(q1.p, Y(q1.h - 0.55)), V3(q1.p, Y(q1.h)), V3(q0.p, Y(q0.h)), out3(o), roofMat);
      }
    }
    // glazed hall under the roof
    const glassMat = { color: [0.03, 0.085, 0.14], ...glassy };
    const wallStrip = (pts, away, y0 = -1) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const [a, ha] = pts[i], [c, hc] = pts[i + 1];
        const o = a.clone().add(c).multiplyScalar(0.5).sub(away);
        quad(scenery, V3(a, Y(y0)), V3(c, Y(y0)), V3(c, Y(hc)), V3(a, Y(ha)), out3(o), glassMat);
      }
    };
    const U0 = 0.11, U1 = 0.93, VW = 0.58;
    const centre = roofAt(0.5, 0).p;
    const sample = (u, v) => { const q = roofAt(u, v); return [q.p, q.h - 0.5]; };
    for (const u of [U0, U1]) {
      const pts = [];
      for (let j = 0; j <= 16; j++) pts.push(sample(u, -VW + (2 * VW * j) / 16));
      wallStrip(pts, centre);
      // white mullions and floor lines on the gable
      const outward = roofAt(u, 0).p.sub(centre).normalize();
      for (let j = 2; j < 16; j += 2) { const [p, h] = pts[j]; column(scenery, p.clone().addScaledVector(outward, 0.15), 0.18, Y(3.3), Y(h), { color: WHITE }, 5); }
      for (const h of [3.4, 7.6]) {
        for (let j = 0; j < 16; j++) {
          const [a, ha] = pts[j], [c, hc] = pts[j + 1];
          if (Math.min(ha, hc) < h + 0.3) continue;
          const a1 = a.clone().addScaledVector(outward, 0.12), c1 = c.clone().addScaledVector(outward, 0.12);
          quad(scenery, V3(a1, Y(h)), V3(c1, Y(h)), V3(c1, Y(h + 0.3)), V3(a1, Y(h + 0.3)), out3(outward), { color: WHITE });
        }
      }
    }
    for (const v of [-VW, VW]) {
      const pts = [];
      for (let i = 0; i <= 20; i++) pts.push(sample(U0 + ((U1 - U0) * i) / 20, v));
      wallStrip(pts, centre);
    }
    // branching white arches at the sea front and along the sides
    const arch = (points, r = 0.42) => {
      const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
      scenery.add(new THREE.TubeGeometry(curve, 22, r, 7, false), { color: WHITE, rough: 0.5 });
    };
    const P = (u, v, h) => { const q = roofAt(u, v); return V3(q.p, Y(h ?? q.h - 0.5)); };
    const front = (v, h) => P(0.015, v, h);
    arch([front(-0.52, -0.5), front(-0.44, 8), front(-0.25, 14.2), front(0), front(0.25, 14.2), front(0.44, 8), front(0.52, -0.5)], 0.55);
    for (const s of [-1, 1]) {
      arch([front(0.52 * s, -0.5), front(0.62 * s, 3.8), front(0.78 * s, 6.2), front(0.9 * s)]);
      arch([P(0.3, 0.74 * s, -0.5), P(0.27, 0.78 * s, 4), P(0.2, 0.85 * s)], 0.36);
      arch([P(0.3, 0.74 * s, -0.5), P(0.34, 0.78 * s, 4), P(0.43, 0.85 * s)], 0.36);
      for (const u of [0.66, 0.9]) arch([P(u, 0.84 * s, -0.5), P(u, 0.85 * s, 4), P(u, 0.88 * s)], 0.3);
    }
    // curved terrace pushed out under the front arch
    const f0 = roofAt(U0, 0).p, dir = roofAt(0, 0).p.sub(f0).normalize(), across = V2(-dir.y, dir.x);
    const half = (rad, depth) => { const r = []; for (let i = 0; i <= 18; i++) { const t = -Math.PI / 2 + (Math.PI * i) / 18; r.push(f0.clone().addScaledVector(across, Math.sin(t) * rad).addScaledVector(dir, Math.cos(t) * depth)); } return r; };
    scenery.slab(half(10, 8.5), Y(3.5), Y(4.3), { color: WHITE, bottom: true });
    scenery.cap(half(9, 7.6), Y(4.44), { color: DECK });
    balustrade(scenery, half(9.7, 8.2), Y(4.3));
    for (const p of half(7.5, 6).filter((_, i) => i % 3 === 1)) column(scenery, p, 0.28, Y(-1), Y(3.5), { color: WHITE }, 7);

    // ---- the record itself: low white terrace and covered walk (the curving tail round the gym)
    if (!b) return;
    done.add(b);
    const S = part(b), rnd = random(b);
    let ring = [];
    for (let i = 0; i < b.r[0].length; i += 2) ring.push(V2(b.r[0][i], b.r[0][i + 1]));
    ring = ring.flatMap((p, i) => { const q = ring[(i + 1) % ring.length], k = Math.max(1, Math.round(p.distanceTo(q) / 2.2)); return Array.from({ length: k }, (_, j) => p.clone().lerp(q, j / k)); });
    for (let it = 0; it < 4; it++) ring = ring.map((p, i) => p.clone().multiplyScalar(2).add(ring[(i - 1 + ring.length) % ring.length]).add(ring[(i + 1) % ring.length]).multiplyScalar(0.25));
    S.wall(ring, Y(2.62), Y(3.08), { color: WHITE, rough: 0.6 }); // a little under the wing floors it touches
    S.cap(ring, Y(3.08), { color: [0.62, 0.6, 0.55] });
    S.cap(ring, Y(2.62), { color: SOFFIT, down: true });
    const ccwRing = area2(ring) < 0 ? ring.slice().reverse() : ring;
    for (let i = 0; i < ccwRing.length; i += 4) {
      const p = ccwRing[i], t = ccwRing[(i + 1) % ccwRing.length].clone().sub(ccwRing[(i - 1 + ccwRing.length) % ccwRing.length]).normalize();
      column(S, p.clone().addScaledVector(V2(-t.y, t.x), 0.9), 0.24, Y(-1), Y(2.62), { color: WHITE }, 6);
    }
    const hallRing = [[112, 7], [134, -4], [150, -11], [168, -14], [172, -26], [163, -42], [150, -40], [138, -32], [120, -26], [106, -21], [101, -6]].map(([x, y]) => V2(x, y));
    S.wall(hallRing, Y(-1), Y(2.7), { color: GLASS[0], ...room });
    // planter boxes on the open part of the terrace
    for (const [x, y] of [[101, 3], [98.5, -4], [98, -16], [99.5, -25], [97, -36], [89, -46], [80, -52], [172, -41], [165, -47], [148, -55], [110, -25], [123, -31], [141, -39], [148, -45]]) {
      for (let i = 0; i < 3; i++) bush(scenery, V2(x + (rnd() - 0.5) * 2.4, y + (rnd() - 0.5) * 2.4), Y(3.45), 0.65 + rnd() * 0.5, rnd);
    }
  }

  // ====================================================================== pools and thatched parasols
  function garden() {
    const toRing = (a) => { const f = Array.isArray(a.r[0]) ? a.r[0] : a.r, r = []; for (let i = 0; i < f.length; i += 2) r.push(V2(f[i], f[i + 1])); if (r[0].distanceTo(r[r.length - 1]) < 0.05) r.pop(); return r; };
    const pools = (data.areas || []).filter((a) => a.k === 'pool').map(toRing).filter((r) => r[0].x > 150 && r[0].x < 215 && r[0].y > -80 && r[0].y < -5);
    for (const water of pools) {
      const c = water.reduce((a, p) => a.add(p), V2(0, 0)).multiplyScalar(1 / water.length);
      // timber deck edge round the water
      const n = water.length, ccw = area2(water) > 0;
      const deck = water.map((p, i) => {
        const t = water[(i + 1) % n].clone().sub(water[(i - 1 + n) % n]).normalize();
        return p.clone().addScaledVector(V2(t.y, -t.x), ccw ? 1.3 : -1.3);
      });
      scenery.wall(deck, Y(-1), Y(0.5), { color: [0.5, 0.45, 0.38] });
      scenery.cap(deck, Y(0.5), { color: [0.5, 0.4, 0.29], holes: [water] });
      scenery.wall(water, Y(0.2), Y(0.5), { color: WHITE, inward: true });
      scenery.cap(water, Y(0.36), { color: [0.006, 0.05, 0.3], rough: 0.15, metal: 0.05 });
      // pale swirl pattern on the pool floor: curls round the middle of each pool
      for (let k = 0; k < 3; k++) {
        const start = water[Math.floor(((k + 0.3) * n) / 3)];
        const mid = c.clone().lerp(start, 0.35);
        const R = Math.min(4.4, c.distanceTo(start) * 0.5), a0 = k * 2.3;
        let prev = null;
        for (let i = 0; i <= 14; i++) {
          const u = i / 14, t = a0 + u * 5.6, r = R * (1 - u * 0.72), w = 0.12 + 0.62 * Math.sin(Math.PI * u);
          const dir = V2(Math.cos(t), Math.sin(t));
          const e = [mid.clone().addScaledVector(dir, r + w), mid.clone().addScaledVector(dir, Math.max(0.1, r - w))];
          if (prev && inside(e[0], water) && inside(prev[0], water)) quad(scenery, V3(prev[0], Y(0.44 + k * 0.012)), V3(e[0], Y(0.44 + k * 0.012)), V3(e[1], Y(0.44 + k * 0.012)), V3(prev[1], Y(0.44 + k * 0.012)), UP, { color: [0.07, 0.38, 0.55], rough: 0.15 });
          prev = e;
        }
      }
    }
    const rnd = random(buildings[0]);
    // planting between the lobby roof and the lower wing, and along the base of the tall wing
    for (const [x, y, k, spread] of [[130, -38, 10, 6], [141, -49, 9, 5], [121, -31, 6, 4], [181, -47, 6, 4], [158, -63, 8, 6], [186, -18, 5, 3], [158, -76, 8, 6], [153, -98, 8, 5], [150, -114, 6, 4]]) {
      for (let i = 0; i < k; i++) bush(scenery, V2(x + (rnd() - 0.5) * spread, y + (rnd() - 0.5) * spread), Y(0.7), 0.9 + rnd() * 1.1, rnd, 0.9);
    }
    for (const [x, y, r] of [[86, -122, 3.1], [97, -128, 3.4], [109, -127, 2.8]]) {
      const g = groundAt(x, y);
      column(scenery, V2(x, y), 0.22, g - 0.5, g + 3.1, { color: TIMBER }, 6);
      const cone = new THREE.ConeGeometry(r, 1.7, 11);
      cone.translate(x, g + 3.6, -y);
      scenery.add(cone, { color: [0.3, 0.2, 0.08], rough: 1 });
      scenery.cap(circle(V2(x, y), r, 11), g + 2.75, { color: [0.16, 0.1, 0.045], down: true });
    }
  }
}

function inside(p, ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}
function circle(c, r, n) {
  return Array.from({ length: n }, (_, i) => V2(c.x + Math.cos((i / n) * Math.PI * 2) * r, c.y + Math.sin((i / n) * Math.PI * 2) * r));
}
function scaleAbout(r, k) {
  const c = r.reduce((a, p) => a.add(p), V2(0, 0)).multiplyScalar(1 / r.length);
  return r.map((p) => p.clone().sub(c).multiplyScalar(k).add(c));
}
function orient(tri, out) {
  const [a, b, c] = tri;
  const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
  return n.dot(out) < 0 ? [a, c, b] : tri;
}
