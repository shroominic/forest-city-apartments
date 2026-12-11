import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { GROUND_Y, strHash } from './geo.js';
import { hAt } from './terrain.js';
import { addBuildingCells, buildingCells } from './building-cells.js';

// kind: 0 generic, 1 tower, 2 house, 3 industrial, 4 commercial/hotel/school, 5 shed/roof, 6 curtain-wall tower, 7 ribbon facade
function kindOf(b) {
  if (b.st === 'carnelian') return 6;
  if (b.st === 'ribbon' || b.st === 'hotel' || b.st === 'gallery') return 7;
  if (b.st === 'villa') return 2;
  if (b.k === 'roof') return 5;
  if (b.k === 'industrial') return 3;
  if (b.h >= 40) return 1;
  if (b.k === 'commercial' || b.k === 'hotel' || b.k === 'school' || b.k === 'civic') return 4;
  if (b.k === 'residential' || b.hip) return 2;
  return 0;
}
const WALLS = {
  0: [[0.66, 0.63, 0.58], [0.6, 0.59, 0.56], [0.7, 0.65, 0.57]],
  1: [[0.62, 0.58, 0.5], [0.52, 0.54, 0.51], [0.66, 0.58, 0.46], [0.46, 0.5, 0.5]],
  2: [[0.76, 0.68, 0.55], [0.68, 0.63, 0.55], [0.78, 0.73, 0.65]],
  3: [[0.8, 0.82, 0.84], [0.74, 0.78, 0.82], [0.86, 0.86, 0.84], [0.7, 0.74, 0.76]],
  4: [[0.8, 0.84, 0.86], [0.86, 0.84, 0.8], [0.74, 0.8, 0.84]],
  5: [[0.7, 0.7, 0.7]],
  6: [[0.5, 0.54, 0.58]],
  7: [[0.8, 0.8, 0.77]],
};
const ROOFS = {
  0: [[0.62, 0.62, 0.6], [0.55, 0.56, 0.56]],
  1: [[0.7, 0.71, 0.69], [0.66, 0.67, 0.66]],
  2: [[0.42, 0.3, 0.25], [0.36, 0.33, 0.33], [0.47, 0.34, 0.27], [0.33, 0.3, 0.3]],
  3: [[0.72, 0.75, 0.78], [0.6, 0.66, 0.72], [0.8, 0.8, 0.78], [0.55, 0.6, 0.58]],
  4: [[0.6, 0.62, 0.63], [0.66, 0.66, 0.64]],
  5: [[0.6, 0.62, 0.64]],
  6: [[0.34, 0.36, 0.38]],
  7: [[0.74, 0.74, 0.72]],
};
const VILLA_WALL = [[0.76, 0.72, 0.63], [0.69, 0.66, 0.59], [0.8, 0.78, 0.72]];
const VILLA_ROOF = [[0.085, 0.095, 0.11], [0.13, 0.125, 0.12], [0.23, 0.2, 0.17]];

