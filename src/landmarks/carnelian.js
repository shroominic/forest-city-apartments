// Carnelian Tower (45 floors, 180 m) and its podium (18 m).
// Read from open photos and drone video: a three-lobed (Y) plan with rounded lobe ends, a flared base that
// tapers to soft shoulders, one projecting cream slab edge per floor with hanging planting (and bougainvillea
// bands), dark blue glass between cream piers, a cantilevered sky terrace on struts at the south-east lobe
// at about two thirds of the height, a mauve-brown penthouse on the north lobe, and a curving white podium
// with ribbon glass, slanted panels and a garden deck.
import * as THREE from 'three';

export const match = (b) => b.label === 'Carnelian Tower' || b.label === 'Carnelian Podium';

// linear RGB
const SLAB = [0.88, 0.83, 0.7];
const SOFFIT = [0.46, 0.41, 0.33];
const PIER = [0.76, 0.69, 0.57];
const TAUPE = [0.4, 0.27, 0.2];
const LEDGE = [0.09, 0.13, 0.065];
const LOUVRE = [0.36, 0.3, 0.23];
const GLASS = [0.25, 0.39, 0.44];
const PANES = [GLASS, GLASS, [0.19, 0.31, 0.37], [0.37, 0.5, 0.54]];
// plain, fairly rough dark glass: glossy glass mirrors the horizon and reads white at this height
const glassy = (color = GLASS) => ({ color, rough: 0.62, metal: 0.08 });
const SLOT = [0.006, 0.009, 0.014];
const WHITE = [0.76, 0.76, 0.72];
const GREENS = [[0.2, 0.31, 0.1], [0.26, 0.39, 0.14], [0.32, 0.45, 0.18], [0.16, 0.26, 0.09]];
const PINK = [[0.42, 0.14, 0.18], [0.33, 0.12, 0.14]];

const V = (x, y) => new THREE.Vector2(x, y);
const dirOf = (bearing) => { const a = ((90 - bearing) * Math.PI) / 180; return V(Math.cos(a), Math.sin(a)); };
const lerpTable = (table, t) => {
  if (t <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    if (t <= table[i][0]) {
      const [a, va] = table[i - 1], [b, vb] = table[i];
      return va + ((vb - va) * (t - a)) / (b - a);
    }
  }
  return table[table.length - 1][1];
};

// ---------------------------------------------------------------- tower plan
const CENTRE = V(-320, -231);
// counter-clockwise order (north, south-west, south-east); length and half width from the real footprint
const WINGS = [
  { id: 'N', dir: dirOf(5), len: 45.5, half: 13.6 },
  { id: 'SW', dir: dirOf(231), len: 47.5, half: 13.2 },
  { id: 'SE', dir: dirOf(121), len: 43.5, half: 13.8 },
];
// wing length and width against height (0 = podium deck, 1 = main roof)
const LEN = [[0, 1.12], [0.05, 1.07], [0.13, 1.015], [0.28, 0.945], [0.45, 0.885], [0.63, 0.83], [0.8, 0.775], [0.9, 0.735], [0.95, 0.7], [1, 0.65]];
const WID = [[0, 1.06], [0.15, 1.01], [0.45, 0.95], [0.8, 0.9], [0.93, 0.87], [1, 0.82]];
const PIER_FROM = 12, MODULE = 4.3, PIER_W = 1.0;

/**
 * Outline of the tower at height t. `fine` = the wall ring with pier / window / slot segments,
 * `coarse` = the same shape with only the corner points (for slab edges). Both lie on the same lines.
 * kinds[i] belongs to the segment fine[i] -> fine[i+1].
 */
