import * as THREE from 'three';
import { GROUND_Y } from './geo.js';
import { hAt } from './terrain.js';

const RANK = { motorway: 6, trunk: 6, primary: 5, secondary: 4, tertiary: 4, motorway_link: 5, trunk_link: 5, primary_link: 4, secondary_link: 3, tertiary_link: 3, unclassified: 3, residential: 2, living_street: 2, service: 1, pedestrian: 1, construction: 1, busway: 3, track: 0, footway: 0, path: 0, cycleway: 0, steps: 0 };
const key = (x, y) => Math.round(x * 2) + ',' + Math.round(y * 2);

export function buildRoads(data) {
  const roads = data.roads.map((r) => {
    const pts = [];
    for (let i = 0; i < r.p.length; i += 2) pts.push([r.p[i], r.p[i + 1]]);
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { ...r, pts, cum, len: cum[cum.length - 1], rank: RANK[r.k] ?? 1 };
  });

  // ---- bridge components -> deck height
  const bridges = roads.filter((r) => r.b);
  const parent = new Map();
  const find = (a) => { while (parent.get(a) !== a) { parent.set(a, parent.get(parent.get(a))); a = parent.get(a); } return a; };
  const ends = new Map();
  bridges.forEach((r, i) => {
    parent.set(i, i);
    for (const p of [r.pts[0], r.pts[r.pts.length - 1]]) {
      const k = key(p[0], p[1]);
      if (ends.has(k)) parent.set(find(i), find(ends.get(k))); else ends.set(k, i);
    }
  });
  const compLen = new Map();
  bridges.forEach((r, i) => { const c = find(i); compLen.set(c, (compLen.get(c) || 0) + r.len); });
  const nodeH = new Map();
  bridges.forEach((r, i) => {
    const L = compLen.get(find(i));
    const h = Math.min(24, Math.max(5.5 * Math.max(1, r.l), 4.5 + L / 85));
    r.deck = h;
    for (const p of [r.pts[0], r.pts[r.pts.length - 1]]) { const k = key(p[0], p[1]); nodeH.set(k, Math.max(nodeH.get(k) || 0, h)); }
  });
  // smooth deck height where two bridge ways of different height meet
  const heightAt = (r, i) => {
    if (r.b) {
      const hs = nodeH.get(key(r.pts[0][0], r.pts[0][1])) ?? r.deck, he = nodeH.get(key(...r.pts[r.pts.length - 1])) ?? r.deck;
      const t = r.len > 0 ? r.cum[i] / r.len : 0;
      const ends = hs * (1 - t) + he * t;
      const blend = Math.min(1, Math.min(r.cum[i], r.len - r.cum[i]) / 60);
      return ends * (1 - blend) + Math.max(r.deck, ends) * blend;
    }
    const hs = nodeH.get(key(r.pts[0][0], r.pts[0][1])) || 0, he = nodeH.get(key(...r.pts[r.pts.length - 1])) || 0;
    if (!hs && !he) return 0;
    const ramp = (h, d) => { const R = Math.max(50, h * 16); const t = Math.min(1, d / R); return h * (1 - t * t * (3 - 2 * t)); };
    return Math.max(hs ? ramp(hs, r.cum[i]) : 0, he ? ramp(he, r.len - r.cum[i]) : 0);
  };

  const P = [], UV = [], C = [], A = [], I = [];
  const DP = [], DI = []; // decks + piers (concrete)
  const lamps = [];
  const box = (cx, cz, w, d, y0, y1) => {
    const b = DP.length / 3;
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    DP.push(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, x0, y1, z0, x1, y1, z0, x1, y1, z1, x0, y1, z1);
    DI.push(b, b + 4, b + 5, b, b + 5, b + 1, b + 1, b + 5, b + 6, b + 1, b + 6, b + 2, b + 2, b + 6, b + 7, b + 2, b + 7, b + 3, b + 3, b + 7, b + 4, b + 3, b + 4, b);
  };

  // resample a polyline so that ramps follow the height curve
  const densify = (r) => {
    const out = [];
    for (let i = 0; i < r.pts.length; i++) {
      out.push({ x: r.pts[i][0], y: r.pts[i][1], d: r.cum[i] });
      if (i < r.pts.length - 1) {
        const seg = r.cum[i + 1] - r.cum[i];
        const n = Math.floor(seg / 28);
        for (let k = 1; k <= n; k++) {
          const t = k / (n + 1);
          out.push({ x: r.pts[i][0] + (r.pts[i + 1][0] - r.pts[i][0]) * t, y: r.pts[i][1] + (r.pts[i + 1][1] - r.pts[i][1]) * t, d: r.cum[i] + seg * t });
        }
      }
    }
    return out;
  };
  const hInterp = (r, d) => {
    let i = 1;
    while (i < r.cum.length - 1 && r.cum[i] < d) i++;
    const a = heightAt(r, i - 1), b = heightAt(r, i);
    const seg = r.cum[i] - r.cum[i - 1] || 1;
    const t = (d - r.cum[i - 1]) / seg;
    if (r.b) return a + (b - a) * t;
    // non-bridge: evaluate the ramp exactly
    const hs = nodeH.get(key(r.pts[0][0], r.pts[0][1])) || 0, he = nodeH.get(key(...r.pts[r.pts.length - 1])) || 0;
    const ramp = (h, dd) => { const R = Math.max(50, h * 16); const tt = Math.min(1, dd / R); return h * (1 - tt * tt * (3 - 2 * tt)); };
    return Math.max(hs ? ramp(hs, d) : 0, he ? ramp(he, r.len - d) : 0);
  };

  for (const r of roads) {
    if (r.t) continue;
    const raised = r.b || nodeH.has(key(r.pts[0][0], r.pts[0][1])) || nodeH.has(key(...r.pts[r.pts.length - 1]));
    const pts = densify(r); // short segments so roads follow terrain and ramps
    // bridges span straight between the ground heights at their ends
    const tA = hAt(r.pts[0][0], r.pts[0][1]), tB = hAt(...r.pts[r.pts.length - 1]);
    const ground = (p) => (r.b ? tA + (tB - tA) * (r.len > 0 ? p.d / r.len : 0) : hAt(p.x, p.y));
    const n = pts.length;
    if (n < 2) continue;
    const hw = r.w / 2;
    const foot = r.rank === 0;
    const col = foot ? (r.k === 'track' ? [0.62, 0.56, 0.44] : [0.74, 0.72, 0.66]) : r.rank >= 4 ? [0.2, 0.205, 0.215] : [0.25, 0.255, 0.265];
    const base = P.length / 3;
    const yoff = GROUND_Y + 0.1 + r.rank * 0.022;
    let lastPier = -1e9;
    for (let i = 0; i < n; i++) {
      const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let dx = b.x - a.x, dy = b.y - a.y; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
      const nx = -dy, ny = dx; // left
      const h = raised ? hInterp(r, p.d) : 0;
      const y = yoff + h + ground(p);
      P.push(p.x + nx * hw, y, -(p.y + ny * hw), p.x - nx * hw, y, -(p.y - ny * hw));
      UV.push(p.d, 1, p.d, -1);
      C.push(...col, ...col);
      const lanes = foot ? 0 : r.w >= 13 ? 4 : r.w >= 6 ? 2 : 1;
      A.push(lanes, r.w, lanes, r.w);
      if (i < n - 1) { const q = base + i * 2; I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
      if (h > 1.2) {
        // deck slab + piers
        if (i < n - 1) {
          const b2 = pts[i + 1];
          const h2 = hInterp(r, b2.d);
          const d0 = DP.length / 3;
          const e = hw + 0.5;
          const g2 = ground(b2);
          const yb = y - 1.3, yb2 = yoff + h2 + g2 - 1.3, yt = y + 0.9, yt2 = yoff + h2 + g2 + 0.9;
          let ex = b2.x - p.x, ey = b2.y - p.y; const EL = Math.hypot(ex, ey) || 1; ex /= EL; ey /= EL;
          const lx = -ey, ly = ex;
          // left & right fascia (with parapet) and underside
          DP.push(p.x + lx * e, yt, -(p.y + ly * e), b2.x + lx * e, yt2, -(b2.y + ly * e), b2.x + lx * e, yb2, -(b2.y + ly * e), p.x + lx * e, yb, -(p.y + ly * e));
          DP.push(p.x - lx * e, yt, -(p.y - ly * e), b2.x - lx * e, yt2, -(b2.y - ly * e), b2.x - lx * e, yb2, -(b2.y - ly * e), p.x - lx * e, yb, -(p.y - ly * e));
          DI.push(d0, d0 + 1, d0 + 2, d0, d0 + 2, d0 + 3, d0 + 4, d0 + 6, d0 + 5, d0 + 4, d0 + 7, d0 + 6, d0 + 3, d0 + 2, d0 + 6, d0 + 3, d0 + 6, d0 + 7);
        }
        if (p.d - lastPier >= 38 && h > 3) { box(p.x, -p.y, Math.min(3, r.w * 0.3), Math.min(3, r.w * 0.3), -6, y - 1.2); lastPier = p.d; }
      }
      if (!foot && r.rank >= 2 && i > 0 && data.meta && lamps.length < 60000) {
        // street lamps every ~40 m on both sides
        const prev = pts[i - 1];
        const segL = p.d - prev.d;
        const start = Math.ceil(prev.d / 40) * 40;
        for (let d = start; d < p.d; d += 40) {
          const t = (d - prev.d) / (segL || 1);
          const x = prev.x + (p.x - prev.x) * t, yy = prev.y + (p.y - prev.y) * t;
          const side = (Math.round(d / 40) % 2) * 2 - 1;
          lamps.push(x + nx * (hw + 0.8) * side, yoff + hAt(x, yy) + h + 8.5, -(yy + ny * (hw + 0.8) * side));
        }
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setAttribute('aRoad', new THREE.Float32BufferAttribute(A, 2));
  g.setIndex(I);
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aRoad;\nvarying vec2 vRoad;\nvarying vec2 vRUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = aRoad; vRUv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRoad;\nvarying vec2 vRUv;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float lanes = vRoad.x, w = vRoad.y;
          float across = vRUv.y * w * 0.5;             // metres from centre
          float fa = fwidth(across) + 0.02, fu = fwidth(vRUv.x);
          float vis = clamp(1.4 - fa * 2.2, 0.0, 1.0);  // fade markings when sub-pixel
          float mark = 0.0;
          if (lanes > 0.5) {
            float edge = 1.0 - smoothstep(0.08, 0.08 + fa, abs(abs(across) - (w * 0.5 - 0.35)));
            mark = edge * 0.8;
            float dash = step(0.5, fract(vRUv.x / 9.0)) ;
            if (lanes > 1.5) {
              float c = 1.0 - smoothstep(0.07, 0.07 + fa, abs(across));
              mark = max(mark, c * (lanes > 3.5 ? 1.0 : dash));
            }
            if (lanes > 3.5) {
              float q = 1.0 - smoothstep(0.06, 0.06 + fa, abs(abs(across) - w * 0.25));
              mark = max(mark, q * dash);
            }
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.86, 0.82), mark * vis);
        }`);
  };
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'roads'; mesh.receiveShadow = true;

  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.Float32BufferAttribute(DP, 3));
  dg.setIndex(DI);
  dg.computeVertexNormals();
  const decks = new THREE.Mesh(dg, new THREE.MeshStandardMaterial({ color: 0xb9b6ad, roughness: 0.9, side: THREE.DoubleSide }));
  decks.name = 'bridges'; decks.castShadow = true; decks.receiveShadow = true;

  // rails: simple viaducts / tracks
  const RP = [], RI = [];
  for (const r of data.rails || []) {
    if (r.t) continue;
    const h = r.b ? 12 : 0.4;
    for (let i = 0; i < r.p.length - 2; i += 2) {
      const ax = r.p[i], ay = r.p[i + 1], bx = r.p[i + 2], by = r.p[i + 3];
      let dx = bx - ax, dy = by - ay; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
      const nx = -dy * 2.4, ny = dx * 2.4, y = GROUND_Y + h + hAt(ax, ay), b = RP.length / 3;
      RP.push(ax + nx, y, -(ay + ny), ax - nx, y, -(ay - ny), bx + nx, y, -(by + ny), bx - nx, y, -(by - ny),
        ax + nx, y - 1.6, -(ay + ny), ax - nx, y - 1.6, -(ay - ny), bx + nx, y - 1.6, -(by + ny), bx - nx, y - 1.6, -(by - ny));
      RI.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b, b + 2, b + 6, b, b + 6, b + 4, b + 1, b + 7, b + 3, b + 1, b + 5, b + 7);
    }
  }
  let rails = null;
  if (RP.length) {
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(RP, 3));
    rg.setIndex(RI); rg.computeVertexNormals();
    rails = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color: 0x9c9a94, roughness: 0.9, side: THREE.DoubleSide }));
    rails.name = 'rails'; rails.castShadow = true;
  }

  // lamps: emissive points, only visible at night
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lamps, 3));
  const lampMat = new THREE.PointsMaterial({ color: 0xffc98a, size: 14, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, map: glowTexture(), fog: false });
  const lampPoints = new THREE.Points(lg, lampMat);
  lampPoints.name = 'lamps'; lampPoints.frustumCulled = false; lampPoints.visible = false;

  return { mesh, decks, rails, lampPoints, lampMat, count: roads.length };
}

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,220,170,.6)'); g.addColorStop(1, 'rgba(255,200,120,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
