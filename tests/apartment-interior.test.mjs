import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { buildBuildings } from '../src/buildings.js';
import { GROUND_Y } from '../src/geo.js';
import { createInterior } from '../src/apartments/interior.js';
import { getInteriorPlan } from '../src/apartments/interior-catalog.js';
import { createInventory, getUnit } from '../src/apartments/inventory.js';

const data = JSON.parse(readFileSync(new URL('../public/data/scene.json', import.meta.url)));
const inventory = createInventory(data);

test('the sourced interior cuts only the selected tower and closing restores its exact facade', () => {
  const building = inventory.find(record => record.label === 'Regalia Park' && record.block === 'F');
  const neighbor = inventory.find(record => record.label === 'Regalia Park' && record.block === 'G');
  const unit = getUnit(building, 9, 4), plan = getInteriorPlan(building, unit);
  assert.equal(unit.apartmentNumber, '902');
  const scene = new THREE.Scene();
  const raw = data.buildings[building.sceneIndex], nearby = data.buildings[neighbor.sceneIndex];
  const subset = { buildings: [raw, nearby] };
  const layer = buildBuildings(subset);
  const index = layer.mesh.geometry.index;
  const original = index.array.slice();
  const towerIndexCount = layer.facadeGeometry(raw).index.count;
  const interior = createInterior({ scene, buildings: layer, data: subset });
  const record = { ...building, sceneIndex: 0 };
  assert.equal(interior.open(record, unit, null), null);

  const view = interior.open(record, unit, plan);
  assert.ok(view.radius > 1 && Number.isFinite(view.bearing));
  const group = scene.getObjectByName('Apartment interior');
  const cutaway = group.getObjectByName('Cutaway facade');
  assert.equal(cutaway.material, layer.mesh.material);
  const position = cutaway.geometry.getAttribute('position');
  const ceiling = GROUND_Y + unit.baseM;
  let highest = -Infinity, lowest = Infinity;
  for (let i = 0; i < position.count; i++) {
    highest = Math.max(highest, position.getY(i));
    lowest = Math.min(lowest, position.getY(i));
  }
  assert.ok(Math.abs(highest - ceiling) < 1e-4 && lowest < ceiling - 5);
  for (const [name, attr] of Object.entries(layer.mesh.geometry.attributes)) {
    assert.equal(cutaway.geometry.getAttribute(name).itemSize, attr.itemSize);
  }
  assert.equal(layer.pickAt(0), null);
  assert.equal(layer.pickAt(towerIndexCount / 3), nearby);
  assert.deepEqual(index.array.slice(towerIndexCount), original.slice(towerIndexCount));
  assert.ok(view.planGroup.getObjectByName('Interior walls').children.length > 0);
  assert.ok(view.planGroup.getObjectByName('Published furniture').children.length > 0);
  assert.ok(new THREE.Box3().setFromObject(view.planGroup).containsPoint(view.target));

  const floor = view.planGroup.children.find(child => child.material?.map);
  const texture = floor.material.map;
  assert.ok(texture.image.width > 1 && texture.image.height > 1);
  let released = false;
  texture.addEventListener('dispose', () => { released = true; });
  interior.close();
  interior.close();
  assert.equal(scene.getObjectByName('Apartment interior'), undefined);
  assert.equal(released, true);
  assert.deepEqual(index.array, original);
  assert.equal(layer.pickAt(0), raw);
});
