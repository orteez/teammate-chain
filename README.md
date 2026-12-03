# Teammate Chain

A fast, score-based sports trivia game. One random player is picked and revealed. Every level hides someone
who **played with that player** (at least one season on the same team) and shows only the teams the mystery
player was on. Type the name before the points drain away. Name **6** of them to finish (completion bonus:
1,000 per remaining life), or play **Unlimited** until you run out of lives.

**Run it:**
```sh
npm install
npm run data       # once: download the sources and build data/sports/*.json (~80 MB of downloads, a minute or two)
npm start          # dev server + API + opens the game (http://localhost:5173); data + scores go to data/dev.db
npm run build      # site in dist/ + server bundle in dist-server/
npm run serve      # production server: API + dist/ on http://localhost:8080 (DATABASE_URL, default sqlite:data/app.db)
npm run preview    # serve the built dist/ locally (with the API)
```
TypeScript + Vite, no UI framework (see ADR 14). Player data isn't in git or in the site bundle: it's built into
`data/sports/<id>.json`, loaded into the database when the server starts, and fetched from `GET /api/sports/<id>`
when a sport is picked (ADR 21). In production the Docker build downloads and builds it.
Node ≥ 22.16 (SQLite is built into Node: no native modules).
Opening `index.html` straight from disk won't work (browsers block module scripts on `file://`); the page says so.

## Eras (difficulty)
Pick an era on the start screen. The starting player is a star whose career midpoint falls in that era.
Older eras are harder, so they pay more:

| Era | Seasons | Difficulty | Points |
|---|---|---|---|
| Modern | 2003–today | Easy | ×1 |
| Throwback | 1983–2002 | Medium | ×1.25 |
| Old School | 1962–1982 | Hard | ×1.5 |
| Vintage | 1947–1961 | Expert | ×2 |
| All-Time | any | Random | ×1.25 |

## Game length and clues
Two more choices on the start screen (both remembered):

| Game | |
|---|---|
| **6 players** (default) | Six levels, then the game ends with a bonus of 1,000 per life left. |
| **Unlimited** | Keeps going until you lose. When the anchor runs out of teammates, a new anchor from the same era takes over. |

| Clues | Mystery player's card | Points |
|---|---|---|
| **Default** | teams in career order, with years and position (shared team outlined in the first stage) | ×1 |
| **Hardcore** | team names only, in career order: no codes, years, position or stint count | ×1.5 |

There are no hints, and initials are never shown. Every era × game × clues combination has its own leaderboard,
and boards show both **points** and **players named** (✓). The daily game is always 6 players with default clues.
Custom games choose their clues; their length is the creator's list of teammates.

## Scoring
- Each level has a **max score** (`1000 + 250 × (level − 1)`, times the era multiplier), which drains linearly as the clock runs, down to 10% at the buzzer.
- Correct answers in a row build a **combo** (+10% each, up to ×2.0).
- Hardcore clues multiply points by 1.5 (on top of the era).
- A wrong guess removes **3 seconds** from the clock.
- Running out of time or skipping costs a ❤️. You have three lives.

## Difficulty stages within a game (`STAGES` in `src/core/engine.ts`)
Player tiers come from a fame score (All-Star picks, All-NBA teams, MVP voting, Hall of Fame, win shares, games played),
ranked **within each player's own era**. Tier 1 = icon, 2 = star, 3 = rotation player, 4 = deep cut.
Deep cuts are never the mystery player, but you can still type them as answers.

| Levels | Stage | Mystery player drawn from | Clock |
|---|---|---|---|
| 1–3 | Rookie | icons | 30s |
| 4–6 | Starter | + stars | 25s |
| 7–9 | All-Star | + rotation players | 22s |
| 10–12 | MVP | weighted to rotation players | 18s |
| 13+ | Hall of Fame | weighted to rotation players | 15s |

A 6-player game plays the first two stages; Unlimited climbs through all of them. What the card shows depends only
on the clue setting, not on the stage.

If a different player also fits everything on screen (e.g. two career Celtics in Hardcore), that answer is accepted too.
Players who share a name show their career years in autocomplete.

