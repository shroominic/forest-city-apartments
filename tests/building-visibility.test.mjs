import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { buildBuildings } from '../src/buildings.js';

function tower(id, east, label = 'Residential') {
  return { id, label, k: 'residential', isl: 1, h: 30,
    r: [[east, -5, east + 10, -5, east + 10, 5, east, 5]] };
}

const ray = new THREE.Ray(new THREE.Vector3(-20, 7, 0), new THREE.Vector3(1, 0, 0));

test('cutaway hides one block from rendering and picking, then restores its exact triangles', () => {
  const front = tower('front', 0), back = tower('back', 20);
  const layer = buildBuildings({ buildings: [front, back] });
  const index = layer.mesh.geometry.index;
  const original = index.array.slice();
  const facade = layer.facadeGeometry(front);
  const split = facade.index.count;
  assert.equal(facade.getAttribute('position'), layer.mesh.geometry.getAttribute('position'));
  assert.deepEqual(facade.index.array, original.slice(0, split));
  assert.equal(layer.pick(ray).part, front);
  assert.equal(layer.pickAt(0), front);
  layer.select(front);
  assert.equal(layer.highlight.visible, true);

  layer.setHiddenBuilding(front);
  assert.equal(layer.highlight.visible, false);
  layer.select(front);
  assert.equal(layer.highlight.visible, false);
  assert.equal(new Set(index.array.slice(0, split)).size, 1);
  assert.deepEqual(index.array.slice(split), original.slice(split));
  assert.equal(layer.pickAt(0), null);
  assert.equal(layer.pickAt(split / 3), back);
  assert.equal(layer.pick(ray).part, back);
  assert.equal(layer.facadeGeometry(front), facade);
  assert.deepEqual(facade.index.array, original.slice(0, split));
  assert.deepEqual(index.updateRanges, [{ start: 0, count: split }]);

  layer.setHiddenBuilding(back);
  assert.deepEqual(index.array.slice(0, split), original.slice(0, split));
  assert.deepEqual(layer.facadeGeometry(back).index.array, original.slice(split));
  assert.equal(layer.pick(ray).part, front);
  assert.equal(layer.pickAt(split / 3), null);
  layer.setHiddenBuilding(null);
  assert.deepEqual(index.array, original);
  assert.equal(layer.pickAt(split / 3), back);
});

test('a multi-block highlight and its representative follow the visible parts of the complex', () => {
  const lead = tower('first', 0, 'North Court'), second = tower('second', 20, 'North Court');
  const layer = buildBuildings({ buildings: [lead, second] });
  const full = layer.mesh.geometry.index.count;
  layer.select(second);
  const highlightCount = () => layer.highlight.children[0].geometry.getAttribute('position').count;
  assert.equal(highlightCount(), full);
  layer.setHiddenBuilding(lead);
  assert.equal(layer.pick(ray).b, second);
  assert.equal(layer.highlight.visible, true);
  assert.equal(highlightCount(), layer.facadeGeometry(second).index.count);
  layer.setHiddenBuilding(null);
  assert.equal(highlightCount(), full);
  assert.equal(layer.pick(ray).b, lead);
});

test('overview, cell and cutaway draws keep the same material and exact selectable facade', () => {
  const front = tower('front', 0), back = tower('back', 2000);
  const points = [0, 0, 0, 10, 0, 0, 0, 30, 0, 10, 30, 0];
  const part = {
    P: points, N: points.map(() => 0), UV: Array(8).fill(0), C: Array(12).fill(1),
    M: Array(16).fill(0), I: [0, 1, 2, 1, 3, 2], nearRanges: [[3, 6]],
  };
  const landmarks = { parts: new Map([[front, part]]), scenery: [] };
  const layer = buildBuildings({ buildings: [front, back] }, landmarks, { low: true });
  const original = layer.mesh.geometry.index.array.slice();
  const camera = new THREE.PerspectiveCamera(42, 1, 1, 20000);
  const target = new THREE.Vector3(5, 12, 0);
  function drawing() {
    const drawn = [];
    camera.updateMatrixWorld();
    layer.mesh.updateMatrixWorld(true);
    const frustum = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    layer.mesh.traverseVisible(cell => {
      if (!cell.isMesh || !camera.layers.test(cell.layers) || !cell.intersectsFrustum(frustum)) return;
      assert.equal(cell.material, layer.mesh.material);
      assert.equal(cell.geometry.getAttribute('position'), layer.mesh.geometry.getAttribute('position'));
      const { start, count } = cell.geometry.drawRange;
      drawn.push(Array.from(cell.geometry.index.array.subarray(start, start + count)));
    });
    return drawn;
  }

  camera.position.set(5, 1800, 5000);
  camera.lookAt(target);
  layer.update(camera, target);
  assert.deepEqual(drawing(), [[...original.slice(0, 3), ...original.slice(6)]]);
  camera.position.set(5, 12, 140);
  camera.lookAt(target);
  layer.update(camera, target);
  assert.deepEqual(drawing(), [Array.from(original.slice(0, 6))]);

  camera.position.set(5, 1800, 5000);
  camera.lookAt(target);
  layer.update(camera, target);
  layer.setHiddenBuilding(front);
  const hidden = drawing();
  assert.ok(hidden.every(indices => indices.every(i => i === 0 || i >= 4)));
  assert.equal(layer.pickAt(0), null);
  assert.deepEqual(layer.facadeGeometry(front).index.array, original.slice(0, 6));
  layer.setHiddenBuilding(null);
  assert.deepEqual(layer.mesh.geometry.index.array, original);
  assert.deepEqual(drawing(), [[...original.slice(0, 3), ...original.slice(6)]]);
});
