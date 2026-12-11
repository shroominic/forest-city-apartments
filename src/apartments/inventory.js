import footprints from './footprints.json' with { type: 'json' };
import plates from './published-plates.json' with { type: 'json' };
import { createBuildingRecord } from './building-record.js';

export { getUnit, unitsOnFloor } from './building-record.js';

// Full inventory for validation and generation of the server-side waitlist.
// In the browser, the explorer requests the selected development on demand.
export function createInventory(sceneData) {
  const buildings = [];
  for (const [index, building] of sceneData.buildings.entries()) {
    if (building.isl && footprints[building.id]) {
      buildings.push(createBuildingRecord(sceneData, index, footprints[building.id], plates[building.id]));
    }
  }
  return buildings;
}