function assembleBuildings(data, landmarks, low) {
  let P, N, UV, C, M, I;
  const parts = [];
  let vertexCount = 0, indexCount = 0;
  const ranges = []; // [firstIndex, lastIndex, building]
  const boxes = []; // per range: minX, minY, minZ, maxX, maxY, maxZ (ray prefilter for hover)
  const v2 = (r) => { const a = []; for (let i = 0; i < r.length; i += 2) a.push(new THREE.Vector2(r[i], r[i + 1])); return a; };
  const push = (x, y, z, nx, ny, nz, u, v, c, seed, kind, roof, h) => {
    P.push(x, y, z); N.push(nx, ny, nz); UV.push(u, v); C.push(c[0], c[1], c[2]); M.push(seed, kind, roof, h);
    return P.length / 3 - 1;
  };
  const walls = (rings, y0, y1, c, seed, kind, vBase = 0) => {
    for (const ring of rings) {
      const n = ring.length;
      let u = 0;
      for (let i = 0; i < n; i++) {
        const a = ring[i], b = ring[(i + 1) % n];
        const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
        if (L < 0.05) continue;
        const nx = dy / L, nn = -dx / L; // right of travel = outward (outer CCW, holes CW)
        const i0 = push(a.x, y0, -a.y, nx, 0, -nn, u, vBase, c, seed, kind, 0, y1 - y0);
        const i1 = push(b.x, y0, -b.y, nx, 0, -nn, u + L, vBase, c, seed, kind, 0, y1 - y0);
        const i2 = push(b.x, y1, -b.y, nx, 0, -nn, u + L, vBase + (y1 - y0), c, seed, kind, 0, y1 - y0);
        const i3 = push(a.x, y1, -a.y, nx, 0, -nn, u, vBase + (y1 - y0), c, seed, kind, 0, y1 - y0);
        I.push(i0, i1, i2, i0, i2, i3);
        u += L;
      }
    }
  };
  const cap = (contour, holes, yOf, c, seed, kind, roofFlag) => {
    const tris = THREE.ShapeUtils.triangulateShape(contour, holes);
    const all = contour.concat(...holes);
    const base = P.length / 3;
    for (let i = 0; i < all.length; i++) {
      const p = all[i];
      push(p.x, yOf(i), -p.y, 0, 1, 0, p.x, p.y, c, seed, kind, roofFlag, 0);
    }
    for (const t of tris) {
      const a = all[t[0]], b = all[t[1]], cc = all[t[2]];
      const cr = (b.x - a.x) * (cc.y - a.y) - (b.y - a.y) * (cc.x - a.x);
      if (cr > 0) I.push(base + t[0], base + t[1], base + t[2]); else I.push(base + t[0], base + t[2], base + t[1]);
    }
  };

  const centroid = (ring) => ring.reduce((a, p) => a.add(p), new THREE.Vector2()).multiplyScalar(1 / ring.length);
  const scaleRing = (ring, k) => { const c = centroid(ring); return ring.map((p) => p.clone().sub(c).multiplyScalar(k).add(c)); };
  // Carnelian Tower: flared base, gentle waist, cantilevered sky terrace at about 2/3, recessed crown (from open photos)
  const loft = (r0, r1, a, b, c, seed, kind) => {
    const n = r0.length;
    let u = 0;
    for (let i = 0; i < n; i++) {
      const p = r0[i], q = r0[(i + 1) % n], P1 = r1[i], Q1 = r1[(i + 1) % n];
      const L = p.distanceTo(q);
      if (L < 0.05) continue;
      const nx = (q.y - p.y) / L, ny = -(q.x - p.x) / L;
      const i0 = push(p.x, a, -p.y, nx, 0, -ny, u, a - GROUND_Y, c, seed, kind, 0, b - a);
      const i1 = push(q.x, a, -q.y, nx, 0, -ny, u + L, a - GROUND_Y, c, seed, kind, 0, b - a);
      const i2 = push(Q1.x, b, -Q1.y, nx, 0, -ny, u + L, b - GROUND_Y, c, seed, kind, 0, b - a);
      const i3 = push(P1.x, b, -P1.y, nx, 0, -ny, u, b - GROUND_Y, c, seed, kind, 0, b - a);
      I.push(i0, i1, i2, i0, i2, i3);
      u += L;
    }
  };
  const carnelian = (ring, H, wc, rc, seed) => {
    const prof = [[0, 1.2], [0.07, 1.12], [0.18, 1.04], [0.35, 0.98], [0.62, 0.93], [0.66, 0.93], [0.665, 0.87], [0.9, 0.83], [0.965, 0.8]];
    for (let i = 0; i < prof.length - 1; i++) loft(scaleRing(ring, prof[i][1]), scaleRing(ring, prof[i + 1][1]), GROUND_Y + H * prof[i][0], GROUND_Y + H * prof[i + 1][0], wc, seed, 6);
    cap(scaleRing(ring, 1.06), [], () => GROUND_Y + H * 0.662, [0.7, 0.7, 0.68], seed, 6, 1);
    walls([scaleRing(ring, 1.06)], GROUND_Y + H * 0.652, GROUND_Y + H * 0.662, [0.75, 0.75, 0.74], seed, 5);
    cap(scaleRing(ring, 0.8), [], () => GROUND_Y + H * 0.965, rc, seed, 6, 1);
    const top = scaleRing(ring, 0.55);
    walls([top], GROUND_Y + H * 0.965, GROUND_Y + H, [0.16, 0.18, 0.2], seed, 5);
    cap(top, [], () => GROUND_Y + H, rc, seed, 6, 1);
  };

  // Keep the source parts until their exact sizes are known. Writing directly to
  // the final GPU arrays avoids a second full-size copy of all landmark triangles.
  const addPart = part => {
    parts.push(part);
    vertexCount += part.P.length / 3;
    indexCount += part.I.length;
  };

  const drawRanges = [];
  const corner = new THREE.Vector3();
  const addBuilding = (b, box, nearRanges) => {
    const first = indexCount;
    const made = landmarks.parts.get(b);
    const part = made || { P: [], N: [], UV: [], C: [], M: [], I: [] };
    ({ P, N, UV, C, M, I } = part);
    const seed = strHash(String(b.id));
    const kind = kindOf(b);
    const wallSet = b.st === 'villa' ? VILLA_WALL : WALLS[kind], roofSet = b.st === 'villa' ? VILLA_ROOF : ROOFS[kind];
    const wc = wallSet[Math.floor(seed * 977) % wallSet.length];
    const rc = roofSet[Math.floor(seed * 613) % roofSet.length];
    const rings = b.r.map(v2);
    const gy = GROUND_Y + hAt(rings[0][0].x, rings[0][0].y);
    const y0 = gy + (b.mh || 0) - (b.mh ? 0 : 1.2);
    const top = gy + b.h;
    if (made) {
      if (low && made.nearRanges) {
        for (const [start, end] of made.nearRanges) nearRanges.push([first + start, first + end]);
      }
    } else if (b.st === 'carnelian') {
      carnelian(rings[0], b.h, wc, rc, seed);
    } else if (b.st === 'gallery') {
      // layered white ribbon roofs with planted rims, stepping inwards
      const green = [0.1, 0.24, 0.07];
      let ring = rings[0], y = y0;
      for (let t = 0; t < 4; t++) {
        const h1 = gy + (b.h * (t + 1)) / 4;
        walls([ring], y, h1, wc, seed, 7);
        cap(ring, [], () => h1, t % 2 ? green : rc, seed, 7, 3);
        walls([scaleRing(ring, 1.035)], h1 - 0.7, h1 + 0.25, [0.88, 0.88, 0.86], seed, 5);
        ring = scaleRing(ring, 0.8); y = h1;
      }
    } else if (b.hip) {
      const eave = top - b.hip.dh;
      walls(rings, y0, eave, wc, seed, kind, b.mh ? 0 : -1.2);
      // sloped roof: annulus between footprint (eave) and inset ring (ridge height), plus flat cap
      const inner = v2(b.hip.r[0]);
      const outer = rings[0];
      const nOuter = outer.length;
      const base = P.length / 3;
      const holeRev = inner.slice().reverse();
      const tris = THREE.ShapeUtils.triangulateShape(outer, [holeRev]);
      const all = outer.concat(holeRev);
      // un-indexed so each sloped face gets a flat normal
      for (const t of tris) {
        const pts = t.map((k) => new THREE.Vector3(all[k].x, k < nOuter ? eave : top, -all[k].y));
        const nrm = new THREE.Vector3().subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0])).normalize();
        if (nrm.y < 0) { pts.reverse(); nrm.negate(); }
        const ii = pts.map((p) => push(p.x, p.y, p.z, nrm.x, nrm.y, nrm.z, p.x, -p.z, rc, seed, kind, 2, 0));
        I.push(ii[0], ii[1], ii[2]);
      }
      void base;
      cap(inner, [], () => top, rc, seed, kind, 2);
    } else {
      walls(rings, y0, top, wc, seed, kind, b.mh ? 0 : -1.2);
      cap(rings[0], rings.slice(1), () => top, rc, seed, kind, 1);
      if (b.st === 'hotel') {
        // swooping white canopy over the top floors
        const canopy = scaleRing(rings[0], 1.08);
        const yOf = (i) => top + 3.5 + 2.4 * Math.sin(canopy[i % canopy.length].x * 0.06) + 1.2 * Math.sin(canopy[i % canopy.length].y * 0.09);
        cap(canopy, [], yOf, [0.86, 0.88, 0.89], seed, 5, 3);
      }
      if (b.st === 'villa' && b.h > 7) {
        // parapet rim, white eave slab, off-centre stair box and a row of solar panels
        const outer = scaleRing(rings[0], 1.07), inner = scaleRing(rings[0], 0.9);
        walls([outer], top - 0.35, top + 0.55, [0.82, 0.8, 0.74], seed, 5);
        cap(outer, [inner.slice().reverse()], () => top + 0.55, [0.7, 0.67, 0.6], seed, 5, 1);
        const c = centroid(rings[0]);
        const shift = rings[0][0].clone().sub(c).multiplyScalar(0.34);
        const box = scaleRing(rings[0], 0.36).map((p) => p.add(shift));
        walls([box], top, top + 2.4, wc, seed, 5);
        cap(box, [], () => top + 2.4, rc, seed, 5, 1);
        if (seed > 0.35) {
          const panel = scaleRing(rings[0], 0.3).map((p) => p.sub(shift));
          cap(panel, [], () => top + 0.35, [0.02, 0.035, 0.08], seed, 5, 1);
        }
        // ground-floor entrance canopy in timber tone
        const deck = scaleRing(rings[0], 1.16);
        cap(deck, [rings[0].slice().reverse()], () => gy + 3.2, [0.3, 0.17, 0.08], seed, 5, 1);
      }
      if (b.crown) {
        const cr = b.crown.r.map(v2);
        walls(cr, top, top + b.crown.dh, [wc[0] * 0.92, wc[1] * 0.92, wc[2] * 0.92], seed, 5);
        cap(cr[0], cr.slice(1), () => top + b.crown.dh, rc, seed, kind, 1);
      }
    }
    addPart(part);
    ranges.push([first, indexCount - 1, b]);
    let x0 = Infinity, y0b = Infinity, z0 = Infinity, x1 = -Infinity, y1b = -Infinity, z1 = -Infinity;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0b) y0b = y; if (y > y1b) y1b = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    boxes.push(x0, y0b, z0, x1, y1b, z1);
    if (indexCount > first) {
      box.expandByPoint(corner.set(x0, y0b, z0));
      box.expandByPoint(corner.set(x1, y1b, z1));
    }
  };
  for (const cell of buildingCells(data.buildings)) {
    const first = indexCount;
    const box = new THREE.Box3();
    const nearRanges = [];
    for (const building of cell) addBuilding(building, box, nearRanges);
    if (indexCount > first) drawRanges.push({ first, end: indexCount, box, nearRanges });
  }
  for (const scenery of landmarks.scenery) {
    if (!scenery.I.length) continue;
    const first = indexCount;
    addPart(scenery);
    const box = new THREE.Box3();
    for (let i = 0; i < scenery.P.length; i += 3) box.expandByPoint(corner.fromArray(scenery.P, i));
    drawRanges.push({ first, end: indexCount, box });
  }

  const g = new THREE.BufferGeometry();
  const attributes = [['position', 'P', 3], ['normal', 'N', 3], ['uv', 'UV', 2], ['color', 'C', 3], ['aMeta', 'M', 4]];
  for (const [name, key, size] of attributes) {
    const buffer = new Float32Array(vertexCount * size);
    let offset = 0;
    for (const part of parts) {
      buffer.set(part[key], offset);
      offset += part[key].length;
    }
    g.setAttribute(name, new THREE.BufferAttribute(buffer, size));
  }
  const indices = vertexCount >= 65536 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
  let base = 0, cursor = 0;
  for (const part of parts) {
    for (const i of part.I) indices[cursor++] = base + i;
    base += part.P.length / 3;
  }
  g.setIndex(new THREE.BufferAttribute(indices, 1).setUsage(THREE.DynamicDrawUsage));
  g.boundingBox = new THREE.Box3();
  for (const { box } of drawRanges) g.boundingBox.union(box);
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());

  return { g, ranges, boxes: Float32Array.from(boxes), drawRanges };
}

