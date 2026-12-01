// Forest City Sales Gallery: two shallow white shell domes joined by a narrow waist, wrapped in stacked white
// ribbon eaves that cantilever over dark recessed glass, with planted terraces between the ribbons and an
// almond-shaped entrance canopy on the north side of the waist. The plan (roof edge, dome rings, skylights,
// canopy, bridge) was measured from drone views by fitting the camera to the mapped parking canopies and pools.
import * as THREE from 'three';

export const match = (b) => b.st === 'gallery';

// linear colours
const WHITE = [0.8, 0.8, 0.775];
const SHELL = [0.83, 0.845, 0.85];
const DECK = [0.6, 0.615, 0.61];
const TERRACE = [0.17, 0.2, 0.21];
const SOFFIT = [0.46, 0.47, 0.47];
const JOINT = [0.36, 0.39, 0.43];
const FRAME = [0.5, 0.52, 0.52];
const GLASS = [[0.018, 0.052, 0.1], [0.03, 0.08, 0.14], [0.022, 0.066, 0.115]];
const SKY = [0.02, 0.075, 0.2];
const GREEN = [[0.05, 0.12, 0.025], [0.075, 0.17, 0.035], [0.032, 0.08, 0.02], [0.12, 0.2, 0.045]];
const PAVE = [0.27, 0.085, 0.04];

// Roof edge, counter-clockwise: [east, north, lowest ribbon reach, middle ribbon reach, lift of the ribbons]
const PLAN = [
  [-241, -312, 3.5, 2.0, 0], [-232, -315.5, 3.0, 1.8, -0.2], [-222, -313, 3.0, 2.0, -0.3], [-208.5, -303.5, 3.4, 2.1, 0],
  [-195.5, -291, 3.4, 2.0, 0.4], [-186.5, -275, 3.0, 1.5, 0.7], [-182, -264.5, 2.2, 1.0, 0.45], [-175, -259.5, 2.0, 1.2, 0],
  [-166, -258.5, 3.2, 1.8, -0.35], [-154, -261.5, 4.8, 2.6, -0.4], [-140, -263, 5.5, 3.0, 0], [-128, -261, 6.0, 3.4, 0.2],
  [-118, -253.5, 6.5, 3.8, 0], [-112, -244, 7.0, 4.0, -0.2], [-111, -234, 6.5, 3.8, 0], [-114, -227, 5.0, 3.0, 0],
  [-122, -221.5, 3.8, 2.4, 0], [-133, -218.5, 3.2, 1.8, 0], [-146, -217.5, 2.8, 1.6, 0], [-158, -220, 2.5, 1.4, 0.35],
  [-168, -227, 2.2, 1.2, 0.8], [-174, -235, 1.8, 1.0, 1.05], [-180, -240, 1.8, 1.0, 1.15], [-187, -239, 1.8, 1.0, 1.15],
  [-194, -234, 2.0, 1.2, 0.85], [-204, -230, 2.5, 1.5, 0.3], [-214, -232, 2.8, 1.6, 0], [-226, -240, 3.0, 1.8, -0.2],
  [-237, -253, 3.5, 2.2, 0], [-245, -270, 4.5, 2.8, 0.2], [-249, -288, 5.0, 3.0, 0], [-247, -303, 4.5, 2.6, 0],
];
const N = 176;

const V = (e, n, y) => new THREE.Vector3(e, y, -n);

/** Smooth closed plan curve, resampled evenly, with outward normals and the per-point ribbon parameters. */
function samplePlan() {
  const curve = new THREE.CatmullRomCurve3(PLAN.map((p) => new THREE.Vector3(p[0], p[1], 0)), true, 'centripetal');
  curve.arcLengthDivisions = 1600;
  const pts = [];
  for (let i = 0; i < N; i++) {
    const t = curve.getUtoTmapping(i / N), x = t * PLAN.length, k = Math.floor(x) % PLAN.length, f = x - Math.floor(x);
    const a = PLAN[k], b = PLAN[(k + 1) % PLAN.length], w = f * f * (3 - 2 * f);
    const p = curve.getPoint(t), tan = curve.getTangent(t);
    const len = Math.hypot(tan.x, tan.y);
    pts.push({ e: p.x, n: p.y, ne: tan.y / len, nn: -tan.x / len, d1: a[2] + (b[2] - a[2]) * w, d2: a[3] + (b[3] - a[3]) * w, lift: a[4] + (b[4] - a[4]) * w });
  }
  return pts;
}

