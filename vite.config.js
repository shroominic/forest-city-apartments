import { apartmentChunks } from './scripts/apartment-chunks.mjs';
import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { rentalDev } from './scripts/rental-dev.mjs';
import { writeRentalInventory } from './scripts/build_rental_inventory.mjs';

// Publish only the runtime files used by the island model.
const mapAssets = ['_headers', 'data/scene.json', 'data/sdf_core.png', 'data/sdf_wide.png', 'data/terrain.bin', 'data/trees.bin'];
function islandAssets() {
  let config;
  return {
    name: 'island-assets',
    apply: 'build',
    configResolved(value) { config = value; },
    buildStart() { writeRentalInventory(); },
    writeBundle() {
      const output = path.resolve(config.root, config.build.outDir);
      fs.mkdirSync(path.join(output, 'data'), { recursive: true });
      for (const file of mapAssets) fs.copyFileSync(path.join(config.publicDir, file), path.join(output, file));
    },
  };
}

export default defineConfig({
  plugins: [apartmentChunks(), islandAssets(), rentalDev()],
  server: {
    port: 5183, strictPort: true, host: '127.0.0.1',
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/private/**'] },
    // attempts/ and data/ can hold gigabytes of local working files: never watch them
    // (public/ stays watched: Vite only serves public files that its watcher knows about)
    watch: { ignored: ['**/attempts/**', `${import.meta.dirname}/data/**`, '**/export/**', '**/private/**'] },
  },
  build: { copyPublicDir: false, target: ['es2020', 'safari14'], chunkSizeWarningLimit: 4000 },
});
