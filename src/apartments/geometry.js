// Apartment volumes use the island model’s (east, elevation, -north) coordinates.
// Batch the units of one building and change draw ranges when a floor is selected.
import * as THREE from 'three';
import { GROUND_Y } from '../geo.js';
import { hAt } from '../terrain.js';
import { geom2d } from '../landmarks/kit.js';
import { unitsOnFloor } from './building-record.js';

const STACK_COLORS = ['#7ac9bc', '#b8ded0', '#8fb6c4', '#92cfc7', '#cbe4d3'].map(hex => new THREE.Color(hex));
const SELECTED = new THREE.Color('#ffab39');
const LOWER_FLOOR = new THREE.Color('#bbc9c6');
const HOVERED = new THREE.Color('#69dfcf');
const SLAB = new THREE.Color('#9baead');
const PODIUM = new THREE.Color('#bec9c5');

// Triangulate once per stack. Normalized height runs from 0 to 1, so the same
// triangulation and perimeter lines can be used on every repeated storey.
function prismTemplate(rings) {
  const [outer, ...holes] = rings.map(geom2d.ring);
  const shape = new THREE.Shape(outer);
  shape.holes = holes.map(points => new THREE.Path(points));
  const prism = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
  prism.rotateX(-Math.PI / 2);
  const edges = new THREE.EdgesGeometry(prism, 5);
  const normals = prism.getAttribute('normal');
  const light = new Float32Array(normals.count);
  for (let i = 0; i < normals.count; i++) {
    // Fixed, neutral light keeps the floor divisions visible at any camera angle.
    const ny = normals.getY(i);
    light[i] = ny > 0.5 ? 1 : ny < -0.5 ? 0.42 : 0.68 + 0.16 * normals.getX(i) + 0.08 * normals.getZ(i);
  }
  const result = {
    vertices: prism.getAttribute('position').array,
    edges: edges.getAttribute('position').array,
    light,
    bounds: new THREE.Box3().setFromBufferAttribute(prism.getAttribute('position')),
  };
  prism.dispose();
  edges.dispose();
  return result;
}

function appendPositions(target, source, bottom, top) {
  for (let i = 0; i < source.length; i += 3) {
    target.push(source[i], bottom + source[i + 1] * (top - bottom), source[i + 2]);
  }
}

function appendPrism(batch, template, bottom, top, tint) {
  const start = batch.faces.length / 3;
  const edgeStart = batch.edges.length / 3;
  appendPositions(batch.faces, template.vertices, bottom, top);
  appendPositions(batch.edges, template.edges, bottom, top);
  for (const factor of template.light) {
    batch.colors.push(tint.r * factor, tint.g * factor, tint.b * factor);
  }
  const bounds = template.bounds.clone();
  bounds.min.y = bottom;
  bounds.max.y = top;
  return { start, count: template.light.length, edgeStart, edgeCount: template.edges.length / 3, bounds, template };
}

function makeBatch(raw, faceMaterial, lineMaterial) {
  const faces = new THREE.BufferGeometry();
  faces.setAttribute('position', new THREE.Float32BufferAttribute(raw.faces, 3));
  const colors = new THREE.Float32BufferAttribute(raw.colors, 3).setUsage(THREE.DynamicDrawUsage);
  faces.setAttribute('color', colors);
  const edges = new THREE.BufferGeometry();
  edges.setAttribute('position', new THREE.Float32BufferAttribute(raw.edges, 3));
  const mesh = new THREE.Mesh(faces, faceMaterial);
  const lines = new THREE.LineSegments(edges, lineMaterial);
  const group = new THREE.Group();
  group.add(mesh, lines);
  return {
    group, mesh,
    range(first, last) {
      if (!first) {
        group.visible = false;
        return;
      }
      group.visible = true;
      faces.setDrawRange(first.start, last.start + last.count - first.start);
      edges.setDrawRange(first.edgeStart, last.edgeStart + last.edgeCount - first.edgeStart);
    },
    tint(span, color) {
      const { start, count, template } = span;
      for (let i = 0; i < count; i++) {
        const k = template.light[i];
        colors.setXYZ(start + i, color.r * k, color.g * k, color.b * k);
      }
      colors.addUpdateRange(start * 3, count * 3);
      colors.needsUpdate = true;
    },
    dispose() {
      group.removeFromParent();
      faces.dispose();
      edges.dispose();
    },
  };
}

