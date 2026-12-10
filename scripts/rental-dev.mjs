import { closeSync, mkdirSync, openSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { INSERT_RENTAL, rentalWaitlist, WAITLIST_PATH } from '../worker/rental-waitlist.js';

function configure(server) {
  let db, insert;
  async function save(unitId, label, email) {
    if (!insert) {
      const { DatabaseSync } = await import('node:sqlite');
      if (!db) {
        const dir = join(server.config.root, 'private');
        mkdirSync(dir, { recursive: true, mode: 0o700 });
        const file = join(dir, 'rental-waitlist.sqlite');
        closeSync(openSync(file, 'a', 0o600));
        db = new DatabaseSync(file);
      }
      db.exec(readFileSync(new URL('../worker/rental-schema.sql', import.meta.url), 'utf8'));
      insert = db.prepare(INSERT_RENTAL);
    }
    insert.run(unitId, label, email);
  }
  server.httpServer?.once('close', () => db?.close());
  server.middlewares.use(async (req, res, next) => {
    if (req.url.split('?')[0] !== WAITLIST_PATH) return next();
    try {
      const url = new URL(req.url, (req.socket.encrypted ? 'https://' : 'http://') + req.headers.host);
      const payload = req.method === 'POST' ? { body: Readable.toWeb(req), duplex: 'half' } : {};
      const request = new Request(url, { method: req.method, headers: req.headers, ...payload });
      const response = await rentalWaitlist(request, save);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(await response.text());
    } catch {
      res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: false, error: 'temporarily_unavailable' }));
    }
  });
}

export function rentalDev() {
  return { name: 'rental-waitlist-local', configureServer: configure, configurePreviewServer: configure };
}
