// Hand-made models that replace the generic extrusion of the main buildings. See README.md here.
import * as T from 'three';
import { GROUND_Y, rng, strHash } from '../geo.js';
import { hAt } from '../terrain.js';
import { geom2d, soup, surface } from './kit.js';

const LOADERS = {
  'marina-hotel': () => import('./marina-hotel.js'),
  carnelian: () => import('./carnelian.js'),
  'transport-hub': () => import('./transport-hub.js'),
  'sales-gallery': () => import('./sales-gallery.js'),
  commercial: () => import('./commercial.js'),
  'north-court': () => import('./north-court.js'),
  'towers-a': () => import('./towers-a.js'), // residential towers
};

// Unpublished models in ./drafts, a local folder that may not exist (import.meta.glob then matches nothing).
// They load only on the dev server with ?lm=<id>, and are left out of builds.
const DRAFTS = import.meta.env.DEV
  ? Object.fromEntries(Object.entries(import.meta.glob('./drafts/*.js')).map(([file, load]) => [file.slice('./drafts/'.length, -'.js'.length), load]))
  : {};

/** { parts: Map(building -> soup), scenery: [soup], info: { id: { center, radius, height, triangles } } } */
export async function loadLandmarks(data, { low = false } = {}) {
  const out = { parts: new Map(), scenery: [], info: {}, glsl: '', objects: [], clear: [] };
  // dev only: ?lm=<id>[,<id>...] loads just those models, so work on one cannot break another
  const only = import.meta.env.DEV ? new URLSearchParams(location.search).get('lm')?.split(',') : null;
  const list = only ? Object.entries({ ...LOADERS, ...DRAFTS }).filter(([id]) => only.includes(id)) : Object.entries(LOADERS).filter(
    ([id]) => !low || ['carnelian', 'marina-hotel', 'towers-a'].includes(id)
  );
  for (const [id, load] of list) {
    try {
      const model = await load();
      const mine = data.buildings.filter(model.match);
      if (!model.build || !mine.length) continue;
      const parts = new Map(), scenery = soup(), objects = [], clear = [];
      if (model.facadeGLSL) out.glsl = model.facadeGLSL; // one model's own window shader (facade 'custom')
      model.build({
        buildings: mine, data, geom2d,
        part(b) { if (!parts.has(b)) parts.set(b, soup()); return surface(parts.get(b)); },
        scenery: surface(scenery),
        groundAt: (e, n) => GROUND_Y + hAt(e, n),
        random: (b) => rng((strHash(String(b.id)) * 4294967296) >>> 0),
        // landscaping: hide the generic scattered trees inside a ring [[e,n],...], then plant your own
        clearTrees(ring) { clear.push(geom2d.ring(ring).map((p) => [p.x, p.y])); },
        /** Many copies of one geometry (vertex colours) in one draw call. items: [{ e, n, y, scale, rot, tint }] */
        instances(geometry, items, o = {}) {
          if (!items.length) return;
          const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: o.rough ?? 0.92, side: o.doubleSide ? T.DoubleSide : T.FrontSide, flatShading: !!o.flat });
          const mesh = new T.InstancedMesh(geometry, mat, items.length);
          const m = new T.Matrix4(), q = new T.Quaternion(), s = new T.Vector3(), at = new T.Vector3(), up = new T.Vector3(0, 1, 0), c = new T.Color();
          items.forEach((it, i) => {
            const k = it.scale ?? 1;
            at.set(it.e, it.y ?? GROUND_Y + hAt(it.e, it.n), -it.n);
            if (Array.isArray(k)) s.fromArray(k); else s.setScalar(k);
            mesh.setMatrixAt(i, m.compose(at, q.setFromAxisAngle(up, it.rot ?? 0), s));
            if (it.tint) mesh.setColorAt(i, c.setRGB(...it.tint));
          });
          mesh.castShadow = o.castShadow ?? true;
          mesh.receiveShadow = true;
          mesh.computeBoundingSphere();
          objects.push(mesh);
        },
      });
      let triangles = scenery.I.length / 3, x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, top = 0;
      for (const [b, s] of parts) {
        if (!s.I.length) { parts.delete(b); continue; }
        if (s.P.some((v) => !Number.isFinite(v))) throw new Error('not-a-number position in ' + b.id);
        triangles += s.I.length / 3;
        for (let i = 0; i < s.P.length; i += 3) { x0 = Math.min(x0, s.P[i]); x1 = Math.max(x1, s.P[i]); z0 = Math.min(z0, s.P[i + 2]); z1 = Math.max(z1, s.P[i + 2]); top = Math.max(top, s.P[i + 1]); }
      }
      for (const o of objects) triangles += ((o.geometry.index?.count ?? o.geometry.getAttribute('position').count) / 3) * o.count;
      if (!parts.size) for (const b of mine) for (let i = 0; i < b.r[0].length; i += 2) { x0 = Math.min(x0, b.r[0][i]); x1 = Math.max(x1, b.r[0][i]); z0 = Math.min(z0, -b.r[0][i + 1]); z1 = Math.max(z1, -b.r[0][i + 1]); top = Math.max(top, b.h); }
      out.objects.push(...objects);
      out.clear.push(...clear);
      for (const [b, s] of parts) out.parts.set(b, s);
      if (scenery.I.length) out.scenery.push(scenery);
      out.info[id] = { center: [(x0 + x1) / 2, -(z0 + z1) / 2], radius: Math.hypot(x1 - x0, z1 - z0) / 2, height: top, triangles: Math.round(triangles), replaced: parts.size, matched: mine.length };
    } catch (err) {
      console.error('[landmark]', id, err); // that building keeps the generic look
    }
  }
  return out;
}
