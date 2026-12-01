// North Court: a comb of four-storey wings off an east spine, a low hall and small wings to the west (record A),
// two halls with pale green roofs (B, C), and the sports ground and pool beside them.
// Plan positions were read from a 2021 drone view fitted to the footprints; everything is [east, north] in metres.
import * as THREE from 'three';

export const match = (b) => b.label === 'North Court';

const WHITE = [0.79, 0.79, 0.76];
const TRIM = [0.62, 0.63, 0.62];
const SHADE = [0.2, 0.22, 0.23];
const PAVE = [0.46, 0.43, 0.37];
const PAVE_L = [0.6, 0.58, 0.53];
const GREEN = [0.085, 0.19, 0.035];
const LEAF = [[0.04, 0.12, 0.022], [0.065, 0.165, 0.028], [0.1, 0.2, 0.035]];
const RED = [0.3, 0.022, 0.028];
const MINT = [0.31, 0.72, 0.57];
const HALL_ROOF = [0.7, 0.58, 0.55];
const GLASS = { color: [0.022, 0.05, 0.095], rough: 0.14, metal: 0.2 };
// the deep north ribbons read as navy in the footage: kept matt so the sky does not wash them out
const NAVY = { color: [0.014, 0.027, 0.07], rough: 0.5, metal: 0.1 };
const WINDOW = { color: [0.05, 0.095, 0.16], rough: 0.3, metal: 0.15 };

const rect = (e0, e1, n0, n1) => [[e0, n0], [e1, n0], [e1, n1], [e0, n1]];

/**
 * Small drawing helpers bound to one surface; heights are metres above g.
 * Walls and boxes are built from tri() and add(), not wall()/slab(): those give vertex normals that point inward,
 * which lights the wrong side and washes out dark glazing.
 */
