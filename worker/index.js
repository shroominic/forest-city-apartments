// nomads.city: static site (dist/) plus the sign-up endpoint. Emails go to D1; nothing else is stored.
// Each new address is also sent to the team's Telegram chat, if that is connected.
const EMAIL = /^[a-z0-9][a-z0-9._%+-]*@[a-z0-9.-]+\.[a-z]{2,}$/;
const LOCAL = new Set(['localhost', '127.0.0.1']);

const json = (status, body = {}) =>
  new Response(JSON.stringify({ ok: status === 200, ...body }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

// Off until both secrets are set (scripts/telegram_setup.sh). The address and the token are never logged.
async function alertTeam(env, email) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
  try {
    const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM signups').first();
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: env.TELEGRAM_CHAT_ID,
        text: `New nomads.city sign-up: ${email}\nTotal: ${row.n}`,
        link_preview_options: { is_disabled: true },
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) console.error('signup alert failed: HTTP', r.status);
  } catch (err) {
    console.error('signup alert failed:', err.name);
  }
}

async function join(request, env, url, ctx) {
  if (request.method !== 'POST') return json(405);
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) return json(415);
  // other sites may not post here: browsers send Sec-Fetch-Site; older clients are checked by Origin
  const site = request.headers.get('sec-fetch-site');
  const origin = request.headers.get('origin');
  if (site ? site !== 'same-origin' : origin && URL.parse(origin)?.host !== url.host) return json(403);

  // per visitor address, held by Cloudflare for the rate window only
  const { success } = await env.JOIN_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') || 'local' });
  if (!success) return json(429);

  const body = await request.text();
  if (body.length > 1000) return json(413);
  let email = '';
  try { email = String(JSON.parse(body).email || '').trim().toLowerCase(); } catch { return json(400); }
  if (email.length > 254 || !EMAIL.test(email)) return json(400);

  let added = false;
  try {
    const result = await env.DB.prepare('INSERT OR IGNORE INTO signups (email, created_at) VALUES (?1, ?2)')
      .bind(email, new Date().toISOString())
      .run();
    added = result.meta.changes === 1; // 0: the address was on the list already
  } catch (err) {
    console.error('signup insert failed:', err.message); // never log the address
    return json(500);
  }
  if (added) ctx.waitUntil(alertTeam(env, email)); // the visitor does not wait for Telegram
  return json(200);
}

// Static assets ignore `Range`, but iPhone and Safari play a video only if the server answers it with 206.
// The loops are small (under 1 MB), so the asked-for part is cut from the whole file.
async function video(request, env) {
  const asset = await env.ASSETS.fetch(new Request(request.url, { method: request.method }));
  if (asset.status !== 200) return asset;
  const headers = new Headers(asset.headers);
  headers.set('accept-ranges', 'bytes');
  const range = request.method === 'GET' && /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '');
  if (!range || (!range[1] && !range[2])) return new Response(asset.body, { status: 200, headers });

  const data = await asset.arrayBuffer();
  const size = data.byteLength;
  // "a-b", "a-" (to the end) or "-n" (the last n bytes)
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (start > end || start >= size) {
    return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
  }
  headers.set('content-range', `bytes ${start}-${end}/${size}`);
  headers.set('content-length', String(end - start + 1));
  return new Response(data.slice(start, end + 1), { status: 206, headers });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.protocol === 'http:' && !LOCAL.has(url.hostname)) {
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }
    if (url.pathname === '/api/join') return join(request, env, url, ctx);
    if (url.pathname.startsWith('/api/')) return json(404);
    if (url.pathname.endsWith('.mp4')) return video(request, env);
    return env.ASSETS.fetch(request);
  },
};
