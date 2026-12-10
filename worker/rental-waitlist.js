import inventory from './rental-inventory.json' with { type: 'json' };
import { getUnitPositionLabel } from '../src/apartments/unit-address.js';

export const WAITLIST_PATH = '/api/rental-waitlist';
export const INSERT_RENTAL = `INSERT INTO rental_waitlist (unit_id, unit_label, email)
  VALUES (?, ?, ?) ON CONFLICT (unit_id, email) DO NOTHING`;
const BODY_LIMIT = 2048;

function failure(status, error, headers = {}) {
  return Response.json({ ok: false, error }, {
    status, headers: { 'Cache-Control': 'no-store', ...headers },
  });
}

export function rentalLabel(unitId) {
  if (typeof unitId !== 'string') return null;
  const match = /^(osm:w[1-9]\d*)\/L([1-9]\d*)\/U([1-9]\d*)$/.exec(unitId);
  if (!match) return null;
  const record = inventory[match[1]];
  const floor = Number(match[2]), number = Number(match[3]);
  if (!record || floor < record.first || floor > record.last || number > record.stacks) return null;
  const designation = getUnitPositionLabel(unitId, record.stackOrder?.[number - 1] ?? number, record.placement);
  return record.building + ' · Level ' + floor + ' · ' + designation;
}

function normalizedEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  const [local, domain, extra] = email.split('@');
  if (!domain || extra !== undefined || email.length > 254 || local.length > 64) return null;
  // Dot-atom local part and a fully qualified DNS name.
  const atom = /^[a-z0-9!#$%&'*+/=?^_\x60{|}~-]+$/;
  if (!local.split('.').every(part => atom.test(part))) return null;
  const labels = domain.split('.');
  if (labels.length < 2 || !labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return null;
  return email;
}

async function readInput(request) {
  if (Number(request.headers.get('Content-Length')) > BODY_LIMIT) return failure(413, 'body_too_large');
  if (!request.body) return failure(400, 'invalid_request');
  // Count the streamed bytes too, including bodies sent without Content-Length.
  const reader = request.body.getReader();
  const bytes = new Uint8Array(BODY_LIMIT);
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.byteLength > BODY_LIMIT) {
        await reader.cancel();
        return failure(413, 'body_too_large');
      }
      bytes.set(value, size);
      size += value.byteLength;
    }
    const input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)));
    if (!input || typeof input !== 'object' || Array.isArray(input)) return failure(400, 'invalid_request');
    return input;
  } catch {
    return failure(400, 'invalid_request');
  } finally {
    reader.releaseLock();
  }
}

export async function rentalWaitlist(request, save, limiter) {
  if (request.method !== 'POST') return failure(405, 'method_not_allowed', { Allow: 'POST' });
  const origin = request.headers.get('Origin');
  const site = request.headers.get('Sec-Fetch-Site');
  if ((origin !== null && origin !== new URL(request.url).origin) || (site && site !== 'same-origin')) {
    return failure(403, 'forbidden');
  }
  const mediaType = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if (mediaType !== 'application/json') return failure(415, 'unsupported_media_type');
  const input = await readInput(request);
  if (input instanceof Response) return input;
  const email = normalizedEmail(input.email);
  if (!email) return failure(400, 'invalid_email');
  const label = rentalLabel(input.unitId);
  if (!label) return failure(400, 'invalid_unit');
  try {
    if (limiter) {
      const { success } = await limiter.limit({ key: request.headers.get('CF-Connecting-IP') || 'local' });
      if (!success) return failure(429, 'rate_limited', { 'Retry-After': '60' });
    }
    await save(input.unitId, label, email);
  } catch {
    return failure(503, 'temporarily_unavailable', { 'Retry-After': '60' });
  }
  return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
