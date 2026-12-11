import compact from './compact-interiors.json' with { type: 'json' };
import family from './interior-plans.json' with { type: 'json' };
import nigella from './nigella-interiors.json' with { type: 'json' };

import { interiorPlanKey } from './interior-key.js';

export function getInteriorPlan(building, unit) {
  const key = interiorPlanKey(building, unit);
  return compact[key] ?? family[key] ?? nigella[key] ?? null;
}
