import { INSERT_RENTAL, rentalWaitlist, WAITLIST_PATH } from './rental-waitlist.js';

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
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