function pen(s, g, geom2d) {
  const quad = (a, b, y0, y1, o) => {
    const A = new THREE.Vector3(a[0], g + y0, -a[1]), B = new THREE.Vector3(b[0], g + y0, -b[1]);
    const C = new THREE.Vector3(b[0], g + y1, -b[1]), D = new THREE.Vector3(a[0], g + y1, -a[1]);
    s.tri(A, B, C, o); s.tri(A, C, D, o);
  };
  const p = {
    box(e0, e1, n0, n1, y0, y1, color, o = {}) {
      const geo = new THREE.BoxGeometry(e1 - e0, y1 - y0, n1 - n0).translate((e0 + e1) / 2, g + (y0 + y1) / 2, -(n0 + n1) / 2);
      s.add(geo, { color, ...o });
    },
    flat(ring, y, color, o = {}) { s.cap(ring, g + y, { color, ...o }); },
    plane(e0, e1, n0, n1, y, color, o = {}) { s.cap(rect(e0, e1, n0, n1), g + y, { color, ...o }); },
    /** One wall face from a to b; it faces to the right of the walking direction. */
    face(a, b, y0, y1, o = {}) { quad(a, b, y0, y1, { color: WHITE, ...o }); },
    /** White wall with rows of windows between slim piers, on the same side convention as face(). */
    windows(a, b, y0, y1, { floor = 4, bay = 5.2, pier = 0.8 } = {}) {
      quad(a, b, y0, y1, { color: WHITE });
      const dx = b[0] - a[0], dn = b[1] - a[1], L = Math.hypot(dx, dn);
      const ox = (dn / L) * 0.12, on = (-dx / L) * 0.12; // just proud of the wall
      const at = (d) => [a[0] + (dx * d) / L + ox, a[1] + (dn * d) / L + on];
      const k = Math.max(1, Math.round((L - 1.2) / bay)), w = (L - 1.2) / k;
      for (let y = Math.max(0, y0); y + 3 <= y1; y += floor) {
        for (let i = 0; i < k; i++) quad(at(0.6 + i * w + pier / 2), at(0.6 + (i + 1) * w - pier / 2), y + 1.35, y + 3.15, WINDOW);
      }
    },
    parapet(ring, y0, y1, t = 0.5, color = WHITE) {
      const outer = geom2d.ring(ring), inner = geom2d.offset(outer, -t);
      for (let i = 0; i < outer.length; i++) {
        const j = (i + 1) % outer.length;
        quad([outer[i].x, outer[i].y], [outer[j].x, outer[j].y], y0, y1, { color });
        quad([inner[j].x, inner[j].y], [inner[i].x, inner[i].y], y0, y1, { color });
      }
      s.cap(outer, g + y1, { color, holes: [inner] });
    },
    crown(e, n, y, r, color) {
      const geo = new THREE.IcosahedronGeometry(r, 0).scale(1, 0.8, 1).translate(e, g + y, -n);
      s.add(geo, { color, rough: 0.95 });
    },
    /** Tree standing on a floor at height y. */
    tree(e, n, y, r, rand) {
      p.box(e - 0.2, e + 0.2, n - 0.2, n + 0.2, y, y + r, [0.16, 0.09, 0.04]);
      p.crown(e, n, y + r * 1.5, r, LEAF[(rand() * LEAF.length) | 0]);
    },
    planter(e0, e1, n0, n1, y, rand, bushes = 0) {
      p.box(e0, e1, n0, n1, y, y + 0.55, GREEN, { rough: 1 });
      for (let i = 0; i < bushes; i++) {
        const r = 0.65 + rand() * 0.45;
        p.crown(e0 + 0.6 + rand() * Math.max(0.1, e1 - e0 - 1.2), n0 + 0.6 + rand() * Math.max(0.1, n1 - n0 - 1.2), y + 0.55 + r * 0.55, r, LEAF[(rand() * LEAF.length) | 0]);
      }
    },
    /** Covered walk: thin roof on a row of posts, running along the longer side of the rectangle. */
    walk(e0, e1, n0, n1, y, { color = WHITE, step = 6, base = 0 } = {}) {
      p.box(e0, e1, n0, n1, y, y + 0.45, color);
      const alongE = e1 - e0 > n1 - n0, L = alongE ? e1 - e0 : n1 - n0, k = Math.max(1, Math.round(L / step));
      for (let i = 0; i <= k; i++) {
        const t = 0.4 + (i / k) * (L - 0.8);
        for (const side of [0.35, (alongE ? n1 - n0 : e1 - e0) - 0.35]) {
          const e = alongE ? e0 + t : e0 + side, n = alongE ? n0 + side : n0 + t;
          p.box(e - 0.18, e + 0.18, n - 0.18, n + 0.18, base, y, TRIM);
        }
      }
    },
    /** White roof plant: a row of condenser units. */
    units(e, n, count, y, de, dn) {
      for (let i = 0; i < count; i++) {
        const x = e + de * i, z = n + dn * i;
        p.box(x - 0.9, x + 0.9, z - 0.7, z + 0.7, y, y + 0.9, TRIM);
        p.plane(x - 0.5, x + 0.5, z - 0.4, z + 0.4, y + 0.93, SHADE);
      }
    },
    /** Open pergola: beams across, two rails along. */
    pergola(e0, e1, n0, n1, y) {
      for (let e = e0; e <= e1 - 0.6; e += 2.2) p.box(e, e + 0.6, n0, n1, y + 2.1, y + 2.35, WHITE);
      for (const n of [n0 + 0.2, n1 - 0.6]) p.box(e0, e1, n, n + 0.4, y + 1.85, y + 2.1, WHITE);
      for (const e of [e0 + 0.1, e1 - 0.5]) for (const n of [n0 + 0.2, n1 - 0.6]) p.box(e, e + 0.4, n, n + 0.4, y, y + 1.85, TRIM);
    },
  };
  return p;
}

// ------------------------------------------------------------------ record A
const ROOF = 17.2;

