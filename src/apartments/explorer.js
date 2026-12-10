import * as THREE from 'three';
import { createInventory, getUnit } from './inventory.js';
import { createFacadeSelection } from './facade.js';
import { createInterior } from './interior.js';
import { roomNameAt } from './interior-room.js';
import { fitInterior } from './interior-fit.js';
import { getInteriorPlan } from './interior-catalog.js';
import { createPanel } from './panel.js';
import { createWaitlist } from './waitlist.js';
import { getVerifiedApartmentNumber, rentalUnitLabel } from './unit-address.js';

const $ = (id) => document.getElementById(id);
const buildingSlug = (b) => (b.label + '-' + b.block).toLowerCase().replace(/[^a-z0-9]+/g, '-');

export function createExplorer({ data, scene, camera, controls, canvas, buildings, boundary, overview }) {
  const records = createInventory(data);
  const byId = new Map(records.map((b) => [b.id, b]));
  const facade = createFacadeSelection(scene);
  const interior = createInterior({ scene, buildings, data });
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
    interiorFit = null,
    planRoot = null,
    flight = null;
  let facadeBounds = null,
    markerAnchor = null,
    keyboardBuilding = -1;
  const panel = createPanel({ closeInfo, openInterior, waitlist: createWaitlist() });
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

  function setHomeLink(home, inside = false) {
    const url = new URL(location.href);
    if (inside && home) url.searchParams.set('view', 'inside');
    else url.searchParams.delete('view');
    if (home) url.searchParams.set('home', home);
    else url.searchParams.delete('home');
    if (url.href !== location.href) history.replaceState(history.state, '', url);
  }
  function clearHover() {
    tip.hidden = true;
    canvas.classList.remove('over');
    facade.hover(null);
    buildings.select(null);
  }
  function openBuilding(record, linkedUnit = null) {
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
    const params = new URL(location.href).searchParams;
    const slug = params.get('home');
    if (!slug) return;
    const record = records.find((b) => slug.startsWith(buildingSlug(b) + '-'));
    if (!record) return;
    const number = slug.slice(buildingSlug(record).length + 1);
    for (let floor = record.firstResidentialFloor; floor <= record.lastResidentialFloor; floor++) {
      for (let stack = 1; stack <= record.unitsPerFloor; stack++) {
        if (getVerifiedApartmentNumber(record.id + '/L' + floor + '/U' + stack) === number) {
          openBuilding(record, getUnit(record, floor, stack));
          if (params.get('view') === 'inside') openInterior(false);
          return;
        }
      }
    }
  }
  function selectUnit(next, hit = null) {
    unit = next;
    facade.select(next);
    interiorPlan = getInteriorPlan(building, next);
    interiorFit = interiorPlan && fitInterior(building, next, interiorPlan);
    panel.showUnit(building, next, interiorFit ? interiorPlan : null);
    mark(building, hit);
    setHomeLink(next.apartmentNumber ? buildingSlug(building) + '-' + next.apartmentNumber : null);
    tip.hidden = true;
  }
  function openInterior(animate = true) {
    if (!unit || !interiorFit || exteriorPose) return;
    flight = null;
    const view = interior.open(building, unit, interiorPlan, interiorFit);
    if (!view) return;
    exteriorPose = { ...capture(), marker: markerAnchor?.clone() };
    const { target, radius, bearing, planGroup } = view;
    planRoot = planGroup;
    clearHover();
    facade.setVisible(false);
    mark(null);
    panel.showInside(true, animate);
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
    else if (hit?.raw) openBuilding(byId.get(hit.raw.id));
    else if (unit) closeInfo();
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
    if (!pointers.size && e.pointerType !== 'touch') hover = { x: e.clientX, y: e.clientY };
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
    flight = null;
    hover = null;
    clearHover();
  });

  window.addEventListener('keydown', (e) => {
    if ($('waitlist-dialog').open || e.defaultPrevented) return;
    if (e.key === 'Escape') {
      if (unit) closeInfo();
      else returnToIsland();
      return;
    }
    if (e.target !== canvas || exteriorPose) return;
    const arrows = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'];
    if (e.key === 'Enter') {
      if (!building) openBuilding(records[Math.max(keyboardBuilding, 0)]);
      else if (unit) document.querySelector('#info-card .rental-cta').click();
      else selectUnit(getUnit(building, building.firstResidentialFloor, 1));
      e.preventDefault();
    } else if (arrows.includes(e.key)) {
      e.preventDefault();
      const step = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 1;
      if (!building) {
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
    facade.hover(hit?.unit);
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
  return { update, stepCamera, isFocused: () => !!building, resetView, openLinkedHome };
}
