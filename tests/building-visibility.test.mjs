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

test('each camera pass preserves full geometry and can trim offscreen ends of the original index', () => {
  const front = tower('front', 0), back = tower('back', 2000), neighbor = tower('neighbor', 30);
  const points = [0, 0, 0, 10, 0, 0, 0, 30, 0, 10, 30, 0];
  const facade = {
    P: points, N: points.map(() => 0), UV: Array(8).fill(0), C: Array(12).fill(1),
    M: Array(16).fill(0), I: [0, 1, 2, 1, 3, 2],
  };
  const layer = buildBuildings({ buildings: [front, neighbor, back] },
    { parts: new Map([[front, facade]]), scenery: [] });
  const { mesh } = layer;
  const geometry = mesh.geometry;
  const full = geometry.index.array.slice();
  const firstBack = full.findIndex((_, index) => index % 3 === 0 && layer.pickAt(index / 3) === back);
  assert.ok(firstBack > 6);
  function camera(x, z, targetX) {
    const eye = new THREE.PerspectiveCamera(42, 1, 1, 20000);
    eye.position.set(x, z * .35, z);
    eye.lookAt(targetX, 10, 0);
    eye.updateMatrixWorld();
    return eye;
  }
  const overview = camera(500, 6500, 1000), near = camera(5, 140, 5), sun = camera(2005, 200, 2005);
  const range = () => ({ ...geometry.drawRange });
  mesh.onBeforeRender(null, null, overview);
  assert.deepEqual(range(), { start: 0, count: full.length });
  mesh.onBeforeShadow(null, mesh, near, sun);
  assert.deepEqual(range(), { start: firstBack, count: full.length - firstBack });
  mesh.onAfterShadow();
  mesh.onBeforeRender(null, null, near);
  assert.deepEqual(range(), { start: 0, count: firstBack });
  mesh.onAfterRender();
  assert.deepEqual(range(), { start: 0, count: Infinity });
  assert.deepEqual(geometry.index.array, full);
});

test('building indices follow source order when footprints in the same cell are separated in the source', () => {
  const first = tower('first', 0), second = tower('second', 2000), third = tower('third', 20);
  const layer = buildBuildings({ buildings: [first, second, third] });
  const order = new Set();
  for (let i = 0; i < layer.mesh.geometry.index.count; i += 3) order.add(layer.pickAt(i / 3).id);
  assert.deepEqual([...order], ['first', 'second', 'third']);
});
