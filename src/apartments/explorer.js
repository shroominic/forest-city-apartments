import * as THREE from 'three';
import { createInventory } from './inventory.js';
import { createApartmentOverlay } from './geometry.js';
import { createFacadeSelection } from './facade.js';
import { createPanel } from './panel.js';

const $ = (id) => document.getElementById(id);
const point = new THREE.Vector3();

export function createExplorer({ data, scene, camera, controls, canvas, buildings, boundary, overview }) {
  const records = createInventory(data);
  const byId = new Map(records.map((b) => [b.id, b]));
  const cutaway = new THREE.Group();
  cutaway.name = 'Apartment cutaway';
  cutaway.visible = false;
  scene.add(cutaway);
  const overlay = createApartmentOverlay(cutaway);
  const facade = createFacadeSelection(scene);
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  let building = null,
    floor = null,
    unit = null,
    feature = null;
  let islandPose = null,
    towerPose = null,
    detailPose = null;
  const panel = createPanel({
    building: openBuilding,
    floor: openFloor,
    unit: selectUnit,
    inspect: inspectUnit,
    closeInfo,
    island: returnToIsland,
  });
  const capture = () => ({
    position: camera.position.clone(),
    target: controls.target.clone(),
    zoom: camera.zoom,
  });
  function restore(pose) {
    controls.target.copy(pose.target);
    camera.position.copy(pose.position);
    camera.zoom = pose.zoom;
    camera.updateProjectionMatrix();
    controls.update();
    camera.updateMatrixWorld();
  }

  let flight = null,
    facadeBounds = null,
    unitPoint = null;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  function stepCamera() {
    if (!flight) return;
    const t = Math.min(1, (performance.now() - flight.start) / 700);
    const k = t * t * (3 - 2 * t);
    camera.position.lerpVectors(flight.from.position, flight.to.position, k);
    controls.target.lerpVectors(flight.from.target, flight.to.target, k);
    if (t === 1) flight = null;
  }

  // Keep the current side of the building when moving closer to a facade hit.
  // For directory and floor views, choose a clear approach among nearby bearings.
  function fitBuilding(animate = false) {
    const bounds = detailPose
      ? overlay.getBounds(unit.id)
      : floor == null
      ? facadeBounds
      : overlay.getFloorBounds(floor);
    const target = detailPose && unitPoint ? unitPoint.clone() : bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const offset = camera.position.clone().sub(controls.target);
    const angle = Math.atan2(offset.x, offset.z);
    const elevation = floor == null ? 0.55 : 1.28;
    let direction = new THREE.Vector3();
    const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
    const fitAngle = Math.min(halfFov, Math.atan(Math.tan(halfFov) * camera.aspect));
    const radius = Math.max(size.length() / 2, detailPose ? Math.min(20, building.heightM * 0.2) : 9);
    const fitDistance = (radius / Math.sin(fitAngle)) * (detailPose ? 1.35 : 1.12);
    const distance = detailPose
      ? Math.max(controls.minDistance, Math.min(fitDistance, camera.position.distanceTo(target) * 0.72))
      : fitDistance;
    if (detailPose && unitPoint) {
      direction.subVectors(camera.position, unitPoint).normalize();
    } else {
      for (const turn of [0, 0.65, -0.65, 1.4, -1.4, Math.PI]) {
        direction.set(
          Math.sin(angle + turn) * Math.cos(elevation),
          Math.sin(elevation),
          Math.cos(angle + turn) * Math.cos(elevation),
        );
        const origin = target.clone().addScaledVector(direction, distance);
        const hit = buildings.pick(new THREE.Ray(origin, direction.clone().negate()));
        if (!hit || hit.part.id === building.id || hit.distance >= distance - 1) break;
      }
    }
    const to = { target, position: target.clone().addScaledVector(direction, distance), zoom: camera.zoom };
    flight = null;
    if (animate && !reducedMotion.matches) flight = { start: performance.now(), from: capture(), to };
    else restore(to);
  }
  const marker = $('selection-label');
  const markerRay = new THREE.Ray();
  const markerView = new THREE.Matrix4(),
    markerProjection = new THREE.Matrix4();
  let markerAnchor = null;
  function syncMarker() {
    markerAnchor = null;
    marker.hidden = true;
    if (!building || floor != null || (unit && !unitPoint)) return;
    marker.toggleAttribute('data-unit', !!unit);
    const heading = marker.firstElementChild,
      sub = marker.lastElementChild;
    if (unit) {
      heading.textContent =
        building.kind === 'villa' ? 'Whole home' : 'Level ' + unit.floor + ' · ' + unit.label;
      sub.textContent = '';
      markerAnchor = unitPoint.clone();
    } else {
      heading.textContent = building.label;
      sub.textContent = (building.kind === 'villa' ? 'Villa ' : 'Block ') + building.block;
      markerAnchor = facadeBounds.getCenter(new THREE.Vector3());
      markerAnchor.y = facadeBounds.max.y + 1;
    }
    markerView.elements.fill(0);
  }
  function positionMarker() {
    if (
      !markerAnchor ||
      (markerView.equals(camera.matrixWorld) && markerProjection.equals(camera.projectionMatrix))
    )
      return;
    markerView.copy(camera.matrixWorld);
    markerProjection.copy(camera.projectionMatrix);
    point.copy(markerAnchor).project(camera);
    const x = ((point.x + 1) * canvas.clientWidth) / 2,
      y = ((1 - point.y) * canvas.clientHeight) / 2;
    marker.hidden =
      Math.abs(point.x) > 0.95 || point.z < -1 || point.z > 1 || y < 46 || y > canvas.clientHeight - 5;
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
    marker.style.transform =
      'translate(' + Math.round(x) + 'px,' + Math.round(y - 13) + 'px) translate(-50%,-100%)';
  }
  function setViewLabel() {
    syncMarker();
    $('view-label').textContent = !building
      ? 'Island view'
      : detailPose
      ? building.name + ' / ' + unit.label
      : floor != null
      ? building.name + ' / Level ' + floor
      : building.name + ' / Exterior';
  }
  function clearHover() {
    $('tooltip').hidden = true;
    canvas.classList.remove('over');
    facade.hover(null);
    overlay.setHovered(null);
    buildings.select(feature);
  }
  function openBuilding(b) {
    flight = null;
    if (!building) islandPose = capture();
    buildings.setHiddenBuilding(null);
    building = b;
    floor = unit = feature = detailPose = towerPose = unitPoint = null;
    clearHover();
    $('map-labels').hidden = true;
    const geometry = buildings.facadeGeometry(data.buildings[b.sceneIndex]);
    facadeBounds = geometry.boundingBox;
    facade.open(b, geometry);
    cutaway.visible = false;
    overlay.showBuilding(b);
    controls.minDistance = 3;
    controls.maxDistance = boundary.limits.maxDistance;
    controls.maxPolarAngle = Math.PI * 0.485;
    panel.hideInfo();
    panel.showBuilding(b);
    setViewLabel();
    fitBuilding(true);
  }
  function returnToIsland() {
    if (!building) return;
    flight = null;
    building = floor = unit = unitPoint = detailPose = towerPose = feature = null;
    facade.clear();
    overlay.clear();
    cutaway.visible = false;
    buildings.setHiddenBuilding(null);
    clearHover();
    controls.minDistance = boundary.limits.minDistance;
    controls.maxDistance = boundary.limits.maxDistance;
    restore(islandPose);
    islandPose = null;
    $('map-labels').hidden = false;
    panel.showIsland();
    setViewLabel();
  }
  function exitDetail() {
    flight = null;
    if (!detailPose) return;
    restore(detailPose);
    detailPose = null;
    setViewLabel();
  }
  function openFloor(next) {
    if (!building) return;
    exitDetail();
    if (floor == null && next != null) towerPose = capture();
    floor = next;
    unit = unitPoint = feature = null;
    facade.select(null);
    facade.setVisible(floor == null);
    buildings.setHiddenBuilding(floor == null ? null : data.buildings[building.sceneIndex]);
    overlay.setSelected(null);
    overlay.setFloor(floor);
    cutaway.visible = floor != null;
    clearHover();
    panel.showFloor(building, floor);
    panel.showUnit(building, null, false);
    if (floor == null && towerPose) {
      restore(towerPose);
      towerPose = null;
    } else fitBuilding();
    setViewLabel();
  }
  function selectUnit(next, pointOnFacade = null) {
    if (!next || !building || next.buildingId !== building.id) return;
    if (detailPose && unit?.id === next.id) return;
    flight = null;
    unit = next;
    unitPoint = pointOnFacade;
    feature = null;
    facade.select(next);
    overlay.setSelected(next.id);
    panel.showUnit(building, unit, !!detailPose);
    setViewLabel();
    $('tooltip').hidden = true;
  }
  function inspectUnit() {
    if (!unit || detailPose) return;
    detailPose = capture();
    clearHover();
    fitBuilding();
    setViewLabel();
    panel.showUnit(building, unit, true);
  }
  function closeInfo() {
    exitDetail();
    unit = unitPoint = feature = null;
    facade.select(null);
    overlay.setSelected(null);
    clearHover();
    if (building) panel.showUnit(building, null, false);
    else panel.hideInfo();
    syncMarker();
  }
  function resetView() {
    if (building) fitBuilding();
    else {
      const pose = overview();
      restore({ target: new THREE.Vector3(...pose.tgt), position: new THREE.Vector3(...pose.pos), zoom: 1 });
    }
  }
  function zoom(factor) {
    const offset = camera.position.clone().sub(controls.target);
    const distance = THREE.MathUtils.clamp(
      offset.length() * factor,
      controls.minDistance,
      controls.maxDistance,
    );
    camera.position.copy(controls.target).add(offset.setLength(distance));
    controls.update();
  }
  $('reset-view').addEventListener('click', resetView);
  $('zoom-in').addEventListener('click', () => zoom(0.75));
  $('zoom-out').addEventListener('click', () => zoom(1 / 0.75));

  function hitAt(x, y) {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(pointer, camera);
    const nearby = buildings.pick(raycaster.ray);
    const raw = nearby?.part || nearby?.b;
    if (building && floor != null) {
      raycaster.far = nearby?.distance ?? Infinity;
      const hitUnit = overlay.pick(raycaster);
      raycaster.far = Infinity;
      if (hitUnit) return { unit: hitUnit };
      // A click on a lower floor or the podium belongs to the active cutaway.
      if (raycaster.ray.intersectsBox(overlay.getBounds())) return null;
    } else if (building && raw?.id === building.id) {
      const hitUnit = facade.unitAt(nearby.point);
      return hitUnit ? { unit: hitUnit, point: nearby.point } : null;
    }
    return raw && boundary.isVisible(nearby.point) ? { raw } : null;
  }
  function chooseHit(x, y) {
    const hit = hitAt(x, y);
    if (!hit) {
      if (!detailPose) closeInfo();
      return;
    }
    if (hit.unit) {
      selectUnit(hit.unit, hit.point);
      return;
    }
    const entry = byId.get(hit.raw.id);
    if (entry) openBuilding(entry);
    else {
      closeInfo();
      feature = hit.raw;
      clearHover();
      panel.showFeature(feature);
    }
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
  canvas.addEventListener('pointerleave', () => {
    hover = null;
    clearHover();
  });
  controls.addEventListener('start', () => {
    flight = null;
    hover = null;
    clearHover();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || $('sources-dialog').open) return;
    if (e.target.tagName === 'SELECT' && (!CSS.supports('selector(:open)') || e.target.matches(':open')))
      return;
    if (unit || feature) closeInfo();
    else if (floor != null) openFloor(null);
    else if (building) returnToIsland();
  });

  // Pin a representative building from each named development. Every footprint is
  // independently selectable on the island and through the searchable directory.
  const representatives = new Map();
  for (const b of records) if (!representatives.has(b.label)) representatives.set(b.label, b);
  const tags = [...representatives.values()].map((b) => {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'map-tag';
    node.textContent = b.label;
    node.title = 'Open ' + b.name;
    node.addEventListener('click', () => openBuilding(b));
    $('map-labels').append(node);
    return { node, position: new THREE.Vector3(b.center[0], b.heightM + 9, -b.center[1]) };
  });
  const lastMatrix = new THREE.Matrix4();
  const lastProjection = new THREE.Matrix4();
  function positionTags() {
    if (lastMatrix.equals(camera.matrixWorld) && lastProjection.equals(camera.projectionMatrix)) return;
    lastMatrix.copy(camera.matrixWorld);
    lastProjection.copy(camera.projectionMatrix);
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      placed = [];
    for (const { node, position } of tags) {
      point.copy(position).project(camera);
      const x = ((point.x + 1) * w) / 2,
        y = ((1 - point.y) * h) / 2;
      const half = (node.textContent.length * 7 + 16) / 2;
      const visible =
        point.z >= -1 &&
        point.z <= 1 &&
        x > half &&
        x < w - half &&
        y > 45 &&
        y < h - 22 &&
        !placed.some((r) => Math.abs(r.x - x) < r.half + half + 4 && Math.abs(r.y - y) < 25);
      node.hidden = !visible;
      if (visible) {
        node.style.transform =
          'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px) translate(-50%,-100%)';
        placed.push({ x, y, half });
      }
    }
  }
  function update() {
    if (!building) positionTags();
    else positionMarker();
    if (!hover) return;
    const { x, y } = hover;
    hover = null;
    const hit = hitAt(x, y);
    const tip = $('tooltip');
    facade.hover(hit?.unit);
    overlay.setHovered(hit?.unit?.id ?? null);
    buildings.select(hit?.raw || feature);
    canvas.classList.toggle('over', !!hit);
    tip.hidden = !hit || !!detailPose || (!!unit && unit.id === hit.unit?.id);
    if (!tip.hidden) {
      tip.textContent = hit.unit
        ? building.kind === 'villa'
          ? 'Whole home'
          : 'Level ' + hit.unit.floor + ' · ' + hit.unit.label
        : byId.get(hit.raw.id)?.name || hit.raw.label || hit.raw.n || 'Mapped building';
      const rect = canvas.getBoundingClientRect();
      tip.style.transform =
        'translate(' +
        Math.max(2, Math.min(rect.width - tip.offsetWidth - 4, x - rect.left + 12)) +
        'px,' +
        Math.max(2, Math.min(rect.height - tip.offsetHeight - 4, y - rect.top + 12)) +
        'px)';
    }
  }
  panel.ready(records);
  return { update, stepCamera, isFocused: () => !!building, resetView };
}
