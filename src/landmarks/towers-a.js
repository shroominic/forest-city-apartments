// Residential towers: the palette, window rhythm and green stripes of the
// plain generated tower, plus real depth: windows set back by a view-dependent reveal in the facade shader, white
// corner fins and staggered balcony slabs that cast shadows, a stepped roof with lift towers, and an open lobby.
import { strHash } from '../geo.js';
import * as THREE from 'three';

export const match = (b) => !!b.isl && b.h >= 60 && b.st !== 'carnelian';

const FLOOR = 3.15, BAY = 3.3;
const WALLS = [[0.68, 0.63, 0.52], [0.57, 0.58, 0.54], [0.72, 0.62, 0.46], [0.5, 0.55, 0.57]]; // as the plain towers, a bit brighter
const WHITE = [0.8, 0.8, 0.76];
const LEAF = [[0.045, 0.13, 0.022], [0.075, 0.185, 0.03], [0.115, 0.235, 0.045], [0.058, 0.158, 0.042]];
const LAWN = [0.13, 0.27, 0.06], PAVE = [0.52, 0.5, 0.45], ROOF = [0.47, 0.45, 0.4];
const SHAFT = [0.4, 0.27, 0.16], GLASS = [0.05, 0.12, 0.17], TIMBER = [0.42, 0.26, 0.13];
const FACE = 0, STRIPE = 1, NOTCH = 2, SPINE = 3;

