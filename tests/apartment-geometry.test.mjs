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

test('ray picking follows the visible floor and isolation, including after returning to all floors', () => {
  const overlay = createApartmentOverlay(new Scene());
  const tower = inventory.find(b => b.kind === 'tower');
  overlay.showBuilding(tower);
  const firstFloor = tower.firstResidentialFloor;
  const firstUnits = unitsOnFloor(tower, firstFloor);
  const topUnits = unitsOnFloor(tower, tower.floorCount);
  assert.ok(firstUnits.length >= 2);
  for (const unit of topUnits) assert.equal(overlay.pick(fromAbove(unit.center))?.id, unit.id);

  overlay.setFloor(firstFloor);
  for (const unit of firstUnits) assert.equal(overlay.pick(fromAbove(unit.center))?.id, unit.id);
  const [chosen, neighbor] = firstUnits;
  overlay.setIsolatedUnit(chosen.id);
  assert.ok(overlay.getBounds(chosen.id).containsPoint(new Vector3(
    chosen.center[0], GROUND_Y + (chosen.baseM + chosen.topM) / 2, -chosen.center[1],
  )));
  assert.equal(overlay.pick(fromAbove(chosen.center))?.id, chosen.id);
  assert.equal(overlay.pick(fromAbove(neighbor.center)), null);
  overlay.setIsolatedUnit(null);
  assert.equal(overlay.pick(fromAbove(neighbor.center))?.id, neighbor.id);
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
  overlay.setIsolatedUnit(home.id);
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
