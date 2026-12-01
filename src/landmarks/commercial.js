// Coastal Commercial Street (the wavy duty-free street between the Sales Gallery and the Marina Hotel) and the small
// island buildings: Service Center, the Beach / Garden / North pavilions and the Customs post.
// Roof layout of the street traced from a drone top view, facades from the open photos. Pavilions and
// Customs have no usable reference: their form is a design guess on the real footprint.
// Note: `match` does not select the Customs record (it has no `isl` flag), so customs() below only runs if it is widened.
import * as THREE from 'three';

export const match = (b) => !!b.isl && ['Coastal Commercial Street', 'Service Center', 'Beach Pavilion', 'Garden Pavilion', 'North Pavilion', 'Customs'].includes(b.label);

// ---- linear RGB
const WHITE = [0.8, 0.8, 0.765];
const CREAM = [0.7, 0.62, 0.47];
const SOFFIT = [0.34, 0.16, 0.065];
const TIMBER = [0.27, 0.12, 0.045];
const STEEL = [0.2, 0.095, 0.04];
const TERRA = [0.3, 0.13, 0.065];
const PAVE = [0.25, 0.12, 0.062];
const ROOF = [0.24, 0.092, 0.048];
const STONE = [0.5, 0.47, 0.4];
const DARK = [0.032, 0.038, 0.045];
const CANOPY = [0.5, 0.66, 0.7];
const SOLAR = [0.014, 0.03, 0.095];
const SKY = [0.07, 0.19, 0.34];
const ORANGE = [0.55, 0.15, 0.03];
const GRASS = [0.085, 0.165, 0.032];
const GREENS = [[0.055, 0.13, 0.022], [0.082, 0.18, 0.03], [0.12, 0.22, 0.042], [0.04, 0.1, 0.02]];
const BLOOM = [[0.55, 0.05, 0.2], [0.65, 0.12, 0.05]];
const GLASS = [[0.02, 0.048, 0.064], [0.038, 0.08, 0.095], [0.065, 0.115, 0.12]];
const TEAL_GLASS = [0.1, 0.21, 0.2];
const WARM = [0.2, 0.12, 0.055];
const FASCIA = [DARK, TIMBER, DARK, [0.05, 0.14, 0.14], CREAM, DARK, [0.1, 0.15, 0.09]];
const AWNING = [[0.52, 0.13, 0.055], [0.78, 0.7, 0.5], [0.1, 0.25, 0.19], [0.05, 0.17, 0.3]];
const glassy = { rough: 0.18, metal: 0.2 };
const leafy = { rough: 0.95 };

// ---- plan helpers
const V2 = (x, y) => new THREE.Vector2(x, y);
const V3 = (e, n, y) => new THREE.Vector3(e, y, -n);
const pts = (a) => a.map(([x, y]) => V2(x, y));
const area2 = (r) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p.x * q.y - q.x * p.y; }, 0);
const ccw = (r) => (area2(r) < 0 ? r.slice().reverse() : r);
const outward = (a, b) => { const t = b.clone().sub(a).normalize(); return V2(t.y, -t.x); }; // for CCW rings
const segDist = (p, a, b) => {
  const d = b.clone().sub(a), k = Math.max(0, Math.min(1, p.clone().sub(a).dot(d) / (d.lengthSq() || 1)));
  return p.distanceTo(a.clone().addScaledVector(d, k));
};
const inRing = (p, r) => r.reduce((inside, a, i) => {
  const b = r[(i + 1) % r.length];
  return (a.y > p.y) !== (b.y > p.y) && p.x < a.x + ((p.y - a.y) / (b.y - a.y)) * (b.x - a.x) ? !inside : inside;
}, false);

/** Points every `step` metres along a polyline. */
function along(path, step, closed = false) {
  const line = closed ? path.concat([path[0]]) : path;
  const lens = line.slice(1).map((p, i) => p.distanceTo(line[i]));
  const total = lens.reduce((s, v) => s + v, 0), k = Math.max(1, Math.round(total / step)), out = [];
  let i = 0, done = 0;
  for (let j = 0; j <= (closed ? k - 1 : k); j++) {
    const s = (total * j) / k;
    while (i < lens.length - 1 && done + lens[i] < s) done += lens[i++];
    out.push(line[i].clone().lerp(line[i + 1], lens[i] ? (s - done) / lens[i] : 0));
  }
  return out;
}
/** Soften a polyline (keeps the ends of open ones). */
function soften(path, rounds, closed = true) {
  let r = path;
  for (let k = 0; k < rounds; k++) {
    const n = r.length;
    r = r.map((p, i) => (!closed && (i === 0 || i === n - 1) ? p.clone()
      : p.clone().multiplyScalar(0.5).addScaledVector(r[(i - 1 + n) % n], 0.25).addScaledVector(r[(i + 1) % n], 0.25)));
  }
  return r;
}
/** Move a CCW ring inward by d (negative: outward), dropping the loops that tight bends would make. */
function inset(ring, d) {
  const n = ring.length;
  const moved = ring.map((p, i) => {
    const o = outward(ring[(i - 1 + n) % n], ring[(i + 1) % n]);
    return p.clone().addScaledVector(o, -d);
  });
  return moved.filter((p) => ring.every((a, i) => segDist(p, a, ring[(i + 1) % n]) > Math.abs(d) * 0.86));
}
const oval = (cx, cy, a, b, deg, n) => {
  const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180);
  return Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 2, u = a * Math.cos(t), v = b * Math.sin(t);
    return V2(cx + u * c - v * s, cy + u * s + v * c);
  });
};
const rect = (c, ax, len, wid) => {
  const a = ax.clone().multiplyScalar(len / 2), b = V2(-ax.y, ax.x).multiplyScalar(wid / 2);
  return [c.clone().sub(a).sub(b), c.clone().add(a).sub(b), c.clone().add(a).add(b), c.clone().sub(a).add(b)];
};
const dir = (deg) => V2(Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180));

// drone top view (pixels of the traced crop) -> local metres
const photo = (x, y) => V2(0.17984 * x - 0.14828 * y + 41.87, -0.14828 * x - 0.17984 * y + 54.51);
const HEADING = 50.5; // direction of "up" in that view, degrees from east

const geomShrink = (ring, c, k) => ring.map((p) => p.clone().sub(c).multiplyScalar(k).add(c));

// ---- solids
/** Flat quad with the winding chosen so that it faces `hint`. */
function quad(S, a, b, c, d, hint, o) {
  const n = new THREE.Vector3().subVectors(c, a).cross(new THREE.Vector3().subVectors(d, b));
  if (n.dot(hint) < 0) { S.tri(a, d, c, o); S.tri(a, c, b, o); } else { S.tri(a, b, c, o); S.tri(a, c, d, o); }
}
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
const hint = (o2) => new THREE.Vector3(o2.x, 0, -o2.y);
const wallSeg = (S, p, q, y0, y1, out, o) => quad(S, V3(p.x, p.y, y0), V3(q.x, q.y, y0), V3(q.x, q.y, y1), V3(p.x, p.y, y1), hint(out), o);
/** Flat strip between two polylines with the same number of points. */
function strip(S, a, ya, b, yb, o, up = true) {
  for (let i = 0; i < a.length - 1; i++) {
    quad(S, V3(a[i].x, a[i].y, ya), V3(a[i + 1].x, a[i + 1].y, ya), V3(b[i + 1].x, b[i + 1].y, yb), V3(b[i].x, b[i].y, yb), up ? UP : DOWN, o);
  }
}
const box = (S, c, ax, len, wid, y0, y1, o) => S.slab(rect(c, ax, len, wid), y0, y1, o);
function rod(S, a, b, r, o, sides = 5) { // a, b: [e, n, y]
  const p = V3(...a), q = V3(...b), d = q.clone().sub(p);
  const g = new THREE.CylinderGeometry(r, r, d.length(), sides, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize()));
  g.translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
  S.add(g, o);
}
const column = (S, p, r, y0, y1, o = { color: WHITE, rough: 0.6 }, sides = 6) => rod(S, [p.x, p.y, y0], [p.x, p.y, y1], r, o, sides);

