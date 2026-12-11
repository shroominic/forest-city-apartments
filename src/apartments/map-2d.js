import data from 'virtual:apartments/flat-map';
import { loadDevelopment } from 'virtual:apartments/overview';
import { createBuildingRecord, unitsOnFloor } from './building-record.js';
import { buildingSlug, linkedHome, setHomeLink } from './home-link.js';
import { createWaitlist } from './waitlist.js';
import { replaceContent } from './replace-content.js';
import './map-2d.css';

function svgNode(tag, attributes = {}) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

function pathData(rings, closed = true) {
  return rings.map(ring => {
    let path = 'M' + ring[0] + ' ' + -ring[1];
    for (let i = 2; i < ring.length; i += 2) path += 'L' + ring[i] + ' ' + -ring[i + 1];
    return path + (closed ? 'Z' : '');
  }).join('');
}

function shape(parent, rings, attributes, title) {
  const path = svgNode('path', { d: pathData(rings), ...attributes });
  if (title) {
    const name = svgNode('title');
    name.textContent = title;
    path.append(name);
  }
  parent.append(path);
  return path;
}

function field(label) {
  const group = document.createElement('label');
  const select = document.createElement('select');
  const caption = document.createElement('span');
  caption.id = 'flat-' + label.toLowerCase() + '-label';
  caption.textContent = label;
  select.setAttribute('aria-labelledby', caption.id);
  group.append(caption, select);
  return { group, select };
}

function frame(svg, west, south, east, north, pad) {
  const width = east - west, height = north - south;
  svg.setAttribute('viewBox', [west - pad, -north - pad, width + pad * 2, height + pad * 2].join(' '));
}

