import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { interiorFloorTexture } from './interior-finishes.js';
import { GROUND_Y } from '../geo.js';
import { hAt } from '../terrain.js';
import { unitsOnFloor } from './building-record.js';
import { clipBuildingBelow } from './clip-building.js';
import { fitInterior } from './interior-fit.js';

const palette = {
  slab: '#a2b1a9', neighbor: '#cad3c9', selected: '#d4b68e', floor: '#ecdabe',
  terrace: '#d1b698', pool: '#66b7bd', wall: '#9b897b', wallTop: '#f6efe1',
  oak: '#9d7351', linen: '#f5eee3', fabric: '#81a89f', pillow: '#ede8d8',
  counter: '#a6b6a5', stone: '#e8e2d3', sofa: '#ad7959',
  timber: '#684b39', accent: '#51776e', cushion: '#cc9e79', metal: '#738b8a', dark: '#3f5352',
};

function material(colors, key) {
  if (!colors.has(key)) {
    const color = palette[key];
    colors.set(key, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: .19, roughness: .87 }));
  }
  return colors.get(key);
}

function unpack(flat) {
  const ring = [];
  for (let i = 0; i < flat.length; i += 2) ring.push([flat[i], flat[i + 1]]);
  return ring;
}

// Rings are [x, -z]. Matching the original island frame keeps the floor deck
// attached to the window when the camera rotates around the building.
function deck(parent, rings, y, mat) {
  const paths = rings.map(ring => ring.map(([x, north]) => new THREE.Vector2(x, north)));
  const shape = new THREE.Shape(paths[0]);
  shape.holes = paths.slice(1).map(points => new THREE.Path(points));
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.y = y;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function outlineSegments(rings, y, lines) {
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      lines.push(a[0], y, -a[1], b[0], y, -b[1]);
    }
  }
}

