import * as THREE from 'three';
import { GROUND_Y } from './geo.js';
import { hAt } from './terrain.js';

// natural tropical palette (colours are the final look before lighting)
const AREA_COLORS = {
  lawn: '#5f9a3e', beach: '#ffe7b0', residential: '#a3ad84', commercial: '#c2bcac', industrial: '#aaa79f', school: '#b7b39b',
  construction: '#8f8458', farmland: '#7f9250', orchard: '#56763b', grass: '#6f9048', park: '#628a42',
  golf: '#6d9a47', scrub: '#6a7f47', forest: '#3f6233', wetland: '#4e6a4c', sand: '#d9bf86',
  green: '#6fa04a', parking: '#8d8e8c', pitch: '#5c8f48', marina: '#aebcc0', pier: '#9c8f7c',
  bridgearea: '#8f8f8d', pool: '#4fb7d6',
};
const ROAD_RANK = { motorway: 5, trunk: 5, primary: 4, secondary: 3, tertiary: 3, motorway_link: 4, trunk_link: 4, primary_link: 3 };
export const ISLAND_RECT = [-2150, -700, 1150, 1250];

function ringPath(ctx, r, tx, ty) {
  ctx.moveTo(tx(r[0]), ty(r[1]));
  for (let i = 2; i < r.length; i += 2) ctx.lineTo(tx(r[i]), ty(r[i + 1]));
  ctx.closePath();
}
const inRect = (p, rc, m = 60) => p[0] > rc[0] - m && p[0] < rc[2] + m && p[1] > rc[1] - m && p[1] < rc[3] + m;

