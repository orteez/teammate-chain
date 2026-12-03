# 19. NFL and MLB data generated from nflverse and Lahman

- Status: Accepted (supersedes ADR 12)
- Date: 2026-12-02

## Context
The hand-made starter sets (~70 players each) made short games and only two playable eras.

## Decision
- MLB: `tools/fetch-mlb.sh` downloads the SABR Lahman Database (1871–2025 release) from SABR's Box folder;
  `tools/build-mlb.ts` keeps AL/NL seasons from 1901, uses Baseball-Reference team codes (NYY, BRO, SLB…), orders
  mid-season trades by stint number, and ranks fame by All-Star picks, MVP/Cy Young votes, Hall of Fame, major
  awards and career totals.
- NFL: `tools/fetch-nfl.sh` downloads nflverse season rosters (1920–) and draft picks; `tools/build-nfl.ts` maps
  nflverse's reused and alternate team codes to one readable code per franchise era (e.g. BLC Baltimore Colts,
  BAL Ravens, HOI Houston Oilers) and ranks fame by Pro Bowls, All-Pro, Hall of Fame (a list taken from Wikipedia,
  `tools/curated/nfl-hof.txt`), career AV, seasons and a position weight (QBs are better known than guards).
- Practice squad / cut rows are dropped. One-season deep cuts (tier 4) are left out of the output to keep the chunks
  small (~290 KB / ~240 KB gzipped); they can never be mystery players.
- The generated file is `src/sports/<id>-data.ts` (teams + players); `<id>.ts` keeps the hand-written vocabulary. *(Since ADR 21: generated into git-ignored `data/sports/<id>.json` and stored in the database.)*
  `tools/curated/<id>.txt` keeps the starter set's nicknames and fame floors.
- Teams can carry per-season names (`Team.names`) for renames like Washington.
- The engine computes the teammate graph lazily per player: with 50-man NFL rosters a full graph would be millions of links.

## Consequences
- Every era is playable for all three sports; NFL has ~20.8k players, MLB ~14.6k.
- nflverse lists each player once per season, on his final team, so NFL mid-season trades only count the last team.
- The SABR download uses Box file ids that change with each release; the fetch script says where to update them.
