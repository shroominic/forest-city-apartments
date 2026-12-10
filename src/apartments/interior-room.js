// Resolve a label only inside the plan and on the same side of the traced walls.
export function roomNameAt(plan, x, y) {
  const outline = plan.outline;
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, ay] = outline[i], [bx, by] = outline[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  if (!inside) return null;

  let closest = 4.5, label = null;
  for (const room of plan.rooms) {
    const [rx, ry] = room.at;
    const dx = rx - x, dy = ry - y;
    const distance = Math.hypot(dx * plan.size[0], dy * plan.size[1]);
    if (distance >= closest) continue;
    const blocked = plan.walls.some(([ax, ay, bx, by]) => {
      const wx = bx - ax, wy = by - ay, det = dx * wy - dy * wx;
      if (Math.abs(det) < 1e-10) return false;
      const t = ((ax - x) * wy - (ay - y) * wx) / det;
      const u = ((ax - x) * dy - (ay - y) * dx) / det;
      return t > 0 && t < 1 && u >= 0 && u <= 1;
    });
    if (!blocked) {
      closest = distance;
      label = room.name;
    }
  }
  return label;
}