// ---- planting and furniture
const LEAF = new THREE.IcosahedronGeometry(1, 0), SPRIG = new THREE.OctahedronGeometry(1.12, 0);
function bush(S, p, y, r, rnd, tall = 0.8, color = null) {
  const g = (r < 0.78 ? SPRIG : LEAF).clone().scale(r, r * tall, r).rotateY(rnd() * 6.3).translate(p.x, y, -p.y);
  S.add(g, { color: color || GREENS[Math.floor(rnd() * GREENS.length)], ...leafy });
}
/** Bushes along a path, sometimes with flowers on top. */
function hedge(S, path, y, step, r, rnd, closed = false, bloom = 0.08) {
  for (const p of along(path, step, closed)) {
    const q = V2(p.x + (rnd() - 0.5) * 0.5, p.y + (rnd() - 0.5) * 0.5), s = r * (0.7 + rnd() * 0.6);
    bush(S, q, y + s * 0.35, s, rnd, 0.75);
    if (rnd() < bloom) bush(S, q, y + s, s * 0.45, rnd, 0.6, BLOOM[Math.floor(rnd() * BLOOM.length)]);
  }
}
/** A ragged leafy lip with separate hanging strands, just in front of an edge. `path` is CCW (outside on the right). */
function vines(S, path, top, drop, rnd, { closed = true, step = 1.25, keep = 0.8, out = 0.12 } = {}) {
  const p = along(path, step, closed), n = p.length, last = closed ? n : n - 1;
  let wave = 0.65, edge = 0.2;
  for (let i = 0; i < last; i++) {
    const a = p[i], b = p[(i + 1) % n], o = outward(a, b), h = hint(o);
    wave = Math.max(0.2, Math.min(1.15, wave + (rnd() - 0.5) * 0.6));
    const next = 0.08 + drop * 0.26 * wave * rnd();
    if (rnd() > keep) { edge = 0.1; continue; }
    const at = (f, y, off = out) => V3(a.x + (b.x - a.x) * f + o.x * off, a.y + (b.y - a.y) * f + o.y * off, y);
    const green = () => ({ color: GREENS[Math.floor(rnd() * GREENS.length)], ...leafy });
    quad(S, at(-0.05, top + 0.16), at(1.05, top + 0.16), at(1.0, top - next), at(0.0, top - edge), h, green());
    for (const f of [0.12 + 0.2 * rnd(), 0.62 + 0.22 * rnd()]) {
      const len = drop * wave * (0.45 + 1.1 * rnd() * (0.4 + rnd() * 0.8)), w = 0.2 / step;
      const t0 = at(f - w, top - 0.04, out + 0.04), t1 = at(f + (rnd() - 0.5) * 0.18, top - len, out + 0.02), t2 = at(f + w, top - 0.04, out + 0.04);
      const col = green();
      if (new THREE.Vector3().subVectors(t1, t0).cross(new THREE.Vector3().subVectors(t2, t0)).dot(h) > 0) S.tri(t0, t1, t2, col); else S.tri(t0, t2, t1, col);
    }
    edge = next;
  }
}
const FROND = [0, 1.05, 2.2, 3.2, 4.25, 5.3];
function palm(S, p, y, h, rnd) {
  const lean = V2((rnd() - 0.5) * 0.8, (rnd() - 0.5) * 0.8), c = V2(p.x + lean.x, p.y + lean.y);
  rod(S, [p.x, p.y, y - 0.4], [c.x, c.y, y + h], 0.18, { color: [0.17, 0.12, 0.07], rough: 0.9 }, 4);
  const turn = rnd() * 6.3, col = { color: GREENS[1 + Math.floor(rnd() * 2)], ...leafy };
  for (const f of FROND) {
    const d = V2(Math.cos(f + turn), Math.sin(f + turn)), s = V2(-d.y, d.x), L = 2.2 + rnd() * 0.9;
    const a = V3(c.x, c.y, y + h), m0 = V3(c.x + d.x * L * 0.55 + s.x * 0.55, c.y + d.y * L * 0.55 + s.y * 0.55, y + h + 0.55);
    const m1 = V3(c.x + d.x * L * 0.55 - s.x * 0.55, c.y + d.y * L * 0.55 - s.y * 0.55, y + h + 0.55), tip = V3(c.x + d.x * L, c.y + d.y * L, y + h - 0.55);
    S.tri(a, m1, tip, col); S.tri(a, tip, m0, col); S.tri(a, tip, m1, col); S.tri(a, m0, tip, col);
  }
}
/** White tub with a small flowering shrub. */
function tub(S, p, y, rnd) {
  S.add(new THREE.CylinderGeometry(0.55, 0.4, 1.0, 7).translate(p.x, y + 0.5, -p.y), { color: WHITE, rough: 0.6 });
  bush(S, p, y + 1.35, 0.65, rnd);
  bush(S, V2(p.x + 0.25, p.y), y + 1.75, 0.3, rnd, 0.7, BLOOM[0]);
}
function parasol(S, p, y, color, r = 1.55) {
  column(S, p, 0.07, y, y + 2.45, { color: STONE, rough: 0.6 }, 3);
  S.add(new THREE.ConeGeometry(r, 0.6, 8, 1, true).translate(p.x, y + 2.5, -p.y), { color, rough: 0.85 });
  S.cap(oval(p.x, p.y, r, r, 0, 8), y + 2.22, { color, rough: 0.85, down: true });
}
function cafe(S, p, y, rnd, shade = true) {
  const turn = rnd() * 180;
  S.slab(oval(p.x, p.y, 0.6, 0.6, turn, 6), y + 0.68, y + 0.8, { color: WHITE, rough: 0.5 });
  column(S, p, 0.07, y, y + 0.7, { color: DARK, rough: 0.6 }, 3);
  for (let i = 0; i < 3; i++) {
    const d = dir(turn + i * 120), c = V2(p.x + d.x * 1.05, p.y + d.y * 1.05);
    box(S, c, d, 0.5, 0.5, y, y + 0.48, { color: TIMBER, rough: 0.7 });
  }
  if (shade) parasol(S, p, y, AWNING[Math.floor(rnd() * 2)]);
}
/** Sloped fabric awning from the wall (p-q) out by `reach`, with a front valance. */
function awning(S, p, q, out, y, reach, color) {
  const P = V2(p.x + out.x * reach, p.y + out.y * reach), Q = V2(q.x + out.x * reach, q.y + out.y * reach), o = { color, rough: 0.85 };
  const A = V3(p.x, p.y, y), B = V3(q.x, q.y, y), C = V3(Q.x, Q.y, y - 0.65), D = V3(P.x, P.y, y - 0.65);
  quad(S, A, B, C, D, UP, o);
  quad(S, A, B, C, D, DOWN, o);
  wallSeg(S, P, Q, y - 0.95, y - 0.65, out, o);
}
/**
 * A shop front along a polyline whose outside is `out(a, b)`: glazed bays, white piers, a blank coloured fascia and,
 * on some bays, an awning.
 */
function shops(S, path, y0, y1, rnd, { bay = 5.5, closed = false, fascia = 0.85, awnings = 0, pier = 0.5, reach = 1.7 } = {}) {
  const p = along(path, bay, closed), n = p.length, last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const a = p[i], b = p[(i + 1) % n], o = outward(a, b), t = b.clone().sub(a).normalize(), L = a.distanceTo(b);
    const yg = y1 - fascia;
    const kind = rnd();
    wallSeg(S, a, b, y0, yg, o, kind < 0.24 ? { color: WARM, rough: 0.5 } : { color: kind < 0.4 ? TEAL_GLASS : GLASS[Math.floor(rnd() * 3)], ...glassy });
    if (fascia) wallSeg(S, a, b, yg, y1, o, { color: FASCIA[Math.floor(rnd() * FASCIA.length)], rough: 0.6 });
    // door: a slightly proud frame with dark leaves
    if (L > 3.2) {
      const m = a.clone().lerp(b, 0.3 + 0.4 * rnd()).addScaledVector(o, 0.07);
      const l = m.clone().addScaledVector(t, -0.9), r = m.clone().addScaledVector(t, 0.9);
      wallSeg(S, l, r, y0, Math.min(yg, y0 + 2.7), o, { color: STONE, rough: 0.6 });
      const l2 = l.clone().addScaledVector(t, 0.18).addScaledVector(o, 0.03), r2 = r.clone().addScaledVector(t, -0.18).addScaledVector(o, 0.03);
      wallSeg(S, l2, r2, y0, Math.min(yg, y0 + 2.5), o, { color: DARK, ...glassy });
    }
    if (pier) box(S, a.clone().addScaledVector(o, 0.12), t, pier, 0.45, y0, y1, { color: WHITE, rough: 0.6 });
    if (rnd() < awnings && L > 3) {
      awning(S, a.clone().addScaledVector(t, 0.45).addScaledVector(o, 0.08), b.clone().addScaledVector(t, -0.45).addScaledVector(o, 0.08), o, yg + 0.1, reach, AWNING[Math.floor(rnd() * AWNING.length)]);
    }
  }
}

