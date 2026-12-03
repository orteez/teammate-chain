# 7. NBA data is generated from Basketball-Reference CSVs

- Status: Accepted (output location changed by [ADR 21](0021-sport-data-in-the-database.md))
- Date: 2026-12-01

## Context
A hand-written list (233 players) made the anchor premise unplayable for most players. Every player since 1946-47 is needed.

## Decision
- `tools/fetch-nba.sh` downloads CSVs republished at github.com/sumitrodatta/bball-reference-datasets into `data/raw/`.
- `tools/build-nba.js` generates `js/sports/nba.js`: NBA + BAA only (ABA excluded), per-team rows only (no `2TM`/`TOT`),
  seasons sorted chronologically while keeping in-season trade order.
- Tiers come from a fame score (All-Star, All-NBA, MVP shares, Hall of Fame, win shares, games), ranked within each
  player's era, with guardrails (multi-time All-Stars are never deep cuts).
- The generated file is committed; `data/raw/` is not (it is re-downloadable).

## Consequences
- The game works without running the pipeline.
- Data refresh is three commands (fetch, build, validate).
- Attribution to Basketball-Reference is kept in the generated file header and README.