function floorContext(group, building, unit, ground, colors) {
  const plate = building.rings.map(unpack);
  deck(group, plate, ground + .012, material(colors, 'slab'));
  const lines = [];
  for (const neighbor of unitsOnFloor(building, unit.floor)) {
    const rings = neighbor.rings.map(unpack);
    deck(group, rings, ground + .027, material(colors, neighbor.id === unit.id ? 'selected' : 'neighbor'));
    outlineSegments(rings, ground + .032, lines);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  const lineMaterial = new THREE.LineBasicMaterial({ color: '#647a74', transparent: true, opacity: .7 });
  colors.set('edges', lineMaterial);
  const edges = new THREE.LineSegments(geometry, lineMaterial);
  edges.name = 'Neighboring apartments';
  group.add(edges);
}

// Batch walls and furniture by finish. Door openings come only from gaps in the
// traced walls. Furniture uses only the items explicitly identified in the source.
function modelPlan(group, plan, fit, ground, colors) {
  const root = new THREE.Group();
  root.name = 'Published apartment plan';
  root.position.set(fit.center[0], ground + .045, -fit.center[1]);
  root.rotation.y = fit.rotation;
  root.scale.setScalar(fit.scale);
  group.add(root);
  const [width, depth] = plan.size;
  const xAt = u => (u - .5) * width;
  const zAt = v => (v - .5) * depth;
  const surface = (outline, y, key) => deck(root, [outline.map(([u, v]) => [xAt(u), -zAt(v)])], y, material(colors, key));
  const printFloor = new THREE.MeshStandardMaterial({ map: interiorFloorTexture(plan, fit.outline),
    emissive: '#e1cfb0', emissiveIntensity: .07, roughness: .88 });
  colors.set('printFloor', printFloor);
  const floor = deck(root, [fit.outline.map(([u,v]) => [xAt(u), -zAt(v)])], 0, printFloor);
  const vertices = floor.geometry.getAttribute('position'), uv = floor.geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, vertices.getX(i) / width + .5, vertices.getZ(i) / depth + .5);
  for (const pool of plan.pools || []) surface(pool, .028, 'pool');

  const cube = new THREE.BoxGeometry(1, 1, 1);
  const soft = new RoundedBoxGeometry(1, 1, 1, 2, .12);
  const round = new THREE.CylinderGeometry(.5, .5, 1, 28);
  function boxes(name, draw) {
    const batch = new Map();
    const transform = new THREE.Object3D();
    function box(key, x, y, z, w, h, d, clockwise = 0, rounded = false) {
      if (Math.min(w, h, d) <= 0) return;
      transform.position.set(x, y, z);
      transform.rotation.y = -clockwise;
      transform.scale.set(w, h, d);
      transform.updateMatrix();
      const shape = rounded === 'round' ? round : rounded ? soft : cube;
      const id = key + shape.id;
      if (!batch.has(id)) batch.set(id, { key, shape, matrices: [] });
      batch.get(id).matrices.push(transform.matrix.clone());
    }
    draw(box);
    const layer = new THREE.Group();
    layer.name = name;
    for (const { key, shape, matrices } of batch.values()) {
      const mesh = new THREE.InstancedMesh(shape, material(colors, key), matrices.length);
      matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
      mesh.castShadow = mesh.receiveShadow = true;
      layer.add(mesh);
    }
    root.add(layer);
  }

  boxes('Interior walls', box => {
    for (const [u1, v1, u2, v2] of plan.walls) {
      const x = (xAt(u1) + xAt(u2)) / 2, z = (zAt(v1) + zAt(v2)) / 2;
      const dx = (u2 - u1) * width, dz = (v2 - v1) * depth;
      const length = Math.hypot(dx, dz), direction = Math.atan2(dz, dx);
      box('wall', x, .45, z, length, .9, .16, direction);
      box('wallTop', x, .93, z, length, .06, .16, direction);
    }
  });
  boxes('Published furniture', box => {
    for (const item of plan.furniture || []) {
      const [w, d] = item.size;
      const [u, v] = item.at;
      const angle = THREE.MathUtils.degToRad(item.angle || 0);
      const ca = Math.cos(angle), sa = Math.sin(angle);
      function piece(key, x, y, z, sizeX, h, sizeZ, rounded = false, turn = 0) {
        box(key, xAt(u) + ca * x - sa * z, y, zAt(v) + sa * x + ca * z, sizeX, h, sizeZ, angle + turn, rounded);
      }
      switch (item.kind) {
        case 'bed': {
          piece('timber', 0, .13, 0, w * .92, .18, d * .94);
          piece('oak', 0, .26, 0, w, .16, d);
          piece('oak', 0, .49, -d * .47, w, .67, .10, true);
          piece('linen', 0, .43, 0, w * .96, .24, d * .96, true);
          piece('fabric', 0, .56, d * .15, w * .97, .10, d * .61, true);
          piece('accent', 0, .62, d * .35, w * .96, .035, d * .11);
          const pillows = w > 1.25 ? 2 : 1;
          for (let i = 0; i < pillows; i++) {
            const offset = w * ((i + .5) / pillows - .5) * .83;
            piece('pillow', offset, .62, -d * .32, w * .77 / pillows, .16, d * .18, true);
          }
          break;
        }
        case 'sofa': {
          piece('timber', 0, .15, 0, w * .86, .17, d * .83);
          piece('sofa', 0, .34, 0, w, .36, d, true);
          piece('sofa', 0, .64, -d * .40, w, .51, d * .22, true);
          piece('sofa', -w * .44, .54, d * .04, w * .12, .36, d * .88, true);
          piece('sofa', w * .44, .54, d * .04, w * .12, .36, d * .88, true);
          const seats = Math.max(1, Math.min(4, Math.round(w / .72)));
          for (let i = 0; i < seats; i++) {
            const offset = (i + .5 - seats / 2) * w * .76 / seats;
            piece('cushion', offset, .54, d * .08, w * .72 / seats, .16, d * .63, true);
            piece('cushion', offset, .71, -d * .27, w * .72 / seats, .28, d * .12, true);
          }
          break;
        }
        case 'table': {
          const dining = item.chairs > 0;
          const height = dining ? .72 : Math.min(w, d) < .82 ? .43 : .70;
          for (const dx of [-.34, .34]) for (const dz of [-.31, .31]) {
            piece('timber', w * dx, height / 2, d * dz, .075, height, .075);
          }
          piece('oak', 0, height, 0, w, .11, d, item.shape === 'round' ? 'round' : true);
          if (dining) {
            const alongX = w >= d;
            const ends = item.chairs % 2 || (item.chairs >= 6 ? 2 : 0);
            const sideCount = (item.chairs - ends) / 2;
            function chair(x, z, nx, nz) {
              piece('timber', x, .24, z, .27, .44, .28);
              piece('accent', x, .47, z, .45, .10, .45, true);
              piece('oak', x + nx * .19, .64, z + nz * .19, .44, .35, .065, true, Math.atan2(-nx, nz));
            }
            if (item.shape === 'round') {
              for (let i = 0; i < item.chairs; i++) {
                const direction = i * Math.PI * 2 / item.chairs;
                const nx = Math.cos(direction), nz = Math.sin(direction);
                chair(nx * (w / 2 + .19), nz * (d / 2 + .19), nx, nz);
              }
              break;
            }
            for (const sign of [-1, 1]) {
              for (let i = 0; i < sideCount; i++) {
                const t = (i + .5) / sideCount - .5;
                if (alongX) chair(t * w, sign * (d / 2 + .19), 0, sign);
                else chair(sign * (w / 2 + .19), t * d, sign, 0);
              }
              if (ends === 2 || (ends === 1 && sign > 0)) {
                if (alongX) chair(sign * (w / 2 + .19), 0, sign, 0);
                else chair(0, sign * (d / 2 + .19), 0, sign);
              }
            }
          }
          break;
        }
        case 'counter':
          piece('timber', 0, .075, 0, w * .90, .15, d * .87);
          piece('counter', 0, .44, 0, w * .98, .65, d * .97);
          piece('stone', 0, .80, 0, w, .08, d);
          if (item.fixture === 'sink' || item.fixture === 'hob') {
            const sw = Math.min(.66, w * .78), sd = Math.min(.48, d * .78);
            piece(item.fixture === 'hob' ? 'dark' : 'metal', 0, .85, 0, sw, .028, sd, true);
            if (item.fixture === 'sink') {
              piece('dark', 0, .865, 0, sw * .73, .012, sd * .66, true);
              piece('metal', 0, .93, -sd * .43, .045, .17, .05);
            }
          }
          break;
        case 'bath':
          piece('linen', 0, .26, 0, w, .52, d, true);
          piece('pool', 0, .526, 0, w * .73, .02, d * .79, true);
          piece('metal', 0, .58, -d * .43, .07, .12, .065);
          break;
      }
    }
  });
  return root;
}

