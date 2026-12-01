# 5. Every level is a teammate of one anchor player

- Status: Accepted (supersedes the original "chain" design)
- Date: 2026-12-01

## Context
The first version chained players: each level was a teammate of the *previous* answer. The intended game is different:
one player is picked, and every level is someone who played with *that* player.

## Decision
- `Game.start()` picks one anchor; `nextLevel()` always draws from the anchor's unused teammates.
- Only "notable" teammates (tier ≤ 3) can be mystery players; deep cuts (tier 4) are still accepted as typed answers.
- Famous teammates come first; obscurity rises with the in-game stage.
- Naming every notable teammate ends the game with a completion bonus.
- A different teammate who matches everything shown on screen is accepted as correct.

## Consequences
- Game length = the anchor's notable-teammate count, so anchors need a minimum (`MIN_TEAMMATES`, overridable per sport).
- Small datasets produce short games (see ADR 12).
