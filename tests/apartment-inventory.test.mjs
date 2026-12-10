import test from 'node:test';
import assert from 'node:assert/strict';
import scene from '../public/data/scene.json' with { type: 'json' };
import published from '../src/apartments/published-plates.json' with { type: 'json' };
import stackPositions from '../src/apartments/stack-positions.json' with { type: 'json' };
import { createInventory, unitsOnFloor, getUnit } from '../src/apartments/inventory.js';

const buildings = createInventory(scene);

test('mapped residential buildings and block-matched apartment plans are each listed once', () => {
  const source = scene.buildings.filter(b => b.isl && (b.k === 'residential' || published[b.id]));
  assert.deepEqual(buildings.map(b => b.id).sort(), source.map(b => b.id).sort());
  assert.equal(new Set(buildings.map(b => b.id)).size, buildings.length);
  const clinic = buildings.find(b => b.id === 'osm:w936677722');
  assert.equal(clinic.label, 'Starview Bay');
  assert.equal(clinic.block, 'B4');
  assert.equal(clinic.floorSourceKind, 'estimated');
});

test('each published typical floor supplies its block count and the mapped-use conflict is visible', () => {
  for (const [id, plate] of Object.entries(published)) {
    const building = buildings.find(b => b.id === id);
    assert.equal(building.layoutSource, 'published-plate');
    assert.equal(building.unitsPerFloor, plate.unitCount);
    assert.equal(building.publishedPlate.unitCount, plate.unitCount);
    if (building.mappedUse !== 'residential') {
      assert.match(building.useNote, /commercial/);
      assert.match(building.useNote, /residential levels are unverified/);
    }
  }
});

test('a mapped floor count takes priority over an inherited height override', () => {
  const record = buildings.find(b => b.id === 'osm:w936677678');
  assert.equal(record.floorCount, 30);
  assert.equal(record.sceneFloors, 40);
  assert.equal(record.floorSourceKind, 'mapped');
  assert.equal(record.sourceUrl, 'https://www.openstreetmap.org/way/936677678');
});

test('only registered positions inherit the stack number from the brochure', () => {
  for (const b of buildings) {
    const points = stackPositions[b.id];
    const units = unitsOnFloor(b, b.firstResidentialFloor);
    if (!points) {
      assert.equal(b.placementSource, b.kind === 'villa' ? 'whole-home' : 'estimated');
      assert.ok(units.every(unit => unit.brochureStack === null));
      continue;
    }
    assert.equal(b.placementSource, 'brochure-markers');
    assert.deepEqual(units.map(unit => unit.center), points);
    for (const [i, unit] of units.entries()) {
      assert.equal(unit.brochureStack, String(i + 1).padStart(2, '0'));
      assert.equal(unit.label, `Plan stack ${unit.brochureStack}`);
    }
  }
});

test('every modeled unit is addressable exactly once and lies within its building height', () => {
  const ids = new Set();
  for (const building of buildings) {
    let count = 0;
    for (let floor = 1; floor <= building.floorCount; floor++) {
      const units = unitsOnFloor(building, floor);
      for (const unit of units) {
        assert.ok(!ids.has(unit.id));
        ids.add(unit.id);
        assert.equal(unit.buildingId, building.id);
        assert.equal(unit.floor, floor);
        assert.ok(unit.baseM >= 0 && unit.topM > unit.baseM);
        assert.ok(unit.topM <= building.heightM + 1e-8);
        assert.ok(unit.areaM2 > 0);
        assert.ok(unit.rings[0].length >= 6);
      }
      count += units.length;
    }
    assert.equal(count, building.unitCount);
    assert.deepEqual(unitsOnFloor(building, 0), []);
    assert.deepEqual(unitsOnFloor(building, building.floorCount + 1), []);
    const first = getUnit(building, building.firstResidentialFloor, 1);
    assert.equal(first.number, 1);
    if (building.kind === 'villa') {
      assert.equal(count, 1);
      assert.equal(first.topM, building.heightM);
    } else {
      const next = getUnit(building, building.firstResidentialFloor + 1, 1);
      assert.strictEqual(next.rings, first.rings);
      assert.equal(next.baseM, first.topM);
      assert.deepEqual(unitsOnFloor(building, building.firstResidentialFloor - 1), []);
    }
  }
});
