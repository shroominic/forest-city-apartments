import assert from 'node:assert/strict';
import test from 'node:test';
import { createFrameLoop, mapQuality, renderRatio } from '../src/map-performance.js';

const desktop = mapQuality({ deviceMemory: 8, hardwareConcurrency: 8 }, false);
const mobile = mapQuality({}, true);

function browserClock(t) {
  const doc = new EventTarget();
  doc.hidden = false;
  const frames = new Map();
  let next = 0;
  const browser = {
    document: doc,
    requestAnimationFrame(callback) {
      const id = next++;
      frames.set(id, callback);
      return id;
    },
    cancelAnimationFrame(id) { frames.delete(id); },
  };
  for (const [key, value] of Object.entries(browser)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else delete globalThis[key];
    });
  }
  return {
    get pending() { return frames.size; },
    tick(now) {
      const callbacks = [...frames.values()];
      frames.clear();
      for (const callback of callbacks) callback(now);
    },
    hide(hidden) {
      doc.hidden = hidden;
      doc.dispatchEvent(new Event('visibilitychange'));
    },
  };
}

test('hardware hints, a coarse pointer and data saver select the low pixel and frame budgets', () => {
  assert.deepEqual(mapQuality({}, false), desktop);
  assert.deepEqual(desktop, { low: false, maxRatio: 1.5, pixels: 1_700_000, fps: 60 });
  assert.deepEqual(mobile, { low: true, maxRatio: 1, pixels: 700_000, fps: 30 });
  for (const hints of [{ deviceMemory: 4 }, { hardwareConcurrency: 4 }, { connection: { saveData: true } }]) {
    assert.deepEqual(mapQuality(hints, false), mobile);
  }
});

test('the backing store respects device density, the profile cap, the pixel budget and adaptive scale', () => {
  assert.equal(renderRatio(desktop, 400, 300, 1.25), 1.25);
  assert.equal(renderRatio(desktop, 400, 300, 3), 1.5);
  assert.equal(renderRatio(mobile, 390, 844, 3), 1);
  assert.equal(renderRatio(desktop, 400, 300, undefined), 1);
  for (const quality of [desktop, mobile]) {
    const width = 3840, height = 2160;
    const ratio = renderRatio(quality, width, height, 2);
    assert.equal(ratio, Math.sqrt(quality.pixels / (width * height)));
    assert.ok(Math.floor(width * ratio) * Math.floor(height * ratio) <= quality.pixels);
    assert.equal(renderRatio(quality, width, height, 2, .65), ratio * .65);
  }
});

test('invalidations coalesce, respect the frame-rate cap and stop when the map rests', t => {
  const clock = browserClock(t);
  const deltas = [];
  const loop = createFrameLoop(dt => {
    deltas.push(dt);
    if (deltas.length === 1) {
      loop.invalidate(); // controls may request a frame while drawing
      return true;       // the camera flight also requests it
    }
  }, mobile, () => assert.fail('Unexpected resize'));
  loop.invalidate();
  loop.invalidate();
  assert.equal(clock.pending, 1);
  clock.tick(0);
  assert.deepEqual(deltas, [0]);
  assert.equal(clock.pending, 1);
  clock.tick(16);
  assert.deepEqual(deltas, [0]);
  assert.equal(clock.pending, 1);
  clock.tick(34);
  assert.deepEqual(deltas, [0, .034]);
  assert.equal(clock.pending, 0);
});

test('independent clicks and background updates do not count as slow animation frames', t => {
  const clock = browserClock(t);
  let draws = 0;
  const loop = createFrameLoop(() => { draws++; }, mobile, () => assert.fail('Idle intervals reduced the pixel budget'));
  for (let i = 0; i < 24; i++) {
    loop.invalidate();
    clock.tick(i * 90);
    assert.equal(clock.pending, 0);
  }
  assert.equal(draws, 24);
});

test('a persistently slow animation lowers resolution in steps and keeps a minimum scale', t => {
  const clock = browserClock(t);
  const scales = [];
  const deltas = [];
  const loop = createFrameLoop(dt => { deltas.push(dt); return true; }, mobile, scale => scales.push(scale));
  loop.invalidate();
  for (let i = 0; i < 8; i++) clock.tick(i * 170);
  assert.deepEqual(scales, []);
  clock.tick(8 * 170);
  assert.deepEqual(scales, [.85]);
  for (let i = 9; i <= 42; i++) clock.tick(i * 170);
  assert.deepEqual(scales, [.85, .7, .65]);
  assert.ok(deltas.every(dt => dt <= .1));
});

test('hiding the tab cancels pending work and clears past timing samples before resuming', t => {
  const clock = browserClock(t);
  const scales = [], deltas = [];
  const loop = createFrameLoop(dt => { deltas.push(dt); return true; }, mobile, scale => scales.push(scale));
  loop.invalidate();
  for (let i = 0; i < 8; i++) clock.tick(i * 90);
  assert.deepEqual(scales, []);
  clock.hide(true);
  loop.invalidate();
  assert.equal(clock.pending, 0);
  clock.tick(10_000);
  assert.equal(deltas.length, 8);
  clock.hide(false);
  loop.invalidate();
  assert.equal(clock.pending, 1);
  clock.tick(15_000);
  assert.equal(deltas.at(-1), 0);
  clock.tick(15_090);
  clock.tick(15_180);
  clock.tick(15_270);
  assert.deepEqual(scales, []);
});
