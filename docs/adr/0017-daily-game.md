# 17. Daily game: seeded, one shot, a board per day

- Status: Accepted
- Date: 2026-12-02

## Context
A leaderboard is fairer when everyone plays the same game. We want a daily ritual like word games have.

## Decision
- Each sport has a daily game. Its RNG is seeded with `daily:<sport>:<YYYY-MM-DD>` (UTC day), so everyone gets the
  same anchor and the same order of mystery players. Anchors come from careers centred on 1983 or later
  (`DAILY_MODE`, ×1 points), so most players know them.
- One attempt per day: starting the game marks it played in the browser; the server also accepts one score per
  anonymous client id per daily board (unique index).
- Board id `daily:<sport>:<day>`. Every daily score is submitted (not just the top 10), so players see their rank
  ("#37 of 120"). The server accepts today's and yesterday's boards only (games that cross midnight).
- The end screen offers a shareable result with a 🟩/🟥 grid instead of "Run it back".

## Consequences
- Clearing storage allows a second local try, but not a second score from the same client id;
  a determined cheater can still use a new browser. Accounts would fix that.
- Changing the data (new players, tiers) changes that day's game for people who haven't played yet.