export function createApartmentOverlay(scene) {
  const faceMaterial = new THREE.MeshBasicMaterial({
    vertexColors: true, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  });
  const linesMaterial = new THREE.LineBasicMaterial({
    color: '#36595c', transparent: true, opacity: 0.64, depthWrite: false, toneMapped: false,
  });

  const floors = new Map();
  const byId = new Map();
  const allUnits = [];
  const allPlates = [];
  const shellHits = [];
  const buildingBounds = new THREE.Box3();
  let units = null, shell = null, visibleCount = 0, cutFloor = null;
  let selected = null, hovered = null;

  function clear() {
    units?.dispose();
    shell?.dispose();
    units = shell = null;
    allUnits.length = allPlates.length = shellHits.length = 0;
    floors.clear();
    byId.clear();
    buildingBounds.makeEmpty();
    visibleCount = 0;
    cutFloor = selected = hovered = null;
  }

  function setFloor(nextFloor) {
    if (!units) return;
    if (nextFloor !== null && !floors.has(nextFloor)) return;
    const previousFloor = cutFloor;
    cutFloor = nextFloor;
    const floor = floors.get(cutFloor);
    visibleCount = floor?.unitCountThroughFloor ?? allUnits.length;
    units.range(allUnits[0], allUnits[visibleCount - 1]);
    shell.range(allPlates[0], floor?.plate ?? allPlates.at(-1));

    // Lower floors give the cutaway depth. Only the exposed floor uses stack colors.
    if (previousFloor !== cutFloor) {
      for (const span of allUnits) {
        const wasBelow = previousFloor !== null && span.unit.floor < previousFloor;
        const nowBelow = cutFloor !== null && span.unit.floor < cutFloor;
        if (wasBelow !== nowBelow) repaint(span.unit.id);
      }
    }
  }

  function showBuilding(building) {
    clear();
    const rawUnits = { faces: [], edges: [], colors: [] };
    const rawShell = { faces: [], edges: [], colors: [] };
    const templates = new Map();
    const plateTemplate = prismTemplate(building.rings);
    const basePoint = geom2d.ring(building.rings[0])[0];
    const ground = GROUND_Y + hAt(basePoint.x, basePoint.y);
    const firstBase = ground + (building.firstResidentialFloor - 1) * building.floorHeightM;
    if (firstBase > ground) {
      const podium = appendPrism(rawShell, plateTemplate, ground, firstBase, PODIUM);
      allPlates.push(podium);
      buildingBounds.union(podium.bounds);
    }
    for (let floor = building.firstResidentialFloor; floor <= building.floorCount; floor++) {
      const records = unitsOnFloor(building, floor);
      if (!records.length) continue;
      const level = { bounds: new THREE.Box3() };
      const base = ground + records[0].baseM;
      level.plate = appendPrism(rawShell, plateTemplate, base, base + 0.12, SLAB);
      allPlates.push(level.plate);
      level.bounds.union(level.plate.bounds);
      for (const unit of records) {
        if (!templates.has(unit.rings)) templates.set(unit.rings, prismTemplate(unit.rings));
        const baseColor = STACK_COLORS[(unit.number - 1) % STACK_COLORS.length];
        const prism = appendPrism(rawUnits, templates.get(unit.rings), ground + unit.baseM + 0.13, ground + unit.topM - 0.06, baseColor);
        const span = { ...prism, unit, baseColor };
        byId.set(unit.id, span);
        allUnits.push(span);
        level.bounds.union(span.bounds);
      }
      level.unitCountThroughFloor = allUnits.length;
      floors.set(floor, level);
      buildingBounds.union(level.bounds);
    }
    units = makeBatch(rawUnits, faceMaterial, linesMaterial);
    shell = makeBatch(rawShell, faceMaterial, linesMaterial);
    units.group.name = 'Apartment volumes';
    shell.group.name = 'Floor plates and podium';
    scene.add(shell.group, units.group);
    setFloor(null);
  }

  function repaint(id) {
    const span = byId.get(id);
    if (!span) return;
    const below = cutFloor !== null && span.unit.floor < cutFloor;
    const tint = below ? LOWER_FLOOR : id === selected ? SELECTED : id === hovered ? HOVERED : span.baseColor;
    units.tint(span, tint);
  }

  // Ray/box rejection keeps hover cheap even with every floor visible. Test
  // prism triangles only for intersected unit boxes so holes remain unpickable.
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3();
  function pick(raycaster) {
    if (!units || !raycaster.ray.intersectsBox(buildingBounds)) return null;
    const ray = raycaster.ray;
    const pos = units.mesh.geometry.getAttribute('position');
    let nearest = null, distance = raycaster.far;
    // Lower volumes still occlude a ray from the side or below.
    for (let index = 0; index < visibleCount; index++) {
      const span = allUnits[index];
      if (!ray.intersectsBox(span.bounds)) continue;
      for (let i = span.start, end = i + span.count; i < end; i += 3) {
        a.fromBufferAttribute(pos, i);
        b.fromBufferAttribute(pos, i + 1);
        c.fromBufferAttribute(pos, i + 2);
        if (!ray.intersectTriangle(a, b, c, true, p)) continue;
        const d = ray.origin.distanceTo(p);
        if (d >= raycaster.near && d < distance) {
          distance = d;
          nearest = span.unit;
        }
      }
    }
    if (cutFloor !== null && nearest?.floor !== cutFloor) return null;
    if (nearest && shell.group.visible) {
      shellHits.length = 0;
      raycaster.intersectObject(shell.mesh, false, shellHits);
      if (shellHits.length && shellHits[0].distance < distance - 0.005) return null;
    }
    return nearest;
  }

  return {
    showBuilding, pick, clear, setFloor,
    setSelected(id) {
      if (id === selected) return;
      const old = selected;
      selected = id;
      repaint(old);
      repaint(id);
    },
    setHovered(id) {
      if (id === hovered) return;
      const old = hovered;
      hovered = id;
      repaint(old);
      repaint(id);
    },
    getBounds(id = null) {
      return id === null ? (buildingBounds.isEmpty() ? null : buildingBounds.clone()) : byId.get(id)?.bounds.clone() ?? null;
    },
    getFloorBounds(floor) { return floors.get(floor)?.bounds.clone() ?? null; },
    dispose() {
      clear();
      faceMaterial.dispose();
      linesMaterial.dispose();
    },
  };
}
