import plates from './published-plates.json' with { type: 'json' };

export function getPublishedPlate(sceneBuilding) {
  return plates[sceneBuilding.id] ?? null;
}

export function getDevelopmentEvidence(sceneBuilding) {
  const plate = getPublishedPlate(sceneBuilding);
  if (!plate) return [];
  return [{
    title: 'Country Garden Pacificview · Forest City floor-plan brochure',
    url: plate.url,
    note: `The site plan shows ${plate.unitCount} numbered apartments on the typical floor for this block. Its ${plate.type} series is listed as ${plate.bedrooms}, approximately ${plate.area}. Individual layouts, unit positions and floor use may differ from the design.`,
  }];
}