/** Painted map (north up) for the rect [x0,y0,x1,y1] in local metres. */
export function paintVector(data, rect, W) {
  const [x0, y0, x1, y1] = rect;
  const H = Math.round((W * (y1 - y0)) / (x1 - x0));
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const sx = W / (x1 - x0), sy = H / (y1 - y0);
  const tx = (x) => (x - x0) * sx, ty = (y) => (y1 - y) * sy;
  const r = mulberry(11);
  // blotches in metres, so both resolutions show the same pattern size
  const mottle = (count, rMin, rMax, colors) => {
    for (let i = 0; i < count; i++) {
      const e = x0 + r() * (x1 - x0), n = y0 + r() * (y1 - y0), rad = (rMin + r() * r() * (rMax - rMin)) * sx;
      const g = ctx.createRadialGradient(tx(e), ty(n), 0, tx(e), ty(n), rad);
      const c = colors[(r() * colors.length) | 0];
      g.addColorStop(0, c); g.addColorStop(1, c.replace(/[\d.]+\)$/, '0)'));
      ctx.fillStyle = g;
      ctx.fillRect(tx(e) - rad, ty(n) - rad, rad * 2, rad * 2);
    }
  };
  const area = (x1 - x0) * (y1 - y0);

  ctx.fillStyle = '#75924f';
  ctx.fillRect(0, 0, W, H);
  mottle(Math.min(5000, area / 2600), 12, 80, ['rgba(58,90,42,0.38)', 'rgba(138,152,82,0.34)', 'rgba(160,146,104,0.22)', 'rgba(82,118,58,0.34)']);

  const fillArea = (a) => {
    ctx.beginPath();
    for (const ring of a.r) ringPath(ctx, ring, tx, ty);
    ctx.fill('evenodd');
  };
  for (const a of data.areas) {
    if (a.k === 'wetland' || a.k === 'pier' || a.k === 'bridgearea' || a.k === 'beach') continue;
    ctx.fillStyle = AREA_COLORS[a.k] || '#a9a89c';
    // soft edge for natural covers, crisp edge for built things
    const soft = a.k === 'lawn' || a.k === 'grass' || a.k === 'scrub' || a.k === 'forest' || a.k === 'construction' || a.k === 'residential';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = soft ? 7 * sx : 0;
    fillArea(a);
    ctx.shadowBlur = 0;
    if (a.k === 'pitch') { ctx.strokeStyle = 'rgba(245,245,238,.75)'; ctx.lineWidth = Math.max(1, 0.35 * sx); ctx.stroke(); }
    if (a.k === 'pool') { ctx.strokeStyle = '#e8e2d2'; ctx.lineWidth = Math.max(1.5, 2.2 * sx); ctx.stroke(); }
    if (a.k === 'parking') { ctx.strokeStyle = '#c9c6bc'; ctx.lineWidth = Math.max(1, 1.2 * sx); ctx.stroke(); }
  }
  // ground texture on open land: shrubs, bare patches, grass clumps
  mottle(Math.min(26000, area / 260), 1.5, 7, ['rgba(45,78,34,0.30)', 'rgba(150,165,90,0.24)', 'rgba(190,170,126,0.16)']);

  // the beach goes on after the ground texture, so the sand stays clean; its inland edge fades into the green
  ctx.fillStyle = ctx.shadowColor = AREA_COLORS.beach;
  ctx.shadowBlur = 5 * sx;
  for (const a of data.areas) if (a.k === 'beach') fillArea(a);
  ctx.shadowBlur = 0;

  // plots around buildings: paved apron, garden ring and a soft contact shadow
  ctx.lineJoin = 'round';
  const near = data.buildings.filter((b) => inRect([b.r[0][0], b.r[0][1]], rect));
  const stroke = (b, width, color) => { ctx.beginPath(); ringPath(ctx, b.r[0], tx, ty); ctx.strokeStyle = color; ctx.lineWidth = width * sx; ctx.stroke(); ctx.fillStyle = color; ctx.fill(); };
  for (const b of near) if (b.st === 'villa') stroke(b, 9, 'rgba(110,146,72,0.9)');
  for (const b of near) if (b.h >= 40) stroke(b, 26, 'rgba(108,142,70,0.85)');
  for (const b of near) {
    if (b.h >= 40) stroke(b, 13, '#bdb6a4');
    else if (b.st === 'villa') stroke(b, 3.6, '#cdc4ae');
    else stroke(b, 7, '#bcb6a6');
  }
  for (const b of near) {
    const reach = Math.min(16, 3 + b.h * 0.12);
    ctx.shadowColor = 'rgba(12,20,14,0.62)'; ctx.shadowBlur = reach * sx;
    ctx.beginPath(); ringPath(ctx, b.r[0], tx, ty); ctx.fillStyle = '#6d6a60'; ctx.fill();
    ctx.shadowBlur = 0;
  }

  // roads: pavement, kerb, asphalt, markings
  ctx.lineCap = 'round';
  const isFoot = (k) => k === 'footway' || k === 'path' || k === 'steps' || k === 'cycleway';
  const line = (rd) => { ctx.beginPath(); ctx.moveTo(tx(rd.p[0]), ty(rd.p[1])); for (let i = 2; i < rd.p.length; i += 2) ctx.lineTo(tx(rd.p[i]), ty(rd.p[i + 1])); };
  for (let pass = 0; pass < 4; pass++) {
    for (const rd of data.roads) {
      if (rd.b || rd.t) continue;
      const foot = isFoot(rd.k), track = rd.k === 'track';
      line(rd);
      ctx.setLineDash([]);
      if (pass === 0) {
        if (foot || track) continue;
        ctx.strokeStyle = 'rgba(104,140,68,0.95)'; ctx.lineWidth = (rd.w + 7) * sx;   // verge
      } else if (pass === 1) {
        if (track) { ctx.strokeStyle = '#a99874'; ctx.lineWidth = rd.w * sx; }
        else if (foot) { ctx.strokeStyle = '#cbc3ae'; ctx.lineWidth = Math.max(rd.w * sx, 0.8); }
        else { ctx.strokeStyle = '#c6c1b2'; ctx.lineWidth = (rd.w + 3) * sx; }          // pavement
      } else if (pass === 2) {
        if (foot || track) continue;
        ctx.strokeStyle = (ROAD_RANK[rd.k] || 0) >= 3 ? '#45484c' : '#55575a'; ctx.lineWidth = rd.w * sx;
      } else {
        if (foot || track || rd.w < 6 || sx < 1) continue;
        ctx.strokeStyle = 'rgba(232,228,214,0.75)'; ctx.lineWidth = Math.max(0.6, 0.18 * sx); ctx.setLineDash([3 * sx, 5 * sx]);
      }
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);
  return cv;
}