function plan(t, above) {
  const k = lerpTable(LEN, t), kw = lerpTable(WID, t);
  const wings = WINGS.map((w) => ({
    ...w, L: w.len * k * (above && w.id === 'SE' ? 0.9 : 1), w: w.half * kw, n: V(-w.dir.y, w.dir.x),
  }));
  const at = (wg, s, side) => CENTRE.clone().addScaledVector(wg.dir, s).addScaledVector(wg.n, side);
  const junctions = wings.map((a, i) => {
    const b = wings[(i + 1) % 3];
    const p = at(a, 0, a.w), q = at(b, 0, -b.w);
    const cross = a.dir.x * b.dir.y - a.dir.y * b.dir.x;
    const s = ((q.x - p.x) * b.dir.y - (q.y - p.y) * b.dir.x) / cross;
    const J = p.clone().addScaledVector(a.dir, s);
    const turn = Math.PI - Math.acos(a.dir.dot(b.dir));
    const T = 13 * k * Math.tan(turn / 2);
    return { J, sa: s, sb: J.clone().sub(CENTRE).dot(b.dir), T };
  });
  const fine = [], kinds = [], coarse = [], ctags = [];
  const push = (p, kind, tag, corner = true) => {
    fine.push(p); kinds.push(kind);
    if (corner) { coarse.push(p); ctags.push(tag); }
  };
  wings.forEach((wg, i) => {
    const jIn = junctions[(i + 2) % 3], jOut = junctions[i];
    const rc = Math.min(wg.w * 0.72, 10);
    const end = wg.L - rc;
    const s0 = Math.min(jIn.sb + jIn.T, end - 1.2), s1 = Math.min(jOut.sa + jOut.T, end - 1.2);
    // straight side: fixed pier positions, so the piers run straight up the whole tower
    const side = (from, to, sign) => {
      const cuts = [from];
      const lo = Math.min(from, to), hi = Math.max(from, to), inner = [];
      for (let m = 0; m < 12; m++) for (const s of [PIER_FROM + m * MODULE, PIER_FROM + m * MODULE + PIER_W]) if (s > lo + 0.25 && s < hi - 0.25) inner.push(s);
      if (from > to) inner.reverse();
      cuts.push(...inner, to);
      for (let c = 0; c < cuts.length - 1; c++) {
        const mid = (cuts[c] + cuts[c + 1]) / 2 - PIER_FROM;
        const m = Math.floor(mid / MODULE), f = mid - m * MODULE;
        let kind = f < PIER_W ? 'p' : ((m % 3) + 3) % 3 === 1 ? 'l' : 'g';
        if (mid < 0) kind = 'g';
        push(at(wg, cuts[c], sign * wg.w), kind, wg.id, c === 0);
      }
    };
    side(s0, end, -1);
    const solid = above && wg.id === 'SE';
    // right corner, flat end with the vertical slot, left corner
    const a0 = Math.atan2(-wg.n.y, -wg.n.x);
    const cR = at(wg, end, -(wg.w - rc)), cL = at(wg, end, wg.w - rc);
    for (let j = 0; j < 4; j++) {
      const a = a0 + (j / 4) * (Math.PI / 2);
      push(V(cR.x + Math.cos(a) * rc, cR.y + Math.sin(a) * rc), solid && j > 1 ? 't' : 'g', wg.id);
    }
    const half = wg.w - rc;
    const slot = Math.min(1.15, half * 0.32), jamb = Math.min(0.8, half * 0.22);
    push(at(wg, wg.L, -half), solid ? 't' : 'g', wg.id);
    push(at(wg, wg.L, -slot - jamb), 'p', wg.id, false);
    push(at(wg, wg.L, -slot), 's', wg.id, false);
    push(at(wg, wg.L, slot), 'p', wg.id, false);
    push(at(wg, wg.L, slot + jamb), solid ? 't' : 'g', wg.id, false);
    const a1 = Math.atan2(wg.dir.y, wg.dir.x);
    for (let j = 0; j < 4; j++) {
      const a = a1 + (j / 4) * (Math.PI / 2);
      push(V(cL.x + Math.cos(a) * rc, cL.y + Math.sin(a) * rc), solid && j < 2 ? 't' : 'g', wg.id);
    }
    side(end, s1, 1);
    // concave fold into the next wing
    const next = wings[(i + 1) % 3];
    const s2 = Math.min(jOut.sb + jOut.T, next.L - Math.min(next.w * 0.72, 10) - 1.2);
    const P1 = at(wg, s1, wg.w), P2 = at(next, s2, -next.w), J = jOut.J;
    for (let j = 0; j < 5; j++) {
      const u = j / 5, v = 1 - u;
      push(V(v * v * P1.x + 2 * v * u * J.x + u * u * P2.x, v * v * P1.y + 2 * v * u * J.y + u * u * P2.y), j === 2 ? 'p' : 'g', 'fold');
    }
    push(P2, 'g', wg.id);
    fine.pop(); kinds.pop(); coarse.pop(); ctags.pop(); // the next wing starts at this point
  });
  return { fine, kinds, coarse, ctags, wings, at };
}

export function build({ buildings, part, scenery, groundAt, random, geom2d }) {
  const tower = buildings.find((b) => b.label === 'Carnelian Tower');
  const podium = buildings.find((b) => b.label === 'Carnelian Podium');
  const ref = podium || tower;
  const c0 = geom2d.centroid(ref.r[0]);
  const g = groundAt(c0.x, c0.y);
  if (tower) buildTower(part(tower), g, random(tower), geom2d);
  if (podium) buildPodium(part(podium), scenery, g, random(podium), geom2d, podium);
}

