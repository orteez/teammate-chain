# 8. Era modes as difficulty

- Status: Accepted
- Date: 2026-12-01

## Context
Older eras are much harder to recall, and the full dataset covers 1947–today.

## Decision
- Modes choose the anchor by career midpoint: Modern (2003+, ×1), Throwback (1983–2002, ×1.25), Old School (1962–1982, ×1.5),
  Vintage (1947–1961, ×2), All-Time (any, ×1.25).
- A mode is playable for a sport only with at least 3 anchors (`MIN_MODE_ANCHORS`); otherwise it is shown disabled.
- Leaderboards are kept per sport per mode.

## Consequences
- Small datasets (NFL/MLB starter sets) currently only offer Modern and All-Time; more data unlocks eras automatically.