// ------------------------------------------------------------------ facade shader
export const facadeGLSL = `
  float st = floor(seed), sd = fract(seed);
  float floorH = 3.15, bayW = st > 2.5 ? 2.6 : 3.3;
  vec2 g = vFUv / vec2(bayW, floorH), cell = floor(g), f = fract(g), fw = fwidth(g);
  vec2 p = f * vec2(bayW, floorH);                       // metres inside one window cell
  vec2 px = fw * vec2(bayW, floorH) * 0.75 + 0.01;       // soft edge, metres
  float aa = clamp(1.3 - max(fw.x, fw.y) * 1.7, 0.0, 1.0);
  // view ray in wall space: how far a point behind the wall slides sideways / up per metre of depth
  vec3 wN = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
  vec3 wE = normalize(vWPos - cameraPosition);
  vec3 wT = vec3(wN.z, 0.0, -wN.x); wT /= max(length(wT), 1e-4);
  vec2 slide = vec2(dot(wE, wT), wE.y) / max(-dot(wE, wN), 0.3);
  vec3 wallc = diffuseColor.rgb;
  vec3 glass = mix(vec3(0.012, 0.032, 0.062), vec3(0.055, 0.115, 0.175), fcHash(cell * 1.7 + sd * 40.0));
  vec3 leafA = vec3(0.04, 0.125, 0.02), leafB = vec3(0.15, 0.29, 0.052);
  float leafN = mix(0.5, fcNoise(vFUv * vec2(1.9, 2.3) + sd * 17.0), clamp(1.4 - max(fw.x * bayW, fw.y * floorH) * 1.1, 0.0, 1.0));
  vec3 leaf = mix(leafA, leafB, clamp(leafN * 1.35 - 0.15, 0.0, 1.0));
  float w = 0.0;
  if (st > 0.5 && st < 1.5) {
    // vertical green stripe: a bushy planter on every floor, shaded foliage behind it, a thin pale ledge
    float edge = 2.15 + 1.0 * (fcNoise(vec2(vFUv.x * 1.6, cell.y * 5.3 + sd * 9.0)) - 0.5)
               + 0.75 * (fcNoise(vec2(vFUv.x * 5.2, cell.y * 11.0 + sd * 3.0)) - 0.5);
    float bush = 1.0 - smoothstep(edge - px.y - 0.12, edge + px.y + 0.12, p.y);
    vec3 tone = mix(leaf, mix(leafA, leafB, fcHash(vec2(cell.y, sd * 9.0))), 0.35);
    vec3 c = mix(leafA * 0.72, tone * 1.1, bush);
    float ledge = 1.0 - smoothstep(0.16 - px.y, 0.16 + px.y, p.y);
    c = mix(c, wallc * 0.95, ledge * 0.75);
    diffuseColor.rgb = mix(mix(leafA, leafB, 0.42), c, aa);
  } else {
    float x0 = 0.3, x1 = bayW - 0.3, y0 = 0.92, y1 = 2.82, depth = 0.5;
    if (st > 1.5 && st < 2.5) { x0 = 0.22; x1 = bayW - 0.22; y0 = 0.34; y1 = 2.86; depth = 0.85; wallc *= 0.93; }
    if (st > 2.5) { x0 = 0.75; x1 = 1.85; y0 = 1.0; y1 = 2.45; depth = 0.35; }
    float cover = (x1 - x0) * (y1 - y0) / (bayW * floorH);
    float inO = smoothstep(x0 - px.x, x0 + px.x, p.x) * (1.0 - smoothstep(x1 - px.x, x1 + px.x, p.x))
              * smoothstep(y0 - px.y, y0 + px.y, p.y) * (1.0 - smoothstep(y1 - px.y, y1 + px.y, p.y));
    vec2 q = p + slide * depth;                          // where the ray meets the glass plane
    float inX = smoothstep(x0 - px.x, x0 + px.x, q.x) * (1.0 - smoothstep(x1 - px.x, x1 + px.x, q.x));
    float soffit = smoothstep(y1 - px.y, y1 + px.y, q.y), sill = 1.0 - smoothstep(y0 - px.y, y0 + px.y, q.y);
    // glass, shaded under the lintel; a pale mullion and, in notches, a balcony rail
    vec3 gl = glass * mix(1.0, 0.4, smoothstep(y1 - 0.75, y1 - 0.1, q.y));
    float mull = 1.0 - smoothstep(0.04, 0.04 + px.x, abs(q.x - (x0 + x1) * 0.5));
    gl = mix(gl, wallc * 0.7, mull * aa * 0.8);
    if (st > 1.5 && st < 2.5) {
      float rail = smoothstep(y0 + 0.95 - px.y, y0 + 0.95 + px.y, q.y) * (1.0 - smoothstep(y0 + 1.12 - px.y, y0 + 1.12 + px.y, q.y));
      gl = mix(gl, wallc * 0.85, rail * aa);
    }
    // the sides of the recess
    vec3 rev = wallc * 0.55;
    rev = mix(rev, wallc * 0.34, soffit);
    rev = mix(rev, wallc * 1.12, sill);
    float seen = inX * (1.0 - soffit) * (1.0 - sill);
    vec3 hole = mix(rev, gl, seen);
    // wall: a bright slab edge at every floor with its shadow below
    float slab = 1.0 - smoothstep(0.2 - px.y, 0.2 + px.y, p.y);
    float under = smoothstep(floorH - 0.42, floorH - 0.05, p.y);
    vec3 solidc = wallc * (1.0 + 0.14 * slab) * (1.0 - 0.24 * under);
    vec3 near = mix(solidc, hole, inO);
    // planted balconies (the same rule as the plain towers)
    float planter = 0.0, share = 0.0;
    if (st < 0.5) {
      float lowF = 1.0 - smoothstep(6.0, 11.0, cell.y);
      float has = step(mix(0.7, 0.38, lowF), fcHash(vec2(cell.x * 3.1 + sd * 91.0, floor(cell.y / 2.0))));
      share = 0.08 + 0.11 * lowF;
      float top = 0.95 + 0.5 * (fcNoise(vec2(vFUv.x * 2.2, cell.y * 7.0)) - 0.5);
      planter = has * (1.0 - smoothstep(top - px.y, top + px.y, p.y)) * smoothstep(0.1, 0.1 + px.y, p.y)
              * smoothstep(0.18 - px.x, 0.18 + px.x, p.x) * (1.0 - smoothstep(bayW - 0.18 - px.x, bayW - 0.18 + px.x, p.x));
      near = mix(near, leaf, planter);
    }
    vec3 avgG = mix(vec3(0.012, 0.032, 0.062), vec3(0.055, 0.115, 0.175), 0.45);
    vec3 far = mix(wallc, avgG, cover * 0.9);
    far = mix(far, vec3(0.095, 0.21, 0.036), share);
    diffuseColor.rgb = mix(far, near, aa);
    w = mix(cover * (1.0 - share), inO * seen * (1.0 - planter), aa);
  }
  fcWin = w;
  float on = step(0.83, fcHash(cell * 0.73 + sd * 57.0));
  vec3 warm = mix(vec3(1.0, 0.72, 0.38), vec3(0.85, 0.92, 1.0), step(0.8, fcHash(cell + sd * 3.0)));
  fcLit = warm * on * w * uNight * 2.0;
`;