// ---------------------------------------------------------------- helpers
const W = (p, y) => new THREE.Vector3(p.x, y, -p.y);
const quad = (api, a, b, c, d, o) => { api.tri(a, b, c, o); api.tri(a, c, d, o); };
const outwardOf = (p, q) => { const d = q.clone().sub(p).normalize(); return V(d.y, -d.x); };

/** A hanging clump of planting along one edge: a ragged curtain plus the bush on top. */
function clump(api, p, q, y, drop, color, rnd, depth = 0.9) {
  const n = outwardOf(p, q);
  const pa = p.clone().addScaledVector(n, 0.28), qa = q.clone().addScaledVector(n, 0.28);
  const t1 = y + 0.15 + rnd() * 0.55, t2 = y + 0.15 + rnd() * 0.55;
  const d1 = y - drop * (0.35 + rnd() * 0.5), d2 = y - drop * (0.35 + rnd() * 0.5);
  const o = { color, rough: 0.95 };
  const at = 0.15 + rnd() * 0.7;
  const mid = W(pa.clone().lerp(qa, at).addScaledVector(n, 0.2), d1 + (d2 - d1) * at - drop * (rnd() * 0.6 - 0.2));
  const A = W(pa, d1), B = W(qa, d2), C = W(qa, t2), D = W(pa, t1);
  api.tri(A, mid, D, o); api.tri(mid, C, D, { ...o, color: color.map((v) => v * 1.3) }); api.tri(mid, B, C, { ...o, color: color.map((v) => v * 0.75) });
  const pb = p.clone().addScaledVector(n, -depth), qb = q.clone().addScaledVector(n, -depth);
  quad(api, W(pa, t1), W(qa, t2), W(qb, y + 0.12), W(pb, y + 0.12), o);
}

// ---------------------------------------------------------------- tower
function buildTower(api, g, rnd, geom2d) {
  const DECK = g + 17, FIRST = g + 22, FH = 4, FLOORS = 37, ROOF = FIRST + FLOORS * FH; // roof at 170 m
  const TERRACE = 21; // floor that carries the sky terrace (about 110 m)
  const tOf = (y) => (y - DECK) / (ROOF - DECK);
  const stone = { color: SLAB, rough: 0.75 };
  const styles = {
    p: { color: PIER, rough: 0.8 },
    t: { color: TAUPE, rough: 0.8 },
    l: { color: LOUVRE, rough: 0.7 },
    s: { color: SLOT, rough: 0.5 },
  };
  const plans = [];
  for (let f = 0; f <= FLOORS; f++) {
    const y = FIRST + Math.min(f, FLOORS - 0.4) * FH;
    plans.push(plan(tOf(y), f > TERRACE));
  }

  // below the deck (inside the podium), then the recessed double-height garden lobby above it
  const base = plan(0, false);
  const baseOut = geom2d.offset(base.coarse, 0.5);
  api.wall(baseOut, g - 1, DECK + 0.5, { color: WHITE, rough: 0.7 });
  const lobby = geom2d.offset(base.coarse, -2.6);
  api.loft(baseOut, DECK + 0.5, lobby, DECK + 0.5, { color: [0.3, 0.25, 0.17] });
  api.wall(lobby, DECK + 0.5, FIRST - 0.75, glassy());
  const firstOut = geom2d.offset(plans[0].coarse, 0.95);
  api.loft(lobby, FIRST - 0.75, firstOut, FIRST - 0.75, { color: SOFFIT });
  api.wall(firstOut, FIRST - 0.75, FIRST, stone);
  api.loft(firstOut, FIRST, plans[0].coarse, FIRST, stone);
  for (let i = 0; i < base.coarse.length; i += 3) { // columns of the lobby
    const p = geom2d.offset(base.coarse, -0.5)[i];
    const col = new THREE.BoxGeometry(0.8, FIRST - DECK - 1.25, 0.8);
    col.translate(p.x, (DECK + FIRST - 0.25) / 2 - 0.25, -p.y);
    api.add(col, { color: PIER });
  }

  // floors: glass and piers, then the projecting slab edge (soffit, face, ledge)
  for (let f = 0; f < FLOORS; f++) {
    const P = plans[f], y = FIRST + f * FH, wallTop = y + 3.3, top = y + FH;
    const n = P.fine.length;
    for (let i = 0; i < n; i++) {
      const a = P.fine[i], b = P.fine[(i + 1) % n];
      if (a.distanceTo(b) < 0.05) continue;
      const kind = P.kinds[i];
      const st = kind === 'g' ? glassy(PANES[(rnd() * PANES.length) | 0]) : styles[kind];
      api.loft([a, b], y, [a, b], wallTop, { ...st, open: true });
    }
    const outer = geom2d.offset(P.coarse, 0.95);
    api.loft(P.coarse, wallTop, outer, wallTop, { color: SOFFIT });
    api.wall(outer, wallTop, top, stone);
    const next = f === FLOORS - 1 ? P.coarse : plans[f + 1].coarse;
    api.loft(outer, top, next, top, { color: LEDGE, rough: 0.9 });
    plant(api, outer, P.ctags, f, top, rnd, FLOORS);
    lamps(api, outer, P.ctags, wallTop, rnd);
  }

  roofAndCrown(api, geom2d, plans[FLOORS - 1], ROOF, g, rnd);
  terrace(api, plans[TERRACE], FIRST + TERRACE * FH, rnd);
}

