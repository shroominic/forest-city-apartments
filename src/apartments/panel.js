import { unitsOnFloor } from './inventory.js';

const $ = (id) => document.getElementById(id);
const element = (tag, value, className) => {
  const node = document.createElement(tag);
  if (value != null) node.textContent = value;
  if (className) node.className = className;
  return node;
};
function button(label, className, action) {
  const node = element('button', label, className);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}
function external(label, href) {
  const node = element('a', label);
  node.href = href;
  node.target = '_blank';
  node.rel = 'noopener noreferrer';
  return node;
}
function stat(value, description) {
  const box = element('div', null, 'stat');
  box.append(element('strong', value), element('span', description));
  return box;
}

export function createPanel(actions) {
  const directory = $('directory'), panel = $('building-panel'), info = $('info-card');
  let records = [], previousFocus = null, activeFloor = null;
  const collator = new Intl.Collator('en', { numeric: true });
  const search = $('search');

  function populateResults() {
    const terms = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const matches = records.filter(b => {
      const description = (b.name + ' ' + b.kind + ' block ' + b.block).toLowerCase();
      return terms.every(term => description.includes(term));
    });
    const groups = new Map();
    for (const building of matches) {
      if (!groups.has(building.label)) groups.set(building.label, []);
      groups.get(building.label).push(building);
    }
    const list = $('results');
    list.replaceChildren();
    $('results-count').textContent = matches.length + (matches.length === 1 ? ' building' : ' buildings');
    for (const [label, group] of groups) {
      const section = element('details');
      section.open = terms.length > 0;
      const summary = element('summary', label);
      summary.append(element('small', group.length + ' ' + group[0].kind + (group.length === 1 ? '' : 's')));
      section.append(summary);
      for (const b of group) {
        const row = button((b.kind === 'villa' ? 'Villa ' : 'Block ') + b.block, 'building-row', () => actions.building(b));
        row.append(element('small', b.floorCount + ' floors'));
        row.setAttribute('aria-label', b.name + ', ' + b.floorCount + ' floors');
        section.append(row);
      }
      list.append(section);
    }
    if (!matches.length) list.append(element('p', 'Try a development name or block number.', 'note'));
  }
  search.addEventListener('input', populateResults);
  const dialog = $('sources-dialog');
  $('sources-open').addEventListener('click', () => dialog.showModal());
  $('sources-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', e => {
    if (e.target !== dialog) return;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom) dialog.close();
  });

  function drawSlots(building, floor, selected) {
    activeFloor = floor;
    const parent = $('floor-units');
    parent.replaceChildren();
    if (floor == null && building.kind !== 'villa') {
      parent.append(element('p', 'Select a 3D unit, or choose a floor to see its layout.', 'note'));
      return;
    }
    const units = unitsOnFloor(building, floor ?? 1);
    const slots = element('div', null, 'slots');
    for (const unit of units) {
      const label = building.kind === 'villa' ? 'Whole home' : (unit.brochureStack || String(unit.number).padStart(2,'0'));
      const slot = button(label, 'slot', () => actions.unit(unit));
      slot.dataset.unitId = unit.id;
      slot.setAttribute('aria-label', unit.label + ', floor ' + unit.floor);
      slot.setAttribute('aria-pressed', String(unit.id === selected?.id));
      slots.append(slot);
    }
    const title = building.kind === 'villa' ? 'Modeled home' : building.placementSource === 'brochure-markers' ? 'Stacks on the typical plan' : 'Model units';
    parent.append(element('h3', title), slots);
  }

  function showBuilding(b) {
    if (!directory.hidden) previousFocus = document.activeElement;
    directory.hidden = true;
    panel.hidden = false;
    panel.replaceChildren();
    const back = button('‹  Island directory', 'back', actions.island);
    const numbers = element('div', null, 'stats');
    numbers.append(stat(b.floorCount, b.floorSourceKind === 'mapped' ? 'mapped floors' : 'estimated floors'),
      stat(b.kind === 'villa' ? '1' : b.unitsPerFloor, b.kind === 'villa' ? 'modeled home' : b.publishedPlate ? 'units on typical plan' : 'estimated units per floor'));
    panel.append(back, element('h2', b.name), numbers);
    let note = 'The footprint is modeled as one home. Interior divisions are unknown.';
    if (b.kind === 'tower') {
      const placement = b.placementSource === 'brochure-markers'
        ? 'Unit positions follow the numbered stacks on the typical plan. Boundaries are estimated.'
        : 'Unit positions and boundaries are estimated.';
      note = placement + ' The model assumes housing starts on level ' + b.firstResidentialFloor + '.';
    }
    panel.append(element('p', note, 'note'));
    if (b.kind !== 'villa') {
      const label = element('label', 'Floor view');
      label.htmlFor = 'floor-select';
      const picker = element('select');
      picker.id = 'floor-select';
      picker.add(new Option('All residential floors', 'all'));
      for (let f = b.firstResidentialFloor; f <= b.floorCount; f++) picker.add(new Option('Level ' + f, String(f)));
      picker.addEventListener('change', () => actions.floor(picker.value === 'all' ? null : Number(picker.value)));
      panel.append(label, picker);
    }
    const unitList = element('div');
    unitList.id = 'floor-units';
    panel.append(unitList);
    drawSlots(b, null, null);
    if (b.publishedPlate) {
      const plate = b.publishedPlate;
      const reference = element('div', null, 'reference');
      reference.append(element('h3', 'Typical floor plan'),
        element('p', 'Type ' + plate.type + ' · ' + plate.bedrooms + ' · ' + plate.area),
        external('View developer brochure', plate.url));
      panel.append(reference);
    }
    if (b.useNote) panel.append(element('p', b.useNote, 'note'));
    const sources = element('details', null, 'evidence');
    sources.append(element('summary', 'Building data and sources'));
    sources.append(element('p', b.blockSource + ' · ' + b.heightM + ' m model height. Map snapshot from ' + b.asOf + '.'));
    for (const item of b.evidence) {
      const entry = element('p');
      entry.append(external(item.title, item.url), document.createElement('br'), document.createTextNode(item.note));
      sources.append(entry);
    }
    panel.append(sources);
    $('sidebar').scrollTop = 0;
    back.focus({preventScroll:true});
  }

  function hideInfo() { info.hidden = true; info.replaceChildren(); }
  function showUnit(b, unit, isolated) {
    const returning = !unit && info.contains(document.activeElement);
    const previousSlot = panel.querySelector('.slot[aria-pressed="true"]');
    for (const slot of panel.querySelectorAll('.slot')) slot.setAttribute('aria-pressed', String(slot.dataset.unitId === unit?.id));
    hideInfo();
    if (!unit) {
      if (returning) (previousSlot || $('floor-select') || panel.querySelector('.back'))?.focus({preventScroll:true});
      return;
    }
    info.hidden = false;
    const title = b.kind === 'villa' ? 'Whole home' : 'Level ' + unit.floor + ' · ' + unit.label;
    const close = button('×','close',actions.closeInfo);
    close.setAttribute('aria-label', isolated ? 'Close detail and restore view' : 'Close apartment information');
    info.append(close, element('h3', title), element('p', b.name),
      element('p', '≈ ' + Math.round(unit.areaM2) + ' m² estimated footprint'));
    if (isolated) {
      if (b.publishedPlate) {
        const { type, bedrooms, area, url } = b.publishedPlate;
        info.append(element('p', 'Typical ' + type + ' series · ' + bedrooms + ' · ' + area),
          external('Published floor plan', url));
      } else {
        info.append(element('p', 'The model shows the full height of this home.'));
      }
      close.focus({preventScroll:true});
    } else {
      info.append(button('Inspect in 3D', 'action', actions.inspect));
    }
  }

  return {
    ready(buildings) {
      records = [...buildings].sort((a,b) => Number(a.kind === 'villa') - Number(b.kind === 'villa')
        || collator.compare(a.label,b.label) || collator.compare(a.block,b.block));
      search.disabled = false;
      populateResults();
    },
    showBuilding, showUnit, hideInfo,
    showFloor(b, floor) {
      const select = $('floor-select');
      if (select) select.value = floor == null ? 'all' : String(floor);
      if (activeFloor !== floor) drawSlots(b, floor, null);
    },
    showIsland() {
      hideInfo();
      panel.hidden = true;
      directory.hidden = false;
      if (previousFocus?.isConnected && previousFocus !== document.body && previousFocus.checkVisibility()) previousFocus.focus({preventScroll:true});
      else search.focus({preventScroll:true});
    },
    showFeature(raw) {
      hideInfo();
      info.hidden = false;
      const close = button('×', 'close', actions.closeInfo);
      close.setAttribute('aria-label','Close building information');
      const label = raw.label || raw.n || 'Mapped building';
      info.append(close, element('h3', label), element('p', raw.h + ' m model height' + (raw.lv ? ' · ' + raw.lv + ' model floors' : '')),
        element('p', 'Residential floor layouts are unknown for this footprint.'));
      if (/^osm:w\d+$/.test(raw.id)) info.append(external('Mapped footprint', 'https://www.openstreetmap.org/way/' + raw.id.slice(5)));
    },
  };
}
