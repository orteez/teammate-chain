# 20. Six-player games, Unlimited, and Default / Hardcore clues

- Status: Accepted (changes the clue ramp of ADR 5/6: stages no longer change what the card shows)
- Date: 2026-12-02

## Context
Games ran until the anchor's notable teammates ran out (often 50–300 with the full NFL/MLB data), so a "complete" game
was out of reach, and the clue ramp (years, then position, then order disappearing; paid hints; initials) was hard
to read. Players asked for a short main game, an endless mode, and two clear clue levels.

## Decision
- **Length:** the main game is `GAME_LENGTH` = 6 levels; finishing pays 1,000 per life left (× multipliers).
  **Unlimited** (`length: null`) never caps: when the anchor has no unseen teammates, `switchAnchor()` picks a new
  anchor from the same era (preferring one with plenty of unseen teammates) and the level is flagged `newAnchor`, which the UI
  introduces before play continues.
- **Clues** (`Difficulty`): *Default* shows teams with years and position on every level (shared team outlined in
  the first stage). *Hardcore* shows team names only (no codes, years, position or stint count) and pays ×1.5.
  Team order is always the career order. No hints, never initials.
- Stages still set the clock and which tiers can come up.
- Leaderboards are split by era × length × clues: `<sport>:<era>:<classic|unlimited>:<default|hardcore>`. Entries store
  `correct` (players named) and boards show it next to the points; ties on points rank by `correct`.
  The server rejects more than 6 levels on classic boards and checks scores against the board's multiplier.
- Daily games are 6 players with default clues. Custom games store a difficulty and end when their list runs out.

## Consequences
- Scores on the old `<sport>:<era>` boards are no longer shown (those ids are not accepted any more).
- Migration `002_scores_correct` adds the column; older rows show 0 correct.
