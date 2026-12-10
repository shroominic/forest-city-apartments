import assert from 'node:assert/strict';
import test from 'node:test';
import scene from '../public/data/scene.json' with { type: 'json' };
import { createInventory, getUnit, unitsOnFloor } from '../src/apartments/inventory.js';
import { getInteriorPlan } from '../src/apartments/interior-catalog.js';
import { fitInterior } from '../src/apartments/interior-fit.js';
import { roomNameAt } from '../src/apartments/interior-room.js';

const buildings = createInventory(scene);

test('every registered tower stack fits its published example, including both Nigella B ranges', () => {
  for (const b of buildings) {
    const floors = b.publishedPlate?.standardFloors?.map(range => range.first) ?? [b.firstResidentialFloor];
    for (const floor of floors) {
      for (const u of unitsOnFloor(b, floor)) {
        const p = getInteriorPlan(b, u);
        if (b.kind === 'villa') {
          assert.equal(p, null);
          continue;
        }
        assert.ok(p?.walls?.length && p.rooms.length && p.sourceUrl.startsWith('https://'), b.name);
        assert.ok(fitInterior(b, u, p), b.name + ' stack ' + u.brochureStack);
      }
    }
  }
});

test('Y222 uses the published square-end variant for the correct stacks on both plate sizes', () => {
  for (const b of buildings.filter(b => b.publishedPlate?.type === 'Y222')) {
    const variants = unitsOnFloor(b, 9).filter(u => getInteriorPlan(b, u).variant === 'B').map(u => u.brochureStack);
    assert.deepEqual(variants, b.unitsPerFloor === 6 ? ['03', '04'] : ['04', '05'], b.name);
  }
  const f = buildings.find(b => b.id === 'osm:w1218029941');
  const plan = getInteriorPlan(f, getUnit(f, 9, 4));
  assert.equal(plan.variant, 'A');
  const bedroom = plan.rooms.find(r => /bedroom/i.test(r.name));
  assert.equal(roomNameAt(plan, ...bedroom.at), bedroom.name);
});

test('room labels respect the floor boundary and intervening walls', () => {
  const plan = { size: [10, 10], outline: [[0, 0], [1, 0], [1, 1], [0, 1]], walls: [[.4, 0, .4, 1]],
    rooms: [{ name: 'Kitchen', at: [.45, .5] }, { name: 'Bedroom', at: [.16, .5] }] };
  assert.equal(roomNameAt(plan, .35, .5), 'Bedroom');
  assert.equal(roomNameAt(plan, .45, .5), 'Kitchen');
  assert.equal(roomNameAt(plan, -0.01, .5), null);
});