export function createInterior({ scene, buildings, data }) {
  let group = null;
  const colors = new Map();
  function close() {
    if (!group) return;
    group.removeFromParent();
    buildings.setHiddenBuilding(null);
    const geometries = new Set();
    group.traverse(object => {
      if (object.geometry) geometries.add(object.geometry);
      if (object.isInstancedMesh) object.dispose();
    });
    for (const geometry of geometries) geometry.dispose();
    for (const mat of colors.values()) { mat.map?.dispose(); mat.dispose(); }
    colors.clear();
    group = null;
  }
  function open(building, unit, plan, fit = fitInterior(building, unit, plan)) {
    if (!fit) return null;
    const raw = data.buildings[building.sceneIndex];
    const facade = buildings.facadeGeometry(raw);
    if (!facade) return null;
    close();
    const [east, north] = building.rings[0];
    const ground = GROUND_Y + hAt(east, north) + unit.baseM;
    group = new THREE.Group();
    group.name = 'Apartment interior';
    try {
      const exterior = new THREE.Mesh(clipBuildingBelow(facade, ground), buildings.mesh.material);
      exterior.name = 'Cutaway facade';
      exterior.castShadow = exterior.receiveShadow = true;
      group.add(exterior);
      floorContext(group, building, unit, ground, colors);
      const planGroup = modelPlan(group, plan, fit, ground, colors);
      const bounds = new THREE.Box3().setFromObject(planGroup);
      const sphere = bounds.getBoundingSphere(new THREE.Sphere());
      buildings.setHiddenBuilding(raw);
      scene.add(group);
      return { target: sphere.center, radius: sphere.radius, bearing: fit.bearing, planGroup };
    } catch (error) {
      close();
      throw error;
    }
  }
  return { open, close };
}

export { roomNameAt } from './interior-room.js';
