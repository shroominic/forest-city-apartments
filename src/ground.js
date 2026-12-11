import * as THREE from 'three';
import { GROUND_Y } from './geo.js';
import { hAt } from './terrain.js';

export const ISLAND_RECT = [-2150, -700, 1150, 1250];
const wideUrl = new URL('./assets/ground-wide.webp', import.meta.url).href;
const islandUrl = new URL('./assets/ground-island.webp', import.meta.url).href;
const detailUrl = new URL('./assets/ground-detail.webp', import.meta.url).href;

export async function loadGroundMaps(renderer) {
  const loader = new THREE.TextureLoader();
  const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  async function load(url) {
    const texture = await loader.loadAsync(url);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = anisotropy;
    return texture;
  }
  const [wide, core] = await Promise.all([load(wideUrl), load(islandUrl)]);
  return { wide, core, loadDetail: () => load(detailUrl) };
}

export function buildGround(data, maps, { low = false } = {}) {
  const group = new THREE.Group();
  group.name = 'ground';
  const wide = data.meta.wide.rect;

  // ---- land top (triangulated OSM coastline polygons) + sloped shore walls
  const edgeLength = low ? 140 : 70;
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
    const long = (i, j) => (verts[i][0] - verts[j][0]) ** 2 + (verts[i][1] - verts[j][1]) ** 2 > edgeLength * edgeLength;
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

  const textures = { vector: { wide: maps.wide, core: maps.core } };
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

  let detailRequested = false;
  function requestDetail(invalidate) {
    if (detailRequested || low) return;
    detailRequested = true;
    maps.loadDetail().then(detail => {
      textures.vector.core.dispose();
      uniforms.tCore.value = textures.vector.core = detail;
      invalidate();
    }).catch(() => { /* The overview texture still covers the island. */ });
  }
  return { group, land, uniforms, textures, requestDetail };
}
