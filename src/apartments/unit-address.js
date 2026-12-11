// User-confirmed on level 9. The Regalia Park F brochure also places typical
// stack 02 in the northeast corner occupied by model position 4.
const confirmedNumbers = new Map([
  ['osm:w1218029941/L9/U4', '902'],
]);

export function getVerifiedApartmentNumber(unitId) {
  return confirmedNumbers.get(unitId) ?? null;
}

export function findVerifiedPosition(buildingId, apartmentNumber) {
  for (const [id, number] of confirmedNumbers) {
    if (number !== apartmentNumber) continue;
    const [block, floor, stack] = id.split('/');
    if (block === buildingId) return { floor: Number(floor.slice(1)), stack: Number(stack.slice(1)) };
  }
  return null;
}

export function getUnitPositionLabel(unitId, number, placementSource) {
  const apartment = getVerifiedApartmentNumber(unitId);
  if (apartment) return `Apartment ${apartment}`;
  if (placementSource === 'whole-home') return 'Whole home';
  if (placementSource === 'brochure-markers') return `Plan stack ${String(number).padStart(2, '0')}`;
  return `Estimated position ${String.fromCharCode(64 + number)}`;
}

export function rentalUnitLabel(unit, building) {
  if (unit.apartmentNumber) return `Apartment ${unit.apartmentNumber}`;
  if (building.kind === 'villa') return 'Whole home';
  const level = `Level ${unit.floor}`;
  return unit.brochureStack ? `${level} · Stack ${unit.brochureStack}` : level;
}
