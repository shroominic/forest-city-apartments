import * as THREE from 'three';

function inPolygon(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

// Grow each sourced room anchor across its own floor, stopping at its traced
// walls. This controls finishes only; a material transition never creates a wall.
export function interiorFloorTexture(plan, outline) {
  const [widthM, depthM] = plan.size;
  const density = Math.min(27, 380 / Math.max(widthM, depthM));
  const w = Math.ceil(widthM * density), h = Math.ceil(depthM * density);
  const roomAt = new Int16Array(w * h).fill(-1);
  const queue = new Int32Array(w * h);
  const px = u => Math.min(w - 1, Math.max(0, Math.round(u * (w - 1))));
  const py = v => Math.min(h - 1, Math.max(0, Math.round(v * (h - 1))));
  function barrier(x1, y1, x2, y2) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x2 - x1) * w, Math.abs(y2 - y1) * h) * 2));
    for (let i = 0; i <= steps; i++) {
      const x = px(x1 + (x2 - x1) * i / steps), y = py(y1 + (y2 - y1) * i / steps);
      roomAt[y * w + x] = -2;
    }
  }
  outline.forEach((p, i) => barrier(...p, ...outline[(i + 1) % outline.length]));
  for (const segment of plan.walls) barrier(...segment);
  const rooms = plan.rooms || [];
  let head = 0, tail = 0;
  rooms.forEach(({ at }, i) => {
    const index = py(at[1]) * w + px(at[0]);
    if (roomAt[index] === -1) { roomAt[index] = i; queue[tail++] = index; }
  });
  function visit(index, room) {
    if (roomAt[index] === -1) { roomAt[index] = room; queue[tail++] = index; }
  }
  while (head < tail) {
    const index = queue[head++], x = index % w, room = roomAt[index];
    if (x > 0) visit(index - 1, room);
    if (x < w - 1) visit(index + 1, room);
    if (index >= w) visit(index - w, room);
    if (index < w * (h - 1)) visit(index + w, room);
  }
  const wet = rooms.map(r => /bath|kitchen|utility|toilet/i.test(r.name));
  const pixels = new Uint8Array(w * h * 4);
  const terraces = plan.balconies || [];
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      const index = row * w + col, u = (col + .5) / w, v = (row + .5) / h;
      const x = u * widthM, y = v * depthM;
      const patio = terraces.some(r => inPolygon(u, v, r));
      let r, g, b, shade;
      if (patio || wet[roomAt[index]]) {
        const tile = patio ? .54 : .38;
        const grout = x % tile < .035 || y % tile < .035;
        [r, g, b] = patio ? [191, 162, 123] : [170, 193, 189];
        shade = grout ? -14 : ((Math.floor(x / tile) * 3 + Math.floor(y / tile) * 5) % 7) - 3;
      } else {
        const plank = Math.floor(y / .20), joint = (x + (plank % 3) * .56) % 1.68;
        const grain = Math.floor((x + (plank % 3) * .56) / 1.68);
        [r, g, b] = [215, 186, 150];
        shade = y % .20 < .018 || joint < .025 ? -13 : ((plank * 7 + grain * 3) % 9) - 4;
      }
      pixels[index * 4] = r + shade;
      pixels[index * 4 + 1] = g + shade;
      pixels[index * 4 + 2] = b + shade;
      pixels[index * 4 + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(pixels, w, h);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
