import { expect, test } from '@playwright/test';

test('without WebGL or native dialogs the island opens a floor and submits the selected apartment', async ({ page }) => {
  const requests = [], posts = [];
  page.on('request', req => requests.push(decodeURIComponent(req.url())));
  await page.addInitScript(() => {
    delete Array.prototype.at;
    delete Element.prototype.replaceChildren;
    if (window.HTMLDialogElement) {
      delete HTMLDialogElement.prototype.showModal;
      delete HTMLDialogElement.prototype.close;
      delete HTMLDialogElement.prototype.open;
    }
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(kind, ...args) {
      return kind.includes('webgl') ? null : original.call(this, kind, ...args);
    };
  });
  await page.route('**/api/rental-waitlist', route => {
    posts.push(route.request().postDataJSON());
    return route.fulfill({ json: { ok: true } });
  });

  await page.goto('/');
  await expect(page.getByRole('img', { name: 'Forest City island buildings' })).toBeVisible();
  await expect(page.locator('.flat-rental')).toHaveCount(298);
  expect(requests.filter(url => /\/development\/|\/assets\/(Ataraxia|Anise Pearl|Cerulean Bay|Nigella Park|Regalia Park|Starview Bay)/.test(url))).toEqual([]);
  await page.getByRole('combobox', { name: 'Building' }).selectOption('osm:w1218029941');
  await page.getByRole('combobox', { name: 'Floor' }).selectOption('9');
  await page.locator('path[data-unit="4"]').click();
  const id = 'osm:w1218029941/L9/U4';
  await expect(page.locator('#info-card')).toHaveAttribute('data-unit-id', id);
  await expect(page).toHaveURL(/home=regalia-park-f-902/);

  await page.getByRole('button', { name: 'Join rental waitlist' }).click();
  const dialog = page.getByRole('dialog', { name: 'Join rental waitlist' });
  await expect(dialog).toBeVisible();
  const close = dialog.getByRole('button', { name: 'Close waitlist' });
  await close.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Join waitlist', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('#info-card')).toHaveAttribute('data-unit-id', id);
  await page.getByRole('button', { name: 'Join rental waitlist' }).click();
  await page.getByLabel('Email address').fill('fixture@example.com');
  await page.getByRole('button', { name: 'Join waitlist', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'You’re on the list' })).toBeVisible();
  expect(posts).toEqual([{ email: 'fixture@example.com', unitId: id }]);
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Back to island' }).click();
  await expect(page.getByRole('combobox', { name: 'Building' })).toHaveValue('');
  await page.goto('/?home=regalia-park-f-902&view=inside');
  await expect(page.locator('#info-card')).toHaveAttribute('data-unit-id', id);
  await expect(page.getByRole('combobox', { name: 'Apartment' })).toHaveValue('4');
  expect(requests.filter(url =>
    /\/(main|three|interior)[./_-]|terrain|trees|\/plan\/|\/assets\/(Y\d{3}|Nigella-[AB])[-.]|scene\.json|sdf_(core|wide)/i.test(url),
  )).toEqual([]);
  expect(await page.pageErrors()).toEqual([]);
});
