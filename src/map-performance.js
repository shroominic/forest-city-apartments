// Start conservatively on mobile or limited hardware. Limit the backing store
// separately so a large/high-DPI screen cannot overwhelm the GPU.
export function mapQuality(nav, coarse) {
  const low = coarse || !!nav.connection?.saveData || nav.deviceMemory <= 4 || nav.hardwareConcurrency <= 4;
  return { low, maxRatio: low ? 1 : 1.5, pixels: low ? 700_000 : 1_700_000, fps: low ? 30 : 60 };
}

export function renderRatio(quality, width, height, deviceRatio, scale = 1) {
  return Math.min(deviceRatio || 1, quality.maxRatio, Math.sqrt(quality.pixels / Math.max(1, width * height))) * scale;
}

// All callers share a single frame request. A stationary map has no timer.
export function createFrameLoop(draw, quality, resize) {
  let request = null, last = null, continuing = false, slowFrames = 0, scale = 1;
  const interval = 1000 / quality.fps;
  function invalidate() {
    if (!document.hidden && request === null) request = requestAnimationFrame(frame);
  }
  function frame(now) {
    request = null;
    if (document.hidden) return;
    const elapsed = last === null ? 0 : now - last;
    if (last !== null && elapsed < interval - 1) {
      invalidate();
      return;
    }
    // Sample only frames requested by the preceding draw. The interval between
    // independent clicks or data loads says nothing about GPU performance.
    if (!continuing) slowFrames = 0;
    else if (elapsed > interval * 1.55) slowFrames++;
    else slowFrames = Math.max(0, slowFrames - 2);
    if (slowFrames >= 8 && scale > .65) {
      scale = Math.max(.65, scale - .15);
      resize(scale);
      slowFrames = 0;
    }
    last = now;
    if (draw(Math.min(elapsed / 1000, .1))) invalidate();
    continuing = request !== null;
  }
  document.addEventListener('visibilitychange', () => {
    if (request !== null) cancelAnimationFrame(request);
    request = null;
    last = null;
    slowFrames = 0;
    continuing = false;
    if (!document.hidden) invalidate();
  });
  return { invalidate };
}
