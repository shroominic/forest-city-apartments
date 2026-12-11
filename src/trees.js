import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { GROUND_Y, rng } from './geo.js';
import { hAt } from './terrain.js';

function colored(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.getAttribute('position').count;
  const c = new Float32Array(n * 3);
  const col = new THREE.Color(color);
  for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.deleteAttribute('uv');
  return g;
}

// a lumpy, smooth-shaded crown: darker underneath, lighter on top
function crown(radius, squash, dx, dy, dz, base, top, seed) {
  const rand = rng(seed);
  let g = new THREE.IcosahedronGeometry(radius, 1);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  g = mergeVertices(g);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const k = 0.78 + rand() * 0.44;
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * squash, pos.getZ(i) * k);
  }
  g.computeVertexNormals();
  const col = new Float32Array(pos.count * 3), a = new THREE.Color(base), b = new THREE.Color(top), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp(pos.getY(i) / (radius * squash) * 0.6 + 0.5 + (rand() - 0.5) * 0.35, 0, 1);
    c.copy(a).lerp(b, t);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.translate(dx, dy, dz);
  return g.toNonIndexed();
}
function broadleaf() {
  const trunk = colored(new THREE.CylinderGeometry(0.14, 0.26, 3.2, 5, 1, true).translate(0, 1.6, 0), 0x4d3f30);
  return mergeGeometries([
    trunk,
    crown(2.5, 0.78, 0, 4.3, 0, 0x1d3a17, 0x4f7a2c, 3),
    crown(1.8, 0.8, 1.5, 3.7, 0.5, 0x1b3515, 0x456f28, 5),
    crown(1.6, 0.8, -1.2, 3.9, -0.9, 0x213f19, 0x5c8732, 8),
    crown(1.3, 0.85, -0.1, 5.6, 0.5, 0x2b4d1e, 0x6a9438, 13),
  ]);
}
function palm(height = 9, leafLen = 3.6, color = 0x3f6b2a) {
  const trunk = new THREE.CylinderGeometry(0.11, 0.22, height, 5, 3, true).translate(0, height / 2, 0);
  const tp = trunk.getAttribute('position');
  for (let i = 0; i < tp.count; i++) tp.setX(i, tp.getX(i) + Math.pow(tp.getY(i) / height, 2) * 0.7); // slight lean
  trunk.computeVertexNormals();
  const parts = [colored(trunk, 0x75654c)];
  const rand = rng(41);
  const fronds = 11, seg = 5;
  for (let i = 0; i < fronds; i++) {
    const a = (i / fronds) * Math.PI * 2 + rand() * 0.4;
    const L = leafLen * (0.82 + rand() * 0.36), lift = 0.5 + rand() * 0.9;
    const pts = [], idx = [];
    for (let k = 0; k <= seg; k++) {
      const t = k / seg;
      const x = L * t, y = lift * Math.sin(t * Math.PI * 0.75) - 2.0 * t * t * t;
      const w = 0.52 * Math.sin(Math.PI * Math.min(0.96, t * 0.9 + 0.08)) * (k % 2 ? 1 : 0.68); // serrated edge
      pts.push(x, y - 0.12, -w, x, y + 0.05, 0, x, y - 0.12, w);
      if (k < seg) { const q = k * 3; idx.push(q, q + 3, q + 1, q + 1, q + 3, q + 4, q + 1, q + 4, q + 2, q + 2, q + 4, q + 5); }
    }
    const leaf = new THREE.BufferGeometry();
    leaf.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    leaf.setIndex(idx);
    leaf.computeVertexNormals();
    leaf.rotateY(a); leaf.translate(0.7, height, 0);
    parts.push(colored(leaf, i % 3 === 0 ? 0x5a8433 : i % 3 === 1 ? color : 0x4c782e));
  }
  return mergeGeometries(parts);
}
function shrub() {
  return mergeGeometries([
    crown(2.3, 0.7, 0, 1.4, 0, 0x1f3a1f, 0x44663a, 21),
    crown(1.6, 0.7, 1.7, 1.0, 0.8, 0x1d371e, 0x3d5e34, 22),
  ]);
}

const TYPES = [
  { name: 'broadleaf', geo: broadleaf, shadow: true },
  { name: 'palm', geo: () => palm(9.5, 3.9), shadow: true, double: true },
  { name: 'mangrove', geo: shrub, shadow: false },
  { name: 'oilpalm', geo: () => palm(3.2, 4.4, 0x34602a), shadow: false, double: true },
];

