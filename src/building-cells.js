import * as THREE from 'three';

// Keep nearby island blocks together. The mainland has much less detail per square metre.
export function buildingCells(buildings) {
  const cells = new Map();
  for (const building of buildings) {
    const size = building.isl ? 160 : 1600;
    const [east, north] = building.r[0];
    const key = [size, Math.floor(east / size), Math.floor(north / size)].join('/');
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(building);
  }
  return cells.values();
}

function rangeGeometry(source, index, start, count, box) {
  const geometry = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute);
  geometry.setIndex(index);
  geometry.setDrawRange(start, count);
  geometry.boundingBox = box;
  geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  return geometry;
}

// One alternative index skips whole attached details, preserving the original walls,
// stepped roofs and facade shader. All levels use the same position and material data.
function distantIndex(source, ranges) {
  const skipCount = ranges.reduce((sum, range) => sum +
    (range.nearRanges || []).reduce((n, [a, b]) => n + b - a, 0), 0);
  if (!skipCount) return source;
  const original = source.array;
  const packed = new original.constructor(source.count - skipCount);
  let cursor = 0;
  for (const range of ranges) {
    range.farStart = cursor;
    let next = range.first;
    for (const [start, end] of range.nearRanges || []) {
      packed.set(original.subarray(next, start), cursor);
      cursor += start - next;
      next = end;
    }
    packed.set(original.subarray(next, range.end), cursor);
    cursor += range.end - next;
    range.farCount = cursor - range.farStart;
  }
  return new THREE.BufferAttribute(packed, 1);
}

export function addBuildingCells(mesh, ranges) {
  if (ranges.length < 2 && !ranges[0]?.nearRanges?.length) return;
  // Keep the complete index on the public mesh for picking, cutaways and the planting sampler.
  // Children borrow its GPU buffers and can be culled independently by the view and shadow cameras.
  mesh.layers.disableAll();
  const source = mesh.geometry;
  const farIndex = distantIndex(source.index, ranges);
  const distantOverview = new THREE.Mesh(rangeGeometry(source, farIndex, 0, farIndex.count, source.boundingBox), mesh.material);
  distantOverview.castShadow = distantOverview.receiveShadow = true;
  distantOverview.visible = false;
  const tiles = new THREE.Group();
  mesh.add(distantOverview, tiles);

  const levels = [];
  const worldBox = new THREE.Box3();
  for (const { first, end, box, nearRanges, farStart, farCount } of ranges) {
    const full = rangeGeometry(source, source.index, first, end - first, box);
    const cell = new THREE.Mesh(full, mesh.material);
    cell.castShadow = cell.receiveShadow = true;
    cell.intersectsFrustum = frustum => frustum.intersectsBox(worldBox.copy(box).applyMatrix4(cell.matrixWorld));
    tiles.add(cell);
    if (nearRanges?.length) {
      const distant = rangeGeometry(source, farIndex, farStart, farCount, box);
      levels.push({ cell, full, distant, first, end, box });
    }
  }
  return (camera, target, cutIndex, selectedIndex) => {
    // Most of the island fits on screen in the overview. One draw then costs less
    // than submitting dozens of visible cells, and also handles its large shadow map.
    const overview = target && cutIndex === undefined && selectedIndex === undefined &&
      camera.position.y - source.boundingBox.max.y > 980 && camera.position.distanceToSquared(target) > 3200 * 3200;
    distantOverview.visible = !!overview;
    tiles.visible = !overview;
    if (overview) return;
    for (const { cell, full, distant, first, end, box } of levels) {
      const pinned = (cutIndex >= first && cutIndex < end) || (selectedIndex >= first && selectedIndex < end);
      const threshold = cell.geometry === full ? 980 : 880;
      cell.geometry = pinned || box.distanceToPoint(camera.position) < threshold ? full : distant;
    }
  };
}
