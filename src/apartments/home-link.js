import { findVerifiedPosition } from './unit-address.js';

export const buildingSlug = (b) => (b.label + '-' + b.block).toLowerCase().replace(/[^a-z0-9]+/g, '-');

export function linkedHome(records) {
  const params = new URL(location.href).searchParams;
  const slug = params.get('home');
  if (!slug) return null;
  for (const record of records) {
    const prefix = buildingSlug(record) + '-';
    if (!slug.startsWith(prefix)) continue;
    const position = findVerifiedPosition(record.id, slug.slice(prefix.length));
    if (position) return { record, position, inside: params.get('view') === 'inside' };
  }
  return null;
}

export function setHomeLink(home, inside = false) {
  const url = new URL(location.href);
  if (inside && home) url.searchParams.set('view', 'inside');
  else url.searchParams.delete('view');
  if (home) url.searchParams.set('home', home);
  else url.searchParams.delete('home');
  if (url.href !== location.href) history.replaceState(history.state, '', url);
}
