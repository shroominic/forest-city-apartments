// The generated data uses local [east, north] metres, shared with scene.json.
// baseM and topM are metres above the model island platform (GROUND_Y).
import footprints from './footprints.json' with { type: 'json' };
import { getDevelopmentEvidence, getPublishedPlate } from './sources.js';
import { getVerifiedApartmentNumber, getUnitPositionLabel } from './unit-address.js';

const MODEL_STOREY_HEIGHT_M = 3.2;

function floorBasis(mappedFloors, sceneFloors, floorCount) {
  if (mappedFloors && sceneFloors && mappedFloors !== sceneFloors) {
    return `OpenStreetMap records ${mappedFloors} levels on this footprint. The inherited 3D model used ${sceneFloors}. The explorer uses the mapped count.`;
  }
  if (mappedFloors) return `OpenStreetMap records ${mappedFloors} levels on this footprint.`;
  if (sceneFloors) return `The island model assigns ${sceneFloors} levels. The mapped footprint has no floor count.`;
  return `Estimated ${floorCount} levels from the model height at ${MODEL_STOREY_HEIGHT_M} m per storey.`;
}

/**
 * Island 1 footprints with a mapped residential use or a published apartment plate.
 * unitCount and unit areas describe the illustrative model only.
 */
export function createInventory(sceneData) {
  const buildings = [];
  for (const [sceneIndex, sceneBuilding] of sceneData.buildings.entries()) {
    const record = footprints[sceneBuilding.id];
    if (!record || !sceneBuilding.isl) continue;
    const villa = !record.plate;
    const publishedPlate = getPublishedPlate(sceneBuilding) ?? null;
    const label = record.street || sceneBuilding.label;
    const mappedFloors = record.mappedFloors ?? null;
    const sceneFloors = sceneBuilding.lv ?? null;
    const floorCount = mappedFloors ?? sceneFloors ?? Math.max(1, Math.round(sceneBuilding.h / MODEL_STOREY_HEIGHT_M));
    const standardFloors = publishedPlate?.standardFloors;
    const firstResidentialFloor = standardFloors?.[0].first ?? (villa ? 1 : Math.min(3, floorCount));
    const lastResidentialFloor = standardFloors?.at(-1).last ?? (villa ? 1 : floorCount);
    const unitsPerFloor = villa ? 1 : record.plate.length;
    const sourceUrl = 'https://www.openstreetmap.org/way/' + sceneBuilding.id.slice('osm:w'.length);
    const floorSource = floorBasis(mappedFloors, sceneFloors, floorCount);
    const blockSource = sceneBuilding.blkSrc === 'official' ? 'Mapped address' : 'Assigned model label';
    const mappedUse = sceneBuilding.k;
    const useNote = mappedUse !== 'residential'
      ? `OpenStreetMap classifies this building as ${mappedUse}. The brochure shows a typical apartment plan for this block. Its residential levels are unverified.`
      : '';

    buildings.push({
      id: sceneBuilding.id,
      sceneIndex,
      label,
      block: sceneBuilding.blk,
      blockSource,
      name: `${label} · ${sceneBuilding.blk}`,
      kind: villa ? 'villa' : 'tower',
      heightM: sceneBuilding.h,
      floorCount,
      mappedFloors,
      sceneFloors,
      firstResidentialFloor,
      lastResidentialFloor,
      floorHeightM: sceneBuilding.h / floorCount,
      unitsPerFloor,
      stackOrder: record.stackOrder,
      unitCount: unitsPerFloor * (lastResidentialFloor - firstResidentialFloor + 1),
      center: record.center,
      rings: sceneBuilding.r,
      areaM2: record.areaM2,
      publishedPlate,
      layoutSource: villa ? 'whole-home' : publishedPlate ? 'published-plate' : 'estimated',
      placementSource: villa ? 'whole-home' : record.registeredMarkers ? 'brochure-markers' : 'estimated',
      mappedUse,
      useNote,
      floorSource,
      floorSourceKind: mappedFloors ? 'mapped' : 'estimated',
      source: 'OpenStreetMap',
      sourceUrl,
      asOf: sceneData.meta.osm_timestamp.slice(0, 10),
      evidence: [
        { title: 'OpenStreetMap footprint', url: sourceUrl, note: [floorSource, useNote].filter(Boolean).join(' ') },
        ...getDevelopmentEvidence(sceneBuilding),
      ],
    });
  }
  return buildings;
}

function makeUnit(building, floor, number, slot) {
  const villa = building.kind === 'villa';
  const printedNumber = building.stackOrder?.[number - 1] ?? number;
  const brochureStack = building.placementSource === 'brochure-markers' ? String(printedNumber).padStart(2, '0') : null;
  const id = `${building.id}/L${floor}/U${number}`;
  const apartmentNumber = getVerifiedApartmentNumber(id);
  return {
    id,
    buildingId: building.id,
    number,
    floor,
    label: getUnitPositionLabel(id, printedNumber, building.placementSource),
    apartmentNumber,
    standardPlan: building.publishedPlate?.standardFloors?.find(range => floor >= range.first && floor <= range.last),
    brochureStack,
    areaM2: slot.areaM2,
    rings: slot.rings,
    center: slot.center,
    baseM: (floor - 1) * building.floorHeightM,
    topM: villa ? building.heightM : floor * building.floorHeightM,
  };
}

/** One unit per modeled stack on the given level; one whole home for a villa. */
export function unitsOnFloor(building, floor) {
  if (!Number.isInteger(floor) || floor < building.firstResidentialFloor || floor > building.lastResidentialFloor) return [];
  if (building.kind === 'villa') return floor === 1 ? [makeUnit(building, floor, 1, building)] : [];
  return footprints[building.id].plate.map((slot, i) => makeUnit(building, floor, i + 1, slot));
}

export function getUnit(building, floor, number) {
  return unitsOnFloor(building, floor)[number - 1] ?? null;
}