/** One east-west wing: deep dark ribbons to the north, white window bands elsewhere. */
function wing(p, e0, e1, n0, n1, rand, { endW = true } = {}) {
  const g1 = n1 - 1.1; // glass line behind the north slabs
  p.face([e1, g1], [e0, g1], -1, ROOF, NAVY);
  p.windows([e0, n0], [e1, n0], -1, ROOF);
  p.face([e1, n0], [e1, g1], -1, ROOF, { color: WHITE });
  p.face([e0, g1], [e0, n0], -1, ROOF, { color: WHITE });
  for (const y of [4, 8, 12]) p.box(e0, e1, g1, n1, y - 0.1, y + 0.75, WHITE);
  p.box(e0, e1, g1, n1, 15.9, ROOF, WHITE);
  // end frames and slim piers
  if (endW) p.box(e0, e0 + 1.3, g1, n1, -1, ROOF, WHITE);
  p.box(e1 - 1.3, e1, g1, n1, -1, ROOF, WHITE);
  const bays = Math.round((e1 - e0) / 12);
  for (let i = 1; i < bays; i++) {
    const e = e0 + (i / bays) * (e1 - e0);
    p.box(e - 0.22, e + 0.22, g1, g1 + 0.35, -1, 15.9, TRIM);
  }
  // roof: paving, parapet, planted edges
  p.plane(e0, e1, n0, n1, ROOF, PAVE_L);
  p.parapet(rect(e0, e1, n0, n1), ROOF, ROOF + 0.85, 0.55);
  p.planter(e0 + 1, e0 + (e1 - e0) * 0.3, n1 - 3.4, n1 - 0.9, ROOF, rand, 3);
  p.planter(e1 - (e1 - e0) * 0.26, e1 - 1.5, n0 + 0.9, n0 + 3.4, ROOF, rand, 4);
}

function core(p, e0, e1, n0, n1, y = 19.5) {
  p.box(e0, e1, n0, n1, -1, y, WHITE);
  p.parapet(rect(e0, e1, n0, n1), y, y + 0.3, 0.35, TRIM);
  const m = (e0 + e1) / 2;
  p.face([m + 0.7, n1 + 0.08], [m - 0.7, n1 + 0.08], 1, y - 1.4, GLASS);
}

