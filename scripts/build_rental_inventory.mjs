import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createInventory } from '../src/apartments/inventory.js';

export function rentalInventory(scene) {
  return Object.fromEntries(createInventory(scene).map(b => [b.id, {
    building: b.label + (b.kind === 'villa' ? ' · Villa ' : ' · Block ') + b.block,
    first: b.firstResidentialFloor,
    last: b.lastResidentialFloor,
    stacks: b.unitsPerFloor,
    ...(b.stackOrder && { stackOrder: b.stackOrder }),
    placement: b.placementSource,
  }]));
}

export function writeRentalInventory() {
  const scene = JSON.parse(readFileSync(new URL('../public/data/scene.json', import.meta.url)));
  const entries = Object.entries(rentalInventory(scene));
  const rows = entries.map(([id, limits]) => '  ' + JSON.stringify(id) + ': ' + JSON.stringify(limits));
  writeFileSync(new URL('../worker/rental-inventory.json', import.meta.url), '{\n' + rows.join(',\n') + '\n}\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writeRentalInventory();
