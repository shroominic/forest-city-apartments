import * as THREE from 'three';
import { createInventory } from './inventory.js';
import { createApartmentOverlay } from './geometry.js';
import { createPanel } from './panel.js';

const $ = id => document.getElementById(id);
const point = new THREE.Vector3();

export function createExplorer({ data, camera, controls, canvas, buildings, boundary, overview }) {
  const records = createInventory(data);
  const byId = new Map(records.map(b => [b.id, b]));
  const study = new THREE.Scene();
  study.background = new THREE.Color('#e6ede7');
  const overlay = createApartmentOverlay(study);
  const grid = new THREE.GridHelper(1, 32, 0x91aaa3, 0xbccdc1);
  grid.material.transparent = true;
  grid.material.opacity = 0.6;
  study.add(grid);
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  let building = null, floor = null, unit = null, feature = null;
  let islandPose = null, towerPose = null, detailPose = null;
  const panel = createPanel({ building: openBuilding, floor: openFloor, unit: selectUnit,
    inspect: inspectUnit, closeInfo, island: returnToIsland });
  const capture = () => ({ position: camera.position.clone(), target: controls.target.clone(), zoom: camera.zoom });
  function restore(pose) {
    controls.target.copy(pose.target);
    camera.position.copy(pose.position);
    camera.zoom = pose.zoom;
    camera.updateProjectionMatrix();
    controls.update();
    camera.updateMatrixWorld();
  }

  function currentBounds() {
    if (detailPose) return overlay.getBounds(unit.id);
    return floor == null ? overlay.getBounds() : overlay.getFloorBounds(floor);
  }
  function moveGrid() {
    const bounds = currentBounds();
    bounds.getCenter(grid.position);
    const size = bounds.getSize(point);
    grid.scale.setScalar(Math.max(28, size.x, size.y, size.z) * 3.4);
    grid.position.y = bounds.min.y - 0.5;
  }
  function fitStudy() {
    const bounds = currentBounds();
    const centre = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const direction = floor != null && !detailPose ? new THREE.Vector3(.4, 1.9, .85) : new THREE.Vector3(1.05, .75, 1.3);
    direction.normalize();
    const radius = Math.max(size.length() / 2, 2);
    const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
    const angle = Math.min(halfFov, Math.atan(Math.tan(halfFov) * camera.aspect));
    const distance = radius / Math.sin(angle) * 1.09;
    controls.target.copy(centre);
    camera.position.copy(centre).addScaledVector(direction, distance);
    controls.update();
    camera.updateMatrixWorld();
    moveGrid();
  }
  function setViewLabel() {
    $('view-label').textContent = !building ? 'Island view' : detailPose ? 'Apartment detail'
      : floor != null ? building.name + ' / Level ' + floor : building.name + ' / Building view';
  }
  function clearHover() {
    $('tooltip').hidden = true;
    canvas.classList.remove('over');
    overlay.setHovered(null);
    buildings.select(feature);
  }
  function openBuilding(b) {
    if (!building) islandPose = capture();
    building = b; floor = null; unit = null; feature = null; detailPose = null; towerPose = null;
    clearHover();
    $('map-labels').hidden = true;
    overlay.showBuilding(b);
    controls.minDistance = 2; controls.maxDistance = 3500; controls.maxPolarAngle = Math.PI * .49;
    panel.hideInfo();
    panel.showBuilding(b);
    fitStudy();
    setViewLabel();
  }
  function returnToIsland() {
    if (!building) return;
    building = floor = unit = detailPose = towerPose = null;
    overlay.clear();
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
    if (!detailPose) return;
    const pose = detailPose;
    detailPose = null;
    overlay.setIsolatedUnit(null);
    moveGrid();
    restore(pose);
    setViewLabel();
  }
  function openFloor(next) {
    if (!building) return;
    exitDetail();
    if (floor == null && next != null) towerPose = capture();
    floor = next; unit = null;
    overlay.setSelected(null);
    overlay.setFloor(floor);
    clearHover();
    panel.showFloor(building, floor);
    panel.showUnit(building, null, false);
    if (next == null && towerPose) { moveGrid(); restore(towerPose); towerPose = null; }
    else fitStudy();
    setViewLabel();
  }
  function selectUnit(next) {
    if (!next || !building || next.buildingId !== building.id) return;
    if (detailPose && unit?.id === next.id) return;
    exitDetail();
    unit = next;
    overlay.setSelected(next.id);
    panel.showUnit(building, unit, false);
    $('tooltip').hidden = true;
  }
  function inspectUnit() {
    if (!unit || detailPose) return;
    detailPose = capture();
    overlay.setIsolatedUnit(unit.id);
    clearHover();
    fitStudy();
    setViewLabel();
    panel.showUnit(building, unit, true);
  }
  function closeInfo() {
    exitDetail();
    unit = feature = null;
    overlay.setSelected(null);
    clearHover();
    if (building) panel.showUnit(building, null, false);
    else panel.hideInfo();
  }
  function resetView() {
    if (building) fitStudy();
    else {
      const pose = overview();
      restore({ target: new THREE.Vector3(...pose.tgt), position: new THREE.Vector3(...pose.pos), zoom: 1 });
    }
  }
  function zoom(factor) {
    const offset = camera.position.clone().sub(controls.target);
    const distance = THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance);
    camera.position.copy(controls.target).add(offset.setLength(distance));
    controls.update();
  }
  $('reset-view').addEventListener('click', resetView);
  $('zoom-in').addEventListener('click', () => zoom(0.75));
  $('zoom-out').addEventListener('click', () => zoom(1 / 0.75));

  function hitAt(x, y) {
    const rect = canvas.getBoundingClientRect();
    pointer.set((x - rect.left) / rect.width * 2 - 1, 1 - (y - rect.top) / rect.height * 2);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(pointer, camera);
    if (building) return overlay.pick(raycaster);
    const hit = buildings.pick(raycaster.ray);
    return hit && boundary.isVisible(hit.point) ? (hit.part || hit.b) : null;
  }
  function chooseHit(x, y) {
    const hit = hitAt(x, y);
    if (!hit) { if (!detailPose) closeInfo(); return; }
    if (building) { selectUnit(hit); return; }
    const entry = byId.get(hit.id);
    if (entry) openBuilding(entry);
    else {
      feature = hit;
      clearHover();
      panel.showFeature(hit);
    }
  }

  let press = null, hover = null;
  const pointers = new Set();
  canvas.addEventListener('pointerdown', e => {
    pointers.add(e.pointerId);
    press = pointers.size === 1 && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
    hover = null;
    clearHover();
  });
  canvas.addEventListener('pointermove', e => {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) press = null;
    if (!pointers.size && e.pointerType !== 'touch') hover = { x:e.clientX, y:e.clientY };
  });
  window.addEventListener('pointerup', e => {
    if (!pointers.delete(e.pointerId)) return;
    if (press?.id === e.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) <= 6) chooseHit(e.clientX, e.clientY);
    press = null;
  });
  window.addEventListener('pointercancel', e => { pointers.delete(e.pointerId); press = null; });
  canvas.addEventListener('pointerleave', () => { hover = null; clearHover(); });
  controls.addEventListener('start', () => { hover = null; clearHover(); });
  window.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.defaultPrevented || $('sources-dialog').open) return;
    if (e.target.tagName === 'SELECT' && (!CSS.supports('selector(:open)') || e.target.matches(':open'))) return;
    if (unit || feature) closeInfo();
    else if (floor != null) openFloor(null);
    else if (building) returnToIsland();
  });

  // Pin a representative building from each named development. Every footprint is
  // independently selectable on the island and through the searchable directory.
  const representatives = new Map();
  for (const b of records) if (!representatives.has(b.label)) representatives.set(b.label, b);
  const tags = [...representatives.values()].map(b => {
    const node = document.createElement('button');
    node.type = 'button'; node.className = 'map-tag'; node.textContent = b.label;
    node.title = 'Open ' + b.name;
    node.addEventListener('click', () => openBuilding(b));
    $('map-labels').append(node);
    return { node, position: new THREE.Vector3(b.center[0], b.heightM + 9, -b.center[1]) };
  });
  const lastMatrix = new THREE.Matrix4();
  const lastProjection = new THREE.Matrix4();
  function positionTags() {
    if (lastMatrix.equals(camera.matrixWorld) && lastProjection.equals(camera.projectionMatrix)) return;
    lastMatrix.copy(camera.matrixWorld); lastProjection.copy(camera.projectionMatrix);
    const w = canvas.clientWidth, h = canvas.clientHeight, placed = [];
    for (const {node, position} of tags) {
      point.copy(position).project(camera);
      const x = (point.x + 1) * w / 2, y = (1 - point.y) * h / 2;
      const half = (node.textContent.length * 7 + 16) / 2;
      const visible = point.z >= -1 && point.z <= 1 && x > half && x < w - half && y > 45 && y < h - 22
        && !placed.some(r => Math.abs(r.x - x) < r.half + half + 4 && Math.abs(r.y - y) < 25);
      node.hidden = !visible;
      if (visible) {
        node.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px) translate(-50%,-100%)';
        placed.push({ x,y,half });
      }
    }
  }
  function update() {
    if (!building) positionTags();
    if (!hover) return;
    const {x,y} = hover;
    hover = null;
    const hit = hitAt(x, y);
    const tip = $('tooltip');
    if (building) overlay.setHovered(hit?.id ?? null);
    else buildings.select(hit || feature);
    canvas.classList.toggle('over', !!hit);
    tip.hidden = !hit || !!detailPose;
    if (!tip.hidden) {
      tip.textContent = building ? (building.kind === 'villa' ? 'Whole home' : 'L' + hit.floor + ' · ' + hit.label)
        : (byId.get(hit.id)?.name || hit.label || hit.n || 'Mapped building');
      const rect = canvas.getBoundingClientRect();
      tip.style.transform = 'translate(' + Math.max(2, Math.min(rect.width-tip.offsetWidth-4,x-rect.left+12))
        + 'px,' + Math.max(2,Math.min(rect.height-tip.offsetHeight-4,y-rect.top+12)) + 'px)';
    }
  }
  panel.ready(records);
  return { update, inspectionScene: () => building ? study : null, resetView };
}
