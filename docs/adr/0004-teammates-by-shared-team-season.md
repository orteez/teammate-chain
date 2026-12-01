# 4. Teammates are defined by a shared team-season

- Status: Accepted
- Date: 2026-12-01

## Context
The premise needs "A played with B". Game-level data (box scores) is heavier and not available for every sport/era;
season-level team membership is.

## Decision
Two players are teammates if they appear on the same team in the same season key. The engine builds the teammate
graph once per sport (`buildIndex`, cached on the sport object).

## Consequences
- Simple and available for all sports back to the 1940s.
- Known inaccuracy: a player traded mid-season counts as a teammate of both rosters that season, including players
  he never overlapped with. Documented in the README; game-level data could replace this later.