// low-poly stand-ins used away from the camera (8 triangles each)
function blob(ry, rr, color) { return colored(new THREE.OctahedronGeometry(rr, 0).scale(1, ry / rr, 1).translate(0, ry + 2.2, 0), color); }
const LOW = [
  () => blob(2.0, 2.9, 0x38601f),
  () => colored(new THREE.OctahedronGeometry(3.4, 0).scale(1, 0.32, 1).translate(0, 9.4, 0), 0x436e2a),
  () => colored(new THREE.OctahedronGeometry(2.8, 0).scale(1, 0.75, 1).translate(0, 1.4, 0), 0x35562f),
  () => colored(new THREE.OctahedronGeometry(4.2, 0).scale(1, 0.38, 1).translate(0, 3.2, 0), 0x34602a),
];

const inRing = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };

/** clear: rings [[e,n],...] where a landscaped model plants its own garden instead. */
export async function buildTrees(url = 'data/trees.bin', chunk = 700, clear = []) {
  const buf = await (await fetch(url)).arrayBuffer();
  let f = new Float32Array(buf);
  if (clear.length) {
    const gardens = clear.map(ring => {
      const bounds = new THREE.Box2();
      for (const [x, y] of ring) {
        bounds.min.x = Math.min(bounds.min.x, x); bounds.max.x = Math.max(bounds.max.x, x);
        bounds.min.y = Math.min(bounds.min.y, y); bounds.max.y = Math.max(bounds.max.y, y);
      }
      return { ring, bounds };
    });
    let count = 0;
    for (let i = 0; i < f.length; i += 4) {
      const x = f[i], y = f[i + 1];
      if (gardens.some(({ bounds: { min, max }, ring }) => x >= min.x && x <= max.x &&
        y >= min.y && y <= max.y && inRing(x, y, ring))) continue;
      if (count !== i) f.copyWithin(count, i, i + 4);
      count += 4;
    }
    f = f.subarray(0, count);
  }
  const n = f.length / 4;
  const group = new THREE.Group();
  group.name = 'trees';
  const mats = TYPES.map((t) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: t.double ? THREE.DoubleSide : THREE.FrontSide, flatShading: !!t.double }));
  const lowMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
  const geos = TYPES.map((t) => t.geo());
  const lows = LOW.map((g) => g());
  const buckets = new Map();
  for (let i = 0; i < n; i++) {
    const x = f[i * 4], y = f[i * 4 + 1], type = f[i * 4 + 3] | 0;
    const k = type + ':' + Math.floor(x / chunk) + ':' + Math.floor(y / chunk);
    let b = buckets.get(k);
    if (!b) buckets.set(k, (b = { type, idx: [] }));
    b.idx.push(i);
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  const rand = rng(99);
  let total = 0;
  const cells = [];
  for (const b of buckets.values()) {
    // shuffle so that drawing only the first N instances thins the cell evenly
    for (let i = b.idx.length - 1; i > 0; i--) { const j = (rand() * (i + 1)) | 0; [b.idx[i], b.idx[j]] = [b.idx[j], b.idx[i]]; }
    const im = new THREE.InstancedMesh(geos[b.type], mats[b.type], b.idx.length);
    let k = 0;
    for (const i of b.idx) {
      const sc = f[i * 4 + 2];
      const th = hAt(f[i * 4], f[i * 4 + 1]);
      p.set(f[i * 4], th + (b.type === 2 ? Math.min(GROUND_Y, 0.4 + rand() * 1.2) - 0.4 : GROUND_Y - 0.1), -f[i * 4 + 1]);
      q.setFromAxisAngle(up, rand() * Math.PI * 2);
      s.set(sc, sc * (0.85 + rand() * 0.35), sc);
      m.compose(p, q, s);
      im.setMatrixAt(k, m);
      const v = 0.72 + rand() * 0.55, warm = rand();
      col.setRGB(v * (0.85 + warm * 0.45), v * (0.95 + warm * 0.1), v * (1.1 - warm * 0.45));
      im.setColorAt(k, col);
      k++;
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    im.castShadow = TYPES[b.type].shadow;
    im.userData.treeType = b.type;
    // Both tree levels use exactly the same transforms and tints.
    const low = new THREE.InstancedMesh(lows[b.type], lowMat, 0);
    low.count = im.count;
    low.instanceMatrix = im.instanceMatrix;
    low.instanceColor = im.instanceColor;
    low.boundingSphere = im.boundingSphere.clone();
    low.visible = false;
    group.add(im, low);
    cells.push({ hi: im, low, n: b.idx.length, c: im.boundingSphere.center.clone(), r: im.boundingSphere.radius });
    total += b.idx.length;
  }
  group.userData.count = total;
  group.userData.cells = cells;
  group.userData.update = (camPos) => {
    for (const cell of cells) {
      const d = Math.max(0, camPos.distanceTo(cell.c) - cell.r);
      const near = d < 650;
      cell.hi.visible = near;
      cell.low.visible = !near && d < 11000;
      if (!near) cell.low.count = d < 2500 ? cell.n : Math.max(1, Math.ceil(cell.n * (d < 5000 ? 0.55 : 0.22)));
    }
  };
  return group;
}
