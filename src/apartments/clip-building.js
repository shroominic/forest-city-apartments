import * as THREE from 'three';

// The source is the original indexed tower facade inside a batched island mesh.
// Copy only surviving vertices and interpolate every facade attribute at the
// horizontal cut. The new mesh can share the island's existing shader and shadows.
export function clipBuildingBelow(source, ceiling) {
  const position = source.getAttribute('position');
  const input = source.getIndex();
  const channels = Object.entries(source.attributes).map(([name, attr]) => ({ name, attr, values: [] }));
  const originals = new Map(), intersections = new Map(), indices = [];
  let count = 0;
  function vertex(a, b, t) {
    for (const { attr, values } of channels) {
      for (let component = 0; component < attr.itemSize; component++) {
        const first = attr.getComponent(a, component);
        values.push(a === b ? first : first + t * (attr.getComponent(b, component) - first));
      }
    }
    return count++;
  }
  function original(i) {
    if (!originals.has(i)) originals.set(i, vertex(i, i, 0));
    return originals.get(i);
  }
  function intersection(a, b) {
    if (position.getY(a) === ceiling) return original(a);
    if (position.getY(b) === ceiling) return original(b);
    const lo = Math.min(a, b), hi = Math.max(a, b), key = lo * position.count + hi;
    if (!intersections.has(key)) {
      const t = (ceiling - position.getY(lo)) / (position.getY(hi) - position.getY(lo));
      intersections.set(key, vertex(lo, hi, t));
    }
    return intersections.get(key);
  }
  const face = [0, 0, 0], clipped = [];
  for (let i = 0; i < input.count; i += 3) {
    face[0] = input.getX(i); face[1] = input.getX(i + 1); face[2] = input.getX(i + 2);
    clipped.length = 0;
    for (let j = 0; j < 3; j++) {
      const a = face[(j + 2) % 3], b = face[j];
      const aInside = position.getY(a) <= ceiling, bInside = position.getY(b) <= ceiling;
      if (aInside !== bInside) clipped.push(intersection(a, b));
      if (bInside) clipped.push(original(b));
    }
    for (let j = 2; j < clipped.length; j++) {
      if (clipped[0] !== clipped[j - 1] && clipped[j - 1] !== clipped[j] && clipped[j] !== clipped[0]) {
        indices.push(clipped[0], clipped[j - 1], clipped[j]);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  for (const { name, attr, values } of channels) geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, attr.itemSize));
  geometry.setIndex(indices);
  if (indices.length) geometry.computeBoundingSphere();
  return geometry;
}