// ------------------------------------------------------------------ small plan geometry
const V = (x, y) => new THREE.Vector2(x, y);
const areaOf = (r) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2;
const inside = (r, p) => {
  let hit = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
};
/** Drop points closer than 0.4 m and points on a straight line. */
const clean = (r) => {
  let out = r.filter((p, i) => p.distanceTo(r[(i + 1) % r.length]) > 0.4);
  out = out.filter((p, i) => {
    const a = out[(i - 1 + out.length) % out.length], c = out[(i + 1) % out.length];
    const u = p.clone().sub(a).normalize(), w = c.clone().sub(p).normalize();
    return Math.abs(u.x * w.y - u.y * w.x) > 0.03 || u.dot(w) < 0;
  });
  return out;
};
/** Keep the part of a ring where dot(p, dir) <= limit. */
const clip = (ring, dir, limit) => {
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    const a = p.dot(dir) - limit, b = q.dot(dir) - limit;
    if (a <= 0) out.push(p);
    if (a * b < 0) out.push(p.clone().lerp(q, a / (a - b)));
  }
  return out;
};
const band = (ring, axis, lo, hi) => clean(clip(clip(ring, axis, hi), axis.clone().negate(), -lo));
const hull = (pts) => {
  const p = pts.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list) => { const h = []; for (const q of list) { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
  return half(p).concat(half(p.slice().reverse()));
};
const centroidOf = (r) => {
  let x = 0, y = 0, A = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length], c = p.x * q.y - q.x * p.y;
    A += c; x += (p.x + q.x) * c; y += (p.y + q.y) * c;
  }
  return V(x / (3 * A), y / (3 * A));
};
/** Long axis of the plan (area moments). */
const axisOf = (r, c) => {
  let xx = 0, yy = 0, xy = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i].clone().sub(c), q = r[(i + 1) % r.length].clone().sub(c), k = p.x * q.y - q.x * p.y;
    xx += k * (p.x * p.x + p.x * q.x + q.x * q.x); yy += k * (p.y * p.y + p.y * q.y + q.y * q.y);
    xy += k * (p.x * q.y + 2 * p.x * p.y + 2 * q.x * q.y + q.x * p.y) / 2;
  }
  const a = 0.5 * Math.atan2(2 * xy, xx - yy);
  const u = V(Math.cos(a), Math.sin(a));
  if (u.y < 0 || (Math.abs(u.y) < 1e-6 && u.x < 0)) u.negate();
  return u;
};
/** Edges of a counter-clockwise ring, with outward normal and corner type. */
const edgesOf = (r) => {
  const n = r.length;
  const reflex = r.map((p, i) => { const a = p.clone().sub(r[(i - 1 + n) % n]), b = r[(i + 1) % n].clone().sub(p); return a.x * b.y - a.y * b.x < -0.5; });
  return r.map((a, i) => {
    const b = r[(i + 1) % n], L = a.distanceTo(b), t = b.clone().sub(a).divideScalar(L || 1);
    return { a, b, L, t, n: V(t.y, -t.x), r0: reflex[i], r1: reflex[(i + 1) % n], i };
  });
};
const along = (e, s, d = 0) => V(e.a.x + e.t.x * s + e.n.x * d, e.a.y + e.t.y * s + e.n.y * d);
/** Rectangle standing on edge e: from s0 to s1 along it, from d0 to d1 outward. Counter-clockwise. */
const onEdge = (e, s0, s1, d0, d1) => [along(e, s0, d0), along(e, s0, d1), along(e, s1, d1), along(e, s1, d0)];
const rect = (c, u, hu, hv) => {
  const v = V(-u.y, u.x);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => V(c.x + u.x * hu * i + v.x * hv * j, c.y + u.y * hu * i + v.y * hv * j));
};