export function buildBuildings(data, landmarks = { parts: new Map(), scenery: [] }, { low = false } = {}) {
  const { g, ranges, boxes: BOX, drawRanges } = assembleBuildings(data, landmarks, low);
  const index = g.getIndex();
  const customShader = landmarks.glsl || '';
  const handmade = new Set(landmarks.parts.keys());
  const uniforms = { uNight: { value: 0 }, uDetail: { value: 1 } };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.0, envMapIntensity: 1.0 });
  mat.customProgramCacheKey = () => 'buildings' + customShader;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aMeta;\nvarying vec4 vMeta;\nvarying vec2 vFUv;\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMeta = aMeta; vFUv = uv; vWPos = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vMeta; varying vec2 vFUv; varying vec3 vWPos;
        uniform float uNight, uDetail;
        float fcHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
        float fcNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(fcHash(i), fcHash(i + vec2(1, 0)), f.x), mix(fcHash(i + vec2(0, 1)), fcHash(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float fcWin = 0.0; vec3 fcLit = vec3(0.0);
        {
          float seed = vMeta.x, kind = vMeta.y, roof = vMeta.z, bh = vMeta.w;
          if (kind > 8.5) {
            // 'custom' facade of one landmark model: its code sets diffuseColor.rgb, fcWin and (night) fcLit
            ${customShader}
          } else if (kind > 7.5) {
            // 'plain': nothing to add
          } else if (roof < 0.5 && kind > 5.5 && uDetail > 0.5) {
            // 6: dark curtain wall with a light slab edge at every floor; 7: white ribbon-window facade
            float floorH = kind < 6.5 ? 4.0 : 4.2;
            vec2 g = vec2(vFUv.x / 2.4, vFUv.y / floorH);
            vec2 f = fract(g), fw = fwidth(g), cell = floor(g);
            float aa = clamp(1.3 - fw.y * 1.7, 0.0, 1.0);
            float band = kind < 6.5 ? 0.17 : 0.4;
            float slab = 1.0 - smoothstep(band - fw.y, band + fw.y, f.y);
            float mull = (1.0 - smoothstep(0.04, 0.04 + fw.x, f.x)) * aa;
            float w = mix(1.0 - band, (1.0 - slab) * (1.0 - mull * 0.5), aa);
            if (vFUv.y < 0.0) w = 0.0;
            vec3 glass = kind < 6.5 ? mix(vec3(0.022, 0.05, 0.095), vec3(0.05, 0.1, 0.17), fcHash(cell + seed)) : mix(vec3(0.05, 0.1, 0.13), vec3(0.1, 0.18, 0.22), fcHash(cell + seed));
            vec3 wallc = kind < 6.5 ? vec3(0.58, 0.6, 0.62) : diffuseColor.rgb;
            float planter = step(0.93, fcHash(vec2(floor(vFUv.x / 7.0), cell.y + seed * 9.0))) * slab * aa;
            wallc = mix(wallc, vec3(0.07, 0.18, 0.04), planter);
            diffuseColor.rgb = mix(wallc, glass, w);
            fcWin = w;
            float on = step(0.8, fcHash(floor(g * vec2(0.5, 1.0)) + seed * 57.0));
            fcLit = vec3(1.0, 0.8, 0.52) * on * w * uNight * 1.5;
          } else if (roof > 2.5) {
            diffuseColor.rgb *= 0.94 + 0.12 * fcNoise(vFUv * 0.3);
          } else if (roof < 0.5 && kind < 4.5 && uDetail > 0.5) {
            float floorH = kind > 2.5 && kind < 3.5 ? 5.5 : 3.15;
            float bayW = kind < 1.5 && kind > 0.5 ? 3.3 : (kind > 2.5 && kind < 3.5 ? 7.0 : (kind > 3.5 ? 2.6 : 3.6));
            vec2 g = vec2(vFUv.x / bayW, vFUv.y / floorH);
            vec2 cell = floor(g), f = fract(g), fw = fwidth(g);
            float aa = clamp(1.25 - max(fw.x, fw.y) * 1.6, 0.0, 1.0);
            float x0 = kind > 3.5 ? 0.06 : (kind > 0.5 && kind < 1.5 ? 0.09 : 0.16), x1 = 1.0 - x0;
            float yb = kind > 3.5 ? 0.18 : 0.3, yt = kind > 2.5 && kind < 3.5 ? 0.62 : 0.88;
            float wx = smoothstep(x0 - fw.x, x0 + fw.x, f.x) * (1.0 - smoothstep(x1 - fw.x, x1 + fw.x, f.x));
            float wy = smoothstep(yb - fw.y, yb + fw.y, f.y) * (1.0 - smoothstep(yt - fw.y, yt + fw.y, f.y));
            float cover = (x1 - x0) * (yt - yb);
            float dens = kind > 2.5 && kind < 3.5 ? step(0.72, fcHash(cell + seed * 31.0)) : 1.0; // sparse windows on sheds
            float w = mix(cover, wx * wy, aa) * dens;
            if (vFUv.y < 0.0) w = 0.0;
            // ground floor band
            float gf = (kind > 0.5 && kind < 1.5) || kind > 3.5 ? smoothstep(4.6, 4.2, vFUv.y) * step(0.0, vFUv.y) : 0.0;
            vec3 glass = mix(vec3(0.012, 0.028, 0.05), vec3(0.05, 0.1, 0.15), fcHash(cell * 1.7 + seed));
            vec3 wallc = diffuseColor.rgb;
            if (kind > 1.5 && kind < 2.5) {
              float band = 1.0 - smoothstep(0.1, 0.1 + fw.y, f.y);
              float big = step(0.45, fcHash(cell * 2.3 + seed * 19.0));
              float vx0 = mix(0.22, 0.08, big), vx1 = 1.0 - vx0;
              float win = smoothstep(vx0 - fw.x, vx0 + fw.x, f.x) * (1.0 - smoothstep(vx1 - fw.x, vx1 + fw.x, f.x)) * smoothstep(0.22 - fw.y, 0.22 + fw.y, f.y) * (1.0 - smoothstep(0.86 - fw.y, 0.86 + fw.y, f.y));
              float frame = (1.0 - smoothstep(0.02, 0.02 + fw.x, abs(f.x - 0.5))) * win;
              float timber = step(0.8, fcHash(vec2(cell.x * 5.1 + seed * 7.0, 3.0)));
              wallc = mix(wallc, vec3(0.27, 0.15, 0.07) * (0.85 + 0.3 * step(0.5, fract(vFUv.x * 2.6))), timber * aa * 0.9);
              wallc = mix(wallc, vec3(0.84, 0.82, 0.76), band * aa);
              wallc *= mix(1.0, 0.72, smoothstep(3.0, 0.2, vFUv.y));   // shaded base
              w = mix(0.3, win * (1.0 - frame), aa) * step(0.0, vFUv.y);
              wx = win; wy = 1.0;
            }
            // slab edges / balcony bands on towers
            if (kind > 0.5 && kind < 1.5) {
              float slab = (1.0 - smoothstep(0.07, 0.07 + fw.y, f.y)) * aa;
              wallc = mix(wallc, wallc * 1.08, slab);
              // planted balconies: the "vertical greenery" look
              float lowF = 1.0 - smoothstep(6.0, 11.0, cell.y); // planting is dense on the lower floors only
              float bayHasGreen = step(mix(0.7, 0.35, lowF), fcHash(vec2(cell.x * 3.1 + seed * 91.0, floor(cell.y / 2.0))));
              float planter = bayHasGreen * (1.0 - smoothstep(0.22, 0.5, f.y)) * smoothstep(0.0, 0.08, f.y);
              vec3 green = mix(vec3(0.045, 0.13, 0.025), vec3(0.14, 0.27, 0.05), fcHash(cell + 7.0));
              wallc = mix(wallc, green, mix(0.1 + 0.14 * lowF, planter, aa) * 0.95);
              // vertical planted columns up the facade
              float colG = step(0.92, fcHash(vec2(cell.x * 7.7, seed * 41.0)));
              wallc = mix(wallc, green * (0.8 + 0.5 * fcHash(floor(vFUv * vec2(1.4, 0.8)))), colG * 0.85);
              w *= 1.0 - colG * 0.7;
              w *= 1.0 - planter * aa;
              // vertical fins
              float fin = step(0.9, fcHash(vec2(cell.x, seed * 13.0))) * 0.12;
              wallc *= 1.0 - fin;
            }
            w = max(w, gf * 0.85);
            diffuseColor.rgb = mix(wallc, glass, w * 0.92);
            fcWin = w;
            // lit windows at night
            float occ = kind > 0.5 && kind < 1.5 ? 0.16 : (kind > 2.5 && kind < 3.5 ? 0.3 : 0.4);
            float on = step(1.0 - occ, fcHash(cell * 0.73 + seed * 57.0));
            vec3 warm = mix(vec3(1.0, 0.72, 0.38), vec3(0.85, 0.92, 1.0), step(0.8, fcHash(cell + seed * 3.0)));
            fcLit = warm * on * wx * wy * aa * uNight * 2.2 + warm * on * cover * (1.0 - aa) * uNight * 1.4;
            fcLit += vec3(1.0, 0.8, 0.5) * gf * uNight * 0.6;
          } else if (roof > 0.5 && roof < 1.5) {
            // flat roofs: gravel noise, roof gardens on towers, parapet tone
            float n = fcNoise(vFUv * 0.35 + seed * 40.0);
            diffuseColor.rgb *= 0.9 + 0.2 * n;
            if (kind > 0.5 && kind < 1.5) {
              float gr = smoothstep(0.52, 0.62, fcNoise(vFUv * 0.12 + seed * 17.0));
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.36, 0.14), gr * 0.85);
            }
            if (kind > 2.5 && kind < 3.5) {
              float rib = smoothstep(0.42, 0.5, abs(fract(vFUv.x / 2.4 + seed) - 0.5));
              diffuseColor.rgb *= 0.94 + 0.08 * rib;
            }
          } else if (roof > 1.5) {
            // tiled hip roofs
            float tile = fcNoise(vFUv * 2.2);
            diffuseColor.rgb *= 0.86 + 0.24 * tile;
          }
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vMeta.y > 7.5 && vMeta.y < 8.5 ? vMeta.x : mix(roughnessFactor, 0.1, fcWin);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vMeta.y > 7.5 && vMeta.y < 8.5 ? vMeta.z : mix(metalnessFactor, 0.22, fcWin);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += fcLit;');
  };
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'buildings';
  mesh.castShadow = true; mesh.receiveShadow = true;
  const updateCells = addBuildingCells(mesh, drawRanges);

  let hiddenBuilding = null, savedIndices = null;
  const pickAt = (faceIndex) => {
    const i = faceIndex * 3;
    let lo = 0, hi = ranges.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (i < ranges[mid][0]) hi = mid - 1;
      else if (i > ranges[mid][1]) lo = mid + 1;
      else return ranges[mid][2] === hiddenBuilding ? null : ranges[mid][2];
    }
    return null;
  };
  // Only island buildings are interactive. Test their boxes before intersecting triangles.
  const pickable = [];
  for (let i = 0; i < ranges.length; i++) if (ranges[i][2].isl) pickable.push(i);
  const posArr = g.getAttribute('position').array, idxArr = index.array;
  const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), hitP = new THREE.Vector3();
  const candT = [], candI = [], order = [];
  /** Nearest building on the ray: { b, point, distance } or null. */
  const pick = (ray) => {
    const o = ray.origin, d = ray.direction;
    const ix = 1 / d.x, iy = 1 / d.y, iz = 1 / d.z;
    candT.length = candI.length = order.length = 0;
    for (const r of pickable) {
      if (ranges[r][2] === hiddenBuilding) continue;
      const j = r * 6;
      let a = (BOX[j] - o.x) * ix, b = (BOX[j + 3] - o.x) * ix;
      let tmin = a < b ? a : b, tmax = a < b ? b : a;
      a = (BOX[j + 1] - o.y) * iy; b = (BOX[j + 4] - o.y) * iy;
      tmin = Math.max(tmin, a < b ? a : b); tmax = Math.min(tmax, a < b ? b : a);
      if (tmax < tmin) continue;
      a = (BOX[j + 2] - o.z) * iz; b = (BOX[j + 5] - o.z) * iz;
      tmin = Math.max(tmin, a < b ? a : b); tmax = Math.min(tmax, a < b ? b : a);
      if (tmax < tmin || tmax < 0) continue;
      order.push(candT.length); candT.push(tmin); candI.push(r);
    }
    order.sort((p, q) => candT[p] - candT[q]);
    let best = null, bestD = Infinity;
    for (const k of order) {
      if (candT[k] > bestD) break;
      const [first, last, building] = ranges[candI[k]];
      for (let i = first; i < last; i += 3) {
        va.fromArray(posArr, idxArr[i] * 3); vb.fromArray(posArr, idxArr[i + 1] * 3); vc.fromArray(posArr, idxArr[i + 2] * 3);
        if (!ray.intersectTriangle(va, vb, vc, false, hitP)) continue;
        const dist = o.distanceTo(hitP);
        if (dist < bestD) { bestD = dist; best = best || { point: new THREE.Vector3() }; best.b = building; best.point.copy(hitP); best.distance = dist; }
      }
    }
    return best;
  };

  // ---- selected look: warm fill + outline of the whole building, plus a faint see-through tint
  // so a villa that is half hidden by trees or a neighbour is still clear
  const fill = new THREE.MeshBasicMaterial({ color: 0xffa31f, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide });
  const ghost = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.16, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const lineMat = new LineMaterial({ color: 0xffffff, linewidth: 2.2, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false, fog: false });
  const highlight = new THREE.Group();
  highlight.name = 'highlight';
  highlight.visible = false;
  const fillMesh = new THREE.Mesh(new THREE.BufferGeometry(), fill);
  const ghostMesh = new THREE.Mesh(fillMesh.geometry, ghost);
  const outline = new LineSegments2(new LineSegmentsGeometry(), lineMat);
  ghostMesh.renderOrder = 2; fillMesh.renderOrder = 3; outline.renderOrder = 4;
  for (const o of [fillMesh, ghostMesh, outline]) { o.frustumCulled = false; highlight.add(o); }

  const rangeOf = new Map(ranges.map((r) => [r[2], r]));
  // one selection for a whole complex: its blocks hover, highlight and click together
  const COMPLEX = { 'Marina Hotel': 'Marina Hotel', 'Gym & Wellness': 'Marina Hotel', 'Transportation Hub': 'Transportation Hub', 'Carnelian Tower': 'Carnelian Tower', 'Carnelian Podium': 'Carnelian Tower', 'North Court': 'North Court' };
  const members = new Map(), complexOf = new Map(), lead = new Map();
  for (const b of data.buildings) {
    const name = b.isl && COMPLEX[b.label];
    if (!name) continue;
    complexOf.set(b, name);
    if (!members.has(name)) members.set(name, []);
    members.get(name).push(b);
  }
  // the record that stands for the complex: the tallest one that carries its name
  for (const [name, list] of members) lead.set(name, list.filter((b) => b.label === name).sort((a, b) => b.h - a.h)[0] || list[0]);
  const complexName = (b) => complexOf.get(b) || null;
  const shapes = new Map(); // Keep recently hovered geometry within a fixed memory budget.
  let selected = null;
  const indexOf = new Map(ranges.map((r, i) => [r[2], i]));
  const topOf = (b) => Math.max(...(members.get(complexOf.get(b)) || [b]).map((m) => BOX[indexOf.get(m) * 6 + 4])); // roof height
  const facades = new Map();
  /** Borrow the exact world-space triangles for one raw block. The buildings layer
   * owns this geometry and its shared vertex attributes. Callers must not dispose or edit it. */
  const facadeGeometry = (b) => {
    const range = rangeOf.get(b);
    if (!range) return null;
    if (!facades.has(b)) {
      const geo = new THREE.BufferGeometry();
      for (const [name, attribute] of Object.entries(g.attributes)) geo.setAttribute(name, attribute);
      const original = b === hiddenBuilding ? savedIndices : idxArr.slice(range[0], range[1] + 1);
      geo.setIndex(new THREE.BufferAttribute(original, 1));
      const offset = indexOf.get(b) * 6;
      geo.boundingBox = new THREE.Box3(new THREE.Vector3().fromArray(BOX, offset), new THREE.Vector3().fromArray(BOX, offset + 3));
      geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
      facades.set(b, geo);
    }
    return facades.get(b);
  };
  const shapeOf = (b) => {
    const list = (members.get(complexOf.get(b)) || [b]).filter(m => m !== hiddenBuilding);
    const parts = list.map((m) => rangeOf.get(m)).filter(Boolean);
    const arr = new Float32Array(parts.reduce((n, r) => n + (r[1] - r[0] + 1) * 3, 0));
    let j = 0;
    for (const r of parts) for (let k = r[0]; k <= r[1]; k++, j += 3) { const v = idxArr[k] * 3; arr[j] = posArr[v]; arr[j + 1] = posArr[v + 1] + 0.05; arr[j + 2] = posArr[v + 2]; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    // detailed hand-made models get the warm fill only: their thousands of edges would draw as white noise
    let lines = null;
    if (!list.some((m) => handmade.has(m))) {
      const edges = new THREE.EdgesGeometry(geo, 25);
      lines = new LineSegmentsGeometry().setPositions(edges.getAttribute('position').array);
      edges.dispose();
    }
    return { geo, lines };
  };
  let lastCamera, lastTarget;
  function update(camera = lastCamera, target = lastTarget) {
    if (!camera || !updateCells) return;
    lastCamera = camera;
    lastTarget = target;
    updateCells(camera, target, rangeOf.get(hiddenBuilding)?.[0], rangeOf.get(selected)?.[0]);
  }
  const select = (b) => {
    if (b === hiddenBuilding) b = null;
    if (b === selected) return;
    selected = b;
    update();
    if (!b || !rangeOf.has(b)) { highlight.visible = false; return; }
    let shape = shapes.get(b);
    if (shape) {
      shapes.delete(b);
    } else {
      if (shapes.size >= 8) {
        const [oldest, previous] = shapes.entries().next().value;
        previous.geo.dispose();
        previous.lines?.dispose();
        shapes.delete(oldest);
      }
      shape = shapeOf(b);
    }
    shapes.set(b, shape);
    const { geo, lines } = shape;
    fillMesh.geometry = ghostMesh.geometry = geo;
    outline.visible = !!lines;
    if (lines) outline.geometry = lines;
    highlight.visible = true;
  };
  /** Omit a single contiguous block in both the colour and shadow passes. */
  const setHiddenBuilding = (b) => {
    const next = rangeOf.has(b) ? b : null;
    if (next === hiddenBuilding) return;
    const previous = hiddenBuilding;
    if (previous) {
      const [first] = rangeOf.get(previous);
      idxArr.set(savedIndices, first);
      index.addUpdateRange(first, savedIndices.length);
      savedIndices = null;
    }
    hiddenBuilding = next;
    if (next) {
      const [first, last] = rangeOf.get(next);
      savedIndices = facades.get(next)?.index.array ?? idxArr.slice(first, last + 1);
      idxArr.fill(idxArr[first], first, last + 1);
      index.addUpdateRange(first, savedIndices.length);
    }
    index.needsUpdate = true;
    update();

    // A cached complex highlight may include the changed block.
    for (const changed of [previous, next]) {
      for (const member of members.get(complexOf.get(changed)) || []) {
        const shape = shapes.get(member);
        shape?.geo.dispose();
        shape?.lines?.dispose();
        shapes.delete(member);
      }
    }
    const active = selected;
    select(null);
    select(active);
  };
  /** Nearest building on the ray. `b` stands for its complex, `part` is the block that was actually hit. */
  const pickWhole = (ray) => {
    const hit = pick(ray);
    if (hit) {
      hit.part = hit.b;
      const representative = lead.get(complexOf.get(hit.b));
      if (representative && representative !== hiddenBuilding) hit.b = representative;
    }
    return hit;
  };
  return { mesh, update, uniforms, pickAt, pick: pickWhole, select, highlight, topOf, complexName, setHiddenBuilding, facadeGeometry, count: data.buildings.length };
}
