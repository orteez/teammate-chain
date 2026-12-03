/*
 * Production server: the API plus the built site (dist/), on PORT (default 8080, see fly.toml).
 *   npm run build && npm run serve
 */
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { compress } from 'hono/compress';
import { createApp } from './app';
import { describeUrl, openDb } from './db';
import { importSports } from './sports';

const url = process.env.DATABASE_URL || 'sqlite:data/app.db';
const db = await openDb(url);
await importSports(db);
const app = new Hono();

app.use(compress());
app.route('/', createApp(db));
// Vite fingerprints everything under assets/ (name-<hash>.js), so it can be cached forever.
app.use('/assets/*', async (c, next) => {
  await next();
  if (c.res.ok) c.header('Cache-Control', 'public, max-age=31536000, immutable');
});
// Pages must revalidate so a deploy is picked up right away.
app.use('*', async (c, next) => {
  await next();
  if (!c.req.path.startsWith('/assets/') && !c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-cache');
});
app.use('*', serveStatic({ root: process.env.STATIC_DIR || './dist' }));

const port = Number(process.env.PORT) || 8080;
const server = serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, () => {
  console.log(`Teammate Chain on http://localhost:${port} (database: ${db.kind} ${describeUrl(url)})`);
});

for (const sig of ['SIGINT', 'SIGTERM'] as const)
  process.on(sig, () => {
    server.close();
    db.destroy().finally(() => process.exit(0));
  });