// ------------------------------------------------------------------ surfaces
/** Collects the single plain quads of one tower per material and adds them as indexed geometry (4 vertices each). */
function batched(surf) {
  const bins = new Map(), n = new THREE.Vector3(), e = new THREE.Vector3();
  return {
    ...surf,
    quad(A, B, C, D, o) {
      const key = `${o.color}|${o.rough}|${o.metal}`;
      let g = bins.get(key);
      if (!g) bins.set(key, (g = { o: { color: o.color, rough: o.rough, metal: o.metal }, P: [], N: [], I: [] }));
      n.subVectors(B, A).cross(e.subVectors(C, A)).normalize();
      const base = g.P.length / 3;
      for (const p of [A, B, C, D]) { g.P.push(p.x, p.y, p.z); g.N.push(n.x, n.y, n.z); }
      g.I.push(base, base + 1, base + 2, base, base + 2, base + 3);
    },
    flush() {
      for (const { o, P, N, I } of bins.values()) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
        g.setIndex(I);
        surf.add(g, o);
      }
    },
  };
}
/** One upright plain quad from p to q, facing right of travel (outward on a counter-clockwise ring). */
const quad = (s, p, q, y0, y1, o) => {
  const A = new THREE.Vector3(p.x, y0, -p.y), B = new THREE.Vector3(q.x, y0, -q.y), C = new THREE.Vector3(q.x, y1, -q.y), D = new THREE.Vector3(p.x, y1, -p.y);
  s.quad(A, B, C, D, o);
};
/** One flat plain piece d metres outside edge e. */
const flat = (s, e, s0, s1, d, y0, y1, o) => quad(s, along(e, s0, d), along(e, s1, d), y0, y1, o);
/** Box without its back face (it sits inside a wall). q comes from onEdge. */
const proud = (s, q, y0, y1, o, top = true, bottom = false) => {
  s.wall(q, y0, y1, { ...o, open: true });
  if (top) s.cap(q, y1, o);
  if (bottom) s.cap(q, y0, { ...o, down: true });
};
const solid = (s, q, y0, y1, o) => { s.wall(q, y0, y1, o); s.cap(q, y1, o); };
const plate = (s, q, y0, y1, o) => { solid(s, q, y0, y1, o); s.cap(q, y0, { ...o, down: true }); };
/** One flat piece of wall d metres outside edge e. The third point (12 mm inward) only fixes the facing. */
const strip = (s, e, s0, s1, d, y0, y1, o) => s.wall([along(e, s0, d), along(e, s1, d), along(e, s1, d - 0.012)], y0, y1, { ...o, open: true });

/** A clipped hedge in the balcony planter: a few flat-topped lengths of slightly different height, some trailing. */
function hedge(s, e, a, z, d, y, color, n, rnd) {
  const front = d + 0.04, back = d - 0.65, w = (z - a) / n;
  const at = (x, dd, h) => { const p = along(e, x, dd); return new THREE.Vector3(p.x, h, -p.y); };
  const o = { color };
  let first = 0, last = 0;
  for (let i = 0; i < n; i++) {
    const x0 = a + w * i, x1 = x0 + w, top = y + 0.55 + rnd() * 0.5;
    if (i === 0) first = top;
    last = top;
    quad(s, along(e, x0, front), along(e, x1, front), y, top, o);
    s.quad(at(x0, front, top), at(x1, front, top), at(x1, back, top), at(x0, back, top), o);
  }
  quad(s, along(e, a, back), along(e, a, front), y, first, o);
  quad(s, along(e, z, front), along(e, z, back), y, last, o);
  if (rnd() < 0.3) {
    const x = a + rnd() * Math.max(0.1, z - a - 1);
    quad(s, along(e, x, front + 0.03), along(e, x + 0.7 + rnd() * 0.5, front + 0.03), y - 0.6 - rnd() * 0.8, y + 0.3, o);
  }
}
/** One wall: whole window bays between two plain piers, so no window is cut at a corner. */
function face(s, e, y0, y1, gy, style, wall, rnd) {
  const bay = style === SPINE ? 2.6 : BAY;
  const k = Math.floor((e.L - 0.3) / bay);
  const base = { vBase: y0 - gy };
  if (k < 1) return flat(s, e, 0, e.L, 0, y0, y1, { color: wall });
  const m = (e.L - k * bay) / 2;
  if (m > 0.04) {
    flat(s, e, 0, m, 0, y0, y1, { color: wall });
    flat(s, e, e.L - m, e.L, 0, y0, y1, { color: wall });
  }
  // u restarts on every piece, so the bays land exactly between the piers
  strip(s, e, m, e.L - m, 0, y0, y1, { ...base, facade: 'custom', seed: style + 0.02 + rnd() * 0.96, color: wall });
}
/** A vertical planted stripe standing a little off the wall, with a white edge fin on both sides. */
function stripe(s, e, s0, s1, y0, y1, gy, rnd) {
  proud(s, onEdge(e, s0, s1, -0.05, 0.22), y0, y1, { color: LEAF[0] }, true);
  strip(s, e, s0, s1, 0.24, y0, y1, { facade: 'custom', seed: STRIPE + 0.02 + rnd() * 0.96, color: WHITE, vBase: y0 - gy });
  proud(s, onEdge(e, s0 - 0.35, s0, -0.05, 0.6), y0, y1 + 0.4, { color: WHITE });
  proud(s, onEdge(e, s1, s1 + 0.35, -0.05, 0.6), y0, y1 + 0.4, { color: WHITE });
}
function parapet(s, ring, y, color, rnd, plantShare) {
  s.wall(ring, y, y + 1.2, { color });
  s.wall(ring, y, y + 1.2, { color, inward: true });
  for (const e of edgesOf(ring)) {
    if (e.L < 4 || rnd() > plantShare) continue;
    const q = onEdge(e, e.r0 ? 1.4 : 0.8, e.L - (e.r1 ? 1.4 : 0.8), -1.1, -0.05);
    if (!q.every((p) => inside(ring, p) || p.distanceTo(e.a) < 1.3 || p.distanceTo(e.b) < 1.3)) continue;
    solid(s, q, y + 0.1, y + 1.5 + rnd() * 0.6, { color: LEAF[Math.floor(rnd() * LEAF.length)] });
  }
}

