// The visible island animates every display frame, including water, mist and foliage.
export function startVisibleAnimation(renderer, draw, page = document) {
  const sync = () => renderer.setAnimationLoop(page.hidden ? null : draw);
  page.addEventListener('visibilitychange', sync);
  sync();
  return () => {
    page.removeEventListener('visibilitychange', sync);
    renderer.setAnimationLoop(null);
  };
}