/** Adds one indexed patch built from two matching rows of points; normals follow the rows smoothly. */
function band(s, rowA, rowB, normals, closed, o) {
  const n = rowA.length, P = [], Nn = [], I = [];
  for (let i = 0; i < n; i++) {
    for (const row of [rowA, rowB]) {
      P.push(row[i].x, row[i].y, row[i].z);
      Nn.push(normals[i].x, normals[i].y, normals[i].z);
    }
  }
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = i * 2, b = ((i + 1) % n) * 2;
    I.push(a, b, b + 1, a, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
  g.setIndex(I);
  s.add(g, o);
}

/**
 * Sweeps a profile along a counter-clockwise plan curve. prof(i) gives [[offset out, height], ...], listed
 * counter-clockwise in that section (bottom going out, up the face, top going in). styles[k] colours segment k.
 */
function sweep(s, pts, prof, styles, { from = 0, count = pts.length } = {}) {
  const closed = count === pts.length;
  const idx = Array.from({ length: closed ? count : count + 1 }, (_, j) => (from + j) % pts.length);
  const profs = idx.map((i) => prof(i));
  const at = (j, k) => { const p = pts[idx[j]], [d, y] = profs[j][k]; return V(p.e + p.ne * d, p.n + p.nn * d, y); };
  for (let k = 0; k < profs[0].length - 1; k++) {
    if (!styles[k]) continue;
    const rowA = idx.map((_, j) => at(j, k)), rowB = idx.map((_, j) => at(j, k + 1));
    const normals = idx.map((i, j) => {
      const p = pts[i], dd = profs[j][k + 1][0] - profs[j][k][0], dy = profs[j][k + 1][1] - profs[j][k][1];
      return new THREE.Vector3(p.ne * dy, -dd, -p.nn * dy).normalize();
    });
    band(s, rowA, rowB, normals, closed, styles[k]);
  }
}

/** Ellipse in plan: centre, semi-axes, heading of the long axis (degrees from east). Counter-clockwise points. */
function ellipse(cx, cy, a, b, deg, n) {
  const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180);
  return Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 2, u = Math.cos(t), v = Math.sin(t);
    const e = cx + a * u * c - b * v * s, nn = cy + a * u * s + b * v * c;
    const gx = (u / a) * c - (v / b) * s, gy = (u / a) * s + (v / b) * c, l = Math.hypot(gx, gy);
    return { e, n: nn, ne: gx / l, nn: gy / l };
  });
}

/** Shallow shell: rings of a scaled ellipse rising to the apex, smooth normals. */
function shell(s, [cx, cy, a, b, deg], y0, rise, o, seg = 72, rings = 9) {
  const P = [], I = [];
  const outer = ellipse(cx, cy, a, b, deg, seg);
  for (let r = 0; r < rings; r++) {
    const k = Math.cos((r / rings) * Math.PI * 0.5); // denser near the rim
    const y = y0 + rise * (1 - k * k) * (1 + 0.22 * k * k);
    for (const p of outer) P.push(cx + (p.e - cx) * k, y, -(cy + (p.n - cy) * k));
  }
  P.push(cx, y0 + rise, -cy);
  const apex = P.length / 3 - 1;
  for (let r = 0; r < rings; r++) {
    for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg, A = r * seg + i, B = r * seg + j;
      if (r === rings - 1) { I.push(A, B, apex); continue; }
      I.push(A, B, B + seg, A, B + seg, A + seg);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  g.computeVertexNormals();
  s.add(g, o);
}

/** Height of the shell above its rim at a plan point (0 outside). */
function shellHeight([cx, cy, a, b, deg], rise, e, n) {
  const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180);
  const u = ((e - cx) * c + (n - cy) * s) / a, v = (-(e - cx) * s + (n - cy) * c) / b, k2 = Math.min(1, u * u + v * v);
  return rise * (1 - k2) * (1 + 0.22 * k2);
}

