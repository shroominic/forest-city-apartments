import { createFacadeSelection } from './facade.js';
import { createPanel } from './panel.js';
import { createWaitlist } from './waitlist.js';
import { interiorPlanKey } from './interior-key.js';
import floorPlans from 'virtual:apartments/plans';

export { createBuildingRecord, getUnit } from './building-record.js';

export function createBuildingSelection(scene, { closeInfo, openInterior, cancelPending }) {
  const openWaitlist = createWaitlist();
  return {
    facade: createFacadeSelection(scene),
    panel: createPanel({
      closeInfo, openInterior,
      waitlist(building, unit) {
        cancelPending();
        openWaitlist(building, unit);
      },
    }),
    planFor: (building, unit) => floorPlans[interiorPlanKey(building, unit)],
  };
}
