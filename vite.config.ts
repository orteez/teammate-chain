import { getRequestListener } from '@hono/node-server';
import { resolve } from 'node:path';
import { defineConfig, type Plugin, type PreviewServer, type ViteDevServer } from 'vite';
import { createApp } from './server/app';
import { describeUrl, openDb } from './server/db';
import { importSports } from './server/sports';

/**
 * Runs the API (server/app.ts) inside Vite's dev and preview servers, so `npm start` is the whole app.
 * Database: DATABASE_URL, else a local SQLite file (data/dev.db, git-ignored).
 */
function api(): Plugin {
  const mount = async (server: ViteDevServer | PreviewServer) => {
    const url = process.env.DATABASE_URL || 'sqlite:data/dev.db';
    const db = await openDb(url);
    await importSports(db);
    const listener = getRequestListener(createApp(db).fetch);
    server.config.logger.info(`  API: /api (database: ${db.kind} ${describeUrl(url)})`);
    server.middlewares.use((req, res, next) => (req.url?.startsWith('/api/') ? listener(req, res) : next()));
    server.httpServer?.once('close', () => db.destroy());
  };
  return { name: 'teammate-chain-api', configureServer: mount, configurePreviewServer: mount };
}

export default defineConfig({
  // Relative asset URLs: the build works from any path (Fly.io, a sub-folder, GitHub Pages).
  base: './',
  plugins: [api()],
  build: {
    outDir: 'dist',
    // Sport data chunks are big on purpose (every player ever) and load only when that sport is picked.
    chunkSizeWarningLimit: 1100,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        sounds: resolve(__dirname, 'sounds.html'),
      },
    },
  },
});