function buildA(p, rand, ring) {
  p.flat(ring, 0.16, [0.4, 0.39, 0.34]);
  // east spine joining the wings
  const se = -671.5, sw = -684, S = 17;
  p.windows([se, 469.5], [se, 600], -1, S);
  p.windows([sw, 600], [sw, 469.5], -1, S);
  p.windows([sw, 469.5], [se, 469.5], -1, S);
  // pilasters on every other window pier of the east front, so they never cut a window
  const bays = Math.round((600 - 469.5 - 1.2) / 5.2), bayW = (600 - 469.5 - 1.2) / bays;
  for (let i = 2; i < bays; i += 2) {
    const n = 470.1 + i * bayW;
    p.box(se - 0.1, se + 0.35, n - 0.38, n + 0.38, -1, S, WHITE);
  }
  p.plane(sw, se, 469.5, 600, S, PAVE_L);
  p.parapet(rect(sw, se, 469.5, 600), S, S + 0.8, 0.55);
  for (const [n0, n1] of [[476, 486], [503, 515], [541, 551], [584, 594]]) p.planter(sw + 1.2, sw + 6, n0, n1, S, rand, 5);
  for (const [n0, n1] of [[492, 499], [524, 531], [570, 577]]) {
    p.box(sw + 3, se - 2, n0, n1, S, S + 2.4, WHITE);
    p.plane(sw + 3.6, se - 2.6, n0 + 0.6, n1 - 0.6, S + 2.43, TRIM);
  }
  p.units(se - 3, 556, 4, S, 0, 3.2);

  // the four wings, north to south
  wing(p, -744.5, -671.5, 599.5, 615.6, rand);
  wing(p, -744, -683.5, 564.5, 581, rand);
  wing(p, -750, -683.5, 520, 536, rand);
  wing(p, -752, -683.5, 469.5, 490, rand);
  // white gable with three narrow slots at the east end of the north wing
  p.box(-678.4, -671.5, 614.5, 615.9, -1, 18.2, WHITE);
  for (const e of [-677, -675.2, -673.4]) p.face([e + 0.7, 615.98], [e, 615.98], 3.5, 16.2, GLASS);

  // stair cores at the west ends
  core(p, -747.1, -741, 601, 608.5);
  core(p, -748.5, -742, 568, 576);
  core(p, -754, -748.5, 523, 532);
  core(p, -756.5, -750.5, 473, 482);

  // red volume on the south wing
  p.box(-751, -729, 486, 495.5, -1, ROOF + 0.35, RED);
  for (const y of [4, 8, 12, 16]) p.box(-749.5, -730.5, 495.5, 495.9, y, y + 0.55, [0.5, 0.2, 0.18]);
  p.face([-731.5, 495.56], [-748.5, 495.56], 1, 3.6, GLASS);
  p.parapet(rect(-751, -729, 486, 495.5), ROOF + 0.35, ROOF + 0.95, 0.5, WHITE);

  // roof houses, pergolas and plant on the wings
  const house = (e0, e1, n0, n1, h = 2.4, color = WHITE) => {
    p.box(e0, e1, n0, n1, ROOF, ROOF + h, color);
    p.plane(e0 + 0.7, e1 - 0.7, n0 + 0.7, n1 - 0.7, ROOF + h + 0.03, TRIM);
  };
  house(-707, -696, 602.5, 611); p.pergola(-722, -709, 601.5, 608, ROOF); p.units(-736, 604, 3, ROOF, 3.2, 0); p.planter(-693, -681, 601, 605, ROOF, rand, 3);
  house(-705, -693, 567, 575.5); p.planter(-718, -707, 567, 574, ROOF, rand, 6); p.pergola(-736, -723, 568, 575, ROOF);
  house(-698, -690, 524, 531, 2.2, RED); house(-731, -723, 522.5, 528.5); p.planter(-721, -702, 523, 527, ROOF, rand, 5); p.units(-742, 527, 3, ROOF, 3.2, 0);
  house(-727, -714, 473.5, 482); p.pergola(-712, -697, 474, 482, ROOF); p.planter(-746, -731, 474, 481, ROOF, rand, 6); p.units(-694, 479, 3, ROOF, 3.2, 0);

  // courtyards between the wings
  for (const [n0, n1] of [[581, 598.4], [536, 563.4], [495.5, 518.9]]) {
    p.plane(-744, -684, n0 - 0.5, n1 + 0.5, 0.3, PAVE);
    const m = (n0 + n1) / 2, d = (n1 - n0) / 2;
    for (const [e0, e1] of [[-734, -718], [-712, -697]]) {
      p.planter(e0, e1, m - d * 0.55, m + d * 0.45, 0.3, rand, 2);
      for (let i = 0; i < 3; i++) p.tree(e0 + 2.5 + i * 5, m + (rand() - 0.5) * d * 0.7, 0.8, 1.9 + rand() * 0.9, rand);
    }
    p.walk(-742.5, -738.5, n0 - 1.4, n1 + 1.4, 4);
    p.walk(-690, -686.5, n0 - 1.4, n1 + 1.4, 4);
    // planted terrace one floor up along the spine
    p.box(-686.5, -683.8, n0 - 1, n1 + 1, 8, 8.7, WHITE);
    p.planter(-686.2, -684.1, n0 + 1, n1 - 1, 8.7, rand, 4);
  }

  // west: low flat-roofed hall with a colonnade to the north
  const hall = [[-804.4, 556], [-756, 556], [-756, 587.6], [-807.7, 587.6]];
  p.face([-756, 584.2], [-807.3, 584.2], -1, 6.6, NAVY);
  p.face(hall[0], hall[1], -1, 6.6);
  p.face(hall[1], [-756, 584.2], -1, 6.6);
  p.face([-807.3, 584.2], hall[0], -1, 6.6);
  for (let e = -806.8; e <= -756.4; e += 7.18) p.box(e - 0.35, e + 0.35, 586.4, 587.2, -1, 6.6, WHITE);
  p.flat(hall, 6.6, SHADE, { down: true });
  const eave = [[-804.6, 555.6], [-755.4, 555.6], [-755.4, 589.4], [-808.4, 589.4]];
  p.parapet(eave, 6.6, 8.5, 0.9);
  p.flat(eave, 8.15, HALL_ROOF);
  p.units(-799, 561, 5, 8.15, 3.4, 0); p.units(-798, 565.5, 4, 8.15, 3.4, 0);
  p.box(-770, -761, 575, 583, 8.15, 9.3, TRIM);

  // clerestory frame and green-roofed range behind the hall
  for (let e = -803; e <= -757; e += 7.6) p.box(e - 0.3, e + 0.3, 552.5, 556, -1, 9.4, WHITE);
  p.box(-803.8, -756, 552, 552.9, 8.9, 9.6, WHITE);
  p.face([-756, 552], [-803.3, 552], -1, 9.2, GLASS);
  p.windows([-804.3, 543], [-756, 543], -1, 9.2);
  p.face([-803.3, 552], [-804.3, 543], -1, 9.2);
  p.face([-756, 543], [-756, 552], -1, 9.2);
  const gr = [[-804.3, 543], [-756, 543], [-756, 552], [-803.3, 552]];
  p.flat(gr, 9.2, [0.13, 0.27, 0.045]);
  p.parapet(gr, 9.2, 9.7, 0.45);

  // dark glass block with a white roof edge
  p.face([-757, 529], [-783, 529], -1, 11.2, NAVY);
  for (const y of [3.6, 7.4]) p.box(-783, -757, 529, 529.5, y, y + 0.6, WHITE);
  p.windows([-783, 515], [-757, 515], -1, 11.2);
  p.face([-757, 515], [-757, 529], -1, 11.2);
  p.face([-783, 529], [-783, 515], -1, 11.2);
  p.plane(-783, -757, 515, 529, 11.2, PAVE_L);
  p.parapet(rect(-783, -757, 515, 529), 11.2, 12, 0.6);
  p.units(-778, 520, 4, 11.2, 4, 0);

  // narrow white wings around the west court
  const low = (e0, e1, n0, n1, h, roof) => {
    p.windows([e0, n0], [e1, n0], -1, h);
    p.windows([e1, n0], [e1, n1], -1, h);
    p.windows([e1, n1], [e0, n1], -1, h);
    p.windows([e0, n1], [e0, n0], -1, h);
    p.plane(e0, e1, n0, n1, h, roof);
    p.parapet(rect(e0, e1, n0, n1), h, h + 0.6, 0.5);
  };
  low(-796.5, -788, 497, 540, 9.2, PAVE_L);
  low(-796.8, -768, 488.5, 497, 8.4, PAVE_L);
  low(-797, -772, 470, 485, 5.4, [0.42, 0.34, 0.23]);
  low(-768, -759, 470, 510, 8.4, PAVE_L);
  p.pergola(-794.5, -774, 473, 481, 5.4);
  p.planter(-767, -760, 492, 508, 8.4, rand, 5);
  p.units(-792, 503, 5, 9.2, 0, 7);
  p.plane(-788, -768, 497, 515, 0.3, PAVE);
  for (const [e, n] of [[-783, 501], [-775, 502], [-779, 509], [-772, 511], [-784, 511]]) p.tree(e, n, 0.3, 2 + rand(), rand);
  p.walk(-757.5, -753.5, 510, 515, 4);
  p.walk(-758, -752, 536, 556, 4);
}

