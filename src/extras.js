// The map pins of the page.
import { t } from './i18n.js';
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { GROUND_Y } from './geo.js';
import { hAt } from './terrain.js';

// ------------------------------------------------------------------ map pins (data.pins)
const ICONS = {
  transport: '<path d="M6 17V5h12v12H6M6 11h12M8 20v-3M16 20v-3M9 14h.01M15 14h.01"/>',
  cowork: '<path d="M5 6h14v9H5zM2 19h20"/>',
  gym: '<path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/>',
  clinic: '<path d="M12 5v14M5 12h14"/>',
  hub: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>',
};
const PRIORITY = { hub: 0, cowork: 1, clinic: 2, gym: 3, transport: 4 }; // lower number keeps the shorter stem

// Markers that point at a ground-floor entrance, not at the roof: kind -> building label
const AT_GROUND = { clinic: 'Longevity Clinic' };

/** Points just outside the footprint at ground floor, one for each of 12 directions: [{ x, z, dx, dz }]. */
function doorsteps(ring) {
  const pts = [];
  for (let i = 0; i < ring.length; i += 2) pts.push([ring[i], ring[i + 1]]);
  const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
  const out = [];
  for (let k = 0; k < 12; k++) {
    const dx = Math.cos((k * Math.PI) / 6), dy = Math.sin((k * Math.PI) / 6);
    let far = 0;
    pts.forEach((a, i) => { // where a ray from the middle leaves the outline
      const b = pts[(i + 1) % pts.length], ex = b[0] - a[0], ey = b[1] - a[1], det = ex * dy - ey * dx;
      if (Math.abs(det) < 1e-6) return;
      const r = (ex * (a[1] - c[1]) - ey * (a[0] - c[0])) / det, s = (dx * (a[1] - c[1]) - dy * (a[0] - c[0])) / det;
      if (r > far && s >= 0 && s <= 1) far = r;
    });
    out.push({ x: c[0] + dx * (far + 3), z: -(c[1] + dy * (far + 3)), dx, dz: -dy });
  }
  return { c: { x: c[0], z: -c[1] }, out };
}

/** Returns { group, update(camera, width, height) }. `update` keeps the pins from covering each other. */
export function buildPins(data, onOpen = () => {}) {
  const group = new THREE.Group(); group.name = 'pins';
  const pins = [];
  for (const p of data.pins || []) {
    if (!p || !p.n || !Array.isArray(p.p)) continue;
    const el = document.createElement('div');
    el.className = 'mpin';
    el.dataset.kind = p.kind || '';
    el.innerHTML = `<button type="button" class="mpin-body"><i class="mpin-ico"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[p.kind] || ICONS.hub}</svg></i><span></span></button><div class="mpin-stem"></div><div class="mpin-dot"></div>`;
    el.querySelector('span').textContent = t(p.n);
    const body = el.firstElementChild;
    body.addEventListener('pointerdown', (e) => e.stopPropagation());
    body.addEventListener('click', () => onOpen(p.kind));
    const o = new CSS2DObject(el);
    o.center.set(0.5, 1);
    o.position.set(p.p[0], GROUND_Y + hAt(p.p[0], p.p[1]) + (Number(p.h) || 12) + 3, -p.p[1]);
    group.add(o);
    const house = AT_GROUND[p.kind] && data.buildings.find((b) => b.label === AT_GROUND[p.kind]);
    const doors = house ? doorsteps(house.r[0]) : null;
    if (doors) o.position.y = GROUND_Y + hAt(p.p[0], p.p[1]) + 3;
    const base = doors ? 64 : 20; // a longer stem keeps the entrance visible under the label
    el.style.setProperty('--stem', base + 'px');
    pins.push({ o, el, body: el.firstElementChild, pri: PRIORITY[p.kind] ?? 9, stem: base, base, doors, door: null, dx: 0, w: 0, h: 0 });
  }
  pins.sort((a, b) => a.pri - b.pri);
  const v = new THREE.Vector3();
  const update = (camera, width, height) => {
    const taken = [];
    for (const pin of pins) {
      if (!pin.w) { pin.w = pin.body.offsetWidth; pin.h = pin.body.offsetHeight; if (!pin.w) continue; }
      if (pin.doors) {
        // the entrance side that faces the camera, so the dot never sits behind or inside its own building
        const { c, out } = pin.doors, cx = camera.position.x - c.x, cz = camera.position.z - c.z, len = Math.hypot(cx, cz) || 1;
        const facing = (d) => (d.dx * cx + d.dz * cz) / len;
        let best = pin.door;
        for (const d of out) if (!best || facing(d) > facing(best) + 0.08) best = d; // 0.08: no flicker between two
        if (best !== pin.door) { pin.door = best; pin.o.position.x = best.x; pin.o.position.z = best.z; pin.o.updateMatrixWorld(); }
      }
      v.copy(pin.o.position).project(camera);
      if (v.z > 1 || Math.abs(v.x) > 1.02 || v.y < -1 || v.y > 1.1) { pin.el.style.visibility = 'hidden'; continue; }
      pin.el.style.visibility = '';
      const x = ((v.x + 1) / 2) * width, y = ((1 - v.y) / 2) * height;
      // keep the pill on screen; the stem and dot stay on the true position
      const half = pin.w / 2, limit = Math.max(0, half - 14);
      const dx = Math.round(THREE.MathUtils.clamp(Math.max(0, half + 6 - x) - Math.max(0, x + half + 6 - width), -limit, limit));
      let stem = pin.base;
      const rect = () => [x + dx - half, y - stem - 6 - pin.h, x + dx + half, y - stem - 6];
      let r = rect();
      // lift a pill that would cover another one, but never lift it off the top of the screen
      for (let i = 0; i < 4 && r[1] - pin.h - 6 > 4 && taken.some((q) => r[0] < q[2] + 4 && r[2] > q[0] - 4 && r[1] < q[3] + 4 && r[3] > q[1] - 4); i++) { stem += pin.h + 6; r = rect(); }
      taken.push(r);
      if (stem !== pin.stem) { pin.stem = stem; pin.el.style.setProperty('--stem', stem + 'px'); }
      if (dx !== pin.dx) { pin.dx = dx; pin.el.style.setProperty('--dx', dx + 'px'); }
    }
  };
  return { group, update };
}
