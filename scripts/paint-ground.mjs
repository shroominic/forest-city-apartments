// natural tropical palette (colours are the final look before lighting)
const AREA_COLORS = {
  lawn: '#5f9a3e', beach: '#ffe7b0', residential: '#a3ad84', commercial: '#c2bcac', industrial: '#aaa79f', school: '#b7b39b',
  construction: '#8f8458', farmland: '#7f9250', orchard: '#56763b', grass: '#6f9048', park: '#628a42',
  golf: '#6d9a47', scrub: '#6a7f47', forest: '#3f6233', wetland: '#4e6a4c', sand: '#d9bf86',
  green: '#6fa04a', parking: '#8d8e8c', pitch: '#5c8f48', marina: '#aebcc0', pier: '#9c8f7c',
  bridgearea: '#8f8f8d', pool: '#4fb7d6',
};
const ROAD_RANK = { motorway: 5, trunk: 5, primary: 4, secondary: 3, tertiary: 3, motorway_link: 4, trunk_link: 4, primary_link: 3 };


function ringPath(ctx, r, tx, ty) {
  ctx.moveTo(tx(r[0]), ty(r[1]));
  for (let i = 2; i < r.length; i += 2) ctx.lineTo(tx(r[i]), ty(r[i + 1]));
  ctx.closePath();
}
const inRect = (p, rc, m = 60) => p[0] > rc[0] - m && p[0] < rc[2] + m && p[1] > rc[1] - m && p[1] < rc[3] + m;

