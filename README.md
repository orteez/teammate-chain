# Teammate Chain

A fast, score-based sports trivia game. One random player is picked and revealed. Every level hides someone
who **played with that player** (at least one season on the same team) and shows only the teams the mystery
player was on. Type the name before the points drain away. Name every teammate for a completion bonus
(1,000 per remaining life).

**Run it:**
```sh
npm install
npm start          # dev server + opens the game in your browser (http://localhost:5173)
npm run build      # static site in dist/ (deploy that folder anywhere, e.g. Fly.io)
npm run preview    # serve the built dist/ locally
```
TypeScript + Vite, no UI framework (see ADR 14). Each sport's data is its own chunk and loads only when picked.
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

Each era has its own leaderboard.

## Scoring
- Each level has a **max score** (`1000 + 250 × (level − 1)`, times the era multiplier), which drains linearly as the clock runs, down to 10% at the buzzer.
- Correct answers in a row build a **combo** (+10% each, up to ×2.0).
- A wrong guess removes **3 seconds** from the clock. Hints cost 25% of the level's points each.
- Running out of time or skipping costs a ❤️. You have three lives.

## Difficulty stages within a game (`STAGES` in `src/core/engine.ts`)
Player tiers come from a fame score (All-Star picks, All-NBA teams, MVP voting, Hall of Fame, win shares, games played),
ranked **within each player's own era**. Tier 1 = icon, 2 = star, 3 = rotation player, 4 = deep cut.
Deep cuts are never the mystery player, but you can still type them as answers.

| Levels | Stage | Mystery player drawn from | Clock | Clue |
|---|---|---|---|---|
| 1–3 | Rookie | icons | 30s | teams + years + position, shared team outlined |
| 4–6 | Starter | + stars | 25s | teams + years + position |
| 7–9 | All-Star | + rotation players | 22s | teams + position (no years) |
| 10–12 | MVP | weighted to rotation players | 18s | teams only |
| 13+ | Hall of Fame | weighted to rotation players | 15s | teams only, order shuffled |

If a different player also fits everything on screen (e.g. two career Celtics with no years shown), that answer is accepted too.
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

## Leaderboard
`src/core/leaderboard.ts` exposes an async `list / qualifies / submit` API. Right now it's backed by `localStorage`
(top 10 per sport, per browser). To make it global, implement the same three methods against your own API
(for example Supabase, Firebase, or a small server) and assign the new object to `PG.leaderboard`. The game code doesn't change.
A real online board will also need server-side validation, because client-reported scores can be faked.

## Adding a sport (NFL / MLB / NHL)
Data files live in `src/sports/<id>.ts` (`export default defineSport({...})`) and are listed in `src/sports/index.ts`.
Fill in `teams` and `rawPlayers`, remove `comingSoon: true`, and turn on its flag in `src/core/flags.ts`:
```js
"Full Name|POS|TIER|TEAM:from-to,TEAM:from-to|Alias;Other alias"
```
- `TIER`: 1 = icon, 2 = star, 3 = rotation player, 4 = deep cut (never a mystery player). Tier controls which players appear at each difficulty stage.
- Two players are teammates if they share a team in at least one season key.
- Optionally override `seasonSpan`, `teamName`, `teamColors` and `positions` (see `nba.js`).

Then run `npm run validate` to check team codes, duplicates and aliases, find isolated players, and simulate 300 full games.

## NFL & MLB (starter sets)
`src/sports/nfl.ts` (~73 players) and `src/sports/mlb.ts` (~67 players) are hand-curated, current through the 2025 season,
clustered around a few franchises (Patriots/Bucs, Colts/Broncos, Chiefs/49ers, Rams/Lions… · Yankees, Red Sox, Cubs,
Dodgers/Angels, Cardinals, Astros…) so players connect. All teams are defined (incl. relocated ones like OAK/SD/STL Raiders/
Chargers/Rams and the Montreal Expos), so careers are accurate even outside the clusters. Season keys are calendar years.

Because the pools are small, `minTeammates: 6` lowers the anchor bar and games are shorter (NFL median ~8 levels,
MLB ~11). Era modes need ≥3 anchors to be playable, so only Modern and All-Time are open for now; older eras unlock
automatically as players are added. Each sport supplies its own vocabulary in its data file:

| | NBA | NFL | MLB |
|---|---|---|---|
| Start / submit | Tip off / Shoot | Kickoff / Snap | Play ball / Swing |
| Speed tiers | Swish · Fast Break · Jumper · Buzzer Beater | Touchdown · First Down · Field Goal · Hail Mary | Home Run · Double · Single · Walk-Off |
| Wrong guess | Brick | Incomplete | Strike |
| Time out / skip | Shot clock violation / Turnover | Delay of game / Fumble | Pitch clock violation / Caught looking |

(`labels`, `speedTiers`, `missOutcomes`, `sounds`, `minTeammates` in `registerSport`.)

## NBA data
`src/sports/nba.ts` is **generated**. It covers every NBA and BAA player since 1946–47 (5,156 players, 74 team codes, ABA excluded),
built from Basketball-Reference data republished at github.com/sumitrodatta/bball-reference-datasets.

To refresh it (for example, mid-season):
```sh
./tools/fetch-nba.sh          # downloads CSVs into data/raw/ (~10 MB)
npx tsx tools/build-nba.ts    # regenerates src/sports/nba.ts
npx tsx tools/validate.ts nba # checks data + simulates games in every era
# or all three: npm run data:nba
```
Teammates are worked out by season: two players count as teammates if they were on the same team in the same season.
A player traded mid-season counts as a teammate of both rosters for that year.
Nicknames people type (Shaq, KD, Magic Johnson, …) are in `ALIASES` in `tools/build-nba.js`.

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
npx playwright-core install chromium         # once, or set CHROME_PATH to a local Chrome
npm test                                     # typecheck + data validation + build + browser tests
npx tsx tests/e2e.ts nfl                     # scenarios matching "nfl" (after `npm run build`)
```
The end-to-end tests serve the built site with `vite preview` and drive it in headless Chromium at phone size (NBA full game, stage ramp, reduced motion,
NFL, MLB, theme switching, every sound rendered offline). Screenshots land in `test-results/`.
GitHub Actions runs `npm test` on every push and pull request.

## Files
- `src/core/`: `engine.ts` (rules, teammate graph, scoring; no DOM, runs in Node), `flags.ts`, `leaderboard.ts`.
- `src/sports/`: `index.ts` catalog (lazy loaders), `registry.ts` (`defineSport`), one data file per sport.
- `src/ui/`: `app.ts` boot, `start.ts` start screen, `play.ts` game flow + input, `render.ts` play screen,
  `anim.ts` count-ups/split-flap, `presentation.ts` theme/vocabulary/sounds, `mobile.ts` keyboard + audio unlock.
  Add `?debug` to the URL to expose `window.__pg()` for tests.
- `src/audio/sound.ts`, `sounds.html` + `src/sound-board.ts`: synthesized sound kit and sound board.
- `src/themes/`: per-sport themes (TS + CSS).
- `tools/`: data fetch/build scripts and the validator.
