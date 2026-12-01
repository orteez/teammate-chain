# 3. Sport-agnostic engine with pluggable sport data

- Status: Accepted
- Date: 2026-12-01

## Context
The game started as NBA-only but must support NFL, MLB and NHL with the same rules.

## Decision
- `js/engine.js` contains all game rules and knows nothing about any sport or the DOM.
- Each sport registers itself with `PG.registerSport({...})` in `js/sports/<id>.js`:
  - `teams`: code → `{ name, colors }`
  - `rawPlayers`: one compact string per player: `"Full Name|POS|TIER|TEAM:from-to,TEAM:from-to|alias;alias"`
  - optional vocabulary and tuning: `positions`, `seasonSpan`, `labels`, `speedTiers`, `missOutcomes`, `sounds`,
    `minTeammates`, `theme`.
- Season keys are integers and must be consistent within a sport (NBA/NHL: the year the season ends; NFL/MLB: calendar year).
- `tools/validate.js` checks every sport (team codes, tiers, aliases, playable eras) and simulates games.

## Consequences
- Adding a sport is data + vocabulary, not code.
- The compact string format is easy to hand-edit and diff, and is also the output of generators (`tools/build-nba.js`).