// =================================================================== the commercial street
function street(b, { part, scenery, groundAt, random }) {
  const S = part(b), rnd = random(b);
  const G = Math.max(...[[-90, -200], [-68, -224], [-20, -190], [20, -165], [45, -130], [60, -100]].map(([e, n]) => groundAt(e, n)));
  const Y = (h) => G + h;
  const foot = (i) => V2(b.r[0][2 * i], b.r[0][2 * i + 1]);
  const footRange = (i, j) => Array.from({ length: j - i + 1 }, (_, k) => foot(i + k));

  // ---------------- main body: ground floor under a deep planted slab, roof terrace towards the beach
  const mainRaw = ccw([V2(-44, -214), ...footRange(19, 80), ...pts([[-73, -198], [-60, -206]])]);
  const main = soften(along(mainRaw, 2.6, true), 2);
  const mainIn = inset(main, 2.6);
  S.wall(mainIn, Y(-1.5), Y(0.15), { color: STONE });
  shops(S, mainIn, Y(0.15), Y(4.1), rnd, { closed: true, awnings: 0.3, reach: 2.0, pier: 0.4 });
  for (const p of along(inset(main, 0.6), 7, true)) column(S, p, 0.28, Y(-1), Y(4.05));
  // slab: timber soffit, cream planter band, white lip, terracotta deck on top
  S.cap(main, Y(3.95), { color: SOFFIT, down: true });
  S.wall(main, Y(3.95), Y(4.35), { color: WHITE, rough: 0.6 });
  S.wall(main, Y(4.35), Y(5.35), { color: CREAM, rough: 0.8 });
  S.wall(main, Y(4.95), Y(5.35), { color: CREAM, rough: 0.8, inward: true });
  S.cap(main, Y(4.98), { color: TERRA, rough: 0.9 });
  S.cap(main, Y(5.08), { color: GREENS[0], rough: 0.95, holes: [inset(main, 1.3)] });
  const rim = along(main, 2.2, true), rimIn = inset(main, 0.7);
  for (const p of along(rimIn, 1.9, true)) { const s = 0.55 + rnd() * 0.35; bush(S, p, Y(5.15 + s * 0.3), s, rnd, 0.75); if (rnd() < 0.07) bush(S, p, Y(5.35 + s), 0.35, rnd, 0.6, BLOOM[0]); }
  vines(S, rim, Y(5.3), 1.9, rnd, { step: 1.2, keep: 0.72 });

  // ---------------- upper floor under the big canopy roof
  const west = pts([[45.9, -87.2], [37.5, -100], [36, -106], [28, -118], [23, -128], [20.5, -136.3], [12.4, -138.7], [1, -143], [-3, -145], [-8, -153], [-10, -164.1], [-21.7, -171], [-33.1, -173.7], [-49.4, -184.4], [-62, -187.5], [-72, -188], [-79, -192]]);
  const east = pts([[-62, -208], [-43.6, -210.4], [-35.2, -208.2], [-18.6, -195], [-6, -189], [9.4, -184.6], [18, -179.6], [29, -170], [32.6, -167.4], [36.5, -158], [39, -154.4], [42, -140], [45.2, -126.5], [53.5, -118.2], [62.1, -104.2]]);
  const roofRing = ccw(west.concat([V2(-74, -205)], east, [V2(60, -94), V2(53, -88)]));
  const roof = soften(along(roofRing, 2.8, true), 2);
  const upper = inset(roof, 2.2);
  shops(S, upper, Y(5.0), Y(8.7), rnd, { closed: true, bay: 5.0, fascia: 0.7, awnings: 0.14, reach: 1.5, pier: 0.4 });
  S.wall(upper, Y(8.7), Y(9.25), { color: DARK });
  // canopy: brown steel edge, white lip, pale translucent top
  S.cap(inset(roof, -0.12), Y(9.0), { color: SOFFIT, down: true });
  S.wall(inset(roof, -0.12), Y(9.0), Y(9.42), { color: SOFFIT, rough: 0.6 });
  S.wall(inset(roof, -0.3), Y(9.4), Y(9.85), { color: WHITE, rough: 0.55 });
  S.cap(inset(roof, -0.3), Y(9.4), { color: WHITE, down: true, holes: [inset(roof, 0.5)] });
  S.cap(inset(roof, -0.3), Y(9.85), { color: WHITE, rough: 0.55, holes: [inset(roof, 1.1)] });
  S.cap(inset(roof, 1.0), Y(9.74), { color: CANOPY, rough: 0.35, metal: 0.1 });
  // ribs across the translucent roof and the steel beams under it
  const wLine = along(west, 5.6), eLine = along(east.slice().reverse(), 3), onEast = (p) => eLine.reduce((best, q) => (q.distanceTo(p) < best.distanceTo(p) ? q : best), eLine[0]);
  for (const w of wLine.slice(1, -1)) {
    const e = onEast(w), c = w.clone().add(e).multiplyScalar(0.5), t = e.clone().sub(w), L = t.length();
    if (L < 4) continue;
    t.normalize();
    box(S, c, t, L - 2.6, 0.3, Y(9.68), Y(9.82), { color: [0.7, 0.75, 0.75], rough: 0.5 });
    box(S, c, t, L + 0.5, 0.4, Y(8.75), Y(9.15), { color: STEEL, rough: 0.6 });
  }
  // branching white columns along both canopy edges
  along(inset(roof, 0.7), 10.5, true).forEach((p, i, line) => {
    const t = line[(i + 1) % line.length].clone().sub(line[(i - 1 + line.length) % line.length]).normalize();
    column(S, p, 0.24, Y(4.9), Y(9.15));
    for (const k of [-1.7, 1.7]) rod(S, [p.x, p.y, Y(7.3)], [p.x + t.x * k, p.y + t.y * k, Y(9.1)], 0.13, { color: WHITE, rough: 0.55 }, 4);
  });
  // solar panel fields and the oval skylights, as in the drone view
  const panels = [[425, 485, 450, 548], [423, 556, 450, 590], [478, 488, 501, 530], [466, 550, 486, 596],
    [430, 692, 460, 732], [400, 736, 450, 768], [404, 772, 446, 798], [420, 802, 446, 856],
    [500, 718, 566, 748], [513, 753, 570, 783], [508, 790, 562, 820], [494, 826, 552, 862],
    [384, 930, 409, 975], [372, 979, 399, 1006], [364, 1010, 388, 1040], [350, 1044, 380, 1070], [428, 1015, 478, 1040], [420, 1045, 466, 1068], [416, 1072, 456, 1090],
    [346, 1080, 370, 1126], [318, 1098, 343, 1144], [296, 1146, 326, 1178], [372, 1076, 391, 1116]];
  const inRoof = inset(roof, 0.9);
  for (const [x0, y0, x1, y1] of panels) {
    const rows = Math.max(1, Math.round((y1 - y0) / 17)), h = (y1 - y0) / rows;
    for (let j = 0; j < rows; j++) {
      const q = [photo(x0, y0 + j * h + 2), photo(x0, y0 + (j + 1) * h - 2), photo(x1, y0 + (j + 1) * h - 2), photo(x1, y0 + j * h + 2)];
      if (q.every((p) => inRing(p, inRoof))) S.slab(ccw(q), Y(9.74), Y(10.0), { color: SOLAR, rough: 0.4, metal: 0.15 });
    }
  }
  for (const [x, y, rx, ry] of [[480, 778, 27, 47], [462, 512, 12, 23], [404, 1025, 17, 38]]) {
    const c = photo(x, y), ring = oval(c.x, c.y, ry * 0.233, rx * 0.233, HEADING, 22);
    S.slab(ring, Y(9.7), Y(10.15), { color: WHITE, rough: 0.5 });
    const g = geomShrink(ring, c, 0.86);
    S.loft(g, Y(10.15), geomShrink(ring, c, 0.55), Y(10.6), { color: SKY, rough: 0.15, metal: 0.25 });
    S.cap(geomShrink(ring, c, 0.55), Y(10.6), { color: SKY, rough: 0.15, metal: 0.25 });
  }
  // the three dark slatted canopies that cross the roof
  for (const q of [[[356, 462], [462, 421], [474, 451], [368, 492]], [[413, 641], [494, 641], [494, 685], [413, 685]], [[387, 861], [464, 884], [455, 917], [378, 894]]]) {
    const [a, c, d, e] = q.map(([x, y]) => photo(x, y));
    for (let k = 0; k < 6; k++) {
      const f0 = k / 6 + 0.012, f1 = (k + 1) / 6 - 0.012;
      const ring = ccw([a.clone().lerp(c, f0), a.clone().lerp(c, f1), e.clone().lerp(d, f1), e.clone().lerp(d, f0)]);
      S.slab(ring, Y(10.55), Y(10.85), { color: [0.035, 0.065, 0.12], rough: 0.5, metal: 0.2, bottom: true });
    }
    for (const [u, v] of [[a, e], [c, d]]) {
      box(S, u.clone().lerp(v, 0.5), v.clone().sub(u).normalize(), u.distanceTo(v) + 0.4, 0.4, Y(10.35), Y(10.7), { color: STEEL });
      for (const f of [0.15, 0.85]) { // posts stand on whatever is below: canopy, roof terrace or the ground
        const m = u.clone().lerp(v, f);
        column(S, m, 0.18, inRing(m, roof) ? Y(9.1) : inRing(m, main) ? Y(4.9) : Y(-1), Y(10.4), { color: WHITE }, 5);
      }
    }
  }
  // the planted round volumes that break through the roof
  for (const [x, y, rx, ry, top] of [[492, 928, 52, 74, 10.9], [525, 648, 54, 62, 10.7], [495, 441, 24, 28, 10.3]]) {
    const c = photo(x, y), a = ry * 0.233, bb = rx * 0.233, ring = oval(c.x, c.y, a, bb, HEADING, 40);
    const glassRing = geomShrink(ring, c, 0.87);
    shops(S, glassRing, Y(5.0), Y(8.4), rnd, { closed: true, bay: 4.5, fascia: 0, pier: 0.35 });
    S.cap(ring, Y(8.3), { color: SOFFIT, down: true });
    S.wall(ring, Y(8.3), Y(8.65), { color: WHITE, rough: 0.6 });
    S.wall(ring, Y(8.65), Y(top), { color: CREAM, rough: 0.8 });
    const lawn = geomShrink(ring, c, 0.9);
    S.cap(ring, Y(top), { color: WHITE, holes: [lawn] });
    S.loft(lawn, Y(top - 0.25), geomShrink(ring, c, 0.5), Y(top + 0.35), { color: GRASS, rough: 0.95 });
    S.wall(lawn, Y(top - 0.25), Y(top), { color: CREAM, inward: true });
    S.cap(geomShrink(ring, c, 0.5), Y(top + 0.35), { color: GRASS, rough: 0.95 });
    vines(S, ring, Y(top - 0.05), 2.2, rnd, { step: 1.2, keep: 0.85 });
    for (const p of along(geomShrink(ring, c, 0.84), 2.6, true)) bush(S, p, Y(top), 0.6 + rnd() * 0.45, rnd, 0.7);
    for (let i = 0; i < 4; i++) bush(S, V2(c.x + (rnd() - 0.5) * bb, c.y + (rnd() - 0.5) * bb), Y(top + 0.4), 0.7 + rnd() * 0.7, rnd, 0.55);
  }

  // ---------------- roof terrace on the beach side: planters, café tables, white sail
  const terrace = along(footRange(19, 46), 3.4);
  const free = (p, clear) => inRing(p, main) && !inRing(p, inset(roof, -clear))
    && ![[492, 928, 15], [525, 648, 15], [495, 441, 8]].some(([x, y, r]) => photo(x, y).distanceTo(p) < r);
  let k = 0;
  for (let i = 2; i < terrace.length - 1; i += 2) {
    const o = outward(terrace[i - 1], terrace[i + 1]);
    const p = terrace[i].clone().addScaledVector(o, -3.2);
    if (!free(p, 0.6)) continue;
    if (k++ % 4 === 3) tub(S, p, Y(4.98), rnd);
    else cafe(S, p, Y(4.98), rnd, rnd() < 0.7);
    const q = terrace[i].clone().addScaledVector(o, -6.4);
    if (free(q, 0.8) && rnd() < 0.6) cafe(S, q, Y(4.98), rnd, true);
  }
  {
    const c = V2(31.5, -174.5), ring = pts([[26.5, -181], [33.5, -180], [36.5, -172.5], [33, -167.5], [28.5, -173]]);
    const apex = V3(c.x, c.y, Y(9.4)), edge = ccw(ring);
    for (let i = 0; i < edge.length; i++) {
      const p = edge[i], q = edge[(i + 1) % edge.length], m = p.clone().lerp(q, 0.5).lerp(c, 0.22);
      for (const [u, v] of [[p, m], [m, q]]) {
        const A = V3(u.x, u.y, Y(u === m ? 7.2 : 7.8)), B = V3(v.x, v.y, Y(v === m ? 7.2 : 7.8));
        S.tri(A, B, apex, { color: WHITE, rough: 0.7 });
        S.tri(B, A, apex, { color: [0.6, 0.58, 0.52], rough: 0.8 });
      }
      column(S, p, 0.12, Y(4.9), Y(7.8), { color: WHITE }, 4);
    }
  }

  // ---------------- the round building at the Sales Gallery end, wrapped in vines
  const C = V2(-68, -224), drum = (k) => oval(C.x, C.y, 24 * k, 21.6 * k, 38, 52);
  const glassBand = (k, y0, y1, fascia = 0) => shops(S, drum(k), y0, y1, rnd, { closed: true, bay: 4.6, fascia, pier: 0.38 });
  S.wall(drum(0.88), Y(-1.5), Y(0.15), { color: STONE });
  glassBand(0.88, Y(0.15), Y(3.2));
  S.wall(drum(0.885), Y(3.2), Y(3.9), { color: ORANGE, rough: 0.6 });
  const tier = (k, y0, y1, inner, drop, keep = 0.82) => {
    const ring = drum(k);
    S.cap(ring, Y(y0), { color: SOFFIT, down: true });
    S.wall(ring, Y(y0), Y(y0 + 0.3), { color: WHITE, rough: 0.6 });
    S.wall(ring, Y(y0 + 0.3), Y(y1), { color: CREAM, rough: 0.8 });
    S.cap(ring, Y(y1 - 0.15), { color: [0.14, 0.12, 0.08], holes: [drum(inner)] });
    for (const p of along(drum(k - 0.035), 2.0, true)) bush(S, p, Y(y1 - 0.02), 0.55 + rnd() * 0.4, rnd, 0.7);
    vines(S, ring, Y(y1), drop, rnd, { step: 1.2, keep });
  };
  tier(1.0, 3.9, 5.2, 0.84, 1.7);
  glassBand(0.84, Y(5.05), Y(6.55));
  tier(0.955, 6.55, 7.75, 0.81, 1.5);
  glassBand(0.81, Y(7.6), Y(9.0));
  // top drum with the roof lawn
  const top = drum(0.945);
  S.cap(top, Y(9.0), { color: SOFFIT, down: true });
  S.wall(top, Y(9.0), Y(9.25), { color: WHITE });
  S.wall(top, Y(9.25), Y(11.35), { color: CREAM, rough: 0.8 });
  S.cap(top, Y(11.35), { color: WHITE, holes: [drum(0.87)] });
  S.wall(drum(0.87), Y(11.05), Y(11.35), { color: CREAM, inward: true });
  S.loft(drum(0.87), Y(11.05), drum(0.55), Y(11.65), { color: GRASS, rough: 0.95 });
  S.cap(drum(0.55), Y(11.65), { color: GRASS, rough: 0.95 });
  vines(S, top, Y(11.35), 3.1, rnd, { step: 1.05, keep: 0.93 });
  for (const p of along(drum(0.91), 1.9, true)) bush(S, p, Y(11.4), 0.55 + rnd() * 0.4, rnd, 0.65);
  // white outside stair that sweeps up from the plaza (west side)
  {
    const N = 18, at = (i, k) => { const t = ((172 + (i / N) * 78) * Math.PI) / 180; return V2(C.x + Math.cos(t) * 24 * k, C.y + Math.sin(t) * 21.9 * k); };
    const hAt = (i) => Y(0.25 + 4.75 * (i / N));
    for (let i = 0; i < N; i++) {
      const a = at(i, 1.025), c = at(i + 1, 1.025), A = at(i, 1.15), D = at(i + 1, 1.15), o = outward(A, D);
      const P = (p, y) => V3(p.x, p.y, y), white = { color: WHITE, rough: 0.6 };
      quad(S, P(a, hAt(i)), P(c, hAt(i + 1)), P(D, hAt(i + 1)), P(A, hAt(i)), UP, { color: STONE });
      quad(S, P(a, hAt(i) - 0.7), P(c, hAt(i + 1) - 0.7), P(D, hAt(i + 1) - 0.7), P(A, hAt(i) - 0.7), DOWN, white);
      quad(S, P(A, hAt(i) - 0.7), P(D, hAt(i + 1) - 0.7), P(D, hAt(i + 1) + 0.95), P(A, hAt(i) + 0.95), hint(o), white);
      quad(S, P(A, hAt(i) - 0.7), P(D, hAt(i + 1) - 0.7), P(D, hAt(i + 1) + 0.95), P(A, hAt(i) + 0.95), hint(o.clone().negate()), white);
    }
    column(S, at(11, 1.09), 0.4, Y(-1), hAt(11) - 0.6);
  }

  // ---------------- the curved two-storey wing beside the round building
  const wingRaw = ccw([...pts([[-112.3, -192.9], [-111.9, -197], [-107.5, -202.7], [-101.9, -205.9], [-95.2, -206.2], [-84, -203], [-74, -199], [-74, -190], [-80, -187], [-82.5, -189.3], [-88, -181.6], [-99, -185.8], [-110.1, -190.1]])]);
  const wing = soften(along(wingRaw, 2.2, true), 2);
  const wingIn = inset(wing, 1.2);
  S.wall(wingIn, Y(-1.5), Y(0.15), { color: STONE });
  shops(S, wingIn, Y(0.15), Y(4.1), rnd, { closed: true, bay: 4.4, fascia: 0, pier: 0.3 });
  S.slab(inset(wing, -0.5), Y(4.1), Y(4.45), { color: WHITE, rough: 0.55, bottom: true });
  S.wall(inset(wing, 0.6), Y(4.45), Y(5.35), { color: DARK, rough: 0.5 });
  S.cap(wing, Y(5.35), { color: SOFFIT, down: true });
  S.wall(wing, Y(5.35), Y(7.9), { color: CREAM, rough: 0.8 });
  S.cap(wing, Y(7.9), { color: WHITE, holes: [inset(wing, 0.45)] });
  S.wall(inset(wing, 0.45), Y(7.35), Y(7.9), { color: CREAM, inward: true });
  S.cap(inset(wing, 0.4), Y(7.4), { color: TERRA, rough: 0.9 });
  S.cap(inset(wing, 0.4), Y(7.5), { color: GREENS[0], rough: 0.95, holes: [inset(wing, 2.1)] });
  vines(S, wing, Y(7.85), 2.8, rnd, { step: 1.1, keep: 0.75 });
  for (const p of along(inset(wing, 1.2), 1.5, true)) {
    if (p.x > -93 || p.y > -189) { const s = 0.55 + rnd() * 0.45; bush(S, p, Y(7.55 + s * 0.4), s, rnd, 0.8); if (rnd() < 0.12) bush(S, p, Y(7.7 + s), 0.4, rnd, 0.6, BLOOM[0]); }
  }
  for (const p of pts([[-103, -195], [-96.5, -197.5]])) cafe(S, p, Y(7.4), rnd, true);
  for (const p of pts([[-108, -193], [-107, -197.5], [-103.5, -190.5], [-101, -202], [-94, -202.5]])) bush(S, p, Y(8.0), 0.95 + rnd() * 0.45, rnd, 1.0);
  // link roof over the passage between the wing, the round building and the street
  S.slab(pts([[-76, -199], [-64, -205], [-56, -197], [-68, -187], [-76, -189]]), Y(7.4), Y(7.8), { color: STEEL, rough: 0.6, bottom: true });

  // ---------------- around the street (not clickable)
  const gy = (p, h) => groundAt(p.x, p.y) + h;
  // beach-side boardwalk
  const walkIn = soften(along(footRange(18, 43), 3), 3, false);
  const walkOut = walkIn.map((p, i) => p.clone().addScaledVector(outward(walkIn[Math.max(0, i - 1)], walkIn[Math.min(walkIn.length - 1, i + 1)]), 5.2 + 0.7 * Math.sin(i * 0.55)));
  for (let i = 0; i < walkIn.length - 1; i++) {
    quad(scenery, V3(walkIn[i].x, walkIn[i].y, gy(walkIn[i], 0.28)), V3(walkIn[i + 1].x, walkIn[i + 1].y, gy(walkIn[i + 1], 0.28)),
      V3(walkOut[i + 1].x, walkOut[i + 1].y, gy(walkOut[i + 1], 0.28)), V3(walkOut[i].x, walkOut[i].y, gy(walkOut[i], 0.28)), UP, { color: PAVE, rough: 0.85 });
  }
  const bed = walkOut.map((p, i) => p.clone().addScaledVector(p.clone().sub(walkIn[i]).normalize(), 2.4));
  for (let i = 0; i < walkOut.length - 1; i++) {
    if (walkOut[i].distanceTo(C) < 28) continue;
    quad(scenery, V3(walkOut[i].x, walkOut[i].y, gy(walkOut[i], 0.3)), V3(walkOut[i + 1].x, walkOut[i + 1].y, gy(walkOut[i + 1], 0.3)),
      V3(bed[i + 1].x, bed[i + 1].y, gy(bed[i + 1], 0.24)), V3(bed[i].x, bed[i].y, gy(bed[i], 0.24)), UP, { color: GRASS, rough: 0.95 });
  }
  along(walkOut.map((p, i) => p.clone().lerp(bed[i], 0.55)), 2.7).forEach((p, i) => {
    if (p.distanceTo(C) < 28) return;
    bush(scenery, V2(p.x + rnd() - 0.5, p.y + rnd() - 0.5), gy(p, 0.55), 0.95 + rnd() * 0.5, rnd, 0.7);
    if (i % 5 === 2) bush(scenery, p, gy(p, 1.4), 0.55, rnd, 0.6, BLOOM[i % 2]);
  });
  const mid = along(walkIn.map((p, i) => p.clone().lerp(walkOut[i], 0.62)), 7.2);
  mid.forEach((p, i) => { if (p.distanceTo(C) > 27) { if (i % 3 === 2) tub(scenery, p, gy(p, 0.25), rnd); else cafe(scenery, p, gy(p, 0.25), rnd, true); } });
  along(walkOut, 9.5).forEach((p, i) => {
    if (i % 4 === 3) bush(scenery, p, gy(p, 0.7), 1.2, rnd);
    else palm(scenery, p, gy(p, 0), 6 + rnd() * 2.5, rnd);
  });
  // planted terrace bank towards the lagoon road, with dark bays under a white edge
  const bankOut = soften(along(pts([[39, -84], [32, -85], [23, -94], [14.9, -104.6], [3, -119], [-7.3, -131.5], [-19, -142], [-31.1, -151.2], [-52.2, -164], [-73.3, -176.8], [-83, -184]]), 3.2), 3, false);
  const west2 = along(footRange(49, 80).concat([V2(-82, -187)]), 1.5);
  const bankIn = bankOut.map((p) => west2.reduce((best, q) => (q.distanceTo(p) < best.distanceTo(p) ? q : best), west2[0]));
  for (let i = 0; i < bankOut.length - 1; i++) {
    const a = bankOut[i], c = bankOut[i + 1], o = outward(c, a); // the path runs the other way round
    const y = (p, h) => V3(p.x, p.y, G + h);
    wallSeg(scenery, a, c, G - 1.2, G + 2.2, o, i % 4 === 0 ? { color: STONE } : { color: GLASS[i % 3], ...glassy });
    wallSeg(scenery, a, c, G + 2.2, G + 2.8, o, { color: WHITE, rough: 0.6 });
    quad(scenery, y(a, 2.8), y(c, 2.8), y(bankIn[i + 1], 3.9), y(bankIn[i], 3.9), UP, { color: GRASS, rough: 0.95 });
    const m0 = a.clone().lerp(bankIn[i], 0.42), m1 = c.clone().lerp(bankIn[i + 1], 0.42), n0 = a.clone().lerp(bankIn[i], 0.56), n1 = c.clone().lerp(bankIn[i + 1], 0.56);
    quad(scenery, y(m0, 3.34), y(m1, 3.34), y(n1, 3.5), y(n0, 3.5), UP, { color: STONE, rough: 0.9 });
    bush(scenery, a.clone().lerp(bankIn[i], 0.15 + rnd() * 0.2), G + 3.2, 0.7 + rnd() * 0.5, rnd, 0.65);
    if (i % 3 === 0) bush(scenery, a.clone().lerp(bankIn[i], 0.68 + rnd() * 0.2), G + 3.8, 1.0 + rnd() * 0.6, rnd, 0.7);
  }
  for (const [p, q] of [[bankOut[0], bankIn[0]], [bankOut[bankOut.length - 1], bankIn[bankIn.length - 1]]]) {
    const o = outward(p, q);
    for (const s of [o, o.clone().negate()]) quad(scenery, V3(p.x, p.y, G - 1), V3(q.x, q.y, G - 1), V3(q.x, q.y, G + 3.9), V3(p.x, p.y, G + 2.8), hint(s), { color: STONE });
  }
  vines(scenery, ccw(bankOut.concat(bankIn.slice().reverse())).slice(0, bankOut.length), G + 2.8, 1.4, rnd, { closed: false, step: 1.6, keep: 0.45 });
  // grey plant units on the bank
  for (const [x, y, w, h] of [[358, 820, 30, 40], [345, 868, 34, 40], [330, 925, 36, 46]]) {
    const c = photo(x, y);
    box(scenery, c, dir(HEADING), h * 0.2, w * 0.2, G + 2.8, G + 4.5, { color: [0.45, 0.47, 0.47], rough: 0.7 });
    for (const k of [-0.27, 0, 0.27]) box(scenery, c.clone().addScaledVector(dir(HEADING), h * 0.2 * k), dir(HEADING), h * 0.036, w * 0.16, G + 4.5, G + 4.75, { color: DARK, rough: 0.6 });
  }
  // timber deck in the entrance gap towards the Service Center side and flower tubs by the wing
  for (const p of pts([[-84, -209], [-90, -211], [-97, -209.5], [-80, -208], [-88, -178.5], [-96, -181]])) tub(scenery, p, gy(p, 0.2), rnd);
  for (const p of pts([[-78, -203], [-70, -201]])) cafe(scenery, p, gy(p, 0.2), rnd, true);
}
// =================================================================== Service Center
function service(b, { part, scenery, groundAt, random }) {
  const S = part(b), rnd = random(b);
  // pairs [lagoon-side point, street-side point] taken from the footprint, south-west end first
  const pairs = [[[-93.6, -128.4], [-87, -148]], [[-67, -114.5], [-54, -136]], [[-43, -94.5], [-19.5, -102.5]], [[-28.8, -63.5], [-6.5, -70.5]]];
  const line = (i) => new THREE.CatmullRomCurve3(pairs.map((p) => V3(p[i][0], p[i][1], 0)), false, 'centripetal').getSpacedPoints(26).map((v) => V2(v.x, -v.z));
  const A = line(0), B = line(1), N = A.length - 1;
  const G = Math.max(groundAt(-70, -130), groundAt(-35, -105), groundAt(-20, -75)), Y = (h) => G + h;
  const at = (s, v) => { // s 0..1 along, v 0 (lagoon) .. 1 (street)
    const f = Math.min(N - 1e-6, Math.max(0, s * N)), i = Math.floor(f), k = f - i;
    return A[i].clone().lerp(A[i + 1], k).lerp(B[i].clone().lerp(B[i + 1], k), v);
  };
  const ring = (d, s0 = 0, s1 = 1, n = 26) => {
    const up = Array.from({ length: n + 1 }, (_, i) => at(s0 + ((s1 - s0) * i) / n, d));
    const dn = Array.from({ length: n + 1 }, (_, i) => at(s1 - ((s1 - s0) * i) / n, 1 - d));
    return ccw(up.concat(dn));
  };
  const core = ring(0.15, 0.012, 0.988);
  S.wall(core, Y(-1.5), Y(0.15), { color: STONE });
  shops(S, core, Y(0.15), Y(3.5), rnd, { closed: true, bay: 4.6, fascia: 0.5, awnings: 0.18, reach: 1.4 });
  const slab = ring(0.05);
  S.slab(slab, Y(3.5), Y(4.15), { color: WHITE, rough: 0.6, bottom: true });
  shops(S, ring(0.13, 0.008, 0.992), Y(4.15), Y(7.6), rnd, { closed: true, bay: 3.6, fascia: 0, pier: 0.4 });
  S.slab(ring(0.08), Y(7.6), Y(8.15), { color: WHITE, rough: 0.6, bottom: true });
  // sawtooth roof: white leaves with a tinted inlay, alternately longer towards one side
  const bays = 13;
  for (let i = 0; i < bays; i++) {
    const s0 = i / bays + 0.007, s1 = (i + 1) / bays - 0.007;
    const v0 = i % 2 ? 0.07 : 0.0, v1 = i % 2 ? 1.0 : 0.93;
    const q = [at(s0, v0), at(s1, v0), at(s1, v1), at(s0, v1)];
    const yl = [Y(8.55), Y(9.75), Y(9.75), Y(8.55)];
    const top = (j) => V3(q[j].x, q[j].y, yl[j]), under = (j) => V3(q[j].x, q[j].y, yl[j] - 0.28);
    const white = { color: WHITE, rough: 0.55 };
    quad(S, top(0), top(1), top(2), top(3), UP, white);
    quad(S, under(0), under(1), under(2), under(3), DOWN, white);
    const mid = q[0].clone().add(q[2]).multiplyScalar(0.5);
    for (let j = 0; j < 4; j++) {
      const o = q[j].clone().add(q[(j + 1) % 4]).multiplyScalar(0.5).sub(mid);
      quad(S, under(j), under((j + 1) % 4), top((j + 1) % 4), top(j), hint(o), white);
    }
    // inlay panels, just above the leaf
    const lerpY = (s) => Y(8.55) + 1.2 * ((s - s0) / (s1 - s0));
    for (const [u0, u1] of [[0.14, 0.44], [0.54, 0.84]]) {
      const sa = s0 + (s1 - s0) * 0.22, sb = s0 + (s1 - s0) * 0.76;
      const p = [[sa, u0], [sb, u0], [sb, u1], [sa, u1]].map(([s, v]) => { const m = at(s, v); return V3(m.x, m.y, lerpY(s) + 0.05); });
      quad(S, ...p, UP, { color: [0.19, 0.115, 0.095], rough: 0.7 });
    }
    // the upstand under the raised edge
    wallSeg(S, at(s1 - 0.004, 0.1), at(s1 - 0.004, 0.9), Y(8.15), Y(9.45), outward(at(s1 - 0.004, 0.1), at(s1 - 0.004, 0.9)), { color: DARK, ...glassy });
    wallSeg(S, at(s1 - 0.004, 0.9), at(s1 - 0.004, 0.1), Y(8.15), Y(9.45), outward(at(s1 - 0.004, 0.9), at(s1 - 0.004, 0.1)), { color: DARK, ...glassy });
  }
  S.cap(ring(0.08), Y(8.18), { color: STONE });
  for (const p of along(ring(0.08), 7.5, true)) column(S, p, 0.2, Y(-1), Y(3.55));
  for (const p of along(ring(0.085, 0.03, 0.97), 3.6, true)) bush(S, p, Y(4.45), 0.5 + rnd() * 0.3, rnd, 0.7);
  vines(S, slab, Y(4.15), 1.2, rnd, { step: 1.5, keep: 0.4 });
  // garden strip, trees on the lagoon side
  for (let i = 1; i < 12; i++) {
    const p = at(i / 12, -0.04);
    if (i % 3) bush(scenery, p, groundAt(p.x, p.y) + 1.0, 1.3 + rnd() * 0.7, rnd, 0.9);
    const q = at((i + 0.5) / 12, 1.03);
    if (i % 3 === 0 && i < 11) tub(scenery, q, groundAt(q.x, q.y), rnd);
  }
}