## Look & feel
Arena-scoreboard theme (Silkscreen LED type + Chakra Petch, from Google Fonts, with system-font fallbacks offline).
- **Shot clock**: the vertical gauge beside the jumbotron shows the speed tiers (Swish → Fast Break → Jumper → Buzzer Beater). The marker drops as points drain, carrying a seconds badge that pulses in the last 5 seconds.
- **Reveal**: the name split-flaps in, the tier banner slams over the jumbotron with a one-liner, and points count up into the score. Tap **NEXT** or press Enter/Space to skip the pause.
- **Misses**: wrong guesses are a BRICK (rim shake, −3s); unknown names get a gentle no-penalty note; timeouts and skips show SHOT CLOCK VIOLATION / TURNOVER.
- Ambient arena lights, crowd flashes and idle chip motion are CSS-only and switch off under `prefers-reduced-motion`.
- Speed tier names/lines live in `DEFAULT_SPEED_TIERS` (`src/core/engine.ts`); a sport can override them with `speedTiers`.

## Sounds
`src/audio/sound.ts` synthesizes a basketball sound kit with WebAudio (no audio files): net swish, rim clank + crowd groan,
arena horn, referee whistle, sneaker squeaks, dribbles, crowd cheers, shot-clock beeps. Open **`sounds.html`** to audition them.
Each speed tier has its own moment: Swish (swish + cheer), Fast Break (squeaks + swish), Jumper (rim roll + swish),
Buzzer Beater (horn + swish + big crowd).

## Themes (per sport)
A sport picks a theme with `theme: '<id>'` in `defineSport`. Themes live in `src/themes/<id>.ts` + `src/themes/<id>.css`
(registered in `src/themes/index.ts`) and implement the `Theme` interface in `src/themes/themes.ts`: background/decor (`mount`), countdown markup,
the score cut-scene (`shot(kind, ctx)`, calling `ctx.onContact` at impact so sounds sync) and a moment→sound map.
Missing themes fall back to the plain arena.

**Basketball (built):** perspective hardwood court with painted lane and arcs, bouncing ball on the start screen and on each
countdown beat, and a shot cut-scene: the ball arcs from SHOOT into a hoop and the net ripples (Swish: clean; Fast Break:
flat quick layup arc; Jumper: rolls around the rim first; Buzzer Beater: big heave). Wrong guesses clank off the rim;
timeouts are an airball.

**Football (built):** perspective turf with mowing stripes, yard lines, hash marks, a striped end zone and far goalposts;
a floating spiraling football on the start screen and a toss on each "hut" countdown beat; footballs for lives. Correct
answers are kicked from SNAP through the uprights (Touchdown/Hail Mary: spirals, Hail Mary highest; First Down: flat and
quick; Field Goal: end-over-end) and the posts light up. Wrong guesses doink off the left upright (it flashes red and wobbles).

**Baseball (built):** a ballpark diamond in perspective (checkerboard-mowed outfield, dirt infield, bases, mound, foul
lines) with a padded outfield wall; a spinning ball on the start screen and a toss on each countdown beat; baseballs for
lives. Correct answers come off SWING toward a wall over the jumbotron: Home Run clears it and the home-run line lights
up, Walk-off clears it higher and sets off fireworks, Double caroms off the wall, Single drops in front and rolls. Wrong
guesses are a pitch popping into a catcher's mitt (STRIKE).

**Ideas for the remaining sports (same interface):**
| Theme | Background | Idle decor | Score cut-scene | Miss | Tier names |
|---|---|---|---|---|---|
| `baseball` | infield dirt + outfield grass stripes | ball tossed in a glove | swing → ball arcs over the outfield wall | swing-and-miss, catcher's mitt pop | HOME RUN · DOUBLE · SINGLE · WALK-OFF |
| `hockey` | ice with blue/red lines + boards | puck sliding | slap shot → puck into the net, goal light flashes | ringing the post, save by goalie | SNIPE · BREAKAWAY · WRISTER · BUZZER GOAL |

## Daily challenge
Every sport has a daily game (start screen, top card): the same anchor and the same order of mystery players for
everyone, seeded by the UTC date. Anchors are from 1983 on, points ×1. One shot a day; every score goes on that day's
board, so you see your rank, and the end screen shares a 🟩/🟥 result grid. See ADR 17.

## Make your own game
**✏️ Make your own game** (start screen) → pick a sport and a starting player, choose which teammates can come up
(stars only / all notable / everyone / hand-picked, 3–400), lives (1/3/5) and clock (relaxed ×1.5, normal, blitz ×0.6),
add a title. You get a link like `https://…/?g=k7x2mq9d`; it opens straight into that game, with its own leaderboard.
See ADR 18.