/** Painted map (north up) for the rect [x0,y0,x1,y1] in local metres. */
export function paintVector(data, rect, W) {
  const [x0, y0, x1, y1] = rect;
  const H = Math.round((W * (y1 - y0)) / (x1 - x0));
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const sx = W / (x1 - x0), sy = H / (y1 - y0);
  const tx = (x) => (x - x0) * sx, ty = (y) => (y1 - y) * sy;
  const r = mulberry(11);
  // blotches in metres, so both resolutions show the same pattern size
  const mottle = (count, rMin, rMax, colors) => {
    for (let i = 0; i < count; i++) {
      const e = x0 + r() * (x1 - x0), n = y0 + r() * (y1 - y0), rad = (rMin + r() * r() * (rMax - rMin)) * sx;
      const g = ctx.createRadialGradient(tx(e), ty(n), 0, tx(e), ty(n), rad);
      const c = colors[(r() * colors.length) | 0];
      g.addColorStop(0, c); g.addColorStop(1, c.replace(/[\d.]+\)$/, '0)'));
      ctx.fillStyle = g;
      ctx.fillRect(tx(e) - rad, ty(n) - rad, rad * 2, rad * 2);
    }
  };
  const area = (x1 - x0) * (y1 - y0);

  ctx.fillStyle = '#75924f';
  ctx.fillRect(0, 0, W, H);
  mottle(Math.min(5000, area / 2600), 12, 80, ['rgba(58,90,42,0.38)', 'rgba(138,152,82,0.34)', 'rgba(160,146,104,0.22)', 'rgba(82,118,58,0.34)']);

  const fillArea = (a) => {
    ctx.beginPath();
    for (const ring of a.r) ringPath(ctx, ring, tx, ty);
    ctx.fill('evenodd');
  };
  for (const a of data.areas) {
    if (a.k === 'wetland' || a.k === 'pier' || a.k === 'bridgearea' || a.k === 'beach') continue;
    ctx.fillStyle = AREA_COLORS[a.k] || '#a9a89c';
    // soft edge for natural covers, crisp edge for built things
    const soft = a.k === 'lawn' || a.k === 'grass' || a.k === 'scrub' || a.k === 'forest' || a.k === 'construction' || a.k === 'residential';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = soft ? 7 * sx : 0;
    fillArea(a);
    ctx.shadowBlur = 0;
    if (a.k === 'pitch') { ctx.strokeStyle = 'rgba(245,245,238,.75)'; ctx.lineWidth = Math.max(1, 0.35 * sx); ctx.stroke(); }
    if (a.k === 'pool') { ctx.strokeStyle = '#e8e2d2'; ctx.lineWidth = Math.max(1.5, 2.2 * sx); ctx.stroke(); }
    if (a.k === 'parking') { ctx.strokeStyle = '#c9c6bc'; ctx.lineWidth = Math.max(1, 1.2 * sx); ctx.stroke(); }
  }
  // ground texture on open land: shrubs, bare patches, grass clumps
  mottle(Math.min(26000, area / 260), 1.5, 7, ['rgba(45,78,34,0.30)', 'rgba(150,165,90,0.24)', 'rgba(190,170,126,0.16)']);

  // the beach goes on after the ground texture, so the sand stays clean; its inland edge fades into the green
  ctx.fillStyle = ctx.shadowColor = AREA_COLORS.beach;
  ctx.shadowBlur = 5 * sx;
  for (const a of data.areas) if (a.k === 'beach') fillArea(a);
  ctx.shadowBlur = 0;

  // plots around buildings: paved apron, garden ring and a soft contact shadow
  ctx.lineJoin = 'round';
  const near = data.buildings.filter((b) => inRect([b.r[0][0], b.r[0][1]], rect));
  const stroke = (b, width, color) => { ctx.beginPath(); ringPath(ctx, b.r[0], tx, ty); ctx.strokeStyle = color; ctx.lineWidth = width * sx; ctx.stroke(); ctx.fillStyle = color; ctx.fill(); };
  for (const b of near) if (b.st === 'villa') stroke(b, 9, 'rgba(110,146,72,0.9)');
  for (const b of near) if (b.h >= 40) stroke(b, 26, 'rgba(108,142,70,0.85)');
  for (const b of near) {
    if (b.h >= 40) stroke(b, 13, '#bdb6a4');
    else if (b.st === 'villa') stroke(b, 3.6, '#cdc4ae');
    else stroke(b, 7, '#bcb6a6');
  }
  for (const b of near) {
    const reach = Math.min(16, 3 + b.h * 0.12);
    ctx.shadowColor = 'rgba(12,20,14,0.62)'; ctx.shadowBlur = reach * sx;
    ctx.beginPath(); ringPath(ctx, b.r[0], tx, ty); ctx.fillStyle = '#6d6a60'; ctx.fill();
    ctx.shadowBlur = 0;
  }

  // roads: pavement, kerb, asphalt, markings
  ctx.lineCap = 'round';
  const isFoot = (k) => k === 'footway' || k === 'path' || k === 'steps' || k === 'cycleway';
  const line = (rd) => { ctx.beginPath(); ctx.moveTo(tx(rd.p[0]), ty(rd.p[1])); for (let i = 2; i < rd.p.length; i += 2) ctx.lineTo(tx(rd.p[i]), ty(rd.p[i + 1])); };
  for (let pass = 0; pass < 4; pass++) {
    for (const rd of data.roads) {
      if (rd.b || rd.t) continue;
      const foot = isFoot(rd.k), track = rd.k === 'track';
      line(rd);
      ctx.setLineDash([]);
      if (pass === 0) {
        if (foot || track) continue;
        ctx.strokeStyle = 'rgba(104,140,68,0.95)'; ctx.lineWidth = (rd.w + 7) * sx;   // verge
      } else if (pass === 1) {
        if (track) { ctx.strokeStyle = '#a99874'; ctx.lineWidth = rd.w * sx; }
        else if (foot) { ctx.strokeStyle = '#cbc3ae'; ctx.lineWidth = Math.max(rd.w * sx, 0.8); }
        else { ctx.strokeStyle = '#c6c1b2'; ctx.lineWidth = (rd.w + 3) * sx; }          // pavement
      } else if (pass === 2) {
        if (foot || track) continue;
        ctx.strokeStyle = (ROAD_RANK[rd.k] || 0) >= 3 ? '#45484c' : '#55575a'; ctx.lineWidth = rd.w * sx;
      } else {
        if (foot || track || rd.w < 6 || sx < 1) continue;
        ctx.strokeStyle = 'rgba(232,228,214,0.75)'; ctx.lineWidth = Math.max(0.6, 0.18 * sx); ctx.setLineDash([3 * sx, 5 * sx]);
      }
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);
  return cv;
}

function mulberry(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
