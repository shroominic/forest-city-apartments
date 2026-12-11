import { replaceContent } from './replace-content.js';
import { rentalUnitLabel } from './unit-address.js';

export function createPanel(actions) {
  const card = document.getElementById('info-card');
  const buildingName = document.createElement('h2');
  const unitName = document.createElement('p');
  const planDetails = document.createElement('p');
  const waitlist = document.createElement('button');
  const source = document.createElement('a');
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  source.className = 'plan-credit';
  const inside = document.createElement('button');
  const buttons = document.createElement('div');
  const close = document.createElement('button');
  let selection = null;

  waitlist.type = 'button';
  waitlist.className = 'rental-cta';
  waitlist.textContent = 'Join rental waitlist';
  waitlist.addEventListener('click', () => {
    if (selection) actions.waitlist(selection.building, selection.unit);
  });

  inside.type = 'button';
  inside.className = 'inside-button';
  inside.textContent = 'View inside';
  inside.addEventListener('click', () => actions.openInterior());
  buttons.className = 'rental-actions';
  buttons.append(inside, waitlist);

  close.type = 'button';
  close.className = 'close';
  close.textContent = '×';
  close.setAttribute('aria-label', 'Close rental card');
  close.title = 'Close rental card';
  close.addEventListener('click', actions.closeInfo);
  replaceContent(card, buildingName, unitName, planDetails, source, buttons, close);

  function hideInfo() {
    if (card.contains(document.activeElement)) {
      document.querySelector('#app canvas')?.focus({ preventScroll: true });
    }
    selection = null;
    delete card.dataset.unitId;
    card.hidden = true;
  }

  function showInside(active, moveFocus = true, sourceUrl) {
    inside.hidden = active || !selection?.hasInterior;
    source.hidden = !active;
    card.toggleAttribute('data-interior', active);
    const closeLabel = active ? 'Close interior' : 'Close rental card';
    close.setAttribute('aria-label', closeLabel);
    close.title = closeLabel;
    if (selection) {
      const plan = selection.unit.standardPlan;
      planDetails.hidden = !plan;
      planDetails.textContent = plan ? `Typical plan · ${plan.bedrooms} bedrooms · approx. ${plan.areaM2} m²` : '';
      if (active) {
        source.href = sourceUrl;
        source.textContent = 'Example ' + selection.building.publishedPlate.type + ' floor plan ↗';
      }
    }
    if (active && moveFocus) close.focus({ preventScroll: true });
    else if (!inside.hidden && document.activeElement === close) inside.focus({ preventScroll: true });
  }

  function loadingInterior(loading) {
    inside.disabled = loading;
    inside.textContent = loading ? 'Loading interior…' : 'View inside';
  }

  function showUnit(building, unit, hasInterior) {
    if (!unit) {
      hideInfo();
      return;
    }
    const villa = building.kind === 'villa';
    buildingName.textContent = building.label + (villa ? ' · Villa ' : ' · Block ') + building.block;
    unitName.textContent = rentalUnitLabel(unit, building);
    selection = { building, unit, hasInterior };
    loadingInterior(false);
    showInside(false);
    card.dataset.unitId = unit.id;
    card.hidden = false;
  }

  hideInfo();
  return { showUnit, hideInfo, showInside, loadingInterior };
}
