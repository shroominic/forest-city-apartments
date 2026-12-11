// Only send the coastline, surface features and building outlines used by the flat map.
function bounds(ring) {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    west = Math.min(west, ring[i]);
    south = Math.min(south, ring[i + 1]);
    east = Math.max(east, ring[i]);
    north = Math.max(north, ring[i + 1]);
  }
  return [west, south, east, north];
}

export function flatMapData(scene, footprints) {
  const buildings = scene.buildings.filter(b => b.isl).map(b => ({
    id: b.id, r: b.r, k: b.k, h: b.h, lv: b.lv, st: b.st,
    label: footprints[b.id]?.street || b.label, blk: b.blk, blkSrc: b.blkSrc, rental: !!footprints[b.id],
  }));
  const [w, s, e, n] = bounds(buildings.flatMap(b => b.r[0]));
  const coast = scene.land.find(land => {
    const [west, south, east, north] = bounds(land.r[0]);
    return west <= w && south <= s && east >= e && north >= n;
  });
  if (!coast) throw Error('The island coastline does not surround its buildings');
  const extent = bounds(coast.r[0]);
  function onMap(ring) {
    const [west, south, east, north] = bounds(ring);
    return east >= extent[0] && north >= extent[1] && west <= extent[2] && south <= extent[3];
  }
  const surfaces = ['park', 'lawn', 'forest', 'beach', 'pool', 'pitch'];
  return {
    meta: { osm_timestamp: scene.meta.osm_timestamp }, buildings, coast: coast.r, extent,
    areas: scene.areas.filter(a => surfaces.includes(a.k) && onMap(a.r[0])).map(a => [a.k, a.r]),
    roads: scene.roads.filter(r => onMap(r.p)).map(r => [r.w, r.p]),
  };
}