/** Round roof light draped on a surface y(e,n): white upstand rim and slightly crowned blue glass. */
function roofLight(s, e, n, r, yAt, { rim = 0.55, up = 0.35, seg = 24 } = {}) {
  const ring = (rad, lift) => ellipse(e, n, rad, rad, 0, seg).map((p) => V(p.e, p.n, yAt(p.e, p.n) + lift));
  const rows = [ring(r + rim, -0.2), ring(r + rim * 0.55, up), ring(r, up), ring(r * 0.55, up + 0.14)];
  const nrm = (outK, upK) => ellipse(0, 0, 1, 1, 0, seg).map((p) => new THREE.Vector3(p.e * outK, upK, -p.n * outK).normalize());
  band(s, rows[0], rows[1], nrm(0.8, 0.6), true, { color: WHITE, rough: 0.5 });
  band(s, rows[1], rows[2], nrm(0, 1), true, { color: WHITE, rough: 0.5 });
  band(s, rows[2], rows[3], nrm(0.08, 1), true, { color: SKY, rough: 0.12, metal: 0.25 });
  const mid = V(e, n, yAt(e, n) + up + 0.22);
  for (let i = 0; i < seg; i++) s.tri(rows[3][i], rows[3][(i + 1) % seg], mid, { color: SKY, rough: 0.12, metal: 0.25 });
}