// =================================================================== small pavilions
/** Local frame of a four-point footprint: centre, long axis, length, width. */
function frame(b) {
  const r = Array.from({ length: b.r[0].length / 2 }, (_, i) => V2(b.r[0][2 * i], b.r[0][2 * i + 1]));
  const c = r.reduce((a, p) => a.add(p), V2(0, 0)).multiplyScalar(1 / r.length);
  let ax = V2(1, 0), best = 0;
  r.forEach((p, i) => { const q = r[(i + 1) % r.length], L = p.distanceTo(q); if (L > best) { best = L; ax = q.clone().sub(p).normalize(); } });
  if (ax.x < 0) ax.negate();
  const side = V2(-ax.y, ax.x);
  const L = Math.max(...r.map((p) => Math.abs(p.clone().sub(c).dot(ax)))) * 2, W = Math.max(...r.map((p) => Math.abs(p.clone().sub(c).dot(side)))) * 2;
  const at = (u, v) => c.clone().addScaledVector(ax, u).addScaledVector(side, v);
  const box4 = (du, dv, u = 0, v = 0) => [at(u - du / 2, v - dv / 2), at(u + du / 2, v - dv / 2), at(u + du / 2, v + dv / 2), at(u - du / 2, v + dv / 2)];
  return { r, c, ax, side, L, W, at, box4 };
}
/** Hip roof over a rectangle: eaves ring (CCW) and a ridge along the long axis. */
function hipRoof(S, F, du, dv, y0, y1, o, under = SOFFIT) {
  const e = F.box4(du, dv), r0 = F.at(-(du - dv) / 2, 0), r1 = F.at((du - dv) / 2, 0);
  const E = e.map((p) => V3(p.x, p.y, y0)), R0 = V3(r0.x, r0.y, y1), R1 = V3(r1.x, r1.y, y1);
  quad(S, E[0], E[1], R1, R0, UP, o);
  quad(S, E[2], E[3], R0, R1, UP, o);
  const tri = (a, b, c) => { const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)); if (n.y > 0) S.tri(a, b, c, o); else S.tri(a, c, b, o); };
  tri(E[1], E[2], R1); tri(E[3], E[0], R0);
  S.cap(ccw(e), y0 - 0.02, { color: under, down: true });
  S.wall(ccw(e), y0 - 0.3, y0, { color: WHITE, rough: 0.6 });
  S.wall(ccw(e), y0 - 0.3, y0, { color: WHITE, rough: 0.6, inward: true });
}

