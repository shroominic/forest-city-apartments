import { INSERT_RENTAL, rentalWaitlist, WAITLIST_PATH } from './rental-waitlist.js';

export default {
  fetch(request, env) {
    const { hostname, pathname, search } = new URL(request.url);
    if (hostname === 'forest-city-apartments.shroominic.workers.dev' &&
        (request.method === 'GET' || request.method === 'HEAD') &&
        (pathname === '/' || pathname === '/index.html')) {
      const island = new URL('https://nomads.city/');
      island.search = search;
      return Response.redirect(island.href, 302);
    }
    if (pathname === WAITLIST_PATH) {
      return rentalWaitlist(request, async (unitId, label, email) => {
        const result = await env.RENTAL_DB.prepare(INSERT_RENTAL).bind(unitId, label, email).run();
        if (!result.success) throw new Error('Rental write failed');
      }, env.RATE_LIMIT);
    }
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return Response.json({ ok: false, error: 'not_found' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
    return env.ASSETS.fetch(request);
  },
};
