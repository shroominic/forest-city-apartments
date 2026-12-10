import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Raycaster, Scene, Vector3 } from 'three';
import { createApartmentOverlay } from '../src/apartments/geometry.js';
import { createInventory, unitsOnFloor } from '../src/apartments/inventory.js';
import { GROUND_Y } from '../src/geo.js';

const data = JSON.parse(readFileSync(new URL('../public/data/scene.json', import.meta.url)));
const inventory = createInventory(data);
const fromAbove = ([east, north]) => new Raycaster(new Vector3(east, 1000, -north), new Vector3(0, -1, 0));

// Inspect the same draw range that Three.js sends to the GPU.
function drawnHeights(scene, groupName) {
  const mesh = scene.getObjectByName(groupName).children[0];
  const positions = mesh.geometry.getAttribute('position');
  const { start, count } = mesh.geometry.drawRange;
  let min = Infinity, max = -Infinity;
  for (let index = start; index < start + count; index++) {
    const height = positions.getY(index);
    min = Math.min(min, height);
    max = Math.max(max, height);
  }
  return { min, max };
}

test('a floor cutaway retains the podium and lower floors and picks only the exposed apartments', () => {
  const scene = new Scene();
  const overlay = createApartmentOverlay(scene);
  const tower = inventory.find(b => b.kind === 'tower');
  overlay.showBuilding(tower);
  const firstFloor = tower.firstResidentialFloor;
  const lower = unitsOnFloor(tower, firstFloor)[0];
  const floor = firstFloor + 2;
  const units = unitsOnFloor(tower, floor);
  const [chosen, neighbor] = units;
  const topUnits = unitsOnFloor(tower, tower.floorCount);
  const sideRay = new Raycaster(new Vector3(
    overlay.getBounds().min.x - 10, GROUND_Y + (lower.baseM + lower.topM) / 2, -lower.center[1],
  ), new Vector3(1, 0, 0));
  assert.equal(overlay.pick(sideRay)?.floor, firstFloor);
  for (const unit of topUnits) assert.equal(overlay.pick(fromAbove(unit.center))?.id, unit.id);

  overlay.setFloor(floor);
  const volumes = drawnHeights(scene, 'Apartment volumes');
  const plates = drawnHeights(scene, 'Floor plates and podium');
  assert.ok(Math.abs(volumes.min - overlay.getBounds(lower.id).min.y) < 1e-4);
  assert.ok(Math.abs(volumes.max - overlay.getBounds(chosen.id).max.y) < 1e-4);
  assert.ok(Math.abs(plates.min - GROUND_Y) < 1e-4);
  assert.ok(plates.max > GROUND_Y + chosen.baseM && plates.max < volumes.max);
  for (const unit of units) assert.equal(overlay.pick(fromAbove(unit.center))?.id, unit.id);
  assert.equal(overlay.pick(sideRay), null);
  const upward = new Raycaster(new Vector3(
    chosen.center[0], GROUND_Y + chosen.baseM - 0.01, -chosen.center[1],
  ), new Vector3(0, 1, 0));
  assert.equal(overlay.pick(upward), null, 'the exposed floor slab blocks a ray from below');

  overlay.setSelected(chosen.id);
  assert.deepEqual(drawnHeights(scene, 'Apartment volumes'), volumes);
  assert.deepEqual(drawnHeights(scene, 'Floor plates and podium'), plates);
  assert.equal(overlay.pick(fromAbove(neighbor.center))?.id, neighbor.id);

  const shortenedRay = fromAbove(chosen.center);
  const hitDistance = shortenedRay.ray.origin.y - overlay.getBounds(chosen.id).max.y;
  shortenedRay.far = hitDistance - 0.05;
  assert.equal(overlay.pick(shortenedRay), null, 'a nearer island building blocks the apartment');
  shortenedRay.far = hitDistance + 0.05;
  assert.equal(overlay.pick(shortenedRay)?.id, chosen.id);
  overlay.setSelected(null);
  overlay.setFloor(null);
  assert.equal(overlay.pick(fromAbove(neighbor.center))?.id, topUnits[1].id);
  overlay.dispose();
});

test('changing buildings releases old meshes and a villa remains a single full-height selectable home', () => {
  const scene = new Scene();
  const overlay = createApartmentOverlay(scene);
  const tower = inventory.find(b => b.kind === 'tower');
  const villa = inventory.find(b => b.kind === 'villa');
  overlay.showBuilding(tower);
  const oldUnit = unitsOnFloor(tower, tower.firstResidentialFloor)[0];
  overlay.showBuilding(villa);
  assert.equal(overlay.getBounds(oldUnit.id), null);
  const [home] = unitsOnFloor(villa, 1);
  const bounds = overlay.getBounds(home.id);
  assert.ok(bounds.max.y - bounds.min.y >= villa.heightM - 0.20);
  assert.equal(overlay.pick(fromAbove(home.center))?.id, home.id);
  overlay.setSelected(home.id);
  overlay.setHovered(home.id);
  overlay.clear();
  assert.equal(overlay.pick(fromAbove(home.center)), null);
  assert.equal(scene.children.length, 0);
  overlay.showBuilding(tower);
  assert.equal(overlay.getBounds(home.id), null);
  overlay.dispose();
  assert.equal(scene.children.length, 0);
});

test('the picking surface respects a hole in the building footprint', () => {
  const courtyardHome = {
    id: 'courtyard-fixture', kind: 'villa', center: [2, 8], areaM2: 300,
    floorCount: 2, firstResidentialFloor: 1, floorHeightM: 3, heightM: 6,
    rings: [
      [0, 0, 20, 0, 20, 20, 0, 20],
      [5, 5, 5, 15, 15, 15, 15, 5],
    ],
  };
  const overlay = createApartmentOverlay(new Scene());
  overlay.showBuilding(courtyardHome);
  assert.equal(overlay.pick(fromAbove([10, 10])), null);
  assert.equal(overlay.pick(fromAbove([2, 8]))?.buildingId, courtyardHome.id);
  overlay.dispose();
});