/**
 * Small lamps on the slab edge: two on the rounded end of every lobe and one in every fold. They use the
 * shader window surface, so they are small dark fittings by day and glow warm at night, like the string of
 * lights up the real tower.
 */
function lamps(api, outer, tags, y, rnd) {
  const n = outer.length;
  let run = [];
  for (let i = 0; i <= n; i++) {
    const tag = tags[i % n];
    if (i < n && run.length && tag === tags[run[0]]) { run.push(i); continue; }
    if (run.length) {
      const picks = tags[run[0]] === 'fold' ? [0.5] : [0.3, 0.7];
      for (const at of picks) {
        // middle segment of the fold, or the rounded corners of the lobe end
        const k = run[Math.min(run.length - 1, Math.floor(run.length * at))], p = outer[k], q = outer[(k + 1) % n];
        const L = p.distanceTo(q);
        if (L < 0.4) continue;
        const off = outwardOf(p, q).multiplyScalar(0.07), half = q.clone().sub(p).setLength(Math.min(0.8, L / 2));
        const m = p.clone().lerp(q, 0.5).add(off), a = m.clone().sub(half), b = m.clone().add(half);
        api.loft([a, b], y + 0.07, [a, b], y + 0.63, { facade: 'windows', color: SLAB, vBase: 1.2, seed: rnd(), open: true });
      }
    }
    run = [i];
  }
}

// planting on the slab edges: dense on the lower floors, stripes on alternate floors, bougainvillea bands
function plant(api, ring, tags, f, y, rnd, floors) {
  if (f >= floors - 2) return;
  const t = f / floors;
  let dense = f % 2 ? 0.8 : 0.28;
  if (t < 0.14) dense = 0.85;
  else if (t > 0.68) dense = f % 2 ? 0.62 : 0.16;
  const pinkFloor = [19, 26].includes(f); // only a few touches of bougainvillea
  let on = false, color = GREENS[0];
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n], L = a.distanceTo(b);
    if (L < 0.5) continue;
    const steps = Math.max(1, Math.round(L / 4));
    for (let j = 0; j < steps; j++) {
      if (rnd() < 0.5) {
        on = rnd() < dense;
        const pink = pinkFloor && (tags[i] === 'SE' || tags[i] === 'fold' || tags[i] === 'N') && rnd() < 0.18;
        color = pink ? PINK[(rnd() * PINK.length) | 0] : GREENS[(rnd() * GREENS.length) | 0];
        if (pink) on = true;
      }
      if (!on) continue;
      const p = a.clone().lerp(b, j / steps), q = a.clone().lerp(b, (j + 1) / steps);
      clump(api, p, q, y, color === PINK[0] || color === PINK[1] ? 0.7 + rnd() * 0.6 : 0.8 + rnd() * 1.3, color, rnd);
    }
  }
}