function northPavilion(b, { part, scenery, groundAt, random }) {
  const S = part(b), rnd = random(b), F = frame(b);
  const G = groundAt(F.c.x, F.c.y), Y = (h) => G + h;
  S.slab(F.box4(F.L, F.W), Y(-1), Y(0.35), { color: STONE, rough: 0.85 });
  shops(S, ccw(F.box4(F.L - 8, F.W - 6)), Y(0.35), Y(3.9), rnd, { closed: true, bay: 4.2, fascia: 0.45, awnings: 0.2, reach: 1.3, pier: 0.35 });
  const eaves = F.box4(F.L + 1, F.W + 0.8);
  S.slab(eaves, Y(3.9), Y(4.4), { color: WHITE, rough: 0.55 });
  S.cap(eaves, Y(3.89), { color: SOFFIT, down: true });
  for (let u = -F.L / 2 + 1.2; u <= F.L / 2 - 1; u += (F.L - 2.4) / 10) for (const v of [-F.W / 2 + 1, F.W / 2 - 1]) column(S, F.at(u, v), 0.22, Y(0.3), Y(3.9));
  // raised timber-brown hip roof with a ridge skylight
  hipRoof(S, F, F.L - 10, F.W - 5, Y(4.75), Y(6.15), { color: ROOF, rough: 0.75 });
  S.wall(ccw(F.box4(F.L - 12, F.W - 7)), Y(4.4), Y(4.75), { color: DARK, ...glassy });
  box(S, F.c, F.ax, F.L - F.W - 6, 1.6, Y(5.9), Y(6.35), { color: SKY, rough: 0.2, metal: 0.2 });
  // roof-edge planting at the two ends
  for (const u of [-(F.L / 2 - 2), F.L / 2 - 2]) for (let v = -F.W / 2 + 1.4; v < F.W / 2 - 1; v += 1.7) bush(S, F.at(u + (rnd() - 0.5), v), Y(4.65), 0.7 + rnd() * 0.35, rnd, 0.7);
  for (let u = -F.L / 2 + 3; u < F.L / 2 - 2; u += 6.4) {
    cafe(scenery, F.at(u, -F.W / 2 + 1.6), Y(0.35), rnd, false);
    const p = F.at(u + 3, -F.W / 2 - 1.4);
    tub(scenery, p, groundAt(p.x, p.y), rnd);
    const q = F.at(u + 1.5, F.W / 2 + 2);
    bush(scenery, q, groundAt(q.x, q.y) + 0.7, 1.1 + rnd() * 0.5, rnd);
  }
  scenery.slab(F.box4(8, 5, 0, -F.W / 2 - 2.2), Y(-0.8), Y(0.18), { color: PAVE, rough: 0.85 });
}

