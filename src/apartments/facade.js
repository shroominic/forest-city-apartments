import * as THREE from 'three';
import { GROUND_Y } from '../geo.js';
import { hAt } from '../terrain.js';
import { getUnit, unitsOnFloor } from './building-record.js';

// The same lookup colors and picks the real windows, balconies and roof. Where
// a balcony extends past the plan, assign it to the closest modeled apartment.
function footprintDistance(x, y, rings) {
  let inside = false,
    nearest = Infinity;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const ax = ring[j],
        ay = ring[j + 1],
        bx = ring[i],
        by = ring[i + 1];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
      const dx = bx - ax,
        dy = by - ay;
      const t = THREE.MathUtils.clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      nearest = Math.min(nearest, (ax + t * dx - x) ** 2 + (ay + t * dy - y) ** 2);
    }
  }
  return inside ? 0 : nearest;
}

export function createFacadeSelection(scene) {
  const uniforms = {
    plan: { value: null },
    extent: { value: new THREE.Vector4() },
    levels: { value: new THREE.Vector4() },
    selected: { value: new THREE.Vector2(-1, -1) },
    hovered: { value: new THREE.Vector2(-1, -1) },
    wholeHome: { value: false },
    lastResidentialFloor: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -3,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: `
      varying vec3 site;
      void main() {
        site = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 site;
      uniform sampler2D plan;
      uniform vec4 extent, levels;
      uniform vec2 selected, hovered;
      uniform bool wholeHome;
      uniform float lastResidentialFloor;
      float stackAt(vec2 uv) { return floor(texture2D(plan, uv).r * 255.0 + 0.5); }
      void main() {
        vec2 uv = (vec2(site.x, -site.z) - extent.xy) / extent.zw;
        float story = (site.y - levels.x) / levels.y;
        float level = wholeHome ? 1.0 : min(levels.w, floor(story) + 1.0);
        if (level < levels.z || level > lastResidentialFloor) discard;
        float stack = stackAt(uv);
        vec2 cell = vec2(level, stack);
        bool hot = all(equal(cell, hovered));
        bool isSelected = all(equal(cell, selected));
        vec2 dx = dFdx(uv) * .85, dy = dFdy(uv) * .85;
        bool edge = stackAt(uv + dx) != stackAt(uv - dx) || stackAt(uv + dy) != stackAt(uv - dy);
        float levelEdge = 1.0 - smoothstep(0.0, max(.02, fwidth(story) * .8), min(fract(story), 1.0-fract(story)));
        float line = wholeHome ? 0.0 : max(float(edge), levelEdge);
        vec3 tint = isSelected ? vec3(1.0, .39, .035) : hot ? vec3(.2, .92, .77) : vec3(1.0, .80, .35);
        float baseAlpha = selected.x < 0.0 ? .19 : .035;
        gl_FragColor = vec4(tint, isSelected ? .82 : hot ? .57 : mix(baseAlpha, .48, line));
        #include <colorspace_fragment>
      }`,
  });
  let mesh, building, pixels;
  const resolution = 128;
  function clear() {
    mesh?.removeFromParent(); // The island building renderer owns this geometry.
    uniforms.plan.value?.dispose();
    mesh = building = pixels = uniforms.plan.value = null;
    uniforms.selected.value.set(-1, -1);
    uniforms.hovered.value.set(-1, -1);
  }
  function open(record, geometry) {
    clear();
    building = record;
    const { min, max } = geometry.boundingBox;
    const extent = uniforms.extent.value.set(min.x - 1, -max.z - 1, max.x - min.x + 2, max.z - min.z + 2);
    const base = GROUND_Y + hAt(record.rings[0][0], record.rings[0][1]);
    uniforms.levels.value.set(base, record.floorHeightM, record.firstResidentialFloor, record.floorCount);
    uniforms.lastResidentialFloor.value = record.lastResidentialFloor;
    uniforms.wholeHome.value = record.kind === 'villa';
    const stacks = unitsOnFloor(record, record.firstResidentialFloor);
    pixels = new Uint8Array(resolution * resolution);
    if (stacks.length === 1) pixels.fill(stacks[0].number);
    else
      for (let row = 0; row < resolution; row++) {
        for (let col = 0; col < resolution; col++) {
          const x = extent.x + ((col + 0.5) * extent.z) / resolution;
          const y = extent.y + ((row + 0.5) * extent.w) / resolution;
          let nearest = Infinity,
            number = 0;
          for (const stack of stacks) {
            const distance = footprintDistance(x, y, stack.rings);
            if (distance < nearest) {
              nearest = distance;
              number = stack.number;
            }
            if (distance === 0) break;
          }
          pixels[row * resolution + col] = number;
        }
      }
    const texture = new THREE.DataTexture(pixels, resolution, resolution, THREE.RedFormat);
    texture.needsUpdate = true;
    uniforms.plan.value = texture;
    mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'Selectable apartment facade';
    mesh.renderOrder = 2;
    scene.add(mesh);
  }
  function unitAt(point) {
    if (!building) return null;
    const level = uniforms.levels.value;
    const floor =
      building.kind === 'villa'
        ? 1
        : Math.min(building.floorCount, Math.floor((point.y - level.x) / level.y) + 1);
    if (floor < building.firstResidentialFloor || floor > building.lastResidentialFloor) return null;
    const extent = uniforms.extent.value;
    const index = (f) => THREE.MathUtils.clamp(Math.floor(f * resolution), 0, resolution - 1);
    const col = index((point.x - extent.x) / extent.z),
      row = index((-point.z - extent.y) / extent.w);
    return getUnit(building, floor, pixels[row * resolution + col]);
  }
  function mark(uniform, unit) {
    uniform.value.set(unit?.floor ?? -1, unit?.number ?? -1);
  }
  return {
    open,
    clear,
    unitAt,
    setVisible: (visible) => {
      if (mesh) mesh.visible = visible;
    },
    select: (unit) => mark(uniforms.selected, unit),
    hover: (unit) => mark(uniforms.hovered, unit),
  };
}
