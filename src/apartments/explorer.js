import * as THREE from 'three';
import { pins, loadDevelopment } from 'virtual:apartments/overview';
import { rentalUnitLabel } from './unit-address.js';
import { buildingSlug, linkedHome, setHomeLink } from './home-link.js';

const $ = (id) => document.getElementById(id);

export function createExplorer({ data, scene, camera, controls, canvas, buildings, boundary, overview, invalidate = () => {} }) {
  const byId = new Map();
  for (const [label, entries] of Object.entries(pins)) {
    for (const [id, x, y] of entries) byId.set(id, { id, label, center: [x, y] });
  }
  const records = [];
  for (const [sceneIndex, raw] of data.buildings.entries()) {
    const pin = byId.get(raw.id);
    if (!pin) continue;
    Object.assign(pin, {
      sceneIndex, heightM: raw.h, block: raw.blk, kind: raw.st === 'villa' ? 'villa' : 'tower',
      name: pin.label + ' · ' + raw.blk,
    });
    records.push(pin);
  }

  let facade, panel, planFor, getUnit, interior, roomNameAt;
  let revision = 0;
  const status = document.createElement('p');
  status.id = 'apartment-status';
  status.setAttribute('role', 'status');
  canvas.parentElement.after(status);
  function cancelPending() {
    revision++;
    status.textContent = '';
    panel?.loadingInterior(false);
  }
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const tip = $('tooltip'),
    marker = $('selection-label'),
    back = $('back-to-map');
  let building = null,
    unit = null,
    islandPose = null,
    exteriorPose = null,
    interiorPlan = null,
    loadPlan = null,
    planRoot = null,
    flight = null;
  let facadeBounds = null,
    markerAnchor = null,
    keyboardBuilding = -1;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute(
    'aria-label',
    'Rental map. Use left and right arrows to choose a building, then press Enter. Inside a building, use the arrows to choose an apartment and floor. Press Tab to join its waitlist.',
  );

  function restore(pose) {
    camera.position.copy(pose.position);
    controls.target.copy(pose.target);
    camera.zoom = pose.zoom;
    camera.updateProjectionMatrix();
    controls.update();
    camera.updateMatrixWorld();
    invalidate();
  }
  const capture = () => ({
    position: camera.position.clone(),
    target: controls.target.clone(),
    zoom: camera.zoom,
  });

  function stepCamera() {
    if (!flight) return;
    const t = Math.min(1, (performance.now() - flight.start) / 700);
    const k = t * t * (3 - 2 * t);
    camera.position.lerpVectors(flight.from.position, flight.to.position, k);
    controls.target.lerpVectors(flight.from.target, flight.to.target, k);
    if (t === 1) flight = null;
  }

  function fitBuilding(preferredBearing, animate) {
    const target = facadeBounds.getCenter(new THREE.Vector3());
    const radius = Math.max(facadeBounds.getSize(new THREE.Vector3()).length() / 2, 9);
    const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
    const distance =
      (radius * 1.12) / Math.sin(Math.min(halfFov, Math.atan(Math.tan(halfFov) * camera.aspect)));
    const offset = camera.position.clone().sub(controls.target);
    const bearing = preferredBearing ?? Math.atan2(offset.x, offset.z);
    const direction = new THREE.Vector3();
    for (const turn of [0, 0.65, -0.65, 1.4, -1.4, Math.PI]) {
      direction.set(
        Math.sin(bearing + turn) * Math.cos(0.55),
        Math.sin(0.55),
        Math.cos(bearing + turn) * Math.cos(0.55),
      );
      const origin = target.clone().addScaledVector(direction, distance);
      const hit = buildings.pick(new THREE.Ray(origin, direction.clone().negate()));
      if (!hit || hit.part.id === building.id || hit.distance >= distance - 1) break;
    }
    const to = { target, position: target.clone().addScaledVector(direction, distance), zoom: camera.zoom };
    if (animate && !reducedMotion.matches) flight = { start: performance.now(), from: capture(), to };
    else restore(to);
  }

  const projected = new THREE.Vector3(),
    markerRay = new THREE.Ray();
  const lastCamera = new THREE.Matrix4(),
    lastProjection = new THREE.Matrix4();
  function mark(record, pointOnFacade = null) {
    invalidate();
    markerAnchor = null;
    marker.hidden = true;
    if (!record || (unit && !pointOnFacade)) return;
    marker.toggleAttribute('data-unit', !!unit);
    marker.firstElementChild.textContent = unit ? rentalUnitLabel(unit, record) : record.label;
    marker.lastElementChild.textContent = unit
      ? ''
      : (record.kind === 'villa' ? 'Villa ' : 'Block ') + record.block;
    markerAnchor =
      pointOnFacade ?? new THREE.Vector3(record.center[0], record.heightM + 4, -record.center[1]);
    lastCamera.elements.fill(0);
  }
  function positionMarker() {
    if (
      !markerAnchor ||
      (lastCamera.equals(camera.matrixWorld) && lastProjection.equals(camera.projectionMatrix))
    )
      return;
    lastCamera.copy(camera.matrixWorld);
    lastProjection.copy(camera.projectionMatrix);
    projected.copy(markerAnchor).project(camera);
    marker.hidden = Math.abs(projected.x) > 0.94 || Math.abs(projected.y) > 0.89 || Math.abs(projected.z) > 1;
    if (marker.hidden) return;
    if (unit) {
      markerRay.origin.copy(camera.position);
      markerRay.direction.subVectors(markerAnchor, camera.position).normalize();
      const front = buildings.pick(markerRay);
      if (front && front.distance + 0.65 < camera.position.distanceTo(markerAnchor)) {
        marker.hidden = true;
        return;
      }
    }
    const x = ((projected.x + 1) * canvas.clientWidth) / 2,
      y = ((1 - projected.y) * canvas.clientHeight) / 2;
    marker.style.transform =
      'translate(' + Math.round(x) + 'px,' + Math.round(y - 13) + 'px) translate(-50%,-100%)';
  }

  function clearHover() {
    tip.hidden = true;
    canvas.classList.remove('over');
    facade?.hover(null);
    buildings.select(null);
    invalidate();
  }
  async function requestBuilding(pin, linkedPosition = null, inside = false) {
    cancelPending();
    const current = revision;
    status.textContent = 'Loading ' + pin.name + '…';
    try {
      const [ui, batch] = await Promise.all([
        import('./building-selection.js'),
        loadDevelopment[pin.label](),
      ]);
      if (revision !== current) return;
      const raw = batch.default[pin.id];
      const record = ui.createBuildingRecord(data, pin.sceneIndex, raw, raw.publishedPlate);
      const linkedUnit = linkedPosition && ui.getUnit(record, linkedPosition.floor, linkedPosition.stack);
      if (!facade) {
        ({ facade, panel, planFor } = ui.createBuildingSelection(scene, { closeInfo, openInterior, cancelPending }));
        getUnit = ui.getUnit;
      }
      status.textContent = '';
      openBuilding(record, linkedUnit);
      if (inside && linkedUnit) await openInterior(false);
    } catch (error) {
      if (revision !== current) return;
      console.error(error);
      status.textContent = 'Building data could not load. Reload the page to try again.';
    }
  }
  function openBuilding(record, linkedUnit) {
    flight = null;
    if (!building) islandPose = capture();
    unit = null;
    building = record;
    clearHover();
    panel.hideInfo();
    const geometry = buildings.facadeGeometry(data.buildings[record.sceneIndex]);
    facadeBounds = geometry.boundingBox;
    facade.open(record, geometry);
    controls.minDistance = 3;
    controls.maxDistance = boundary.limits.maxDistance;
    controls.maxPolarAngle = Math.PI * 0.485;
    back.hidden = false;
    mark(record);
    const bearing = linkedUnit
      ? Math.atan2(linkedUnit.center[0] - record.center[0], record.center[1] - linkedUnit.center[1])
      : undefined;
    fitBuilding(bearing, !linkedUnit);
    if (linkedUnit) selectUnit(linkedUnit);
    else if (record.kind === 'villa') selectUnit(getUnit(record, 1, 1));
    else setHomeLink(null);
  }
  function openLinkedHome() {
    const home = linkedHome(records);
    if (home) return requestBuilding(home.record, home.position, home.inside);
  }
  function selectUnit(next, hit = null) {
    cancelPending();
    unit = next;
    facade.select(next);
    loadPlan = planFor(building, next);
    panel.showUnit(building, next, !!loadPlan);
    mark(building, hit);
    setHomeLink(next.apartmentNumber ? buildingSlug(building) + '-' + next.apartmentNumber : null);
    tip.hidden = true;
  }
  async function openInterior(animate = true) {
    if (!unit || !loadPlan || exteriorPose) return;
    cancelPending();
    const current = revision;
    panel.loadingInterior(true);
    let view;
    try {
      const [renderer, plan] = await Promise.all([import('./interior.js'), loadPlan()]);
      if (current !== revision) return;
      interior ??= renderer.createInterior({ scene, buildings, data });
      interiorPlan = plan.default;
      roomNameAt = renderer.roomNameAt;
      view = interior.open(building, unit, interiorPlan);
      if (!view) throw Error('Interior could not fit this apartment');
    } catch (error) {
      if (revision === current) {
        console.error(error);
        status.textContent = 'Interior data could not load. Reload the page to try again.';
      }
      return;
    } finally {
      if (revision === current) panel.loadingInterior(false);
    }
    flight = null;
    exteriorPose = { ...capture(), marker: markerAnchor?.clone() };
    const { target, radius, bearing, planGroup } = view;
    planRoot = planGroup;
    clearHover();
    facade.setVisible(false);
    mark(null);
    panel.showInside(true, animate, interiorPlan.sourceUrl);
    const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
    const halfSpan = Math.min(halfFov, Math.atan(Math.tan(halfFov) * camera.aspect));
    const distance = Math.max(5, radius * 1.15 / Math.sin(halfSpan));
    const elevation = THREE.MathUtils.degToRad(56);
    const azimuth = bearing + THREE.MathUtils.degToRad(24);
    const direction = new THREE.Vector3(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation),
      Math.cos(azimuth) * Math.cos(elevation));
    const to = { target, position: target.clone().addScaledVector(direction, distance), zoom: camera.zoom };
    controls.maxPolarAngle = Math.PI * 0.40;
    if (animate && !reducedMotion.matches) flight = { start: performance.now(), from: capture(), to };
    else restore(to);
    if (unit.apartmentNumber) setHomeLink(buildingSlug(building) + '-' + unit.apartmentNumber, true);
  }

  function closeInterior() {
    flight = null;
    interior.close();
    interiorPlan = null;
    planRoot = null;
    clearHover();
    controls.maxPolarAngle = Math.PI * 0.485;
    restore(exteriorPose);
    mark(building, exteriorPose.marker);
    exteriorPose = null;
    facade.setVisible(true);
    panel.showInside(false);
    if (unit.apartmentNumber) setHomeLink(buildingSlug(building) + '-' + unit.apartmentNumber);
  }

  function closeInfo() {
    cancelPending();
    if (exteriorPose) {
      closeInterior();
      return;
    }
    unit = null;
    clearHover();
    facade.select(null);
    panel.hideInfo();
    mark(building);
    setHomeLink(null);
  }
  function returnToIsland() {
    cancelPending();
    if (!building) return;
    flight = null;
    if (exteriorPose) closeInterior();
    building = null;
    closeInfo();
    facade.clear();
    controls.minDistance = boundary.limits.minDistance;
    controls.maxDistance = boundary.limits.maxDistance;
    restore(islandPose);
    islandPose = null;
    back.hidden = true;
    canvas.focus({ preventScroll: true });
  }
  back.addEventListener('click', returnToIsland);
  function resetView() {
    const pose = overview();
    restore({ target: new THREE.Vector3(...pose.tgt), position: new THREE.Vector3(...pose.pos), zoom: 1 });
  }

  function rayAt(x, y) {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(pointer, camera);
    return raycaster.ray;
  }

  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0));
  const roomPoint = new THREE.Vector3();
  function showRoomAt(x, y) {
    if (!planRoot) return;
    floorPlane.constant = -planRoot.getWorldPosition(roomPoint).y;
    const point = rayAt(x, y).intersectPlane(floorPlane, roomPoint);
    let room;
    if (point) {
      planRoot.worldToLocal(point);
      room = roomNameAt(interiorPlan, point.x / interiorPlan.size[0] + 0.5, point.z / interiorPlan.size[1] + 0.5);
    }
    tip.hidden = !room;
    if (room) positionTip(room, x, y);
  }

  function hitAt(x, y) {
    const hit = buildings.pick(rayAt(x, y));
    if (!hit || !boundary.isVisible(hit.point)) return null;
    const raw = hit.part || hit.b;
    if (!byId.has(raw.id)) return null;
    if (raw.id === building?.id) {
      const picked = facade.unitAt(hit.point);
      return picked ? { unit: picked, point: hit.point } : null;
    }
    return { raw };
  }
  function chooseHit(x, y) {
    if (exteriorPose) return showRoomAt(x, y);
    const hit = hitAt(x, y);
    if (hit?.unit) selectUnit(hit.unit, hit.point);
    else if (hit?.raw) requestBuilding(byId.get(hit.raw.id));
    else if (unit) closeInfo();
    else cancelPending();
  }

  let press = null,
    hover = null;
  const pointers = new Set();
  canvas.addEventListener('pointerdown', (e) => {
    pointers.add(e.pointerId);
    press = pointers.size === 1 && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
    hover = null;
    clearHover();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) press = null;
    if (!pointers.size && e.pointerType !== 'touch') {
      hover = { x: e.clientX, y: e.clientY };
      invalidate();
    }
  });
  window.addEventListener('pointerup', (e) => {
    if (!pointers.delete(e.pointerId)) return;
    if (press?.id === e.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) <= 6)
      chooseHit(e.clientX, e.clientY);
    press = null;
  });
  window.addEventListener('pointercancel', (e) => {
    pointers.delete(e.pointerId);
    press = null;
  });
  canvas.addEventListener('pointerleave', (event) => {
    hover = null;
    // A tap ends with pointerleave. Keep its room name until the next gesture.
    if (event.pointerType === 'touch' && exteriorPose) return;
    clearHover();
  });
  controls.addEventListener('start', () => {
    cancelPending();
    flight = null;
    hover = null;
    clearHover();
  });

  window.addEventListener('keydown', (e) => {
    if ($('waitlist-dialog').hasAttribute('open') || e.defaultPrevented) return;
    if (e.key === 'Escape') {
      if (unit) closeInfo();
      else returnToIsland();
      return;
    }
    if (e.target !== canvas || exteriorPose) return;
    const arrows = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'];
    if (e.key === 'Enter') {
      if (!building) requestBuilding(records[Math.max(keyboardBuilding, 0)]);
      else if (unit) document.querySelector('#info-card .rental-cta').click();
      else selectUnit(getUnit(building, building.firstResidentialFloor, 1));
      e.preventDefault();
    } else if (arrows.includes(e.key)) {
      e.preventDefault();
      const step = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 1;
      if (!building) {
        cancelPending();
        keyboardBuilding = (keyboardBuilding + step + records.length) % records.length;
        const candidate = records[keyboardBuilding];
        buildings.select(data.buildings[candidate.sceneIndex]);
        mark(candidate);
        canvas.setAttribute('aria-description', candidate.name);
      } else {
        const vertical = e.key === 'ArrowUp' || e.key === 'ArrowDown';
        const floor = THREE.MathUtils.clamp(
          (unit?.floor ?? building.firstResidentialFloor) + (vertical ? step : 0),
          building.firstResidentialFloor,
          building.lastResidentialFloor,
        );
        const stack =
          (((unit?.number ?? (step > 0 ? 0 : 1)) - 1 + (vertical ? 0 : step) + building.unitsPerFloor) %
            building.unitsPerFloor) +
          1;
        selectUnit(getUnit(building, floor, stack));
        canvas.setAttribute('aria-description', rentalUnitLabel(unit, building));
      }
    }
  });

  function update() {
    positionMarker();
    if (!hover) return;
    const { x, y } = hover;
    hover = null;
    if (exteriorPose) return showRoomAt(x, y);
    const hit = hitAt(x, y);
    facade?.hover(hit?.unit);
    buildings.select(hit?.raw || null);
    canvas.classList.toggle('over', !!hit);
    tip.hidden = !hit || (!!unit && unit.id === hit.unit?.id);
    if (!tip.hidden) {
      positionTip(hit.unit ? rentalUnitLabel(hit.unit, building) : byId.get(hit.raw.id).name, x, y);
    }
  }
  function positionTip(label, x, y) {
    tip.textContent = label;
    const rect = canvas.getBoundingClientRect();
    const left = THREE.MathUtils.clamp(x - rect.left + 12, 2, rect.width - tip.offsetWidth - 4);
    const top = THREE.MathUtils.clamp(y - rect.top + 12, 2, rect.height - tip.offsetHeight - 4);
    tip.style.transform = 'translate(' + left + 'px,' + top + 'px)';
  }
  return { update, stepCamera, isFocused: () => !!building, isAnimating: () => !!flight, resetView, openLinkedHome };
}
