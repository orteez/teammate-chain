# 6. Scoring: draining per-level max, speed tiers, combo

- Status: Accepted
- Date: 2026-12-01

## Context
Pressure should be on answering fast, and the score should make that visible.

## Decision
- Each level has a max: `1000 + 250 × (level − 1)`, times the era multiplier (ADR 8).
- Points drain linearly with the clock down to a 10% floor.
- Where the answer lands on the clock gives a named speed tier (NBA: Swish ≥80%, Fast Break ≥55%, Jumper ≥25%,
  Buzzer Beater); sports may rename tiers.
- Combo: +10% per consecutive correct answer, capped at ×2.0. Each hint costs 25% of the level's points.
- Wrong guess: −3 s. Timeout or skip: lose one of three lives, no points.

## Consequences
- The live points counter, shot-clock gauge and timer ring all show the same quantity.
- Numbers have not been playtested; tune constants at the top of `engine.js`.