function gardenPavilion(b, { part, scenery, groundAt, random }) {
  const S = part(b), rnd = random(b), F = frame(b);
  const G = groundAt(F.c.x, F.c.y), Y = (h) => G + h;
  S.slab(F.box4(F.L, F.W), Y(-1), Y(0.4), { color: PAVE, rough: 0.85 });
  // glazed tea room on one half, open timber pergola seating on the other
  const room = ccw(F.box4(F.L * 0.45, F.W - 3, -F.L * 0.22));
  shops(S, room, Y(0.4), Y(3.6), rnd, { closed: true, bay: 2.8, fascia: 0.35, pier: 0.28 });
  for (let i = 0; i <= 6; i++) for (const v of [-F.W / 2 + 0.7, F.W / 2 - 0.7]) column(S, F.at(-F.L / 2 + 0.8 + (i * (F.L - 1.6)) / 6, v), 0.17, Y(0.35), Y(3.65), { color: TIMBER, rough: 0.75 }, 5);
  hipRoof(S, F, F.L + 0.8, F.W + 1, Y(3.9), Y(5.5), { color: ROOF, rough: 0.8 });
  // small upper lantern roof
  S.wall(ccw(F.box4(F.L * 0.4, F.W * 0.34)), Y(4.7), Y(5.55), { color: DARK, ...glassy });
  hipRoof(S, F, F.L * 0.46, F.W * 0.5, Y(5.7), Y(6.4), { color: ROOF, rough: 0.8 });
  for (const u of [F.L * 0.14, F.L * 0.34]) cafe(S, F.at(u, 0), Y(0.4), rnd, false);
  for (let u = -F.L / 2; u <= F.L / 2; u += 2.6) for (const v of [-F.W / 2 - 1, F.W / 2 + 1]) {
    const p = F.at(u, v);
    if (Math.abs(u) > 3) hedge(scenery, [p, F.at(u + 1.3, v)], groundAt(p.x, p.y), 1.2, 0.75, rnd, false, 0.15);
  }
  for (const u of [-F.L / 2 - 3.5, F.L / 2 + 3.5]) for (const v of [-3.5, 3.5]) { const p = F.at(u, v); palm(scenery, p, groundAt(p.x, p.y), 5 + rnd() * 1.5, rnd); }
  scenery.slab(F.box4(5, 4, 0, -F.W / 2 - 2), Y(-0.8), Y(0.2), { color: STONE, rough: 0.85 });
}