// ------------------------------------------------------------------ record B: the tall hall
function buildB(p, rand) {
  const e0 = -651.4, e1 = -578.4, n0 = 574, n1 = 619.2, D = 16.4;
  // north front: open ground floor, tall dark glazing with fins, white frame
  p.face([e1 - 3, n1 - 2.6], [e0 + 3, n1 - 2.6], -1, 4.4, GLASS);
  p.face([e1 - 2.5, n1 - 0.9], [e0 + 2.5, n1 - 0.9], 4.4, 14.6, NAVY);
  p.box(e0, e0 + 3, n0 + 40, n1, -1, 14.6, WHITE);
  p.box(e1 - 3, e1, n0 + 40, n1, -1, 14.6, WHITE);
  p.box(e0, e1, n1 - 2.6, n1, 4.4, 5.3, WHITE);
  p.box(e0, e1, n1 - 2.6, n1, 14.6, D, WHITE);
  for (let e = e0 + 6; e < e1 - 4; e += 3.4) p.box(e - 0.28, e + 0.28, n1 - 0.9, n1 - 0.25, 8.6, 14.6, WHITE);
  p.box(e0 + 3, e1 - 3, n1 - 0.9, n1 - 0.3, 8.1, 8.6, TRIM);
  for (let e = e0 + 10; e < e1 - 5; e += 11) p.box(e - 0.4, e + 0.4, n1 - 0.9, n1 - 0.1, -1, 4.4, WHITE);
  // other sides
  p.windows([e0, n0], [e1, n0], -1, D);
  p.windows([e1, n0], [e1, n0 + 40], -1, D);
  p.windows([e0, n0 + 40], [e0, n0], -1, D);
  p.face([e1, n0 + 40], [e1, n1 - 2.6], 14.6, D);
  p.face([e0, n1 - 2.6], [e0, n0 + 40], 14.6, D);
  // roof terrace round a raised pale green hall roof
  p.plane(e0, e1, n0, n1, D, PAVE_L);
  p.parapet(rect(e0, e1, n0, n1), D, D + 1, 0.6);
  p.box(-627.4, -596.4, 576.5, 605.5, D, 17.8, WHITE);
  p.plane(-626.6, -597.2, 577.3, 604.7, 17.83, MINT, { rough: 0.7 });
  p.box(-613, -611, 577.3, 604.7, 17.8, 18.15, MINT);
  p.plane(-595.6, -585.4, 576, 604, D + 0.04, HALL_ROOF);
  p.units(-591, 580, 6, D, 0, 3.8);
  for (const [a, b] of [[e0 + 1.2, -642], [-634, -629]]) p.planter(a, b, 577, 603, D, rand, 11);
  p.planter(-584.4, e1 - 1.2, 577, 606, D, rand, 12);
  p.planter(-642, -629, 606.5, 616.5, D, rand, 8);
  p.planter(-596, -580, 608, 616.5, D, rand, 7);
  p.pergola(-626, -608, 608.5, 615.5, D);
  p.planter(-606, -598, 608.5, 614, D, rand, 4);
  for (let i = 0; i < 6; i++) p.tree(-639 + rand() * 2 + (i % 2) * 2, 579 + i * 4.4, D + 0.5, 1.05, rand);
}

