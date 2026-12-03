# 18. Player-made custom games with share links

- Status: Accepted
- Date: 2026-12-02

## Context
People want to challenge friends with a game they picked: "name every 2004 Red Sox teammate of David Ortiz".

## Decision
- The create screen picks a sport, an anchor and which of the anchor's teammates can come up (presets: stars,
  all notable, everyone, or hand-picked; 3–400), lives (1/3/5) and clock (relaxed ×1.5, normal, blitz ×0.6).
- The server stores it under an 8-character code (no look-alike characters). The link is `?g=<code>`:
  a query string, so the relative asset paths of the build keep working.
- Players are stored by a stable key (`name|firstTeam:firstSeason`), not by id: ids are array positions and shift
  when the data is regenerated.
- The engine gets `pool`, `lives` and `timeScale` options; custom games score at ×1 and have their own board
  (`custom:<code>`). The server checks scores against that game's lives.

## Consequences
- Games are public to anyone with the link and are never deleted yet; there is no moderation of titles beyond length
  and character filtering.
- A player removed from the data drops out of old games; a game whose anchor disappears shows an error.