export function build({ buildings, part, scenery, groundAt, random, geom2d }) {
  for (const b of buildings) {
    const s = part(b);
    const rnd = random(b);
    const g = groundAt(-180, -260);
    const pts = samplePlan();
    const white = { color: WHITE, rough: 0.5 };
    const soffit = { color: SOFFIT, rough: 0.8 };
    const deck = { color: DECK, rough: 0.8 };
    const terrace = { color: TERRACE, rough: 0.9 };

    // ---- recessed glass, three storeys, with slim white fins every few metres
    const glass = (d, lo, hi) => {
      for (let i = 0; i < N; i += 2) {
        sweep(s, pts, (j) => [[d, g + lo(pts[j])], [d, g + hi(pts[j])]], [{ color: GLASS[(i / 2) % 3], rough: 0.1, metal: 0.2 }], { from: i, count: 2 });
      }
      for (let i = 0; i < N; i += 4) {
        const p = pts[i], y0 = g + lo(p), y1 = g + hi(p), te = -p.nn, tn = p.ne;
        const q = (side, out) => [p.e + p.ne * (d + out) + te * side, p.n + p.nn * (d + out) + tn * side];
        const quad = [q(-0.16, -0.1), q(0.16, -0.1), q(0.16, 0.45), q(-0.16, 0.45)];
        s.wall(quad, y0, y1, { color: FRAME, rough: 0.6 });
      }
    };
    glass(-2.1, () => -1, (p) => 3.1 + p.lift);
    glass(-1.3, (p) => 3.75 + p.lift, (p) => 5.45 + p.lift * 0.6);
    glass(-1.7, (p) => 5.9 + p.lift * 0.6, () => 9.2);

    // ---- the ribbons: thin rounded white eaves, lowest one reaching furthest
    // lowest ribbon
    sweep(s, pts, (i) => {
      const p = pts[i], y = g + p.lift, d = p.d1;
      return [[-2.3, y + 3.1], [d - 0.55, y + 3.05], [d, y + 3.36], [d - 0.08, y + 3.7], [d - 0.5, y + 3.86], [-2.3, y + 3.86]];
    }, [soffit, white, white, white, terrace]);
    // a fine intermediate blade over the lowest terrace: the second line of the swirl at the lobe ends
    sweep(s, pts, (i) => {
      const p = pts[i], d = Math.max(-1.0, p.d1 * 0.55 - 1.0), y = g + p.lift * 0.8;
      return [[-1.5, y + 4.58], [d, y + 4.58], [d + 0.06, y + 4.86], [-1.5, y + 4.86]];
    }, [soffit, white, white]);
    // middle ribbon
    sweep(s, pts, (i) => {
      const p = pts[i], y = g + p.lift * 0.6, d = p.d2 * 0.75;
      return [[-2.1, y + 5.4], [d - 0.45, y + 5.35], [d, y + 5.62], [d - 0.08, y + 5.86], [d - 0.4, y + 6.0], [-2.1, y + 6.0]];
    }, [soffit, white, white, white, terrace]);
    // roof ribbon: the widest white edge, rolling up onto the roof
    sweep(s, pts, () => [[-2.0, g + 9.12], [-0.5, g + 9.02], [0.1, g + 9.42], [0, g + 9.86], [-0.45, g + 10.2], [-1.6, g + 10.36]],
      [soffit, white, white, white, white]);
    // a slim blade under the roof edge that slides out around the lobe ends, giving the swirl its extra line
    sweep(s, pts, (i) => {
      const p = pts[i], d = Math.max(-1.35, p.d2 * 0.62 - 1.15), y = g + p.lift * 0.35;
      return [[-1.9, y + 8.25], [d, y + 8.25], [d + 0.06, y + 8.55], [-1.9, y + 8.55]];
    }, [soffit, white, white]);

    // ---- continuous flat roof inside the edge
    const roofY = g + 10.36;
    s.cap(pts.map((p) => [p.e - p.ne * 1.6, p.n - p.nn * 1.6]), roofY, { color: WHITE, rough: 0.55 });
    // one fine shadow joint following the whole roof edge
    sweep(s, pts, () => [[-2.1, roofY + 0.07], [-2.55, roofY + 0.07]], [{ color: JOINT, rough: 0.7 }]);

    // ---- the two shells, each on stepped oval rings
    const lobes = [
      { dome: [-216, -269.3, 33.4, 19.9, 62], step: [-217, -271.2, 37.6, 21.5, 62], rise: 4.0 }, // west, taller
      { dome: [-143.5, -241, 21.8, 17.6, 0], step: [-141.2, -241, 26.6, 19.3, 0], rise: 2.9 }, // east
    ];
    for (const L of lobes) {
      const step = ellipse(...L.step, 80);
      sweep(s, step, () => [[0, roofY - 0.1], [-0.15, roofY + 0.3], [-1.1, roofY + 0.34]], [white, deck]);
      s.cap(step.map((p) => [p.e - p.ne * 1.1, p.n - p.nn * 1.1]), roofY + 0.34, { color: WHITE, rough: 0.55 });
      sweep(s, step, () => [[0.55, roofY + 0.07], [0.05, roofY + 0.07]], [{ color: JOINT, rough: 0.7 }]);
      sweep(s, ellipse(...L.dome, 80), () => [[1.25, roofY + 0.41], [0.3, roofY + 0.41]], [{ color: JOINT, rough: 0.7 }]);
      const rim = ellipse(...L.dome, 80);
      // dark reveal under the shell, then the bright lip that casts the ring seen from above
      sweep(s, rim, () => [[-0.25, roofY + 0.3], [-0.25, roofY + 0.62]], [{ color: JOINT, rough: 0.7 }]);
      sweep(s, rim, () => [[-0.25, roofY + 0.62], [0.35, roofY + 0.62], [0.35, roofY + 0.92], [0, roofY + 1.0]], [soffit, white, white]);
      shell(s, L.dome, roofY + 1.0, L.rise, { color: SHELL, rough: 0.4 });
    }

    // ---- roof lights
    const east = lobes[1];
    roofLight(s, -151.3, -239.6, 4.7, (e, n) => roofY + 1.0 + shellHeight(east.dome, east.rise, e, n), { rim: 0.8, up: 0.3, seg: 36 });
    // three round lights in the flat band along the south side of the big shell, one slot at its west end
    for (const [e, n] of [[-214.6, -302.2], [-196.4, -285.3], [-187.2, -263.4]]) roofLight(s, e, n, 2.15, () => roofY, { rim: 0.5, up: 0.5 });
    const slot = ellipse(-238.9, -292.6, 2.9, 0.95, 80, 20);
    s.slab(slot.map((p) => [p.e, p.n]), roofY + 0.2, roofY + 0.55, { color: SKY, rough: 0.12, metal: 0.25 });

    // ---- flowing seams across the waist, linking the two ovals in an S
    for (const way of [
      [[-196, -238.5], [-189, -243.5], [-181, -245], [-173, -240], [-165.5, -233], [-159, -227]],
      [[-188, -256], [-181, -253], [-173, -253.5], [-166, -254.5], [-157, -257], [-149, -258.3]],
    ]) {
      const c = new THREE.CatmullRomCurve3(way.map(([e, n]) => new THREE.Vector3(e, n, 0)));
      const line = c.getSpacedPoints(28).map((p, i) => {
        const t = c.getTangentAt(i / 28), l = Math.hypot(t.x, t.y);
        return { e: p.x, n: p.y, ne: t.y / l, nn: -t.x / l };
      });
      const w = (i) => 0.15 + 0.55 * Math.sin((Math.PI * i) / 28);
      sweep(s, line, (i) => [[w(i), roofY - 0.05], [w(i) * 0.7, roofY + 0.28], [-w(i) * 0.7, roofY + 0.28], [-w(i), roofY - 0.05]], [white, white, white], { from: 0, count: 28 });
    }

    // ---- entrance canopy: the almond "eye" on the north side of the waist
    const eye = [-183.6, -227.6, 10.2, 5.7, 20];
    const eyeY = g + 4.55;
    const eyeRing = ellipse(...eye, 56);
    sweep(s, eyeRing, () => [[-2.0, eyeY], [-0.45, eyeY - 0.05], [0, eyeY + 0.35], [-0.1, eyeY + 0.72], [-0.6, eyeY + 0.9], [-2.0, eyeY + 0.95]],
      [soffit, white, white, white, white]);
    const inner = eyeRing.map((p) => [p.e - p.ne * 2.0, p.n - p.nn * 2.0]);
    s.cap(inner, eyeY, { ...soffit, down: true });
    s.cap(inner, eyeY + 0.95, { color: WHITE, rough: 0.55 });
    const lens = [-183.6, -227.6, 6.5, 3.5, 20];
    sweep(s, ellipse(...lens, 40), () => [[0.5, eyeY + 0.9], [0.35, eyeY + 1.35], [0, eyeY + 1.35]], [white, white]);
    shell(s, lens, eyeY + 1.3, 0.75, { color: SKY, rough: 0.12, metal: 0.25 }, 40, 4);
    for (const k of [-1, 1]) roofLight(s, -183.6 + k * 7.85, -227.6 + k * 2.86, 0.7, () => eyeY + 0.95, { rim: 0.3, up: 0.18, seg: 12 });
    // neck back into the building, columns, and the glazed doors behind
    s.slab([[-191.5, -241.2], [-176, -241.5], [-179.6, -230.2], [-187.4, -233]], eyeY + 0.08, eyeY + 0.6, { ...white, bottom: true });
    for (const [e, n] of [[-191.2, -228.6], [-186.5, -224.4], [-179.6, -222.3], [-176.4, -225.9]]) {
      s.add(new THREE.CylinderGeometry(0.34, 0.42, eyeY + 0.4 - (g - 1), 10).translate(e, (eyeY + 0.4 + g - 1) / 2, -n), white);
    }
    s.slab([[-188.3, -241.8], [-178.7, -241.8], [-178.7, -236.6], [-188.3, -236.6]], g - 1, g + 3.3, { color: [0.012, 0.028, 0.045], rough: 0.3 });
    for (const e of [-188.3, -185.1, -181.9, -178.7]) s.slab([[e - 0.2, -236.7], [e + 0.2, -236.7], [e + 0.2, -236.2], [e - 0.2, -236.2]], g - 1, g + 3.3, white);
    s.slab([[-189, -236.9], [-178, -236.9], [-178.6, -234.6], [-188.4, -234.6]], g + 2.9, g + 3.3, { ...white, bottom: true });

    // ---- planting on the ribbon terraces and vines spilling over the edges
    const nearest = (e, n) => pts.reduce((best, p, i) => (Math.hypot(p.e - e, p.n - n) < Math.hypot(pts[best].e - e, pts[best].n - n) ? i : best), 0);
    const span = (a, c) => { const i = nearest(...a), j = nearest(...c); return { from: i, count: (j - i + N) % N }; };
    const hedge = (range, reach, floor, tall) => {
      const soft = (a) => a.map((v, i) => (a[(i + N - 1) % N] + v * 2 + a[(i + 1) % N]) / 4);
      const h = soft(Array.from({ length: N }, () => tall * (0.25 + 0.85 * rnd())));
      const w = soft(Array.from({ length: N }, () => rnd() * 0.7));
      const end = range.count;
      const taper = (i) => { const j = (i - range.from + N) % N; return j === 0 || j === end ? 0.15 : 1; };
      for (let k = 0; k < range.count; k += 2) {
        const o = { color: GREEN[Math.floor(rnd() * GREEN.length)], rough: 0.95 };
        sweep(s, pts, (i) => {
          const p = pts[i], y = g + floor(p), d = reach(p) - 0.55 - w[i], t = h[i] * taper(i);
          return [[d, y - 0.05], [d + 0.2, y + t * 0.65], [d - 0.5, y + t], [d - 1.35, y + t * 0.6], [d - 1.55, y - 0.05]];
        }, [o, o, o, o], { from: (range.from + k) % N, count: Math.min(2, range.count - k) });
      }
    };
    const leaf = new THREE.IcosahedronGeometry(1, 0);
    const shrubs = (range, reach, floor, tall) => {
      for (let k = 1; k < range.count - 1; k += 1) {
        if (rnd() < 0.3) continue;
        const p = pts[(range.from + k) % N], d = reach(p) - 1.25 - 0.5 * rnd(), r = 0.4 + 0.4 * rnd() * tall;
        const clump = leaf.clone().scale(r, r * (0.75 + 0.5 * rnd()), r).rotateY(rnd() * 6.3)
          .translate(p.e + p.ne * d, g + floor(p) + tall * 0.55 + r * 0.25, -(p.n + p.nn * d));
        s.add(clump, { color: GREEN[Math.floor(rnd() * GREEN.length)], rough: 0.95 });
      }
    };
    const low = [(p) => p.d1, (p) => 3.86 + p.lift];
    const mid = [(p) => p.d2 * 0.75, (p) => 6.0 + p.lift * 0.6];
    const beds = [
      [[-235, -315], [-189, -278], low, 1.25], // pool side of the west lobe
      [[-163, -259], [-121, -256], low, 1.25], // pool side of the east lobe
      [[-111, -240], [-130, -220], low, 1.0],
      [[-137, -218], [-163, -223], low, 1.1], // north faces either side of the entrance
      [[-199, -232], [-243, -265], low, 1.2],
      [[-249, -280], [-244, -308], low, 0.9],
      [[-226, -315], [-197, -293], mid, 0.8],
      [[-131, -262], [-113, -246], mid, 0.8],
      [[-208, -231], [-236, -252], mid, 0.75],
      [[-132, -219], [-150, -218], mid, 0.65],
    ];
    for (const [from, to, level, tall] of beds) {
      const range = span(from, to);
      hedge(range, ...level, tall);
      shrubs(range, ...level, tall);
    }

    const vines = (range, reach, top, drop) => {
      // many narrow ragged strands, each just proud of the ribbon face
      for (let k = 0; k < range.count; k++) {
        const i = (range.from + k) % N, a = pts[i], c = pts[(i + 1) % N];
        const at = (f, out, y) => {
          const ne = a.ne + (c.ne - a.ne) * f, nn = a.nn + (c.nn - a.nn) * f, d = reach(a) + (reach(c) - reach(a)) * f + out;
          return V(a.e + (c.e - a.e) * f + ne * d, a.n + (c.n - a.n) * f + nn * d, g + top(a) + (top(c) - top(a)) * f + y);
        };
        for (let j = 0; j < 3; j++) {
          const f0 = j / 3, f1 = (j + 1) / 3, len = drop * (0.12 + 1.2 * rnd() * rnd()), mid = (f0 + f1) / 2 + (rnd() - 0.5) * 0.2;
          const o = { color: GREEN[Math.floor(rnd() * GREEN.length)], rough: 0.95 };
          const A = at(f0, 0.2, 0.08), B = at(f1, 0.2, 0.08), T = at(mid, 0.14, -len), L = at(f0, 0.16, -len * 0.3), R = at(f1, 0.16, -len * 0.3);
          s.tri(A, L, T, o); s.tri(A, T, B, o); s.tri(B, T, R, o);
          const C = at(f1, -0.55, 0.24), D = at(f0, -0.55, 0.24);
          s.tri(A, B, C, o); s.tri(A, C, D, o);
        }
      }
    };
    vines(span([-141, -263], [-119, -255]), (p) => p.d1, (p) => 3.84 + p.lift, 2.3);
    vines(span([-220, -312], [-203, -298]), (p) => p.d1, (p) => 3.84 + p.lift, 1.8);
    vines(span([-232, -246], [-244, -268]), (p) => p.d1, (p) => 3.84 + p.lift, 1.6);
    vines(span([-148, -218], [-157, -220]), (p) => p.d1, (p) => 3.84 + p.lift, 1.2);
  }

  // ---- around the building (not clickable)
  // planted link bridge from the west end to the tower podium
  const gw = groundAt(-262, -281);
  scenery.slab([[-286, -286.5], [-244.5, -285.6], [-244.5, -277], [-286, -277.8]], gw + 6.4, gw + 7.3, { color: WHITE, rough: 0.55, bottom: true });
  scenery.cap([[-286, -285], [-244.5, -284.1], [-244.5, -278.5], [-286, -279.3]], gw + 7.36, { color: GREEN[1], rough: 0.95 });
  for (const e of [-262, -276]) scenery.add(new THREE.CylinderGeometry(0.6, 0.6, 7.6, 10).translate(e, gw + 2.7, 281.8), { color: WHITE, rough: 0.6 });

  // two broad steps and a pale apron under the entrance canopy
  const ge = groundAt(-183.6, -228);
  for (const [k, lift] of [[1.12, 0.2], [0.92, 0.4]]) {
    const step = ellipse(-183.8, -229.5, 10.8 * k, 7 * k, 20, 40).map((p) => [p.e, p.n]);
    scenery.slab(step, ge - 0.6, ge + lift, { color: [0.3, 0.27, 0.23], rough: 0.9 });
  }

  // brick-red forecourt on the east side, towards the commercial street
  const plaza = [[-104, -262], [-98.5, -250], [-99, -234], [-104, -216], [-113, -204], [-130, -200.5], [-147, -206], [-146, -213.5], [-133, -215], [-120, -219], [-110, -227], [-105.5, -238], [-106.5, -251]];
  scenery.cap(plaza, (i, p) => groundAt(p.x, p.y) + 0.22, { color: PAVE, rough: 0.85 });

  // two small hexagonal garden pavilions between the waist and the pool
  for (const [e, n, r] of [[-174.8, -274.5, 3.2], [-161.5, -272.8, 2.7]]) {
    const y = groundAt(e, n);
    const hex = geom2d.ring(Array.from({ length: 6 }, (_, i) => [e + r * Math.cos((i * Math.PI) / 3), n + r * Math.sin((i * Math.PI) / 3)]));
    const core = geom2d.scale(hex, 0.68);
    scenery.wall(hex, y - 0.5, y + 1.0, { color: WHITE, rough: 0.6 });
    scenery.cap(hex, y + 1.0, { color: WHITE, rough: 0.6, holes: [core] });
    scenery.wall(core, y + 0.55, y + 1.0, { color: WHITE, rough: 0.6, inward: true });
    scenery.cap(core, y + 0.55, { color: GREEN[0], rough: 0.95 });
  }
}
