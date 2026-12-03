# 21. Sport data lives in the database, built during deployment

- Status: Accepted (changes where ADR 7 and ADR 19 put their output, and ADR 14's lazy data chunks)
- Date: 2026-12-02

## Context
The generated player lists were committed as TypeScript (`src/sports/nba.ts`, `nfl-data.ts`, `mlb-data.ts`:
about 2 MB of generated code in git, re-committed on every refresh) and bundled into the site. With a server and
a database in place (ADR 16), the data belongs there, and should be produced from the sources at deploy time.

## Decision
- `tools/build-<id>.ts` writes **`data/sports/<id>.json`** (git-ignored): `{ id, version, source, teams, players }`,
  where `version` is a hash of the content and `players` keeps the one-line-per-player format.
  `src/sports/<id>.ts` keeps only the hand-written config (names, theme, positions, vocabulary).
- **Docker** builds it: a `raw` stage runs `tools/fetch-*.sh` (cached until the scripts or the `DATA_REFRESH` build
  arg change), the build stage runs `npm run data:build` (build + validate; a bad build fails the deploy), and the
  runtime image carries `data/sports/*.json`.
- **On startup** the server (`server/sports.ts`) imports every file whose version differs from the `sports` table,
  replacing that sport's `players` rows in one transaction (migration `003_sports_and_players`). Unchanged data is
  skipped. A full import takes well under a second on SQLite and Postgres.
- **`GET /api/sports/:id`** returns the sport from the database (cached in memory per version; ETag = version, so an
  unchanged sport is a 304). The client combines it with the config (`buildSport`).
- Local development and CI: `npm run data` (fetch + build). `npm run validate` reads the JSON files directly.

## Consequences
- The game needs the server to load players. Static hosting no longer works; without the API the start button says
  it couldn't load and offers a retry. The local-scores fallback remains for when only the scores API is down.
- The site bundle drops from ~2 MB of data chunks to ~70 KB of JS; a sport download is 100–300 KB gzipped.
- Player ids are list positions, so they can change between data versions. Nothing stores them: scores store names,
  and custom games store `name|firstTeam:firstSeason` keys (ADR 18).
- Deploys download ~80 MB of sources when the data cache is cold.