export async function startFlatMap() {
  const app = document.getElementById('app');
  const card = document.getElementById('info-card');
  const back = document.getElementById('back-to-map');
  const openWaitlist = createWaitlist();
  const svg = svgNode('svg', { role: 'img', 'aria-label': 'Forest City island buildings' });
  const coast = svgNode('g', { 'fill-rule': 'evenodd' });
  shape(coast, data.coast, { class: 'flat-land' });
  const clip = svgNode('clipPath', { id: 'flat-shore' });
  shape(clip, data.coast, { 'clip-rule': 'evenodd' });
  const surfaces = svgNode('g', { 'clip-path': 'url(#flat-shore)' });
  for (const [kind, rings] of data.areas) shape(surfaces, rings, { class: 'flat-' + kind });
  for (const [width, points] of data.roads) {
    surfaces.append(svgNode('path', { class: 'flat-road', d: pathData([points], false), 'stroke-width': width }));
  }
  const blocks = svgNode('g');
  const units = svgNode('g', { 'fill-rule': 'evenodd' });
  coast.append(clip, surfaces, blocks);
  svg.append(coast, units);
  app.className = 'flat-map';
  replaceContent(app, svg);

  const buildingField = field('Building'), floorField = field('Floor'), unitField = field('Apartment');
  const fields = document.createElement('div');
  fields.className = 'flat-fields';
  fields.append(floorField.group, unitField.group);
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  const join = document.createElement('button');
  join.type = 'button';
  join.className = 'rental-cta';
  join.textContent = 'Join rental waitlist';
  card.classList.add('flat-controls');
  replaceContent(card, buildingField.group, fields, status, join);
  card.hidden = false;

  const records = [];
  const byId = new Map();
  const byName = new Map();
  for (const [sceneIndex, raw] of data.buildings.entries()) {
    const record = { id: raw.id, label: raw.label, block: raw.blk, sceneIndex };
    const name = raw.label + (raw.st === 'villa' ? ' · Villa ' : ' · Block ') + raw.blk;
    const path = shape(blocks, raw.r, { class: raw.rental ? 'flat-rental' : 'flat-building' }, name);
    if (!raw.rental) continue;
    path.dataset.building = raw.id;
    records.push(record);
    byId.set(raw.id, record);
    if (!byName.has(raw.label)) byName.set(raw.label, []);
    byName.get(raw.label).push({ id: raw.id, block: raw.blk, name });
  }
  buildingField.select.add(new Option('Choose a building', ''));
  const sort = new Intl.Collator(undefined, { numeric: true });
  for (const label of [...byName.keys()].sort(sort.compare)) {
    const group = document.createElement('optgroup');
    group.label = label;
    for (const { id, name } of byName.get(label).sort((a, b) => sort.compare(a.block, b.block))) {
      group.append(new Option(name, id));
    }
    buildingField.select.append(group);
  }

  let building, unit, floorUnits = [], request = 0;
  const narrow = matchMedia('(orientation: portrait) and (max-width: 720px)');
  function frameIsland() {
    const [w, s, e, n] = data.extent;
    if (narrow.matches) {
      coast.setAttribute('transform', 'rotate(-90)');
      frame(svg, -n, w, -s, e, 35);
      app.dataset.north = '← N';
    } else {
      coast.removeAttribute('transform');
      frame(svg, w, s, e, n, 35);
      app.dataset.north = '↑ N';
    }
  }
  narrow.addEventListener('change', () => { if (!building) frameIsland(); });
  function reset() {
    request++;
    building = unit = null;
    floorUnits = [];
    buildingField.select.value = '';
    fields.hidden = join.hidden = back.hidden = true;
    status.textContent = '';
    delete card.dataset.unitId;
    units.textContent = '';
    coast.removeAttribute('display');
    svg.setAttribute('aria-label', 'Forest City island buildings');
    frameIsland();
  }
  function returnToIsland() {
    reset();
    setHomeLink(null);
    buildingField.select.focus({ preventScroll: true });
  }

  function pickUnit(number, updateUrl = true) {
    unit = floorUnits.find(u => u.number === number);
    unitField.select.value = unit ? String(unit.number) : '';
    for (const node of units.querySelectorAll('[data-unit]')) {
      node.classList.toggle('flat-selected', !!unit && Number(node.dataset.unit) === number);
    }
    join.hidden = !unit;
    if (unit) card.dataset.unitId = unit.id;
    else delete card.dataset.unitId;
    const plan = unit?.standardPlan;
    const note = [];
    if (building.kind === 'tower') note.push('Approximate apartment boundaries');
    if (plan) note.push(plan.bedrooms + ' bedrooms on the typical plan · approx. ' + plan.areaM2 + ' m²');
    status.textContent = note.join(' · ');
    if (updateUrl) setHomeLink(unit?.apartmentNumber ? buildingSlug(building) + '-' + unit.apartmentNumber : null);
  }
  function showFloor(floor, selected, updateUrl = true) {
    floorField.select.value = String(floor);
    floorUnits = unitsOnFloor(building, floor);
    replaceContent(unitField.select, new Option('Choose an apartment', ''));
    units.textContent = '';
    shape(units, building.rings, { class: 'flat-floor' });
    for (const u of floorUnits) {
      const path = shape(units, u.rings, { class: 'flat-unit' }, u.label);
      path.dataset.unit = u.number;
      const label = svgNode('text', { x: u.center[0], y: -u.center[1], class: 'flat-stack' });
      label.textContent = u.apartmentNumber || u.brochureStack || (building.kind === 'villa' ? '' : String.fromCharCode(64 + u.number));
      units.append(label);
      unitField.select.add(new Option(u.label, String(u.number)));
    }
    pickUnit(selected ?? (floorUnits.length === 1 ? 1 : null), updateUrl);
  }
  async function openBuilding(pin, linkedPosition) {
    reset();
    const version = request;
    buildingField.select.value = pin.id;
    back.hidden = false;
    status.textContent = 'Loading ' + pin.label + '…';
    try {
      const batch = await loadDevelopment[pin.label]();
      if (version !== request) return;
      const raw = batch.default[pin.id];
      building = createBuildingRecord(data, pin.sceneIndex, raw, raw.publishedPlate);
      const range = [];
      for (let floor = building.firstResidentialFloor; floor <= building.lastResidentialFloor; floor++) {
        range.push(new Option('Level ' + floor, String(floor)));
      }
      replaceContent(floorField.select, ...range);
      fields.hidden = building.kind === 'villa';
      coast.setAttribute('display', 'none');
      app.dataset.north = '↑ N';
      svg.setAttribute('aria-label', building.name + ' apartment floor plan');
      const ring = building.rings[0];
      const east = ring.filter((_, i) => !(i % 2)), north = ring.filter((_, i) => i % 2);
      const w = Math.min(...east), s = Math.min(...north), e = Math.max(...east), n = Math.max(...north);
      frame(svg, w, s, e, n, Math.max(e - w, n - s) * .11);
      showFloor(linkedPosition?.floor ?? building.firstResidentialFloor, linkedPosition?.stack, !linkedPosition);
    } catch (error) {
      if (version !== request) return;
      console.error(error);
      status.textContent = 'Building data could not load. Reload the page to try again.';
    }
  }

  back.addEventListener('click', returnToIsland);
  buildingField.select.addEventListener('change', () => {
    const pin = byId.get(buildingField.select.value);
    if (pin) openBuilding(pin);
    else returnToIsland();
  });
  floorField.select.addEventListener('change', () => showFloor(Number(floorField.select.value), unit?.number));
  unitField.select.addEventListener('change', () => pickUnit(Number(unitField.select.value)));
  join.addEventListener('click', () => { if (unit) openWaitlist(building, unit); });
  svg.addEventListener('click', event => {
    if (event.target.dataset.building) openBuilding(byId.get(event.target.dataset.building));
    if (event.target.dataset.unit) pickUnit(Number(event.target.dataset.unit));
  });
  reset();
  document.getElementById('loading').hidden = true;
  const home = linkedHome(records);
  if (home) await openBuilding(home.record, home.position);
}
