import assert from 'node:assert/strict';
import test from 'node:test';
import { startVisibleAnimation } from '../src/map-performance.js';

test('the island animates continuously while visible and pauses in a hidden tab', () => {
  const page = new EventTarget();
  page.hidden = false;
  let frame, draws = 0;
  const renderer = { setAnimationLoop(callback) { frame = callback; } };
  const draw = () => { draws++; };
  const stop = startVisibleAnimation(renderer, draw, page);
  frame();
  frame();
  assert.equal(draws, 2);
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(frame, null);
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(frame, draw);
  stop();
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(frame, null);
});

test('a map opened in a hidden tab waits for visibility before starting', () => {
  const page = new EventTarget();
  page.hidden = true;
  let frame;
  const renderer = { setAnimationLoop(callback) { frame = callback; } };
  const draw = () => {};
  const stop = startVisibleAnimation(renderer, draw, page);
  assert.equal(frame, null);
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(frame, draw);
  stop();
});
