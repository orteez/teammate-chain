# 9. Leaderboard behind an async interface, local storage first

- Status: Accepted — the online implementation is in [ADR 16](0016-server-and-database.md)
- Date: 2026-12-01

## Context
A leaderboard was requested "at some point". There is no backend yet.

## Decision
- The UI talks only to `PG.leaderboard` with async `list / qualifies / submit(boardId, entry)`.
- `LocalLeaderboard` implements it with `localStorage` (top 10 per board, per browser). Board id = `<sport>:<mode>`.
- An online implementation replaces the object without touching game code.

## Consequences
- Scores are per-device today.
- An online board will need server-side validation (client scores can be forged) and name filtering.
