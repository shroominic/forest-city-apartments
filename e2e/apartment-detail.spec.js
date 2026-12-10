import { expect, test } from '@playwright/test';

async function readPose(page) {
  return page.evaluate(async () => {
    // Read after a render so the assertion also covers OrbitControls.update().
    await new Promise(requestAnimationFrame);
    const { camera, controls } = window.fc;
    return { position: camera.position.toArray(), target: controls.target.toArray(), zoom: camera.zoom };
  });
}

function distanceBetween(a, b) {
  return Math.hypot(...a.map((value, axis) => value - b[axis]));
}

async function orbit(page, touch) {
  const bounds = await page.locator('#app canvas').boundingBox();
  const x = Math.round(bounds.x + bounds.width * 0.4);
  const y = Math.round(bounds.y + bounds.height * 0.32);
  if (touch) {
    // Playwright supports taps directly. Send a native drag through Chromium.
    const session = await page.context().newCDPSession(page);
    const send = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', [{ x, y }]);
    await send('touchMove', [{ x: x + 20, y: y + 8 }]);
    await send('touchMove', [{ x: x + 40, y: y + 16 }]);
    await send('touchEnd', []);
    await session.detach();
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 40, y + 16, { steps: 4 });
    await page.mouse.up();
  }
}

test('closing an inspected apartment restores the floor camera after orbit', async ({ page, hasTouch }) => {
  await page.goto('/');
  const search = page.getByRole('searchbox', { name: 'Find a building' });
  await expect(search).toBeEnabled({ timeout: 60_000 });
  await search.fill('Ataraxia Park 4');
  await page.getByRole('button', { name: /^Ataraxia Park 4 · A,/ }).click();
  await page.getByLabel('Floor view').selectOption({ index: 1 });

  // Move away from the default floor pose. Returning to the default would be a regression.
  const initialPose = await readPose(page);
  await orbit(page, hasTouch);
  const floorPose = await readPose(page);
  expect(distanceBetween(floorPose.position, initialPose.position)).toBeGreaterThan(1);
  const unitId = await page.locator('.slot').first().getAttribute('data-unit-id');
  const point = await page.evaluate(async id => {
    const { createInventory, unitsOnFloor } = await import('/src/apartments/inventory.js');
    const { GROUND_Y } = await import('/src/geo.js');
    const { camera, data, THREE } = window.fc;
    const building = createInventory(data).find(record => record.id === id.split('/')[0]);
    const level = Number(document.querySelector('#floor-select').value);
    const unit = unitsOnFloor(building, level).find(record => record.id === id);
    const roof = new THREE.Vector3(unit.center[0], GROUND_Y + unit.topM, -unit.center[1]).project(camera);
    const rect = document.querySelector('#app canvas').getBoundingClientRect();
    return { x: rect.left + (1 + roof.x) * rect.width / 2, y: rect.top + (1 - roof.y) * rect.height / 2 };
  }, unitId);
  if (hasTouch) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
  await expect(page.locator('.slot[aria-pressed="true"]')).toHaveAttribute('data-unit-id', unitId);

  await page.getByRole('button', { name: 'Inspect in 3D' }).click();
  await expect(page.locator('#view-label')).toHaveText('Apartment detail');
  const detailPose = await readPose(page);
  expect(distanceBetween(detailPose.position, floorPose.position)).toBeGreaterThan(1);
  await orbit(page, hasTouch);
  expect(distanceBetween((await readPose(page)).position, detailPose.position)).toBeGreaterThan(1);
  await page.getByRole('button', { name: 'Close detail and restore view' }).click();

  await expect(page.locator('#info-card')).toBeHidden();
  await expect(page.locator('#view-label')).toContainText('Level');
  const restored = await readPose(page);
  for (const axis of [0, 1, 2]) {
    expect(restored.position[axis]).toBeCloseTo(floorPose.position[axis], 7);
    expect(restored.target[axis]).toBeCloseTo(floorPose.target[axis], 7);
  }
  expect(restored.zoom).toBe(floorPose.zoom);
});
