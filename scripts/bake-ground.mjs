// Bake the procedural land cover offline so each visitor only decodes an image.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const scene = JSON.parse(await readFile(new URL('../public/data/scene.json', import.meta.url)));
const painter = await readFile(new URL('./paint-ground.mjs', import.meta.url), 'utf8');
const directory = new URL('../src/assets/', import.meta.url);
await mkdir(directory, { recursive: true });
const browser = await chromium.launch({channel: 'chromium'});
try {
  const page = await browser.newPage();
  const island = [-2150, -700, 1150, 1250];
  for (const [name, rect, width] of [
    ['wide', scene.meta.wide.rect, 1024], ['island', island, 1536], ['detail', island, 4096],
  ]) {
    const encoded = await page.evaluate(async ({ painter, scene, rect, width }) => {
      const module = await import(URL.createObjectURL(new Blob([painter], { type: 'text/javascript' })));
      return module.paintVector(scene, rect, width).toDataURL('image/webp', .90).split(',')[1];
    }, { painter, scene, rect, width });
    await writeFile(new URL('ground-' + name + '.webp', directory), Buffer.from(encoded, 'base64'));
  }
} finally {
  await browser.close();
}