function beachPavilion(b, { part, scenery, groundAt, random }) {
  const S = part(b), rnd = random(b), F = frame(b);
  const G = groundAt(F.c.x, F.c.y), Y = (h) => G + h;
  if (F.L > 18) { // long beach bar: timber deck, three white peaked canvas roofs
    S.slab(F.box4(F.L, F.W), Y(-1), Y(0.5), { color: PAVE, rough: 0.85 });
    const w = F.L / 3;
    for (let i = 0; i < 3; i++) {
      const u = -F.L / 2 + w * (i + 0.5), e = F.box4(w - 0.3, F.W - 0.4, u), c = F.at(u, 0), apex = V3(c.x, c.y, Y(4.45));
      const ring = ccw(e);
      for (let j = 0; j < 4; j++) {
        const p = ring[j], q = ring[(j + 1) % 4], m = p.clone().lerp(q, 0.5).lerp(c, 0.1);
        const P = V3(p.x, p.y, Y(2.85)), M = V3(m.x, m.y, Y(3.15)), Q = V3(q.x, q.y, Y(2.85));
        for (const [s, t] of [[P, M], [M, Q]]) {
          S.tri(s, t, apex, { color: WHITE, rough: 0.75 });
          S.tri(t, s, apex, { color: CREAM, rough: 0.85 });
        }
        column(S, p.clone().lerp(c, 0.05), 0.13, Y(0.5), Y(2.88), { color: TIMBER, rough: 0.75 }, 5);
      }
    }
    // bar counter with a dark back wall
    box(S, F.at(-F.L / 3, 0.8), F.ax, 6, 3.4, Y(0.5), Y(2.7), { color: TIMBER, rough: 0.75 });
    box(S, F.at(-F.L / 3, -1.4), F.ax, 7, 0.8, Y(0.5), Y(1.6), { color: WHITE, rough: 0.6 });
    for (const u of [0.4, F.L / 3 - 1.8, F.L / 3 + 2]) cafe(S, F.at(u, (rnd() - 0.5) * 3), Y(0.5), rnd, false);
    for (let i = 0; i < 6; i++) {
      const p = F.at(-F.L / 2 + 3 + i * 4.6, -F.W / 2 - 3);
      parasol(scenery, p, groundAt(p.x, p.y), AWNING[i % 2 ? 1 : 3], 1.7);
      for (const k of [-0.8, 0.8]) box(scenery, p.clone().addScaledVector(F.ax, k), F.side, 1.9, 0.6, groundAt(p.x, p.y), groundAt(p.x, p.y) + 0.4, { color: WHITE, rough: 0.7 });
    }
    for (const u of [-F.L / 2 - 2, F.L / 2 + 2]) { const p = F.at(u, 1); palm(scenery, p, groundAt(p.x, p.y), 5.5 + rnd(), rnd); }
  } else { // hexagonal kiosk
    const hex = ccw(F.r), c = F.c;
    const scaled = (k) => geomShrink(hex, c, k);
    S.slab(scaled(1.08), Y(-1), Y(0.35), { color: PAVE, rough: 0.85 });
    shops(S, scaled(0.58), Y(0.35), Y(2.5), rnd, { closed: true, bay: 2.8, fascia: 0.4, pier: 0.25 });
    S.wall(scaled(0.74), Y(0.35), Y(1.35), { color: TIMBER, rough: 0.75 });
    S.cap(scaled(0.74), Y(1.35), { color: WHITE, holes: [scaled(0.6)] });
    for (const p of scaled(0.98)) column(S, p, 0.16, Y(0.3), Y(2.6), { color: TIMBER, rough: 0.75 }, 5);
    S.cap(scaled(1.2), Y(2.5), { color: SOFFIT, down: true });
    S.wall(scaled(1.2), Y(2.5), Y(2.75), { color: WHITE });
    S.loft(scaled(1.2), Y(2.75), scaled(0.42), Y(3.6), { color: ROOF, rough: 0.85 });
    S.wall(scaled(0.3), Y(3.55), Y(3.85), { color: DARK });
    const apex = V3(c.x, c.y, Y(4.35)), cap = scaled(0.48);
    S.cap(cap, Y(3.8), { color: SOFFIT, down: true });
    cap.forEach((p, i) => { const q = cap[(i + 1) % cap.length]; S.tri(V3(p.x, p.y, Y(3.8)), V3(q.x, q.y, Y(3.8)), apex, { color: ROOF, rough: 0.85 }); });
    for (const [de, dn] of [[-8, 0], [-5, -6.5], [-9, -5]]) {
      const p = V2(c.x + de, c.y + dn);
      parasol(scenery, p, groundAt(p.x, p.y), AWNING[1], 1.6);
      cafe(scenery, p, groundAt(p.x, p.y), rnd, false);
    }
  }
}