// ------------------------------------------------------------------ record C: the lower hall by the pool
function buildC(p, rand) {
  const e0 = -638.4, e1 = -587.4, n0 = 530, n1 = 556.5, D = 13.2;
  // south: open colonnade towards the pool
  p.face([e0, n0 + 3.4], [e1, n0 + 3.4], -1, 5, GLASS);
  for (let e = e0 + 0.5; e <= e1; e += 5) p.box(e - 0.4, e + 0.4, n0 + 0.1, n0 + 0.9, -1, 5, WHITE);
  p.box(e0, e1, n0, n0 + 3.4, 5, 6, WHITE);
  p.face([e0, n0], [e1, n0], 6, D, { color: WHITE });
  for (let e = e0 + 3; e < e1 - 4; e += 5) p.face([e, n0 - 0.1], [e + 3.4, n0 - 0.1], 7.4, 10.2, GLASS);
  p.windows([e1, n1], [e0, n1], -1, D);
  p.windows([e1, n0 + 3.4], [e1, n1], -1, D);
  p.windows([e0, n1], [e0, n0 + 3.4], -1, D);
  p.face([e1, n0], [e1, n0 + 3.4], 5, D);
  p.face([e0, n0 + 3.4], [e0, n0], 5, D);
  p.plane(e0, e1, n0, n1, D, PAVE_L);
  p.parapet(rect(e0, e1, n0, n1), D, D + 0.8, 0.55);
  p.box(-634, -590, 532.4, 554.2, D, 14.2, WHITE);
  p.plane(-633.3, -590.7, 533.1, 553.5, 14.23, MINT, { rough: 0.7 });
  p.box(-613, -611, 533.1, 553.5, 14.2, 14.55, MINT);
  p.planter(e0 + 0.9, -634.8, 533, 553, D, rand, 7);
}

