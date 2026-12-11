import * as THREE from 'three';

// Keep adjacent source records together without reordering overlapping triangles.
export function* buildingCells(buildings) {
  let previousKey, cell = [];
  for (const building of buildings) {
    const size = building.isl ? 160 : 1600;
    const [east, north] = building.r[0];
    const key = [size, Math.floor(east / size), Math.floor(north / size)].join('/');
    if (key !== previousKey && cell.length) {
      yield cell;
      cell = [];
    }
    previousKey = key;
    cell.push(building);
  }
  if (cell.length) yield cell;
}

// Trim only entire runs outside the current pass. Everything between the first
// and last candidate stays in one draw, with the original material and order.
export function cullBuildingRanges(mesh, ranges) {
  if (ranges.length < 2) return;
  const geometry = mesh.geometry;
  const projection = new THREE.Matrix4();
  const frustum = new THREE.Frustum();
  // Bounds were built from JS numbers before upload to Float32 GPU buffers.
  for (const { box } of ranges) box.expandByScalar(.05);

  function pass() {
    const lastProjection = new THREE.Matrix4();
    let start = 0, count = geometry.index.count, initialized = false;
    return camera => {
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
      if (!initialized || !lastProjection.equals(projection)) {
        initialized = true;
        lastProjection.copy(projection);
        frustum.setFromProjectionMatrix(projection, camera.coordinateSystem, camera.reversedDepth);
        let first = 0, last = ranges.length - 1;
        while (first <= last && !frustum.intersectsBox(ranges[first].box)) first++;
        while (last >= first && !frustum.intersectsBox(ranges[last].box)) last--;
        start = first <= last ? ranges[first].first : 0;
        count = first <= last ? ranges[last].end - start : 0;
      }
      geometry.setDrawRange(start, count);
    };
  }
  const colorPass = pass(), shadowPass = pass();
  mesh.onBeforeRender = (_renderer, _scene, camera) => colorPass(camera);
  mesh.onBeforeShadow = (_renderer, _object, _camera, shadowCamera) => shadowPass(shadowCamera);
  mesh.onAfterRender = mesh.onAfterShadow = () => geometry.setDrawRange(0, Infinity);
}
