# 13. Sports are feature-flagged

- Status: Accepted
- Date: 2026-12-01

## Context
Sports reach different levels of readiness (full NBA history, NFL/MLB starter sets, NHL with no data).
We want to ship or hide a sport without deleting code, and let testers try unreleased sports on the live site.

## Decision
- `js/flags.js` holds default flags, one per sport: `sport.<id>`. A sport appears only when its flag is explicitly `true`,
  so new sports are hidden until switched on. Defaults today: NBA, NFL, MLB on; NHL off.
- Testers override flags per browser with `?flags=sport.nhl,-sport.mlb` (remembered in localStorage) and clear them
  with `?flags=reset`. A note on the start screen shows active overrides.
- A flagged-on sport without data shows as "Coming soon"; flagged-off sports are not shown at all.
  With one visible sport, the sport picker is hidden.
- Flags are client-side only. Disabled sports' data still ships in the page.

## Consequences
- Releasing a sport is a one-line change in `js/flags.js`.
- Flags are not a security boundary: anyone can enable a hidden sport via the URL. Use a server-side flag service
  if a sport must stay truly private.
