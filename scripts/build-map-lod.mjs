// Derive smaller terrain and tree buffers from the same source snapshot.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const input = name => readFileSync(new URL('../public/data/' + name, import.meta.url));
const output = new URL('../src/assets/', import.meta.url);
mkdirSync(output, { recursive: true });
const { meta } = JSON.parse(input('scene.json'));
const source = new Uint16Array(new Uint8Array(input('terrain.bin')).buffer);
const { w, h } = meta.terrain;
const width = Math.ceil(w / 3), height = Math.ceil(h / 3);
const terrain = new Uint16Array(width * height);
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    terrain[y * width + x] = source[Math.floor((y + .5) * h / height) * w + Math.floor((x + .5) * w / width)];
  }
}
writeFileSync(new URL('terrain-low.bin', output), new Uint8Array(terrain.buffer));
writeFileSync(new URL('terrain-low.json', output), JSON.stringify({ w: width, h: height }) + '\n');
const trees = new Float32Array(new Uint8Array(input('trees.bin')).buffer);
const kept = [];
let seed = 0x9e3779b9;
for (let i = 0; i < trees.length; i += 4) {
  const [east, north, scale, type] = trees.subarray(i, i + 4);
  const island = east >= -2150 && east <= 1150 && north >= -700 && north <= 1250;
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  if (seed / 0x100000000 < (island ? .64 : .12)) kept.push(east, north, scale, type);
}
writeFileSync(new URL('trees-low.bin', output), new Uint8Array(Float32Array.from(kept).buffer));
