import compact from './compact-interiors.json' with { type: 'json' };
import family from './interior-plans.json' with { type: 'json' };
import nigella from './nigella-interiors.json' with { type: 'json' };

export function getInteriorPlan(building, unit) {
  if (!unit.brochureStack || !building.publishedPlate) return null;
  if (building.label === 'Nigella Park') {
    if (building.block === 'A') return nigella['Nigella-A'];
    return unit.standardPlan ? nigella['Nigella-B-' + unit.standardPlan.first] : null;
  }
  const type = building.publishedPlate.type;
  if (type === 'Y222') {
    // The diagram marks variant B at the square end. Stacks 03/04 occupy
    // that end of the six-stack plate, and 04/05 on each eight-stack plate.
    const firstSquare = building.unitsPerFloor / 2;
    const stack = Number(unit.brochureStack);
    if (stack === firstSquare || stack === firstSquare + 1) return family['Y222-B'];
  }
  return compact[type] ?? family[type] ?? null;
}
