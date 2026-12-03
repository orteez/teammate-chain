# 16. A small Node server with SQLite now, Postgres-ready

- Status: Accepted
- Date: 2026-12-02

## Context
Leaderboards were per-device (ADR 9). Daily games and shareable custom games need state everyone sees.
We want the cheapest thing to run today (one Fly.io machine) without a rewrite when traffic needs Postgres.

## Decision
- `server/` is a Hono app: `app.ts` (the `/api` routes), `store.ts` (every query), `db.ts` (connection), `migrations.ts`.
- All queries use Kysely, so they are the same on both backends. `DATABASE_URL` picks one:
  `postgres://…` → Postgres (node-postgres); `sqlite:<file>` or unset → SQLite (`data/app.db`); `sqlite::memory:` for tests.
- SQLite is Node's built-in `node:sqlite` through a ~20-line adapter to Kysely's SQLite dialect: no native modules.
- Schema stays portable: integers instead of booleans, ISO-8601 text timestamps, migrations written with Kysely's
  schema builder and run at startup. Never edit a shipped migration.
- Production: `server/main.ts` serves the API and `dist/` (replaces nginx), bundled by esbuild to `dist-server/main.mjs`.
  Development and `vite preview`: a Vite plugin mounts the same API, so `npm start` is still one command.
- Without the API (static host, offline), the client falls back to `LocalLeaderboard` and hides custom games.
- Scores are still client-reported. The server rejects impossible ones (`maxPossibleScore`), rate-limits per IP,
  and strips control characters/markup from names.

## Consequences
- SQLite needs a volume and a single machine (`fly.toml` `[mounts]`). Switching to Postgres: attach a database
  (`fly postgres attach` sets `DATABASE_URL`), redeploy; the migrations create the tables. Existing SQLite rows are
  not copied automatically.
- The in-memory rate limiter is per instance; with several machines on Postgres, move it to the database or the proxy.
- Node ≥ 22.16 is required (for `node:sqlite`).
