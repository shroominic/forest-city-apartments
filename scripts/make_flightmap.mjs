// Draws public/media/flights.svg: selected nonstop destinations from Singapore Changi.
// Land shapes: Natural Earth (public domain) via the world-atlas package. Run: node scripts/make_flightmap.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { feature } from 'topojson-client';
const require = createRequire(import.meta.url);
const land = feature(require('world-atlas/land-110m.json'), require('world-atlas/land-110m.json').objects.land);

const W = 1200, LON0 = -65, LAT_TOP = 72, LAT_BOT = -50;
const K = W / 360, H = Math.round((LAT_TOP - LAT_BOT) * K);
const wrap = (lon) => ((lon - LON0 + 360) % 360);
const xy = (lon, lat) => [wrap(lon) * K, (LAT_TOP - lat) * K];
const SIN = [103.99, 1.36];
// [name, lon, lat, label position] — a label only where there is room
const DEST = [
  ['London', -0.45, 51.47, 'l'], ['Paris', 2.55, 49.0], ['Amsterdam', 4.76, 52.31], ['Frankfurt', 8.57, 50.03], ['Zurich', 8.55, 47.46],
  ['Munich', 11.79, 48.35], ['Copenhagen', 12.65, 55.62], ['Milan', 8.72, 45.63], ['Rome', 12.25, 41.8], ['Barcelona', 2.08, 41.3, 'l'],
  ['Istanbul', 28.75, 41.26], ['Dubai', 55.36, 25.25, 'l'], ['Doha', 51.61, 25.27], ['Addis Ababa', 38.8, 8.98, 'l'], ['Johannesburg', 28.24, -26.13, 'l'],
  ['Delhi', 77.1, 28.57, 't'], ['Mumbai', 72.87, 19.09], ['Bengaluru', 77.71, 13.2], ['Chennai', 80.17, 12.99], ['Colombo', 79.88, 7.18], ['Male', 73.53, 4.19],
  ['Kathmandu', 85.36, 27.7], ['Bangkok', 100.75, 13.69], ['Phuket', 98.31, 8.11], ['Ho Chi Minh City', 106.65, 10.82], ['Hanoi', 105.81, 21.22],
  ['Phnom Penh', 104.84, 11.55], ['Yangon', 96.13, 16.91], ['Kuala Lumpur', 101.71, 2.74], ['Jakarta', 106.66, -6.13], ['Bali', 115.17, -8.75, 'b'],
  ['Manila', 121.02, 14.51], ['Hong Kong', 113.91, 22.31, 'r'], ['Taipei', 121.23, 25.08], ['Shanghai', 121.81, 31.14], ['Beijing', 116.58, 40.08, 't'],
  ['Chengdu', 103.95, 30.58], ['Seoul', 126.45, 37.46], ['Tokyo', 140.39, 35.77, 'r'], ['Osaka', 135.24, 34.43],
  ['Perth', 115.97, -31.94], ['Melbourne', 144.84, -37.67], ['Sydney', 151.18, -33.94, 'r'], ['Brisbane', 153.12, -27.38], ['Auckland', 174.79, -37.01, 'r'],
  ['San Francisco', -122.38, 37.62, 'r'], ['Los Angeles', -118.41, 33.94], ['Seattle', -122.31, 47.45], ['New York', -73.78, 40.64, 'b'],
];

// keep each outline continuous across the map seam, then draw copies one map-width left and right
const ring = (r) => {
  const pts = [];
  let prev = null;
  for (const [lon, lat] of r) {
    let [x, y] = xy(lon, lat);
    if (prev !== null) { while (x - prev > W / 2) x -= W; while (prev - x > W / 2) x += W; }
    prev = x;
    pts.push([x, y]);
  }
  const xs = pts.map((p) => p[0]);
  return [-W, 0, W]
    .filter((o) => Math.max(...xs) + o > 0 && Math.min(...xs) + o < W)
    .map((o) => 'M' + pts.map(([x, y]) => (x + o).toFixed(1) + ' ' + y.toFixed(1)).join('L') + 'Z')
    .join('');
};
const polys = land.features.flatMap((f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates));
const landPath = polys.map((p) => p.map(ring).join('')).join('');
const ZH = { hub: '新加坡樟宜机场', London: '伦敦', Barcelona: '巴塞罗那', Dubai: '迪拜', 'Addis Ababa': '亚的斯亚贝巴', Johannesburg: '约翰内斯堡',
  Delhi: '德里', Bali: '巴厘岛', 'Hong Kong': '香港', Beijing: '北京', Tokyo: '东京', Sydney: '悉尼', Auckland: '奥克兰', 'San Francisco': '旧金山', 'New York': '纽约' };
function draw(names, file) {
const [sx, sy] = xy(...SIN);
let arcs = '', dots = '', labels = '';
for (const [name, lon, lat, at] of DEST) {
  const [x, y] = xy(lon, lat);
  const dist = Math.hypot(x - sx, y - sy);
  const cx = (x + sx) / 2, cy = (y + sy) / 2 - Math.min(150, dist * 0.28);
  arcs += `<path d="M${sx.toFixed(1)} ${sy.toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}"/>`;
  dots += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2"/>`;
  if (at) {
    const pos = { l: [x - 7, y + 4, 'end'], r: [x + 7, y + 4, 'start'], t: [x, y - 8, 'middle'], b: [x, y + 16, 'middle'] }[at];
    labels += `<text x="${pos[0].toFixed(1)}" y="${pos[1].toFixed(1)}" text-anchor="${pos[2]}">${names[name] || name}</text>`;
  }
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="Avenir Next, Segoe UI, system-ui, PingFang SC, Microsoft YaHei, sans-serif">
<rect width="${W}" height="${H}" fill="#eaf3f6"/>
<path d="${landPath}" fill="#cbdcd9"/>
<g fill="none" stroke="#c0700f" stroke-width="1" opacity="0.55">${arcs}</g>
<g fill="#a8620b">${dots}</g>
<g fill="#23424a" font-size="13">${labels}</g>
<circle cx="${sx}" cy="${sy}" r="13" fill="#0c8f77" opacity="0.22"/><circle cx="${sx}" cy="${sy}" r="5.5" fill="#0c8f77" stroke="#fff" stroke-width="1.5"/>
<text x="${sx - 12}" y="${sy + 34}" text-anchor="end" fill="#0f2429" font-size="18" font-weight="700">${names.hub || 'Singapore Changi'}</text>
</svg>`;
fs.writeFileSync(new URL('../public/media/' + file, import.meta.url), svg);
console.log(file, W, H, Math.round(svg.length / 1024), 'KB,', DEST.length, 'destinations');
}
draw({}, 'flights.svg');
draw(ZH, 'flights-zh.svg');
