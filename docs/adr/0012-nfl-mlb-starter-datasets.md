# 12. Hand-curated NFL and MLB starter datasets

- Status: Accepted (expected to be superseded by generated datasets)
- Date: 2026-12-01

## Context
NFL and MLB were wanted quickly with "a small number of teams/players".

## Decision
- ~70 players each, hand-written and clustered around a few franchises so players connect; all teams defined.
- `minTeammates: 6` for these sports.

## Consequences
- Short games; only Modern and All-Time eras are playable.
- Data was written from memory and may contain errors, especially 2025 transactions.
- Planned replacement: generate from open datasets (Lahman database for MLB, nflverse rosters for NFL) like the NBA pipeline.
