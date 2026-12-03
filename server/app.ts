/*
 * HTTP API (Hono). Mounted at /api by server/main.ts in production and by the Vite dev/preview
 * server in development (vite.config.ts), so `npm start` runs the whole thing.
 *
 *   GET  /api/health
 *   GET  /api/sports/:id                           -> SportData (teams + players, from the database)
 *   GET  /api/boards/:board/scores?limit=10        -> { entries }
 *   POST /api/boards/:board/scores                 -> { id, rank, total, entries }
 *   POST /api/games                                -> CustomGame   (create a shareable game)
 *   GET  /api/games/:code                          -> CustomGame
 *   POST /api/games/:code/plays                    -> { plays }    (count a play)
 */
import { Hono, type Context } from 'hono';
import { DIFFICULTIES, LIVES, dayKey, maxPossibleScore } from '../src/core/engine';
import { NAME_MAX, cleanText, parseBoard, validateCustomGame } from '../src/core/shared';
import type { Db } from './db';
import { SportStore } from './sports';
import { Store } from './store';

const LEADERBOARD_MAX = 50;
const MAX_LEVEL = 500;

/** Fixed-window rate limiter per client IP (in memory: fine for one instance). */
function limiter(max: number, windowMs: number) {
  const hits = new Map<string, { n: number; reset: number }>();
  return (key: string) => {
    const now = Date.now();
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    const h = hits.get(key);
    if (!h || h.reset < now) { hits.set(key, { n: 1, reset: now + windowMs }); return true; }
    return ++h.n <= max;
  };
}

function clientIp(c: Context): string {
  return c.req.header('fly-client-ip') || c.req.header('x-forwarded-for')?.split(',')[0].trim() || c.req.header('x-real-ip') || 'local';
}

export function createApp(db: Db) {
  const store = new Store(db);
  const sports = new SportStore(db);
  const scoreLimit = limiter(30, 60_000);
  const gameLimit = limiter(10, 60_000);
  const api = new Hono().basePath('/api');

  api.onError((err, c) => {
    console.error(err);
    return c.json({ error: 'Server error' }, 500);
  });

  api.get('/health', (c) => c.json({ ok: true, db: db.kind, day: dayKey() }));

  api.get('/sports/:id', async (c) => {
    const id = c.req.param('id');
    if (!/^[a-z]{2,4}$/.test(id)) return c.json({ error: 'Unknown sport' }, 404);
    const data = await sports.json(id);
    if (!data) return c.json({ error: `No ${id} data loaded` }, 404);
    // Revalidate every time; unchanged data is a 304 (the version is the content hash).
    const etag = `"${data.version}"`;
    c.header('ETag', etag);
    c.header('Cache-Control', 'no-cache');
    if (c.req.header('if-none-match') === etag) return c.body(null, 304);
    return c.body(data.body, 200, { 'Content-Type': 'application/json; charset=utf-8' });
  });

  api.get('/boards/:board/scores', async (c) => {
    const board = c.req.param('board');
    if (!parseBoard(board)) return c.json({ error: 'Unknown board' }, 404);
    const limit = Math.max(1, Math.min(LEADERBOARD_MAX, Number(c.req.query('limit')) || 10));
    const entries = await store.topScores(board, limit);
    const clientId = c.req.query('client');
    const mine = clientId && /^[\w-]{8,64}$/.test(clientId) ? await store.hasEntry(board, clientId) : undefined;
    return c.json({ entries, ...(mine !== undefined && { submitted: mine }) });
  });

  api.post('/boards/:board/scores', async (c) => {
    if (!scoreLimit(clientIp(c))) return c.json({ error: 'Too many submissions — try again in a minute' }, 429);
    const id = c.req.param('board');
    const board = parseBoard(id);
    if (!board) return c.json({ error: 'Unknown board' }, 404);
    const body = await c.req.json().catch(() => null);
    if (!body || typeof body !== 'object') return c.json({ error: 'Expected JSON' }, 400);

    const score = Math.round(Number(body.score));
    const level = Math.round(Number(body.level ?? 0));
    const streak = Math.round(Number(body.streak ?? 0));
    const correct = Math.round(Number(body.correct ?? 0));
    const ok = (n: number, max: number) => Number.isFinite(n) && n >= 0 && n <= max;
    if (!ok(score, Number.MAX_SAFE_INTEGER) || !ok(level, MAX_LEVEL) || !ok(streak, level) || !ok(correct, level)) return c.json({ error: 'Bad score' }, 400);
    const clientId = typeof body.clientId === 'string' && /^[\w-]{8,64}$/.test(body.clientId) ? body.clientId : null;

    let lives = LIVES;
    let mult = 1;
    let maxLevel: number | null = MAX_LEVEL;
    if (board.kind !== 'custom') ({ mult, maxLevel } = board);
    if (board.kind === 'daily') {
      // The day is the UTC date the game started; allow yesterday for games that cross midnight.
      const today = dayKey();
      const yesterday = dayKey(new Date(Date.now() - 86_400_000));
      if (board.day !== today && board.day !== yesterday) return c.json({ error: 'That daily game is closed' }, 400);
      if (!clientId) return c.json({ error: 'Daily scores need a client id' }, 400);
      if (await store.hasEntry(id, clientId)) return c.json({ error: 'You already played today' }, 409);
    } else if (board.kind === 'custom') {
      const game = await store.getGame(board.code);
      if (!game) return c.json({ error: 'No such game' }, 404);
      lives = game.lives;
      mult = DIFFICULTIES[game.difficulty ?? 'default'].mult;
      maxLevel = game.pool.length;
    }
    if (maxLevel != null && level > maxLevel) return c.json({ error: 'Too many levels for this game' }, 400);
    // Client-reported scores can be faked; at least reject the impossible ones.
    if (score > maxPossibleScore(level, mult, lives)) return c.json({ error: 'Score is higher than possible for that level' }, 400);

    const entryId = await store.addScore(id, {
      name: cleanText(body.name, NAME_MAX) || 'Anonymous',
      score,
      level,
      streak,
      correct,
      anchor: cleanText(body.anchor, 60) || null,
      agent: body.agent === true,
      clientId: board.kind === 'daily' ? clientId : null,
    });
    const [{ rank, total }, entries] = await Promise.all([store.rankOf(id, score), store.topScores(id, Math.max(1, Math.min(LEADERBOARD_MAX, Number(body.limit) || 10)))]);
    return c.json({ id: entryId, rank, total, entries });
  });

  api.post('/games', async (c) => {
    if (!gameLimit(clientIp(c))) return c.json({ error: 'Too many games created — try again in a minute' }, 429);
    const body = await c.req.json().catch(() => null);
    const v = validateCustomGame(body);
    if (!v.ok) return c.json({ error: v.error }, 400);
    return c.json(await store.createGame(v.value), 201);
  });

  api.get('/games/:code', async (c) => {
    const game = await store.getGame(c.req.param('code').toLowerCase());
    return game ? c.json(game) : c.json({ error: 'No such game' }, 404);
  });

  api.post('/games/:code/plays', async (c) => {
    const code = c.req.param('code').toLowerCase();
    const game = await store.getGame(code);
    if (!game) return c.json({ error: 'No such game' }, 404);
    await store.countPlay(code);
    return c.json({ plays: game.plays + 1 });
  });

  api.notFound((c) => c.json({ error: 'Not found' }, 404));
  return api;
}