function mulberry(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function tex(canvasOrImage) {
  const t = new THREE.CanvasTexture(canvasOrImage);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

export function buildGround(data, renderer) {
  const group = new THREE.Group();
  group.name = 'ground';
  const wide = data.meta.wide.rect;

  // ---- land top (triangulated OSM coastline polygons) + sloped shore walls
  const pos = [], uv = [], idx = [];
  const wpos = [], widx = [], wcol = [];
  const v2 = (r) => { const a = []; for (let i = 0; i < r.length; i += 2) a.push(new THREE.Vector2(r[i], r[i + 1])); return a; };
  for (const poly of data.land) {
    const contour = v2(poly.r[0]);
    const holes = poly.r.slice(1).map(v2);
    const tris = THREE.ShapeUtils.triangulateShape(contour, holes);
    const all = contour.concat(...holes);
    const base = pos.length / 3;
    // subdivide long edges so the surface can follow the terrain (split rule depends on the edge only: no cracks)
    const verts = all.map((p) => [p.x, p.y]);
    const mids = new Map();
    const mid = (i, j) => {
      const k = i < j ? i + ':' + j : j + ':' + i;
      let m = mids.get(k);
      if (m === undefined) { m = verts.push([(verts[i][0] + verts[j][0]) / 2, (verts[i][1] + verts[j][1]) / 2]) - 1; mids.set(k, m); }
      return m;
    };
    const long = (i, j) => (verts[i][0] - verts[j][0]) ** 2 + (verts[i][1] - verts[j][1]) ** 2 > 70 * 70;
    const out = [];
    const stack = tris.map((t) => [t[0], t[1], t[2]]);
    while (stack.length) {
      const [i, j, k] = stack.pop();
      const a = long(i, j), b = long(j, k), c = long(k, i);
      const n = a + b + c;
      if (!n) { out.push(i, j, k); continue; }
      if (n === 3) { const x = mid(i, j), y = mid(j, k), z = mid(k, i); stack.push([i, x, z], [x, j, y], [z, y, k], [x, y, z]); continue; }
      // rotate so that edge (p,q) is split
      let p = i, q = j, r = k;
      if (n === 1) { if (b) [p, q, r] = [j, k, i]; else if (c) [p, q, r] = [k, i, j]; const x = mid(p, q); stack.push([p, x, r], [x, q, r]); continue; }
      if (!a) [p, q, r] = [j, k, i]; else if (!b) [p, q, r] = [k, i, j]; // now (p,q) and (q,r) are split
      const x = mid(p, q), y = mid(q, r);
      stack.push([x, q, y], [p, x, y], [p, y, r]);
    }
    for (const [x, y] of verts) {
      pos.push(x, GROUND_Y + hAt(x, y), -y);
      uv.push((x - wide[0]) / (wide[2] - wide[0]), (y - wide[1]) / (wide[3] - wide[1]));
    }
    for (let t = 0; t < out.length; t += 3) {
      const a = verts[out[t]], b = verts[out[t + 1]], c = verts[out[t + 2]];
      const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (cross > 0) idx.push(base + out[t], base + out[t + 1], base + out[t + 2]);
      else idx.push(base + out[t], base + out[t + 2], base + out[t + 1]);
    }
    // shore: outer ring is CCW, holes CW -> "right of travel" always points away from land
    const sandy = poly.shore === 'sand';
    for (const ring of [contour, ...holes]) {
      const n = ring.length;
      const wb = wpos.length / 3;
      for (let i = 0; i < n; i++) {
        const p = ring[i], q = ring[(i + 1) % n], o = ring[(i - 1 + n) % n];
        let nx = (q.y - p.y) + (p.y - o.y), ny = -(q.x - p.x) - (p.x - o.x);
        const L = Math.hypot(nx, ny) || 1; nx /= L; ny /= L;
        const onEdge = Math.abs(p.x - wide[0]) < 0.6 || Math.abs(p.x - wide[2]) < 0.6 || Math.abs(p.y - wide[1]) < 0.6 || Math.abs(p.y - wide[3]) < 0.6;
        const off = onEdge ? 0 : sandy ? 8 : 4.5;
        wpos.push(p.x, GROUND_Y + hAt(p.x, p.y), -p.y, p.x + nx * off * 0.45, 0.35, -(p.y + ny * off * 0.45), p.x + nx * off, -4, -(p.y + ny * off));
        wcol.push(...(sandy ? [0.66, 0.55, 0.32, 0.52, 0.5, 0.33, 0.12, 0.34, 0.32] : [0.2, 0.22, 0.12, 0.27, 0.24, 0.17, 0.1, 0.14, 0.14]));
      }
      for (let i = 0; i < n; i++) {
        const a = wb + i * 3, b = wb + ((i + 1) % n) * 3;
        widx.push(a, a + 1, b, b, a + 1, b + 1, a + 1, a + 2, b + 1, b + 1, a + 2, b + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();

  // phones: iOS Safari cannot hold a canvas above ~16.7 Mpx, and memory is short
  const small = Math.min(window.screen.width, window.screen.height) < 820 && window.matchMedia('(pointer: coarse)').matches;
  const vecW = paintVector(data, wide, small ? 2048 : 4096);
  const vecI = paintVector(data, ISLAND_RECT, small ? 3072 : 6144);      // main island, about 0.5 m per pixel
  const textures = { vector: { wide: tex(vecW), core: tex(vecI) } };
  const uniforms = {
    tWide: { value: textures.vector.wide }, tCore: { value: textures.vector.core },
    uWide: { value: new THREE.Vector4(...wide) }, uCore: { value: new THREE.Vector4(...ISLAND_RECT) }, uGrain: { value: 1 },
    uTint: { value: new THREE.Color(0.66, 0.69, 0.6) },
  };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.96, metalness: 0, map: textures.vector.wide });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vEN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEN = vec2(position.x, -position.z);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vEN;\nuniform sampler2D tWide, tCore;\nuniform vec4 uWide, uCore;\nuniform vec3 uTint;\nuniform float uGrain;\nfloat gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat gNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gHash(i), gHash(i + vec2(1, 0)), f.x), mix(gHash(i + vec2(0, 1)), gHash(i + vec2(1, 1)), f.x), f.y); }')
      .replace('#include <map_fragment>', `
        vec2 uvW = (vEN - uWide.xy) / (uWide.zw - uWide.xy);
        vec2 uvC = (vEN - uCore.xy) / (uCore.zw - uCore.xy);
        vec3 gcol = texture2D(tWide, uvW).rgb;
        vec2 ed = min(uvC, 1.0 - uvC);
        float inC = smoothstep(0.0, 0.015, min(ed.x, ed.y));
        gcol = mix(gcol, texture2D(tCore, uvC).rgb, inC);
        // fine grain close to the camera, so the ground does not look like a blown-up picture
        float px = max(fwidth(vEN.x), fwidth(vEN.y));
        float fine = gNoise(vEN / 1.3) - 0.5, mid = gNoise(vEN / 7.0) - 0.5;
        float green = smoothstep(0.0, 0.04, gcol.g - max(gcol.r, gcol.b));
        float grain = fine * (0.16 + 0.3 * green) * clamp(1.6 - px, 0.0, 1.0) + mid * (0.08 + 0.2 * green) * clamp(1.6 - px / 5.0, 0.0, 1.0);
        diffuseColor.rgb *= gcol * uTint * (1.0 + grain * uGrain);`);
  };
  const land = new THREE.Mesh(g, mat);
  land.name = 'land'; land.receiveShadow = true;
  group.add(land);

  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(wpos, 3));
  wg.setAttribute('color', new THREE.Float32BufferAttribute(wcol, 3));
  wg.setIndex(widx);
  wg.computeVertexNormals();
  const walls = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
  walls.name = 'shore'; walls.receiveShadow = true;
  group.add(walls);

  // ---- tidal wetland / mangrove flats that lie seaward of the coastline, piers
  const flat = (kinds, y, color, opacity) => {
    const p = [], ix = [];
    for (const a of data.areas) {
      if (!kinds.includes(a.k)) continue;
      const contour = v2(a.r[0]), holes = a.r.slice(1).map(v2);
      const tris = THREE.ShapeUtils.triangulateShape(contour, holes);
      const all = contour.concat(...holes), base = p.length / 3;
      for (const q of all) p.push(q.x, y, -q.y);
      for (const t of tris) {
        const a0 = all[t[0]], b0 = all[t[1]], c0 = all[t[2]];
        const cr = (b0.x - a0.x) * (c0.y - a0.y) - (b0.y - a0.y) * (c0.x - a0.x);
        if (cr > 0) ix.push(base + t[0], base + t[1], base + t[2]); else ix.push(base + t[0], base + t[2], base + t[1]);
      }
    }
    if (!p.length) return null;
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    fg.setIndex(ix); fg.computeVertexNormals();
    const m = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ color, roughness: 1, transparent: opacity < 1, opacity, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    m.receiveShadow = true;
    return m;
  };
  const wet = flat(['wetland'], 0.22, 0x5d7f63, 0.82);
  if (wet) { wet.name = 'wetland'; group.add(wet); }
  const piers = flat(['pier', 'bridgearea'], GROUND_Y - 0.4, 0xa39986, 1);
  if (piers) { piers.name = 'piers'; piers.castShadow = true; group.add(piers); }

  const api = { group, land, uniforms, textures };
  return api;
}