function roofAndCrown(api, geom2d, P, ROOF, g, rnd) {
  const ring = P.coarse;
  const lip = geom2d.offset(ring, 0.15), inner = geom2d.offset(ring, -0.7);
  api.cap(ring, ROOF, { color: [0.26, 0.21, 0.16], rough: 0.9 });
  api.loft(lip, ROOF, lip, ROOF + 1.3, { color: SLAB });
  api.loft(inner, ROOF, inner, ROOF + 1.3, { color: SLAB, inward: true });
  api.loft(lip, ROOF + 1.3, inner, ROOF + 1.3, { color: SLAB });
  // the shaggy planted rim
  const n = lip.length;
  for (let i = 0; i < n; i++) {
    const a = lip[i], b = lip[(i + 1) % n], L = a.distanceTo(b);
    if (L < 0.5) continue;
    const steps = Math.max(1, Math.round(L / 3));
    for (let j = 0; j < steps; j++) {
      if (rnd() < 0.3) continue;
      clump(api, a.clone().lerp(b, j / steps), a.clone().lerp(b, (j + 1) / steps), ROOF + 1.25, 0.8, GREENS[(rnd() * 3) | 0], rnd, 0.8);
    }
  }
  // roof garden beds on the two lower lobes
  for (const wg of P.wings) {
    if (wg.id === 'N') continue;
    const bed = [[0.4, -0.62], [0.78, -0.68], [0.9, -0.3], [0.9, 0.3], [0.78, 0.68], [0.4, 0.62]].map(([s, side]) => P.at(wg, wg.L * s, wg.w * side));
    api.cap(bed, ROOF + 0.15, { color: [0.07, 0.16, 0.035] });
  }
  // penthouse crown on the north lobe: mauve-brown block with a pale coping
  const wn = P.wings[0];
  const block = (wg, s0, s1, half, y0, y1, color) => {
    const c = 2.2;
    const r = [
      P.at(wg, s0, -half + c), P.at(wg, s0 + c, -half), P.at(wg, s1 - c, -half), P.at(wg, s1, -half + c),
      P.at(wg, s1, half - c), P.at(wg, s1 - c, half), P.at(wg, s0 + c, half), P.at(wg, s0, half - c),
    ];
    api.wall(r, y0, y1, { color, rough: 0.75 });
    api.cap(r, y1, { color: [0.14, 0.09, 0.065], rough: 0.9 });
    return r;
  };
  const crown = block(wn, wn.L - 21.5, wn.L - 2.6, 10, ROOF, g + 178.8, TAUPE);
  const coping = geom2d.offset(crown, 0.35);
  api.loft(crown, g + 178.8, coping, g + 178.8, { color: SOFFIT });
  api.wall(coping, g + 178.8, g + 180, { color: SLAB });
  api.cap(coping, g + 180, { color: [0.2, 0.13, 0.09], rough: 0.9 });
  // louvre strips on the crown's front
  for (let k = -2; k <= 2; k++) {
    const a = P.at(wn, wn.L - 2.5, k * 2.6 - 0.55), b = P.at(wn, wn.L - 2.5, k * 2.6 + 0.55);
    api.loft([a, b], ROOF + 2, [a, b], g + 176.5, { color: LOUVRE, open: true });
  }
  block(wn, wn.L - 31, wn.L - 21.5, 6, ROOF, g + 175, [0.3, 0.24, 0.2]);
  block(P.wings[2], 8, 17, 4.5, ROOF, g + 173.4, [0.42, 0.38, 0.32]);
}

// the cantilevered sky terrace that wraps the end of the south-east lobe, carried by raking struts
function terrace(api, P, y, rnd) {
  const wg = P.wings[2];
  const deckTop = y + 4.35, deckBot = y + 3.35;
  const outline = (reach, flare, back) => {
    const pts = [];
    const N = 16;
    for (let i = 0; i <= N; i++) {
      const a = -Math.PI / 2 + (i / N) * Math.PI;
      const c = Math.pow(Math.max(0, Math.cos(a)), 0.55), s = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.55);
      pts.push(P.at(wg, wg.L - back + (back + reach) * c, (wg.w - 0.8 + (flare + 0.8) * Math.min(1, c * 1.6)) * s));
    }
    return pts;
  };
  const edge = outline(9, 4, 18);
  const under = outline(4.8, 1.6, 18);
  const keel = deckBot - 1.7;
  api.cap(edge, deckTop, { color: [0.4, 0.33, 0.22] });
  api.cap(under, keel, { color: SOFFIT, down: true });
  api.loft(under, keel, edge, deckBot, { color: [0.4, 0.36, 0.29] }); // curved belly
  api.wall(edge, deckBot, deckTop, { color: WHITE, rough: 0.6 });
  // thin curved canopy over the garden, on slim posts
  const cover = outline(6.5, 2.2, 14);
  api.cap(cover, deckTop + 3.4, { color: WHITE });
  api.cap(cover, deckTop + 3.05, { color: SOFFIT, down: true });
  api.wall(cover, deckTop + 3.05, deckTop + 3.4, { color: WHITE });
  for (const side of [-0.7, 0, 0.7]) {
    const q = P.at(wg, wg.L + 5 - Math.abs(side) * 2, side * wg.w);
    const post = new THREE.BoxGeometry(0.45, 3.2, 0.45);
    post.translate(q.x, deckTop + 1.55, -q.y);
    api.add(post, { color: WHITE });
  }
  // glass balustrade and planting round the rim
  for (let i = 0; i < edge.length - 1; i++) {
    const a = edge[i], b = edge[i + 1];
    if (a.distanceTo(b) < 0.3) continue;
    api.loft([a, b], deckTop, [a, b], deckTop + 0.9, { color: [0.12, 0.22, 0.27], rough: 0.1, metal: 0.3, open: true });
    api.loft([b, a], deckTop, [b, a], deckTop + 0.9, { color: [0.12, 0.22, 0.27], rough: 0.1, metal: 0.3, open: true });
    const steps = Math.max(1, Math.round(a.distanceTo(b) / 2.6));
    for (let j = 0; j < steps; j++) {
      if (rnd() < 0.25) continue;
      clump(api, a.clone().lerp(b, j / steps), a.clone().lerp(b, (j + 1) / steps), deckTop + 0.55, 1.5 + rnd(), GREENS[(rnd() * 3) | 0], rnd, 1.4);
    }
  }
  // struts from the belly down to the facade
  const strut = (from, to) => {
    const d = to.clone().sub(from), len = d.length();
    const geo = new THREE.CylinderGeometry(0.5, 0.35, len, 5, 1, true);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize().negate()));
    const m = from.clone().add(to).multiplyScalar(0.5);
    geo.translate(m.x, m.y, m.z);
    api.add(geo, { color: [0.62, 0.6, 0.53], rough: 0.6 });
  };
  const w = wg.w, L = wg.L;
  const foot = y - 6.5;
  for (const [s, side, fs, fside] of [
    [L + 3.6, -w * 0.62, L + 0.4, -w * 0.36], [L + 4.6, -w * 0.2, L + 0.7, -w * 0.12],
    [L + 4.6, w * 0.2, L + 0.7, w * 0.12], [L + 3.6, w * 0.62, L + 0.4, w * 0.36],
    [L - 6, -w - 1.8, L - 8, -w - 0.2], [L - 6, w + 1.8, L - 8, w + 0.2],
  ]) strut(W(P.at(wg, s, side), deckBot - 1.0), W(P.at(wg, fs, fside), foot));
}

