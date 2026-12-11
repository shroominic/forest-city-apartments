import { context } from './map-context.js';

async function startMap() {
  if (context) {
    try {
      const { startIsland } = await import('./main.js');
      await startIsland();
      return;
    } catch (error) {
      console.warn('Opening the 2D island map.', error);
      context.getExtension('WEBGL_lose_context')?.loseContext();
    }
  }
  const { startFlatMap } = await import('./apartments/map-2d.js');
  await startFlatMap();
}

startMap().catch(error => {
  console.error(error);
  document.getElementById('loadingText').textContent = 'The map could not load. Reload the page to try again.';
  document.querySelector('#loading .bar').hidden = true;
});
