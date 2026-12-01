import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

// Dev-only sign-up endpoint for the join popup. Emails are personal data: private/ is never served or built.
function joinPlugin() {
  return {
    name: 'join-endpoint',
    configureServer(server) {
      server.middlewares.use('/api/join', (req, res) => {
        const done = (code) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ ok: code === 200 })); };
        if (req.method !== 'POST' || !String(req.headers['content-type']).startsWith('application/json')) return done(405);
        let body = '';
        req.on('data', (c) => { body += c; if (body.length > 1000) req.destroy(); });
        req.on('end', () => {
          let email = '';
          try { email = String(JSON.parse(body).email || '').trim().toLowerCase(); } catch { return done(400); }
          if (email.length > 254 || !/^[a-z0-9][a-z0-9._%+-]*@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) return done(400);
          const dir = path.resolve(server.config.root, 'private');
          fs.mkdirSync(dir, { recursive: true });
          const file = path.join(dir, 'waitlist.csv');
          const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
          if (!old.split('\n').some((l) => l.split(',')[0] === email)) fs.appendFileSync(file, `${email},${new Date().toISOString()}\n`);
          done(200);
        });
      });
    },
  };
}

// Local files in public/ that the site does not use. public/recon (third-party footage) and public/photos must
// never end up in a deployable build.
function privateAssetsPlugin() {
  let outDir = 'dist';
  return {
    name: 'drop-private-assets',
    apply: 'build',
    configResolved(c) { outDir = path.resolve(c.root, c.build.outDir); },
    closeBundle() {
      // satellite images nothing loads, and the maps of the unpublished sub pages, stay out too
      for (const d of ['recon', 'photos', 'data/ortho_core.jpg', 'data/ortho_wide.jpg', 'media/travel-map.svg', 'media/travel-map-zh.svg', 'media/area-map.svg', 'media/area-map-zh.svg']) fs.rmSync(path.join(outDir, d), { recursive: true, force: true });
    },
  };
}

export default defineConfig({
  plugins: [joinPlugin(), privateAssetsPlugin()],
  server: {
    port: 5183, strictPort: true, host: '127.0.0.1',
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/private/**'] },
    // attempts/ and data/ can hold gigabytes of local working files: never watch them
    // (public/ stays watched: Vite only serves public files that its watcher knows about)
    watch: { ignored: ['**/attempts/**', `${import.meta.dirname}/data/**`, '**/export/**', '**/private/**'] },
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
});