// ------------------------------------------------------------------ one tower
function tower(b, s, details, gy, rnd, offset) {
  const marked = ['24/7 Coworking', 'Longevity Clinic', 'ZuForestCity'].includes(b.label);
  const seed = strHash(String(b.id));
  const wall = WALLS[Math.floor(seed * 977) % WALLS.length];

  const pts = [];
  for (let i = 0; i < b.r[0].length; i += 2) pts.push(V(b.r[0][i], b.r[0][i + 1]));
  if (areaOf(pts) < 0) pts.reverse();
  let ring = clean(pts);
  if (ring.length === 4) {
    // one block is mapped as a plain square: give it the usual saw-tooth notches (stays inside the footprint)
    const sq = ring;
    ring = [];
    for (const e of edgesOf(sq)) ring.push(e.a, along(e, e.L * 0.36), along(e, e.L * 0.36, -3.5), along(e, e.L * 0.64, -3.5), along(e, e.L * 0.64));
  }
  const c = centroidOf(ring), u = axisOf(ring, c), v = V(-u.y, u.x);
  const pu = ring.map((p) => p.dot(u)), pv = ring.map((p) => p.dot(v));
  const uLo = Math.min(...pu), uHi = Math.max(...pu), len = uHi - uLo, wid = Math.max(...pv) - Math.min(...pv);

  const H = b.h;
  const y0 = gy - 1.2, deckY = gy + 5.4;
  const wingTop = gy + H - 9 - Math.floor(rnd() * 3) * 1.6;
  const midTop = gy + H - 3.6 + rnd();
  const tipTop = gy + H + 5 + rnd() * 1.4;

  const cutA = 0.17 + rnd() * 0.16, cutB = 0.17 + rnd() * 0.16;
  const lo = uLo + len * cutA, hi = uHi - len * cutB;
  let mid = band(offset(ring, -0.35), u, lo, hi);
  if (mid.length < 3 || Math.abs(areaOf(mid)) < 150) mid = ring.map((p) => p.clone().sub(c).multiplyScalar(0.7).add(c));

  const edges = edgesOf(ring);
  const styleOf = (e) => {
    if (e.r0 && e.r1) return NOTCH;
    if ((e.r0 || e.r1) && e.L < 7.5) return NOTCH;
    if (e.L < 6) return SPINE;
    return FACE;
  };
  const clearOf = (q) => !inside(ring, q[1]) && !inside(ring, q[2]);
  const inBand = (p) => p.dot(u) > lo + 1 && p.dot(u) < hi - 1;

  // ---- green stripes: on two or three of the widest outer faces, spread around the plan
  const wide = edges.filter((e) => !(e.r0 && e.r1) && e.L >= 5.2).map((e) => ({ e, k: e.L + rnd() * 9 })).sort((p, q) => q.k - p.k);
  const stripes = [];
  for (const { e } of wide) {
    if (stripes.length >= (marked ? 4 : 3)) break;
    if (stripes.some((st) => st.e.n.dot(e.n) > 0.9)) continue;
    const w = Math.min(3.2, e.L * 0.34);
    const at = e.L >= 10 ? e.L * (rnd() < 0.5 ? 0.3 : 0.7) : (e.r1 ? 0.45 + w / 2 : e.L - 0.45 - w / 2);
    const s0 = at - w / 2, s1 = at + w / 2;
    if (!clearOf(onEdge(e, s0, s1, -0.1, 0.6))) continue;
    stripes.push({ e, s0, s1 });
  }

  // ---- walls
  for (const e of edges) face(s, e, deckY - 0.5, wingTop, gy, styleOf(e), wall, rnd);
  s.cap(ring, wingTop, { color: ROOF });
  parapet(s, ring, wingTop, WHITE, rnd, 0.45);
  for (const st of stripes) {
    const top = (inBand(along(st.e, (st.s0 + st.s1) / 2)) ? midTop : wingTop) + 0.6;
    stripe(s, st.e, st.s0, st.s1, deckY - 0.5, top, gy, rnd);
  }

  // ---- white fins on the outer corners: they draw the saw-tooth plan and throw thin shadows
  const fins = edges.filter((e) => !e.r0 && e.L >= 2.4);
  for (const e of fins) {
    const q = onEdge(e, -0.05, 0.55, -0.4, 0.55);
    const top = (inBand(e.a) ? midTop : wingTop) + 1.9;
    proud(s, q, deckY - 0.5, top, { color: WHITE });
  }

  // ---- raised middle block
  for (const e of edgesOf(mid)) {
    const style = e.L < 3.9 ? SPINE : (e.r0 || e.r1) && e.L < 7.5 ? NOTCH : FACE;
    face(s, e, wingTop, midTop, gy, style, wall, rnd);
    if (e.L > 6) proud(s, onEdge(e, 0, e.L, -0.1, 0.8), midTop - 0.5, midTop, { color: WHITE }, true, true); // eave
  }
  s.cap(mid, midTop, { color: ROOF });
  parapet(s, mid, midTop, WHITE, rnd, 0.55);

  // ---- roof: lawns, lift towers, penthouse, pergola
  const mc = centroidOf(mid), midLen = hi - lo;
  const terrace = (poly, centre, hu, hv, y, color, block) => {
    let k = 1, q = rect(centre, u, hu, hv);
    const bad = () => !q.every((p) => inside(poly, p)) || (block && q.some((p) => inside(block, p)));
    while (k > 0.3 && bad()) { k *= 0.82; q = rect(centre, u, hu * k, hv * k); }
    if (bad()) return null;
    s.cap(q, y + 0.2, { color });
    return q;
  };
  for (const [a, z] of [[uLo, lo - 0.6], [hi + 0.6, uHi]]) {
    const region = band(ring, u, a, z);
    if (region.length < 3 || Math.abs(areaOf(region)) < 40) continue;
    const m = centroidOf(region);
    for (const side of [-1, 1]) {
      const q = terrace(ring, m.clone().addScaledVector(v, side * wid * 0.17), (z - a) * 0.4, wid * 0.16, wingTop, LAWN, mid);
      if (!q) continue;
      const qc = centroidOf(q);
      solid(s, rect(qc.clone().addScaledVector(v, side * 1.2), u, 1.1, 1.1), wingTop, wingTop + 1.7, { color: LEAF[Math.floor(rnd() * 4)] });
      if (side > 0 && (marked || rnd() < 0.5)) {
        // white pergola
        for (let i = -1; i <= 1; i++) plate(s, rect(qc.clone().addScaledVector(u, i * 1.4), u, 0.3, 2.6), wingTop + 2.7, wingTop + 3.0, { color: WHITE });
        for (const j of [-1, 1]) solid(s, rect(qc.clone().addScaledVector(v, j * 2.3), u, 1.9, 0.18), wingTop, wingTop + 2.7, { color: WHITE });
      }
    }
  }
  for (const [du, dv] of [[-0.3, 1], [0.3, -1], [0.3, 1], [-0.3, -1]]) {
    terrace(mid, mc.clone().addScaledVector(u, du * midLen).addScaledVector(v, dv * wid * 0.22), midLen * 0.18, wid * 0.13, midTop, rnd() < 0.7 ? LAWN : PAVE);
  }
  const fit = (centre, hu, hv) => {
    let k = 1, q = rect(centre, u, hu, hv);
    while (k > 0.35 && !q.every((p) => inside(mid, p))) { k *= 0.85; q = rect(centre, u, hu * k, hv * k); }
    return { q, k };
  };
  const core = fit(mc, Math.max(4, midLen * 0.24), Math.max(3, wid * 0.14));
  solid(s, core.q, midTop, midTop + 2.4, { color: WHITE });
  const hu = Math.max(4, midLen * 0.25) * core.k, ks = Math.max(0.7, core.k);
  const side = rnd() < 0.5 ? 1 : -1;
  for (const [off, w, h] of [[-0.62, 3.1, tipTop], [0.6, 2.5, tipTop - 1.6 - rnd() * 1.6]]) {
    const q = rect(mc.clone().addScaledVector(u, off * hu).addScaledVector(v, side * rnd() * 1.2), u, w * ks, 2.5 * ks);
    solid(s, q, midTop, h, { color: SHAFT });
    solid(s, rect(centroidOf(q), u, w * ks * 0.6, 1.6 * ks), h, h + 0.5, { color: WHITE });
  }
  for (const dir of [-1, 1]) {
    const q = rect(mc.clone().addScaledVector(u, dir * midLen * 0.37).addScaledVector(v, (rnd() - 0.5) * wid * 0.3), u, 1.7 + rnd(), 2.2 + rnd() * 1.8);
    if (q.every((p) => inside(mid, p))) solid(s, q, midTop, midTop + 2 + rnd() * 1.4, { color: dir > 0 ? wall : PAVE });
  }

  // ---- balconies: staggered white slabs on the outer faces, most of them planted
  const stacks = [];
  for (const e of edges) {
    if (e.r0 && e.r1) continue;
    const m0 = e.r0 ? 1.3 : 0.75, m1 = e.r1 ? 1.3 : 0.2;
    let parts = [[m0, e.L - m1]];
    for (const st of stripes) if (st.e === e) parts = parts.flatMap(([a, z]) => [[a, Math.min(z, st.s0 - 0.6)], [Math.max(a, st.s1 + 0.6), z]]);
    for (const [a, z] of parts) {
      const free = z - a;
      if (free < 2.4) continue;
      if (free >= 10) {
        const w = Math.min(6.2, free / 2 - 0.4);
        stacks.push({ e, s0: a, s1: a + w, rank: e.L + rnd() * 4 }, { e, s0: z - w, s1: z, rank: e.L + rnd() * 4 });
      } else {
        const w = Math.min(free, 6.4), at = (a + z) / 2;
        stacks.push({ e, s0: at - w / 2, s1: at + w / 2, rank: free + rnd() * 5 });
      }
    }
  }
  stacks.sort((p, q) => q.rank - p.rank);
  let budget = marked ? 140 : 47; // balconies on this tower
  const used = [];
  for (const st of stacks) {
    if (budget < 8) break;
    if (!clearOf(onEdge(st.e, st.s0, st.s1, -0.4, 1.5))) continue;
    st.top = inBand(along(st.e, (st.s0 + st.s1) / 2)) ? midTop : wingTop;
    st.first = 2 + (used.length % 2);
    const count = Math.max(0, Math.floor(((st.top - gy - 1.5) / FLOOR - st.first) / 2) + 1);
    if (count > budget + 6) continue;
    budget -= count;
    used.push(st);
  }
  s.nearOnly(() => used.forEach((st, no) => {
    const { e, s0, s1, top, first } = st;
    // a thin white blade ties each column of balconies together and throws a shadow down the wall
    const fx = no % 2 ? s1 : s0 - 0.28;
    proud(details, onEdge(e, fx, fx + 0.28, -0.1, 1.5), gy + first * FLOOR - 1.6, top + 0.5, { color: WHITE }, true, true);
    const zig = Math.min(0.9, (s1 - s0) * 0.17);
    let level = 0;
    for (let f = first; gy + f * FLOOR < top - 1.5; f += 2, level++) {
      const y = gy + f * FLOOR - 0.15;
      const shift = (level + (no >> 1)) % 2 ? zig : 0;
      const a = s0 + shift, z = s1 - zig + shift, d = 1.4;
      proud(details, onEdge(e, a, z, -0.1, d), y, y + 0.32, { color: WHITE }, true, true);
      if (rnd() < (f < 11 ? 0.95 : 0.8)) hedge(details, e, a + 0.08, z - 0.08, d, y + 0.28, LEAF[Math.floor(rnd() * LEAF.length)], marked ? 3 : 2, rnd);
      else proud(details, onEdge(e, a, z, d - 0.16, d), y + 0.32, y + 1.2, { color: WHITE });
    }
  }));

  // ---- sky gardens: deep planted slabs a few floors apart
  const gardenFaces = edges.filter((e) => !e.r0 && !e.r1 && e.L >= 4.5 && !stripes.some((st) => st.e === e));
  for (let i = 0, n = marked ? 6 : 2; i < n && gardenFaces.length; i++) {
    const e = gardenFaces[Math.floor(rnd() * gardenFaces.length)];
    const f = 7 + Math.floor(rnd() * Math.max(1, (wingTop - gy) / FLOOR - 11));
    const y = gy + f * FLOOR - 0.4;
    if (!clearOf(onEdge(e, 0.2, e.L - 0.2, -0.3, 2.2))) continue;
    proud(s, onEdge(e, 0.2, e.L - 0.2, -0.3, 2.1), y, y + 0.5, { color: WHITE }, true, true);
    proud(s, onEdge(e, 0.5, e.L * 0.55, -0.3, 1.9), y + 0.5, y + 2.4, { color: LEAF[1 + (i % 3)] });
    proud(s, onEdge(e, e.L * 0.62, e.L - 0.5, -0.3, 1.5), y + 0.5, y + 1.5, { color: LEAF[i % 4] });
  }

  // ---- ground floor: open glass lobby, columns and a planted deck
  let h = clean(hull(ring));
  h = h.filter((p, i) => p.distanceTo(h[(i + 1) % h.length]) > 1.2);
  const glassRing = offset(h, -0.8), deck = offset(h, 1.9);
  for (const e of edgesOf(glassRing)) {
    const n = Math.max(1, Math.round(e.L / 5.5));
    for (let i = 0; i < n; i++) {
      const x0 = (i * e.L) / n, x1 = ((i + 1) * e.L) / n, timber = i % 3 === 1;
      flat(s, e, x0, x1, 0, y0, deckY - 1.0, timber ? { color: TIMBER, rough: 0.7 } : { color: GLASS, rough: 0.12, metal: 0.25 });
    }
  }
  s.wall(deck, deckY - 1.0, deckY, { color: WHITE });
  s.cap(deck, deckY, { color: LAWN });
  s.cap(deck, deckY - 1.0, { color: [0.5, 0.36, 0.2], down: true }); // timber soffit
  for (const e of edgesOf(deck)) {
    const n = Math.max(1, Math.round(e.L / 9));
    for (let i = 0; i < n; i++) s.wall(rect(along(e, (i + 0.15) * (e.L / n), -0.6), e.t, 0.45, 0.45), y0, deckY - 1.0, { color: WHITE });
    if (e.L < 3) continue;
    solid(s, onEdge(e, 0.4, e.L - 0.4, -1.5, -0.2), deckY, deckY + 0.7 + rnd() * 0.9, { color: LEAF[Math.floor(rnd() * LEAF.length)] });
  }
  if (marked) {
    // entrance canopy on the longest road-side face of the deck
    const front = edgesOf(deck).sort((p, q) => q.L * (q.n.y + 1.3) - p.L * (p.n.y + 1.3))[0];
    const m = front.L / 2, w = Math.min(5, front.L / 2);
    const q = onEdge(front, m - w, m + w, -0.5, 2.8);
    plate(s, q, gy + 3.2, gy + 3.55, { color: WHITE });
    for (const x of [-w + 0.5, w - 0.5]) s.wall(rect(along(front, m + x, 2.4), front.t, 0.22, 0.22), y0, gy + 3.2, { color: WHITE });
  }
}

export function build({ buildings, part, groundAt, random, geom2d }) {
  for (const b of buildings) {
    const surface = part(b);
    const s = batched(surface), details = batched(surface);
    tower(b, s, details, groundAt(b.r[0][0], b.r[0][1]), random(b), geom2d.offset);
    s.flush();
    surface.nearOnly(() => details.flush());
  }
}
