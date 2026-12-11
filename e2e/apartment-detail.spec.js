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

async function openMap(page, path = '/') {
  await page.goto(path);
  await page.waitForFunction(() => Boolean(window.fc?.scene), null, { timeout: 60_000 });
  await expect(page.locator('#sidebar, #directory, #floor-select')).toHaveCount(0);
}

test.afterEach(async ({ page }) => {
  const shaderErrors = (await page.consoleMessages())
    .filter(message => message.type() === 'error' && message.text().includes('THREE.WebGLProgram'))
    .map(message => message.text());
  expect(shaderErrors, 'The exterior highlight shader must compile').toEqual([]);
  expect(await page.pageErrors()).toEqual([]);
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

async function openTower(page, hasTouch) {
  const tower = await visibleTower(page);
  await choosePoint(page, hasTouch, tower);
  await page.waitForFunction(() => window.fc.scene.getObjectByName('Selectable apartment facade')?.visible);
  await readPose(page);
  return tower;
}

function facadeSelection(page) {
  return page.evaluate(() => {
    const { scene, buildings } = window.fc;
    const facade = scene.getObjectByName('Selectable apartment facade');
    return {
      highlighted: facade.material.uniforms.selected.value.toArray(),
      visible: facade.visible,
      originalVertices: facade.geometry.getAttribute('position') === buildings.mesh.geometry.getAttribute('position'),
    };
  });
}

async function openWaitlist(page) {
  await page.getByRole('button', { name: 'Join rental waitlist' }).click();
  const dialog = page.locator('#waitlist-dialog');
  await expect(page.getByRole('dialog', { name: 'Join rental waitlist' })).toBeVisible();
  expect(await dialog.evaluate(node => node instanceof HTMLDialogElement && node.matches(':modal'))).toBe(true);
  return dialog;
}

const waitlistEndpoint = '**/api/rental-waitlist';
const unitId = (tower, apartment) => tower.id + '/L' + apartment.floor + '/U' + apartment.stack;

test('select real windows on the map and join the waitlist for the selected apartment', async ({ page, hasTouch }) => {
  const received = [];
  await page.route(waitlistEndpoint, async route => {
    received.push({ method: route.request().method(), body: route.request().postDataJSON() });
    await route.fulfill({ json: { ok: true } });
  });

  await openMap(page);
  const island = await readPose(page);
  const environment = await visibleIslandMeshes(page);
  expect(environment.every(Boolean)).toBe(true);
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
  const tower = await openTower(page, hasTouch);
  const exterior = await readPose(page);
  const frames = await flight.jsonValue();
  await flight.dispose();
  expect(frames.some(p => distanceBetween(p, island.position) > 1 && distanceBetween(p, exterior.position) > 1),
    'The camera renders an intermediate position during the zoom').toBe(true);
  expect(distanceBetween(exterior.position, exterior.target)).toBeLessThan(distanceBetween(island.position, island.target));

  const windows = await visibleWindows(page, tower.id);
  for (const apartment of windows) {
    await choosePoint(page, hasTouch, apartment);
    const card = page.locator('#info-card');
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute('data-unit-id', unitId(tower, apartment));
    await expect(card).toContainText('Level ' + apartment.floor);
    expect(await facadeSelection(page)).toEqual({
      highlighted: [apartment.floor, apartment.stack], visible: true, originalVertices: true,
    });
    expect(await visibleIslandMeshes(page)).toEqual(environment);
  }
  const selected = windows.at(-1);
  const expected = { unitId: unitId(tower, selected), email: 'renter@example.com' };
  const beforeDialog = await readPose(page);
  const dialog = await openWaitlist(page);

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Join rental waitlist' })).toBeVisible();
  expect((await facadeSelection(page)).highlighted).toEqual([selected.floor, selected.stack]);
  expectSamePose(await readPose(page), beforeDialog);
  expect(received).toHaveLength(0);

  await openWaitlist(page);
  await dialog.getByLabel('Email address').fill(expected.email);
  await dialog.getByRole('button', { name: 'Join waitlist', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'You’re on the list' })).toBeVisible();
  expect(received).toEqual([{ method: 'POST', body: expected }]);

  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#info-card')).toHaveAttribute('data-unit-id', expected.unitId);
  expect((await facadeSelection(page)).highlighted).toEqual([selected.floor, selected.stack]);
  await page.getByRole('button', { name: 'Close rental card' }).click();
  await expect(page.locator('#info-card')).toBeHidden();
  expectSamePose(await readPose(page), beforeDialog);
});

test('a pending signup prevents duplicate posts and a failed signup can be retried', async ({ page, hasTouch }) => {
  const received = [];
  let releaseResponse;
  const pending = new Promise(resolve => { releaseResponse = resolve; });
  await page.route(waitlistEndpoint, async route => {
    received.push(route.request().postDataJSON());
    if (received.length === 1) {
      await pending;
      await route.fulfill({ status: 503, json: { ok: false } });
    } else {
      await route.fulfill({ json: { ok: true } });
    }
  });

  await openMap(page);
  const tower = await openTower(page, hasTouch);
  const [apartment] = await visibleWindows(page, tower.id);
  await choosePoint(page, hasTouch, apartment);
  const dialog = await openWaitlist(page);
  const email = dialog.getByLabel('Email address');
  const submit = dialog.locator('button[type="submit"]');
  const expected = { unitId: unitId(tower, apartment), email: 'retry@example.com' };
  await email.fill(expected.email);
  await submit.click();
  try {
    await expect.poll(() => received.length).toBe(1);
    await expect(submit).toBeDisabled();
    await email.press('Enter');
    expect(received).toEqual([expected]);
  } finally {
    releaseResponse();
  }
  await expect(dialog.getByRole('alert')).toContainText(/try again/i);
  await expect(submit).toBeEnabled();
  await expect(email).toHaveValue(expected.email);
  await expect(dialog).toBeVisible();
  await submit.click();
  await expect(dialog.getByRole('heading', { name: 'You’re on the list' })).toBeVisible();
  expect(received).toEqual([expected, expected]);
});

test('apartment 902 opens from its rental link and sends its verified unit ID', async ({ page }) => {
  const bodies = [];
  await page.route(waitlistEndpoint, async route => {
    bodies.push(route.request().postDataJSON());
    await route.fulfill({ json: { ok: true } });
  });
  await openMap(page, '/?home=regalia-park-f-902');
  const card = page.locator('#info-card');
  const expectedId = 'osm:w1218029941/L9/U4';
  await expect(card).toHaveAttribute('data-unit-id', expectedId);
  await expect(card).toContainText('Regalia Park');
  await expect(card).toContainText('Block F');
  await expect(card).toContainText('Apartment 902');
  expect((await facadeSelection(page)).highlighted).toEqual([9, 4]);

  const dialog = await openWaitlist(page);
  await expect(dialog).toHaveAccessibleDescription(/Regalia Park.*Block F.*902/);
  await dialog.getByLabel('Email address').fill('apartment902@example.com');
  await dialog.getByRole('button', { name: 'Join waitlist', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'You’re on the list' })).toBeVisible();
  expect(bodies).toEqual([{ email: 'apartment902@example.com', unitId: expectedId }]);
});

