// Mainland relief from the open DEM; 0 on the reclaimed islands and along the coast.
let T = null, D = null;
export async function loadTerrain(meta, url = 'data/terrain.bin') {
  if (!meta) return false;
  try {
    const r = await fetch(url);
    if (!r.ok) return false;
    D = new Uint16Array(await r.arrayBuffer());
    T = meta;
    return D.length === meta.w * meta.h;
  } catch { D = null; return false; }
}
export function hAt(e, n) {
  if (!D) return 0;
  const [x0, y0, x1, y1] = T.rect;
  const fx = Math.min(T.w - 1.001, Math.max(0, ((e - x0) / (x1 - x0)) * T.w - 0.5));
  const fy = Math.min(T.h - 1.001, Math.max(0, ((y1 - n) / (y1 - y0)) * T.h - 0.5));
  const ix = fx | 0, iy = fy | 0, ax = fx - ix, ay = fy - iy;
  const a = D[iy * T.w + ix], b = D[iy * T.w + ix + 1], c = D[(iy + 1) * T.w + ix], d = D[(iy + 1) * T.w + ix + 1];
  return ((a * (1 - ax) + b * ax) * (1 - ay) + (c * (1 - ax) + d * ax) * ay) * T.unit;
}
