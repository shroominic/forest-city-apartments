import { expect, test } from '@playwright/test';

async function readPose(page) {
  return page.evaluate(async () => {
    const { camera, controls } = window.fc;
    let stableFrames = 0;
    let previous;
    while (stableFrames < 3) {
      await new Promise(requestAnimationFrame);
      const current = [...camera.position.toArray(), ...controls.target.toArray(), camera.zoom];
      const stable = previous && current.every((value, i) => Math.abs(value - previous[i]) < 1e-7);
      stableFrames = stable ? stableFrames + 1 : 0;
      previous = current;
    }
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

async function choosePoint(page, hasTouch, { x, y }) {
  if (hasTouch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

function expectSamePose(actual, expected) {
  for (const axis of [0, 1, 2]) {
    expect(actual.position[axis]).toBeCloseTo(expected.position[axis], 7);
    expect(actual.target[axis]).toBeCloseTo(expected.target[axis], 7);
  }
  expect(actual.zoom).toBe(expected.zoom);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('searchbox', { name: 'Find a building' })).toBeEnabled({ timeout: 60_000 });
});

test.afterEach(async ({ page }) => {
  const shaderErrors = (await page.consoleMessages())
    .filter(message => message.type() === 'error' && message.text().includes('THREE.WebGLProgram'))
    .map(message => message.text());
  expect(shaderErrors, 'The exterior highlight shader must compile').toEqual([]);
});

test('closing an inspected apartment restores the floor camera after orbit', async ({ page, hasTouch }) => {
  const search = page.getByRole('searchbox', { name: 'Find a building' });
  await search.fill('Ataraxia Park 4');
  await page.getByRole('button', { name: /^Ataraxia Park 4 · A,/ }).click();
  await readPose(page);
  await page.locator('#floor-select').selectOption({ index: 1 });

  // Move away from the default floor pose. Returning to the default would be a regression.
  const initialPose = await readPose(page);
  await orbit(page, hasTouch);
  const floorPose = await readPose(page);
  expect(distanceBetween(floorPose.position, initialPose.position)).toBeGreaterThan(1);
  const unitId = await page.locator('.slot').first().getAttribute('data-unit-id');
  const point = await page.evaluate(async id => {
    const { createInventory, unitsOnFloor } = await import('/src/apartments/inventory.js');
    const { GROUND_Y } = await import('/src/geo.js');
    const { hAt } = await import('/src/terrain.js');
    const { camera, data, THREE } = window.fc;
    const building = createInventory(data).find(record => record.id === id.split('/')[0]);
    const level = Number(document.querySelector('#floor-select').value);
    const unit = unitsOnFloor(building, level).find(record => record.id === id);
    const ground = GROUND_Y + hAt(building.rings[0][0], building.rings[0][1]);
    const roof = new THREE.Vector3(unit.center[0], ground + unit.topM, -unit.center[1]).project(camera);
    const rect = document.querySelector('#app canvas').getBoundingClientRect();
    return { x: rect.left + (1 + roof.x) * rect.width / 2, y: rect.top + (1 - roof.y) * rect.height / 2 };
  }, unitId);
  await choosePoint(page, hasTouch, point);
  await expect(page.locator('.slot[aria-pressed="true"]')).toHaveAttribute('data-unit-id', unitId);

  await page.getByRole('button', { name: 'View closer' }).click();
  await expect(page.getByRole('button', { name: 'Close detail and restore view' })).toBeVisible();
  const detailPose = await readPose(page);
  expect(distanceBetween(detailPose.position, floorPose.position)).toBeGreaterThan(1);
  await orbit(page, hasTouch);
  expect(distanceBetween((await readPose(page)).position, detailPose.position)).toBeGreaterThan(1);
  await page.getByRole('button', { name: 'Close detail and restore view' }).click();

  await expect(page.locator('#info-card')).toBeHidden();
  await expect(page.locator('#view-label')).toContainText('Level');
  expectSamePose(await readPose(page), floorPose);
});

// Project island towers, then check that the original renderer sees that block
// at the candidate pixel. A pin, an occluding tower or a sidebar is not a map click.
async function visibleTower(page) {
  return page.evaluate(async () => {
    const { createInventory } = await import('/src/apartments/inventory.js');
    const { camera, data, buildings, THREE } = window.fc;
    const canvas = document.querySelector('#app canvas');
    const rect = canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    for (const tower of createInventory(data).filter(record => record.kind === 'tower')) {
      for (const height of [.75, .55, .35]) {
        const p = new THREE.Vector3(tower.center[0], tower.heightM * height, -tower.center[1]).project(camera);
        const x = Math.round(rect.left + (1 + p.x) * rect.width / 2);
        const y = Math.round(rect.top + (1 - p.y) * rect.height / 2);
        if (document.elementFromPoint(x, y) !== canvas) continue;
        ray.setFromCamera(new THREE.Vector2((x - rect.left) * 2 / rect.width - 1, 1 - (y - rect.top) * 2 / rect.height), camera);
        if (buildings.pick(ray.ray)?.part.id === tower.id) return { x, y, name: tower.name, id: tower.id };
      }
    }
    throw Error('No visible tower on the island');
  });
}

// Find two stacks on one floor and a third apartment on a different floor.
// Each ray must hit the original building and a wall of the same facade mesh.
async function visibleWindows(page, buildingId) {
  return page.evaluate(id => {
    const { camera, scene, buildings, THREE } = window.fc;
    const facade = scene.getObjectByName('Selectable apartment facade');
    const { extent, levels, plan } = facade.material.uniforms;
    const canvas = document.querySelector('#app canvas');
    const rect = canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    const cells = new Map();
    const bitmap = plan.value.image;
    for (let row = 6; row <= 23; row++) {
      for (let col = 6; col <= 34; col++) {
        const x = Math.round(rect.left + rect.width * col / 40);
        const y = Math.round(rect.top + rect.height * row / 40);
        if (document.elementFromPoint(x, y) !== canvas) continue;
        ray.setFromCamera(new THREE.Vector2((x - rect.left) * 2 / rect.width - 1, 1 - (y - rect.top) * 2 / rect.height), camera);
        const original = buildings.pick(ray.ray);
        if (original?.part.id !== id) continue;
        const hit = ray.intersectObject(facade, false)[0];
        if (!hit || Math.abs(hit.face.normal.y) > .4 || Math.abs(hit.distance - original.distance) > .05) continue;
        const p = original.point;
        const floor = Math.floor((p.y - levels.value.x) / levels.value.y) + 1;
        if (floor < levels.value.z || floor > levels.value.w) continue;
        const tx = Math.floor((p.x - extent.value.x) / extent.value.z * bitmap.width);
        const ty = Math.floor((-p.z - extent.value.y) / extent.value.w * bitmap.height);
        const stack = bitmap.data[ty * bitmap.width + tx];
        if (!stack) continue;
        cells.set(floor + '/' + stack, { x, y, floor, stack });
      }
      for (const first of cells.values()) {
        const available = [...cells.values()];
        const beside = available.find(cell => cell.floor === first.floor && cell.stack !== first.stack);
        const aboveOrBelow = available.find(cell => cell.floor !== first.floor);
        if (beside && aboveOrBelow) return [first, beside, aboveOrBelow];
      }
    }
    throw Error('Visible walls did not expose two adjacent stacks and two residential floors');
  }, buildingId);
}

function visibleIslandMeshes(page) {
  return page.evaluate(() => {
    const { scene } = window.fc;
    return ['land', 'water', 'roads', 'buildings'].map(name => {
      const object = scene.getObjectByName(name);
      for (let ancestor = object; ancestor; ancestor = ancestor.parent) if (!ancestor.visible) return null;
      return object?.uuid;
    });
  });
}

test('select apartments through original windows while the tower stays on the island', async ({ page, hasTouch }) => {
  const island = await readPose(page);
  const environment = await visibleIslandMeshes(page);
  expect(environment.every(Boolean)).toBe(true);
  const tower = await visibleTower(page);
  const flight = await page.evaluateHandle(() => {
    const frames = [];
    window.addEventListener('pointerup', () => {
      const end = performance.now() + 1200;
      function sample(time) {
        frames.push(window.fc.camera.position.toArray());
        if (time < end) requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    }, { once: true, capture: true });
    return frames;
  });
  await choosePoint(page, hasTouch, tower);
  await expect(page.locator('#building-panel h2')).toHaveText(tower.name);
  const exterior = await readPose(page);
  const frames = await flight.jsonValue();
  await flight.dispose();
  expect(frames.some(p => distanceBetween(p, island.position) > 1 && distanceBetween(p, exterior.position) > 1),
    'The camera renders an intermediate position during the zoom').toBe(true);
  expect(distanceBetween(exterior.position, exterior.target)).toBeLessThan(distanceBetween(island.position, island.target));
  await expect(page.locator('#floor-select')).toHaveValue('all');

  const windows = await visibleWindows(page, tower.id);
  for (const window of windows) {
    await choosePoint(page, hasTouch, window);
    await expect(page.locator('#info-card h3')).toContainText('Level ' + window.floor + ' ·');
    await expect(page.locator('#info-card h3')).toContainText(String(window.stack).padStart(2, '0'));
    const state = await page.evaluate(() => {
      const { scene, buildings } = globalThis.fc;
      const facade = scene.getObjectByName('Selectable apartment facade');
      return {
        highlighted: facade.material.uniforms.selected.value.toArray(),
        facadeVisible: facade.visible,
        originalVertices: facade.geometry.getAttribute('position') === buildings.mesh.geometry.getAttribute('position'),
        cutaway: scene.getObjectByName('Apartment cutaway').visible,
      };
    });
    expect(state).toEqual({ highlighted: [window.floor, window.stack], facadeVisible: true, originalVertices: true, cutaway: false });
    expect(await visibleIslandMeshes(page)).toEqual(environment);
  }

  await page.getByRole('button', { name: 'View closer' }).click();
  const detail = await readPose(page);
  expect(distanceBetween(detail.position, exterior.position)).toBeGreaterThan(1);
  expect(await visibleIslandMeshes(page)).toEqual(environment);
  await page.getByRole('button', { name: 'Close detail and restore view' }).click();
  await expect(page.locator('#info-card')).toBeHidden();
  expectSamePose(await readPose(page), exterior);
});