test('view inside 902 on the island and return to the same exterior camera', async ({ page, hasTouch }) => {
  await openMap(page, '/?home=regalia-park-f-902');
  const card = page.locator('#info-card');
  await expect(card).toHaveAttribute('data-unit-id', 'osm:w1218029941/L9/U4');
  const outside = await readPose(page);
  const island = await visibleIslandMeshes(page);
  await card.getByRole('button', { name: 'View inside' }).click();
  const close = card.getByRole('button', { name: 'Close interior' });
  await expect(close).toBeVisible();
  await expect(card.getByRole('link', { name: /Y223 floor plan/ })).toHaveAttribute('href', /#page=/);
  await expect(card).toHaveAttribute('data-unit-id', 'osm:w1218029941/L9/U4');
  expect(await visibleIslandMeshes(page)).toEqual(island);
  const inside = await readPose(page);
  expect(distanceBetween(inside.position, inside.target)).toBeLessThan(distanceBetween(outside.position, outside.target));
  expect(await page.evaluate(() => {
    const { scene } = window.fc;
    const cut = scene.getObjectByName('Apartment interior');
    return !!cut?.visible && !!cut.getObjectByName('Cutaway facade') && !!cut.getObjectByName('Interior walls');
  })).toBe(true);
  const bedroom = await page.evaluate(async () => {
    const { Y223: plan } = (await import('/src/apartments/interior-plans.json')).default;
    const { scene, camera, THREE } = window.fc;
    const room = plan.rooms.find(room => room.name === 'Primary bedroom');
    const at = new THREE.Vector3((room.at[0] - .5) * plan.size[0], 0, (room.at[1] - .5) * plan.size[1]);
    scene.getObjectByName('Published apartment plan').localToWorld(at).project(camera);
    const rect = document.querySelector('#app canvas').getBoundingClientRect();
    return { x: rect.left + (1 + at.x) * rect.width / 2, y: rect.top + (1 - at.y) * rect.height / 2 };
  });
  await choosePoint(page, hasTouch, bedroom);
  await expect(page.locator('#tooltip')).toHaveText('Primary bedroom');
  await expect(page.locator('#tooltip')).toBeVisible();
  const dialog = await openWaitlist(page);
  await expect(dialog).toHaveAccessibleDescription(/Block F.*902/);
  await page.keyboard.press('Escape');
  await expect(close).toBeVisible();
  await close.click();
  await expect(card.getByRole('button', { name: 'View inside' })).toBeVisible();
  expectSamePose(await readPose(page), outside);
  expect(await page.evaluate(() => !!window.fc.scene.getObjectByName('Apartment interior')?.visible)).toBe(false);
  expect(await facadeSelection(page)).toEqual({ highlighted: [9, 4], visible: true, originalVertices: true });
  expect(await visibleIslandMeshes(page)).toEqual(island);
  await page.goto('/?home=regalia-park-f-902&view=inside');
  await expect(close).toBeVisible({ timeout: 60000 });
  await page.keyboard.press('Escape');
  await expect(card.getByRole('button', { name: 'View inside' })).toBeVisible();
});