// ---------------------------------------------------------------- podium
function roundRing(ring, cut) {
  const out = [], n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[(i + n - 1) % n], p = ring[i], b = ring[(i + 1) % n];
    const d1 = Math.min(cut, a.distanceTo(p) * 0.45), d2 = Math.min(cut, b.distanceTo(p) * 0.45);
    const p1 = p.clone().add(a.clone().sub(p).setLength(d1)), p2 = p.clone().add(b.clone().sub(p).setLength(d2));
    for (let j = 0; j <= 4; j++) {
      const u = j / 4, v = 1 - u;
      out.push(V(v * v * p1.x + 2 * v * u * p.x + u * u * p2.x, v * v * p1.y + 2 * v * u * p.y + u * u * p2.y));
    }
  }
  return out;
}
const inside = (ring, p) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
};

function buildPodium(api, scenery, g, rnd, geom2d, record) {
  // the real footprint, pushed out a few metres where the flared tower base meets its edge
  const fp = geom2d.ring(record.r[0]);
  const pts = [
    fp[0], fp[1], fp[2], fp[3], fp[4], fp[5], fp[6], fp[7], fp[8], fp[9],
    V(-274, -258), V(-271, -238), V(-289, -224), V(-302, -210), V(-298, -186), V(-303, -174),
    fp[15], fp[16], fp[17], fp[18], fp[19],
  ];
  let ring = roundRing(pts, 13);
  if (THREE.ShapeUtils.area(ring) < 0) ring.reverse();
  // even spacing, keeping the shape
  const even = [];
  let total = 0;
  for (let i = 0; i < ring.length; i++) total += ring[i].distanceTo(ring[(i + 1) % ring.length]);
  const count = Math.round(total / 4.6), step = total / count;
  for (let i = 0, acc = 0, k = 0; i < ring.length && even.length < count; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], L = a.distanceTo(b);
    while (k * step < acc + L && even.length < count) { even.push(a.clone().lerp(b, (k * step - acc) / L)); k++; }
    acc += L;
  }
  ring = even;
  const n = ring.length;
  const R = (d) => geom2d.offset(ring, d);
  const white = { color: WHITE, rough: 0.65 };
  const soffit = { color: [0.34, 0.33, 0.29] };
  const lawn = { color: [0.07, 0.16, 0.033], rough: 0.95 };
  const paving = { color: [0.38, 0.3, 0.2], rough: 0.9 };

  // ground floor: set back, dark shopfronts between white columns
  const gf = R(-2.4);
  for (let i = 0; i < n; i++) {
    const a = gf[i], b = gf[(i + 1) % n];
    api.loft([a, b], g - 1, [a, b], g + 4.6, i % 3 === 0 ? { ...white, open: true } : { ...glassy(), open: true });
  }

  /** Projecting white band from y0 to y1 between the wall below (offset din) and the wall above (offset dnext). */
  const band = (din, dout, y0, y1, dnext) => {
    const o = R(dout);
    api.loft(R(din), y0, o, y0, soffit);
    api.wall(o, y0, y1, white);
    api.loft(o, y1, R(dnext), y1, white);
  };
  // ribbon glass or white wall with long slanted panels, changing along the perimeter
  const zone = (i, shift) => Math.floor(((i + shift) % n) / 9) % 2 === 0;
  const storey = (d, y0, y1, shift) => {
    const r = R(d), rp = R(d + 0.14);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, glass = zone(i, shift);
      api.loft([r[i], r[j]], y0, [r[i], r[j]], y1, glass ? { ...glassy(PANES[(i * 5) % 4]), open: true } : { ...white, open: true });
      if (glass) { // white mullion posts
        const m = r[i].clone().lerp(r[j], 0.5).addScaledVector(outwardOf(r[i], r[j]), 0.1), d = r[j].clone().sub(r[i]).setLength(0.17);
        api.loft([m.clone().sub(d), m.clone().add(d)], y0, [m.clone().sub(d), m.clone().add(d)], y1, { color: [0.4, 0.42, 0.42], open: true });
        continue;
      }
      const k = (((i + shift) % n) % 9);
      if (k === 0 || k === 4 || k === 8) continue;
      // one elongated panel over three segments, ends cut on the slant
      const first = k === 1 || k === 5, last = k === 3 || k === 7;
      const lo = y0 + 0.55, hi = y1 - 0.55;
      const a = rp[i], b = rp[j];
      const a0 = first ? a.clone().lerp(b, 0.55) : a, b1 = last ? a.clone().lerp(b, 0.45) : b;
      quad(api, W(a0, lo), W(b, lo), W(b1, hi), W(a, hi), { color: [0.3, 0.19, 0.115], rough: 0.6 });
    }
  };
  band(-2.4, 0.5, g + 4.6, g + 6.1, -0.7);
  storey(-0.7, g + 6.1, g + 9.7, 3);
  band(-0.7, 0.4, g + 9.7, g + 11.4, -0.7);
  storey(-0.7, g + 11.4, g + 14.6, 12);
  const top = R(0.9), back = R(-0.5);
  api.loft(R(-0.7), g + 14.6, top, g + 14.6, soffit);
  api.wall(top, g + 14.6, g + 18, white);
  api.loft(top, g + 18, back, g + 18, lawn);
  api.loft(back, g + 17, back, g + 18, { ...white, inward: true });
  api.cap(back, g + 17, { color: [0.13, 0.2, 0.07], rough: 0.95 });

  // planting trailing over the parapet and the lower ledges
  for (const [r, y, p, drop] of [[top, g + 18, 0.8, 2.2], [R(0.4), g + 11.4, 0.45, 1.1], [R(0.5), g + 6.1, 0.4, 1.0]]) {
    let on = true;
    for (let i = 0; i < n; i++) {
      if (rnd() < 0.3) on = rnd() < p;
      if (!on) continue;
      clump(api, r[i], r[(i + 1) % n], y, drop * (0.5 + rnd()), GREENS[(rnd() * GREENS.length) | 0], rnd, 1.1);
    }
  }

  // ---- garden deck (not clickable)
  const D = g + 17;
  const towerRing = geom2d.offset(plan(0, false).coarse, 0.5);
  const blob = (cx, cy, rx, ry, rot, y, o) => {
    const pts = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2, k = 1 + 0.14 * Math.sin(a * 3 + cx);
      const x = Math.cos(a) * rx * k, z = Math.sin(a) * ry * k;
      pts.push(V(cx + x * Math.cos(rot) - z * Math.sin(rot), cy + x * Math.sin(rot) + z * Math.cos(rot)));
    }
    scenery.cap(pts, y, o);
    return pts;
  };
  const pools = [[-353, -213, 13, 7.5, 0.75], [-336, -340, 11, 6, -0.7]];
  for (const [x, y, rx, ry, rot] of pools) {
    blob(x, y, rx + 1.5, ry + 1.5, rot, D + 0.12, { color: WHITE });
    blob(x, y, rx, ry, rot, D + 0.24, { color: [0.03, 0.33, 0.42], rough: 0.1, metal: 0.1 });
  }
  // winding paved walks and darker planting beds on the green roof
  const walks = [
    [[-374, -232], [-364, -205], [-340, -183], [-312, -181]],
    [[-376, -262], [-352, -283], [-322, -292], [-300, -306], [-300, -335], [-283, -355], [-262, -366], [-243, -380]],
    [[-352, -283], [-336, -305], [-321, -326], [-310, -347], [-298, -372]],
  ];
  walks.forEach((line, w) => {
    for (let i = 0; i < line.length - 1; i++) {
      const a = V(...line[i]), b = V(...line[i + 1]), d = b.clone().sub(a).normalize(), s = V(-d.y, d.x).multiplyScalar(2);
      scenery.cap([a.clone().sub(s), b.clone().sub(s), b.clone().add(s), a.clone().add(s)], D + 0.14 + 0.012 * (i % 2) + 0.025 * w, paving);
    }
  });
  for (const [x, y, rx, ry, rot] of [
    [-370, -245, 6, 11, 0.4], [-338, -190, 9, 4, 0.6], [-338, -300, 8, 10, 0.2], [-290, -290, 5, 13, 0.5],
    [-318, -318, 8, 11, 0], [-300, -356, 13, 6, -0.75], [-264, -374, 11, 6, -0.75], [-355, -193, 8, 5, 0.2],
  ]) blob(x, y, rx, ry, rot, D + 0.08, { color: [0.045, 0.11, 0.025], rough: 0.95 });
  // pavilions on the long arm towards the sea
  for (const [x, y, w, d] of [[-308, -345, 15, 8], [-278, -362, 17, 9], [-250, -378, 10, 8]]) {
    const dir = dirOf(143), nrm = V(-dir.y, dir.x), c = V(x, y);
    const r = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => c.clone().addScaledVector(dir, (a * w) / 2).addScaledVector(nrm, (b * d) / 2));
    scenery.wall(r, D, D + 3.2, glassy());
    scenery.slab(geom2d.offset(r, 1.3), D + 3.2, D + 3.8, { color: WHITE, bottom: true });
  }
  const deckIn = R(-3.5);
  const free = (p) => inside(deckIn, p) && !inside(towerRing, p)
    && !pools.some(([x, y, rx]) => Math.hypot(p.x - x, p.y - y) < rx + 3)
    && !(p.x > -318 && p.y < -338 && p.y > -384 && rnd() < 0.7);
  const tree = (p, r) => {
    const geo = new THREE.IcosahedronGeometry(r, 0);
    geo.scale(1, 0.75, 1);
    geo.rotateY(rnd() * 6);
    geo.translate(p.x, D + r * 0.75, -p.y);
    scenery.add(geo, { color: GREENS[(rnd() * GREENS.length) | 0], rough: 0.95 });
  };
  const palm = (p, h) => {
    const trunk = new THREE.CylinderGeometry(0.2, 0.32, h, 4, 1, true);
    trunk.translate(p.x, D + h / 2, -p.y);
    scenery.add(trunk, { color: [0.24, 0.2, 0.14] });
    const crown = W(p, D + h + 0.4), turn = rnd() * 6, color = GREENS[1 + ((rnd() * 2) | 0)];
    for (let i = 0; i < 6; i++) {
      const a = turn + (i / 6) * Math.PI * 2;
      const tip = new THREE.Vector3(p.x + Math.cos(a) * 3.4, D + h - 0.9, -p.y + Math.sin(a) * 3.4);
      const l = new THREE.Vector3(p.x + Math.cos(a - 0.42) * 1.9, D + h + 0.5, -p.y + Math.sin(a - 0.42) * 1.9);
      const r = new THREE.Vector3(p.x + Math.cos(a + 0.42) * 1.9, D + h + 0.5, -p.y + Math.sin(a + 0.42) * 1.9);
      for (const [x, y, z] of [[crown, r, tip], [crown, tip, l]]) { scenery.tri(x, y, z, { color }); scenery.tri(x, z, y, { color }); }
    }
  };
  // palms ringing the foot of the tower
  const foot = geom2d.resample(geom2d.offset(towerRing, 3.2), 11);
  for (const p of foot) if (inside(deckIn, p)) palm(p, 5.5 + rnd() * 2.5);
  let planted = 0;
  for (let i = 0; i < 1400 && planted < 140; i++) {
    const p = V(-398 + rnd() * 170, -392 + rnd() * 218);
    if (!free(p)) continue;
    tree(p, 1.4 + rnd() * 1.6);
    planted++;
  }

  // curved drop-off canopy with slim columns on the north-east side
  const arc = (r) => {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const a = ((-4 + (i / 10) * 56) * Math.PI) / 180;
      pts.push(V(-318 + Math.sin(a) * r, -194 + Math.cos(a) * r * 0.95));
    }
    return pts;
  };
  const canopy = arc(30).concat(arc(21.5).reverse());
  scenery.slab(canopy, g + 5.2, g + 5.9, { color: WHITE, bottom: true });
  for (const p of arc(28.2).filter((_, i) => i % 2 === 0)) {
    const col = new THREE.CylinderGeometry(0.3, 0.3, 6.2, 6, 1, true);
    col.translate(p.x, g + 2.1, -p.y);
    scenery.add(col, { color: WHITE });
  }
}
