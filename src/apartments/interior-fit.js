// Coordinates in the inventory use east and north metres. The printed plan uses
// x to the right and y down. All rotations preserve its printed handedness.
const rectangle = [[0, 0], [1, 0], [1, 1], [0, 1]];

function points(flat) {
  const result = [];
  for (let i = 0; i < flat.length; i += 2) result.push([flat[i], flat[i + 1]]);
  return result;
}

function area(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

function nearestOnSegment(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

function frontages(building, unit) {
  const outer = points(building.rings[0]);
  const unitRing = points(unit.rings[0]);
  const sign = Math.sign(area(outer)) || 1;
  const candidates = [];
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i], b = outer[(i + 1) % outer.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    if (!length) continue;
    let shared = 0;
    for (let j = 0; j < unitRing.length; j++) {
      const c = unitRing[j], d = unitRing[(j + 1) % unitRing.length];
      if (nearestOnSegment(c, a, b) < .25 && nearestOnSegment(d, a, b) < .25) {
        shared += Math.hypot(c[0] - d[0], c[1] - d[1]);
      }
    }
    const score = shared - .03 * nearestOnSegment(unit.center, a, b);
    candidates.push({ score, shared, outward: [sign * dy / length, -sign * dx / length] });
  }
  // Corner apartments can face several real exterior walls. Compare the common
  // orientations, merging nearly parallel runs of the same facade.
  candidates.sort((a, b) => b.score - a.score);
  const options = [];
  for (const { shared, outward } of candidates) {
    if (!shared && options.length) break;
    if (!options.some(n => n[0] * outward[0] + n[1] * outward[1] > .98)) options.push(outward);
  }
  return options;
}

function inRing(p, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + (p[1] - a[1]) * (b[0] - a[0]) / (b[1] - a[1])) inside = !inside;
  }
  return inside;
}

const sideOf = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function crosses(a, b, c, d) {
  return sideOf(a, b, c) * sideOf(a, b, d) < 0 && sideOf(c, d, a) * sideOf(c, d, b) < 0;
}

function enclosesPlan(rings, outline) {
  for (const p of outline) {
    if (!inRing(p, rings[0]) || rings.slice(1).some(hole => inRing(p, hole))) return false;
  }
  // Concave boundaries and courtyards may cross between two interior corners.
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      if (inRing(a, outline)) return false;
      for (let j = 0; j < outline.length; j++) {
        if (crosses(a, b, outline[j], outline[(j + 1) % outline.length])) return false;
      }
    }
  }
  return true;
}

function balconySide(plan) {
  if (plan.exteriorSide) return plan.exteriorSide;
  const balconies = [...(plan.balconies || [])].sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
  if (!balconies.length) return null;
  const center = balconies[0].reduce(([x, y], p) => [x + p[0] / balconies[0].length, y + p[1] / balconies[0].length], [-.5, -.5]);
  return Math.abs(center[0]) > Math.abs(center[1]) ? (center[0] > 0 ? 'right' : 'left') : (center[1] > 0 ? 'bottom' : 'top');
}

export function fitInterior(building, unit, plan) {
  if (!plan?.walls?.length || !plan.size?.every(value => Number.isFinite(value) && value > 0)) return null;
  const normals = frontages(building, unit);
  if (!normals.length) return null;
  const side = balconySide(plan);
  const rings = unit.rings.map(points);
  const outline = plan.outline?.length >= 3 ? plan.outline : rectangle;
  const localOutline = outline.map(([u, v]) => [(u - .5) * plan.size[0], (v - .5) * plan.size[1]]);
  let best = null;
  for (const [east, north] of normals) {
    const directions = { left: [-east, -north], right: [east, north], top: [north, -east], bottom: [-north, east] };
    const right = side ? directions[side] : directions.right;
    if (!right) continue;
    const down = [right[1], -right[0]];
    const chart = rings.map(r => r.map(([x, y]) => [x * right[0] + y * right[1], x * down[0] + y * down[1]]));
    const xx = chart[0].map(p => p[0]), yy = chart[0].map(p => p[1]);
    const minX = Math.min(...xx), maxX = Math.max(...xx), minY = Math.min(...yy), maxY = Math.max(...yy);
    const px = localOutline.map(p => p[0]), py = localOutline.map(p => p[1]);
    const left = Math.min(...px), top = Math.min(...py), width = Math.max(...px) - left, depth = Math.max(...py) - top;
    const maxScale = Math.min(1, (maxX - minX - .1) / width, (maxY - minY - .1) / depth);
    let found = false;
    for (let scale = maxScale; scale >= .34 && scale > (best?.scale || 0) && !found; scale -= .045) {
      const roomX = maxX - minX - width * scale - .1, roomY = maxY - minY - depth * scale - .1;
      const fractions = [.5, .25, .75, 0, 1];
      for (const x of fractions) {
        for (const y of fractions) {
          const cx = minX + .05 - left * scale + x * roomX, cy = minY + .05 - top * scale + y * roomY;
          if (!enclosesPlan(chart, localOutline.map(([u, v]) => [cx + u * scale, cy + v * scale]))) continue;
          best = { center: [cx * right[0] + cy * down[0], cx * right[1] + cy * down[1]],
            rotation: Math.atan2(right[1], right[0]), bearing: Math.atan2(east, -north), scale, outline };
          found = true;
          break;
        }
        if (found) break;
      }
    }
  }
  return best;
}
