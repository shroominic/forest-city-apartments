import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { rentalInventory } from '../scripts/build_rental_inventory.mjs';
import { rentalDev } from '../scripts/rental-dev.mjs';
import manifest from '../worker/rental-inventory.json' with { type: 'json' };
import worker from '../worker/rentals.js';

const unitId = 'osm:w1218029941/L9/U4';
const url = 'https://apartments.nomads.city/api/rental-waitlist';
const schema = readFileSync(new URL('../worker/rental-schema.sql', import.meta.url), 'utf8');
function body(email = 'tester@example.test', unit = unitId) {
  return JSON.stringify({ email, unitId: unit });
}

function post(payload = body(), headers = {}) {
  return new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: payload });
}

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  t.after(() => db.close());
  const env = {
    RENTAL_DB: { prepare: sql => ({ bind: (...args) => ({ run: async () => {
      db.prepare(sql).run(...args);
      return { success: true };
    } }) }) },
    RATE_LIMIT: { limit: async () => ({ success: true }) },
    ASSETS: { fetch: () => new Response('static') },
  };
  return { db, env, send: request => worker.fetch(request, env) };
}

test('new and repeat submissions have identical responses and create one private record per email and unit', async t => {
  const { db, send } = fixture(t);
  const responses = await Promise.all([send(post(body('  TeSter+apt@Example.Test  '))), send(post(body('tester+apt@example.test')))]);
  for (const r of responses) {
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await r.json(), { ok: true });
  }
  const row = db.prepare('SELECT * FROM rental_waitlist').get();
  assert.equal(row.email, 'tester+apt@example.test');
  assert.equal(row.unit_id, unitId);
  assert.equal(row.unit_label, 'Regalia Park · Block F · Level 9 · Apartment 902');
  assert.ok(Date.parse(row.created_at));
  assert.equal((await send(post(body(row.email, 'osm:w1218029941/L10/U4')))).status, 200);
  assert.equal(db.prepare('SELECT count(*) AS n FROM rental_waitlist').get().n, 2);
  assert.equal(db.prepare('SELECT unit_label FROM rental_waitlist WHERE unit_id = ?').get('osm:w1218029941/L10/U4').unit_label, 'Regalia Park · Block F · Level 10 · Plan stack 02');
});

test('inventory covers real floor and stack bounds, with villas registered only once', async t => {
  const { db, send } = fixture(t);
  const scene = JSON.parse(readFileSync(new URL('../public/data/scene.json', import.meta.url)));
  assert.deepEqual(manifest, rentalInventory(scene));
  const villa = Object.keys(manifest).find(k => manifest[k].last === 1);
  for (const id of ['osm:w936677716/L37/U1', 'osm:w936677716/L3/U1', villa + '/L2/U1', villa + '/L1/U2', 'osm:w1/L1/U1', unitId.replace('L9','L2'),
    unitId.replace('L9','L999'), unitId.replace('U4','U5'), unitId.replace('U4','U04')]) {
    const r = await send(post(body(undefined, id)));
    assert.equal(r.status, 400, id);
    assert.equal((await r.json()).error, 'invalid_unit');
  }
  assert.equal((await send(post(body(undefined, villa + '/L1/U1')))).status, 200);
  assert.equal(db.prepare('SELECT unit_label FROM rental_waitlist').get().unit_label.includes('Whole home'), true);
});

test('writes require a valid request and accept only bounded JSON', async t => {
  const { db, send } = fixture(t);
  for (const [req, expected] of [
    [new Request(url), 405], [post('{'), 400], [post('[]'), 400], [post(body('bad@@example.test')), 400],
    [post(body(), { Origin: 'https://other.test', 'Sec-Fetch-Site': 'same-origin' }), 403],
    [post(body(), { 'Sec-Fetch-Site': 'cross-site' }), 403], [post(body(), { 'Content-Type': 'text/plain' }), 415],
    [post(body(), { 'Content-Length': '2049' }), 413], [post('x'.repeat(3000)), 413],
  ]) assert.equal((await send(req)).status, expected);
  assert.equal(db.prepare('SELECT count(*) AS n FROM rental_waitlist').get().n, 0);
});

test('rate-limited and unavailable writes give safe retry responses; static and unsupported API paths stay separate', async t => {
  const { db, env, send } = fixture(t);
  env.RATE_LIMIT.limit = async ({ key }) => {
    assert.equal(key, '192.0.2.10');
    return { success: false };
  };
  const limited = await send(post(body(), { 'CF-Connecting-IP': '192.0.2.10' }));
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
  delete env.RATE_LIMIT;
  delete env.RENTAL_DB;
  const failed = await send(post());
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { ok: false, error: 'temporarily_unavailable' });
  assert.equal(db.prepare('SELECT count(*) AS n FROM rental_waitlist').get().n, 0);
  for (const path of ['/api/rentals', '/api/join']) assert.equal((await send(new Request(new URL(path, url)))).status, 404);
  assert.equal(await (await send(new Request(new URL('/', url)))).text(), 'static');
});

test('old rental bookmarks open the same home on nomads.city while existing clients retain their assets', async t => {
  const { send } = fixture(t);
  const legacy = 'https://forest-city-apartments.shroominic.workers.dev';
  for (const path of ['/', '/index.html?lang=zh&home=regalia-park-f-902&view=inside']) {
    const old = new URL(path, legacy);
    for (const method of ['GET', 'HEAD']) {
      const response = await send(new Request(old, { method }));
      assert.equal(response.status, 302);
      assert.equal(response.headers.get('Location'), 'https://nomads.city/' + old.search);
    }
  }
  assert.equal(await (await send(new Request(legacy + '/data/scene.json'))).text(), 'static');
});

test('local middleware persists the same request to a private SQLite file', async t => {
  const root = mkdtempSync(join(tmpdir(), 'rental-dev-'));
  const server = createServer();
  rentalDev().configureServer({ config: { root }, httpServer: server,
    middlewares: { use: handler => server.on('request', (req, res) => handler(req, res, () => res.end())) } });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(root, { recursive: true, force: true });
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const resp = await fetch(origin + '/api/rental-waitlist', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: body(),
  });
  assert.equal(resp.status, 200);
  const db = new DatabaseSync(join(root, 'private', 'rental-waitlist.sqlite'), { readOnly: true });
  try { assert.equal(db.prepare('SELECT unit_id FROM rental_waitlist').get().unit_id, unitId); }
  finally { db.close(); }
});
