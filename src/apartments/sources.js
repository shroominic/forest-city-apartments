export function getDevelopmentEvidence(plate) {
  if (!plate) return [];
  return [{
    title: 'Country Garden Pacificview · Forest City floor-plan brochure',
    url: plate.url,
    note: `The site plan shows ${plate.unitCount} numbered apartments on the typical floor for this block. Its ${plate.type} series is listed as ${plate.bedrooms}, approximately ${plate.area}. Individual layouts, unit positions and floor use may differ from the design.`,
  }];
}
