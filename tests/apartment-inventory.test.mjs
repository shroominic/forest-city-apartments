import test from 'node:test';
import assert from 'node:assert/strict';
import scene from '../public/data/scene.json' with { type: 'json' };
import published from '../src/apartments/published-plates.json' with { type: 'json' };
import regalia from '../src/apartments/regalia-stacks.json' with { type: 'json' };
import starview from '../src/apartments/starview-stacks.json' with { type: 'json' };
import coastal from '../src/apartments/coastal-stacks.json' with { type: 'json' };
import ataraxia from '../src/apartments/stack-positions.json' with { type: 'json' };
import { createInventory, unitsOnFloor, getUnit } from '../src/apartments/inventory.js';
import { getVerifiedApartmentNumber, rentalUnitLabel } from '../src/apartments/unit-address.js';

const buildings = createInventory(scene);
const stackPositions = { ...ataraxia, ...regalia, ...starview, ...coastal };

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

test('Regalia Park F apartment 902 belongs only to the confirmed position on level 9', () => {
  const b = buildings.find(b => b.label === 'Regalia Park' && b.block === 'F');
  const confirmed = getUnit(b, 9, 4);
  assert.equal(confirmed.id, 'osm:w1218029941/L9/U4');
  assert.equal(confirmed.number, 4);
  assert.equal(confirmed.apartmentNumber, '902');
  assert.equal(confirmed.brochureStack, '02');
  assert.deepEqual(confirmed.center, regalia[b.id][1]);
  assert.ok(confirmed.center[0] > b.center[0] && confirmed.center[1] > b.center[1], 'Northeast facade');
  assert.equal(confirmed.label, 'Apartment 902');
  assert.equal(rentalUnitLabel(confirmed, b), 'Apartment 902');
  assert.equal(getVerifiedApartmentNumber(confirmed.id), '902');
  assert.equal(unitsOnFloor(b, 9).filter(unit => unit.apartmentNumber === '902').length, 1);
  const other = getUnit(b, 9, 2);
  assert.equal(other.apartmentNumber, null);
  assert.equal(other.label, 'Plan stack 03');
  assert.equal(rentalUnitLabel(other, b), 'Level 9 · Stack 03');
  for (const floor of [8, 10]) {
    const neighbor = getUnit(b, floor, 4);
    assert.strictEqual(neighbor.rings, confirmed.rings);
    assert.equal(neighbor.apartmentNumber, null);
    assert.equal(neighbor.label, 'Plan stack 02');
  }
});

test('rental labels identify a published stack and an entire villa', () => {
  const tower = buildings.find(b => b.placementSource === 'brochure-markers' && !b.stackOrder);
  assert.equal(rentalUnitLabel(getUnit(tower, 9, 2), tower), 'Level 9 · Stack 02');
  const villa = buildings.find(b => b.kind === 'villa');
  assert.equal(rentalUnitLabel(getUnit(villa, 1, 1), villa), 'Whole home');
});

test('Nigella B uses the two documented standard floor ranges', () => {
  const tower = buildings.find(b => b.label === 'Nigella Park' && b.block === 'B');
  assert.equal(tower.floorCount, 40);
  assert.deepEqual(unitsOnFloor(tower, 3), []);
  for (const [floor, bedrooms] of [[4, 4], [28, 4], [29, 3], [36, 3]]) {
    const units = unitsOnFloor(tower, floor);
    assert.equal(units.length, 2);
    assert.ok(units.every(u => u.standardPlan.bedrooms === bedrooms && u.standardPlan.areaM2 === 422));
  }
  assert.deepEqual(unitsOnFloor(tower, 37), []);
  assert.deepEqual(unitsOnFloor(tower, 40), []);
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
    assert.equal(units.length, points.length);
    assert.equal(new Set(units.map(unit => unit.brochureStack)).size, points.length);
    for (const unit of units) {
      assert.deepEqual(unit.center, points[Number(unit.brochureStack) - 1]);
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