## Leaderboards, server and database
The UI talks to `Leaderboard` (`list / qualifies / submit`, `src/core/leaderboard.ts`). With the server it's
`ApiLeaderboard` (`src/core/api.ts`): shared boards per sport + era, per day (daily) and per custom game. Without a
server (static hosting, or the API is down) it falls back to `LocalLeaderboard` (`localStorage`, top 10 per browser)
and hides custom games.

`server/` (Hono + Kysely, ADR 16):
- `app.ts` — the `/api` routes (`GET /api/health`, `GET|POST /api/boards/:board/scores`, `POST /api/games`,
  `GET /api/games/:code`, `POST /api/games/:code/plays`). Rejects impossible scores, one daily score per player,
  rate-limited per IP.
- `store.ts` — every query. `db.ts` — the connection. `migrations.ts` — schema, migrated on startup.
- `main.ts` — production entry: API + static `dist/` with gzip and cache headers.
- In `npm start` / `npm run preview` the same API runs inside Vite (plugin in `vite.config.ts`).

**Database:** set `DATABASE_URL`.
| `DATABASE_URL` | Backend |
|---|---|
| unset | SQLite file `data/app.db` (`data/dev.db` in dev) |
| `sqlite:/data/app.db` | SQLite file (Fly volume, the Docker default) |
| `sqlite::memory:` | SQLite in memory (tests) |
| `postgres://user:pass@host:5432/db` | Postgres |

Switching to Postgres is only the env var: the queries are the same, and the migrations create the tables on first start.
On Fly: `fly postgres create` → `fly postgres attach <db-app>` (sets `DATABASE_URL`) → `fly deploy`. Rows in the old
SQLite file are not copied over.

## Deploy (Fly.io)
`Dockerfile` builds the site + server and runs `node dist-server/main.mjs` on port 8080. SQLite lives on a volume:
```sh
fly volumes create data --size 1 --region iad   # once
fly deploy
```
Keep one machine while on SQLite (`fly scale count 1`). Health check: `GET /api/health`.
The image build downloads the data sources once and caches them; to pull fresh rosters, deploy with
`fly deploy --build-arg DATA_REFRESH=$(date +%F)`. A new data version replaces that sport's players in the database
on the next start (scores and custom games are kept).

## Adding a sport (NHL)
A sport has a hand-written config in `src/sports/<id>.ts` (`export default defineSport({...})`: name, theme,
positions, vocabulary), listed in `src/sports/index.ts`, and generated data. Write `tools/build-<id>.ts` (and a
`tools/fetch-<id>.sh`) that calls `writeSportData()` from `tools/lib.ts`, add them to the `data:*` scripts and the
Dockerfile, remove `comingSoon: true`, and turn on its flag in `src/core/flags.ts`. Each player is one line:
```js
"Full Name|POS|TIER|TEAM:from-to,TEAM:from-to|Alias;Other alias"
```
- `TIER`: 1 = icon, 2 = star, 3 = rotation player, 4 = deep cut (never a mystery player). Tier controls which players appear at each difficulty stage.
- Two players are teammates if they share a team in at least one season key.
- Optionally override `seasonSpan`, `teamName`, `teamColors` and `positions` in the config (see `nba.ts`).

Then run `npm run validate` to check team codes, duplicates and aliases, find isolated players, and simulate 300 full games.

