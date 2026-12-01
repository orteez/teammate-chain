# 11. Per-sport themes

- Status: Accepted
- Date: 2026-12-01

## Context
Each sport should feel different (hardwood vs turf), while the engine and UI stay shared.

## Decision
- A theme is registered with `PG.registerTheme` (`js/themes/<id>.js` + `css/themes/<id>.css`) and selected by the sport's `theme`.
- Interface: `bodyClass`, `mount/unmount` (background and decor), `countdownHTML(n)`, `shot(kind, ctx)` cut-scene
  calling `ctx.onContact` at impact so sounds sync, and a `sounds` map.
- Missing pieces fall back to the plain arena theme. Shared animation helpers live in `PG.themeKit`.
- All decorative motion is disabled under `prefers-reduced-motion`.

## Consequences
- Basketball and football themes exist; baseball and hockey follow the same pattern.