function customs(b, { part, scenery, groundAt, random }) {
  const S = part(b), rnd = random(b);
  const ring = ccw(Array.from({ length: b.r[0].length / 2 }, (_, i) => V2(b.r[0][2 * i], b.r[0][2 * i + 1])));
  const G = groundAt(-535, 1220), Y = (h) => G + h;
  const blue = { color: [0.025, 0.08, 0.24], rough: 0.55 };
  S.wall(ring, Y(-1), Y(0.5), { color: STONE });
  S.wall(ring, Y(0.5), Y(5.5), { color: WHITE, rough: 0.7 });
  // two rows of windows between white fins
  ring.forEach((a, i) => {
    const c = ring[(i + 1) % ring.length], L = a.distanceTo(c), o = outward(a, c), t = c.clone().sub(a).normalize(), n = Math.floor((L - 0.8) / 2.6);
    for (let k = 0; k < n; k++) {
      const m = a.clone().addScaledVector(t, (L - n * 2.6) / 2 + (k + 0.5) * 2.6).addScaledVector(o, 0.06);
      const p = m.clone().addScaledVector(t, -0.95), q = m.clone().addScaledVector(t, 0.95);
      for (const [y0, y1] of [[0.9, 2.5], [3.5, 4.9]]) wallSeg(S, p, q, Y(y0), Y(y1), o, { color: GLASS[(k + i) % 3], ...glassy });
      box(S, m.clone().addScaledVector(t, 1.3).addScaledVector(o, 0.1), t, 0.25, 0.45, Y(0.5), Y(5.5), { color: WHITE, rough: 0.7 });
    }
  });
  S.slab(inset(ring, -0.35), Y(2.75), Y(3.2), { ...blue, bottom: true });
  // parapet, flat roof, plant
  S.slab(inset(ring, -0.25), Y(5.5), Y(5.8), { color: WHITE, rough: 0.6, bottom: true });
  const inner = [[-545.8, 1214.4], [-540, 1214.3], [-533.4, 1205.4], [-525.9, 1209.8], [-534.9, 1225.4], [-538.3, 1225.4], [-538.2, 1232.3], [-545.8, 1232.4]].map(([x, y]) => V2(x, y));
  S.wall(ring, Y(5.8), Y(6.35), { color: WHITE, rough: 0.6 });
  S.cap(ring, Y(6.35), { color: WHITE, holes: [inner] });
  S.wall(inner, Y(5.8), Y(6.35), { color: CREAM, inward: true });
  S.cap(inner, Y(5.82), { color: [0.3, 0.32, 0.33] });
  for (const [e, n] of [[-542, 1228], [-542, 1224], [-532, 1213]]) box(S, V2(e, n), V2(1, 0), 2.2, 1.6, Y(5.8), Y(6.7), { color: STONE, rough: 0.6 });
  // entrance canopy on the west face
  const door = V2(-546.9, 1220);
  box(S, door.clone().add(V2(-2.2, 0)), V2(0, 1), 9, 4.4, Y(2.75), Y(3.15), { ...blue, bottom: true });
  for (const dn of [-4, 4]) column(S, V2(door.x - 4, door.y + dn), 0.18, Y(-0.5), Y(2.8));
  wallSeg(S, V2(-547.2, 1218), V2(-547.24, 1222), Y(0.5), Y(2.6), V2(-1, 0), { color: DARK, ...glassy });
  scenery.slab([[-553, 1214], [-547, 1214], [-547, 1226], [-553, 1226]], Y(-0.8), Y(0.15), { color: STONE, rough: 0.85 });
  for (const [e, n] of [[-550, 1210], [-550, 1230], [-549, 1235], [-541, 1209.5]]) bush(scenery, V2(e, n), groundAt(e, n) + 0.7, 1.0 + rnd() * 0.5, rnd);
}

export function build(ctx) {
  const kinds = {
    'Coastal Commercial Street': street, 'Service Center': service, 'North Pavilion': northPavilion,
    'Garden Pavilion': gardenPavilion, 'Beach Pavilion': beachPavilion, Customs: customs,
  };
  for (const b of ctx.buildings) kinds[b.label]?.(b, ctx);
}