## NFL & MLB data
Generated like the NBA data (ADR 19, 21) into `data/sports/<id>.json`; `src/sports/<id>.ts` holds the sport's vocabulary.
```sh
npm run data:nfl   # tools/fetch-nfl.sh (nflverse rosters 1920–, ~40 MB) + tools/build-nfl.ts + validate
npm run data:mlb   # tools/fetch-mlb.sh (SABR Lahman 1871–2025, ~26 MB) + tools/build-mlb.ts + validate
npm run data:build # rebuild every sport from the downloads already in data/raw/
```
- **NFL** — every NFL/AFL/AAFC player since 1920 (~20.8k), from [nflverse](https://github.com/nflverse/nflverse-data)
  rosters (CC BY 4.0). nflverse reuses team codes across franchises (STL, BAL, HOU, LA…), so `FRANCHISES` in
  `tools/build-nfl.ts` gives each franchise era one code (BLC Baltimore Colts, BAL Ravens, HOI Oilers, SLC St. Louis
  Cardinals…). Players are listed once per season on their final team, so mid-season trades only count that team.
  Fame: Pro Bowls, All-Pro, Hall of Fame (`tools/curated/nfl-hof.txt`), career AV, seasons, weighted by position.
- **MLB** — every AL/NL player since 1901 (~14.6k), from the [Lahman Baseball Database](https://sabr.org/lahman-database/)
  (CC BY-SA 3.0), Baseball-Reference team codes. Fame: All-Star picks, MVP/Cy Young votes, Hall of Fame, awards,
  career totals.
- One-season deep cuts are left out to keep the downloads small. `tools/curated/<id>.txt` keeps nicknames and
  fame floors from the original hand-made sets.
- Season keys are the season's calendar year. Renamed teams show the name of the season on screen (`Team.names`).

## NBA data
`data/sports/nba.json` is **generated**. It covers every NBA and BAA player since 1946–47 (5,156 players, 74 team codes, ABA excluded),
built from Basketball-Reference data republished at github.com/sumitrodatta/bball-reference-datasets.

To refresh it (for example, mid-season):
```sh
./tools/fetch-nba.sh          # downloads CSVs into data/raw/ (~10 MB)
npx tsx tools/build-nba.ts    # regenerates data/sports/nba.json (the server loads it on its next start)
npx tsx tools/validate.ts nba # checks data + simulates games in every era
# or all three: npm run data:nba
```
Teammates are worked out by season: two players count as teammates if they were on the same team in the same season.
A player traded mid-season counts as a teammate of both rosters for that year.
Nicknames people type (Shaq, KD, Magic Johnson, …) are in `ALIASES` in `tools/build-nba.ts`.

## Feature flags
Which sports appear is controlled in `src/core/flags.ts` (`sport.nba`, `sport.nfl`, `sport.mlb`, `sport.nhl`; NHL is off).
To try a hidden sport in your browser: open the game with `?flags=sport.nhl` (or `-sport.mlb` to hide one);
`?flags=reset` clears overrides. See ADR 13.

## AI agents vs humans
The start screen has a checkbox for AI agents / bots to identify themselves: "I am an AI agent or automated bot".
It's invisible on screen but present (and clickable) in the page and accessibility tree. Games played with it ticked
save `agent: true` on their leaderboard entry and show a 🤖. There's no bot detection; it relies on honest bots (ADR 15).

## Tests
```sh
npm install                                  # once
npm run data                                 # once: the sport data the tests play with
npx playwright-core install chromium         # once, or set CHROME_PATH to a local Chrome
npm test                                     # typecheck + data validation + build + browser tests
npx tsx tests/e2e.ts nfl                     # scenarios matching "nfl" (after `npm run build`)
```
The end-to-end tests serve the built site with `vite preview` (API on an in-memory SQLite) and drive it in headless Chromium at phone size (NBA full game, stage ramp, reduced motion,
NFL, making + sharing + playing a custom MLB game, the daily game, players served from the database, the no-server and
scores-API-down fallbacks, theme switching, every sound rendered offline). Screenshots land in `test-results/`.
GitHub Actions downloads the sources (cached weekly), builds the data and runs `npm test` on every push and pull request.

## Files
- `src/core/`: `engine.ts` (rules, teammate graph, scoring, seeded RNG; no DOM, runs in Node), `flags.ts`, `leaderboard.ts`,
  `api.ts` (server client), `shared.ts` (board ids and custom-game rules shared with the server).
- `server/`: API, database, migrations, `sports.ts` (loads sport data into the database), production entry (see above).
- `src/sports/`: `index.ts` catalog (config loaders + data from the API), `registry.ts` (`defineSport`, `buildSport`), one config per sport.
- `tools/`: data fetch/build scripts (`fetch-*.sh`, `build-*.ts`, shared helpers in `lib.ts`) and `validate.ts`.
- `data/` (git-ignored): `raw/` downloads, `sports/*.json` built data, local SQLite databases.
- `src/ui/`: `app.ts` boot, `start.ts` start screen, `play.ts` game flow + input, `render.ts` play screen,
  `anim.ts` count-ups/split-flap, `presentation.ts` theme/vocabulary/sounds, `mobile.ts` keyboard + audio unlock,
  `create.ts` the make-a-game screen.
  Add `?debug` to the URL to expose `window.__pg()` for tests.
- `src/audio/sound.ts`, `sounds.html` + `src/sound-board.ts`: synthesized sound kit and sound board.
- `src/themes/`: per-sport themes (TS + CSS).
- `tools/`: data fetch/build scripts and the validator.