// ------------------------------------------------------------------ outdoors
function outdoors(p, rand) {
  const LINE = [0.78, 0.8, 0.76];
  /** Painted stripe of width w along an axis-parallel line. */
  const line = (ea, na, eb, nb, y, w = 0.4, color = LINE) =>
    p.plane(Math.min(ea, eb) - w / 2, Math.max(ea, eb) + w / 2, Math.min(na, nb) - w / 2, Math.max(na, nb) + w / 2, y, color);
  const frame = (e0, e1, n0, n1, y, w) => {
    line(e0, n0, e1, n0, y, w); line(e0, n1, e1, n1, y, w);
    line(e0, n0 + w, e0, n1 - w, y, w); line(e1, n0 + w, e1, n1 - w, y, w);
  };
  const arc = (ce, cn, r, a0, a1, y, w) => {
    const k = Math.max(4, Math.round(Math.abs(a1 - a0) * 7));
    for (let i = 0; i < k; i++) {
      const t = a0 + ((a1 - a0) * i) / k, u = a0 + ((a1 - a0) * (i + 1)) / k;
      const at = (a, rr) => [ce + Math.cos(a) * rr, cn + Math.sin(a) * rr];
      p.flat([at(t, r - w / 2), at(t, r + w / 2), at(u, r + w / 2), at(u, r - w / 2)], y, LINE);
    }
  };

  // artificial turf with mowing bands
  const W = -654.2, E = -583, S = 367.4, N = 476.3, mid = (W + E) / 2, half = (S + N) / 2;
  const bands = 10, bw = (N - S) / bands;
  for (let i = 0; i < bands; i++) p.plane(W, E, S + i * bw, S + (i + 1) * bw, 0.1, i % 2 ? [0.028, 0.125, 0.045] : [0.04, 0.155, 0.055]);
  const w = W + 3.5, e = E - 3.5, s = S + 4, n = N - 4;
  frame(w, e, s, n, 0.17, 0.5);
  line(w, half, e, half, 0.17, 0.5);
  arc(mid, half, 9.15, 0, Math.PI * 2, 0.17, 0.5);
  for (const [end, dir] of [[s, 1], [n, -1]]) {
    frame(mid - 19, mid + 19, Math.min(end, end + dir * 15), Math.max(end, end + dir * 15), 0.19, 0.4);
    frame(mid - 8, mid + 8, Math.min(end, end + dir * 5), Math.max(end, end + dir * 5), 0.21, 0.35);
    const g = end - dir * 0.4;
    for (const x of [mid - 3.7, mid + 3.7]) p.box(x - 0.15, x + 0.15, g - 0.15, g + 0.15, 0, 2.5, WHITE);
    p.box(mid - 3.85, mid + 3.85, g - 0.15, g + 0.15, 2.35, 2.65, WHITE);
  }

  // straight running lanes along the west side
  p.plane(-664.8, -654.4, 344.2, 465, 0.11, [0.33, 0.045, 0.028]);
  for (let i = 0; i <= 6; i++) { const x = -664.2 + i * 1.53; line(x, 346, x, 463, 0.17, 0.25); }
  for (const y of [352, 452]) line(-664.2, y, -655, y, 0.19, 0.4);
  for (let y = 346; y <= 466; y += 12) p.box(-666.1, -665.7, y - 0.2, y + 0.2, 0, 4.2, TRIM);
  p.box(-666.05, -665.75, 346, 466, 4, 4.25, TRIM);

  // hard courts: four across the south end, five down the east side
  const APRON = [0.25, 0.37, 0.4], PLAY = [0.1, 0.24, 0.34];
  const court = (e0, e1, n0, n1) => {
    p.plane(e0, e1, n0, n1, 0.1, APRON);
    const ns = n1 - n0 > e1 - e0;
    const mx = ns ? 2.6 : 3, my = ns ? 3 : 2.6;
    p.plane(e0 + mx, e1 - mx, n0 + my, n1 - my, 0.13, PLAY);
    frame(e0 + mx, e1 - mx, n0 + my, n1 - my, 0.18, 0.3);
    const ce = (e0 + e1) / 2, cn = (n0 + n1) / 2;
    if (ns) { line(e0 + mx - 0.8, cn, e1 - mx + 0.8, cn, 0.2, 0.35, [0.72, 0.74, 0.74]); line(ce, cn - 6.4, ce, cn + 6.4, 0.2, 0.25); for (const y of [cn - 6.4, cn + 6.4]) line(e0 + mx, y, e1 - mx, y, 0.21, 0.25); }
    else { line(ce, n0 + my - 0.8, ce, n1 - my + 0.8, 0.2, 0.35, [0.72, 0.74, 0.74]); }
  };
  for (const x of [-647.4, -632.6, -617.5, -602.8]) court(x, x + 13, 346, 366.2);
  for (const y of [346.4, 379.1, 411.9, 445.2]) court(-581.2, -565.4, y, y + 31.2);
  court(-584.8, -569.4, 496, 527);

  // tiered seating with a canopy between the pitch and the service lane
  for (let i = 0; i < 3; i++) p.box(-648, -588, 478 + i * 1.8, 479.8 + i * 1.8, 0, 0.5 + i * 0.5, i % 2 ? TRIM : PAVE_L);
  p.box(-648, -588, 483.4, 486.6, 0, 1.6, PAVE_L);
  p.box(-648, -588, 482.2, 487, 4.1, 4.4, [0.5, 0.55, 0.57]);
  for (let x = -647.4; x <= -588.4; x += 7.37) p.box(x - 0.18, x + 0.18, 486.2, 486.6, 1.6, 4.1, WHITE);

  // pool: raised deck, white coping, lane markings
  const pw = -640.7, pe = -591, ps = 499.5, pn = 520.4;
  const deck = rect(-646.5, -586.8, 492.8, 529.9), basin = rect(pw, pe, ps, pn);
  p.flat(deck, 0.45, [0.58, 0.53, 0.43], { holes: [basin] });
  for (let i = 0; i < 4; i++) p.face(deck[i], deck[(i + 1) % 4], -0.2, 0.45, { color: PAVE_L });
  p.parapet(rect(pw - 0.7, pe + 0.7, ps - 0.7, pn + 0.7), 0.45, 0.62, 0.7);
  p.flat(basin, 0.28, [0.015, 0.32, 0.55], { rough: 0.18, metal: 0.1 });
  const lane = (pn - ps) / 8;
  for (let i = 0; i < 8; i++) { const y = ps + lane * (i + 0.5); line(pw + 3, y, pe - 3, y, 0.31, 0.35, [0.004, 0.06, 0.2]); }
  for (let i = 1; i < 8; i++) { const y = ps + lane * i; line(pw + 0.4, y, pe - 0.4, y, 0.33, 0.22, [0.6, 0.72, 0.75]); }
  for (let i = 0; i < 8; i++) p.box(pe + 0.2, pe + 1, ps + lane * (i + 0.5) - 0.4, ps + lane * (i + 0.5) + 0.4, 0.62, 1.05, WHITE);

  // covered links: roof between the two halls, bridge over the lane, walks
  p.walk(-646, -584, 558.5, 572, 12, { color: [0.36, 0.42, 0.46], step: 12 });
  p.box(-671.7, -651.3, 558, 566.5, 4.6, 5.4, WHITE);
  p.box(-671.7, -651.3, 558, 566.5, 8.4, 9, WHITE);
  for (const y of [558, 566.15]) p.box(-671.7, -651.3, y, y + 0.35, 5.4, 6.4, TRIM);
  for (const x of [-668, -663, -655]) for (const y of [558.4, 565.7]) p.box(x - 0.2, x + 0.2, y - 0.2, y + 0.2, 0, 8.4, TRIM);
  // posts only at the ends and clear of the lane, which passes underneath
  p.walk(-671.5, -638.4, 524.5, 528.5, 4.4, { step: 100 });
  for (const x of [-664.4, -655.2]) for (const y of [524.9, 528.1]) p.box(x - 0.18, x + 0.18, y - 0.18, y + 0.18, 0, 4.4, TRIM);
  p.walk(-649.8, -646.6, 528.5, 574, 3.8);

  // a little planting along the open edges
  for (let y = 534; y <= 554; y += 5) p.tree(-584 + rand(), y, 0, 1.6 + rand() * 0.6, rand);
}

export function build({ buildings, part, scenery, groundAt, random, geom2d }) {
  const draw = { A: buildA, B: buildB, C: buildC };
  for (const b of buildings) {
    const fn = draw[b.blk];
    if (!fn) continue;
    const c = geom2d.centroid(b.r[0]);
    fn(pen(part(b), groundAt(c.x, c.y), geom2d), random(b), b.r[0]);
  }
  const first = buildings[0];
  outdoors(pen(scenery, groundAt(-615, 470), geom2d), random({ id: first.id + ':ground' }));
}
