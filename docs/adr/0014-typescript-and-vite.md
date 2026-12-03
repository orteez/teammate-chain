# 14. TypeScript + Vite, still no UI framework

- Status: Accepted (supersedes ADR 2)
- Date: 2026-12-01

## Context
ADR 2 kept the game build-free: classic scripts sharing a global `window.PG`, opened straight from `index.html`.
That stopped scaling:
- `ui.js` reached ~700 lines with an implicit load order; two bugs (same-name players, reduced-motion reveal skip) were
  the kind types and clearer module boundaries catch earlier.
- Every sport's data loaded up front; full NFL/MLB history would multiply the download for players of one sport.
- The planned online leaderboard needs server-checked scoring, so the engine must be shared between browser and server.

## Decision
- **TypeScript** (strict) for all game code, tools and tests. Shared types in `src/types.ts`.
- **Vite** for the dev server and production build (`dist/`, relative `base: './'` so it deploys anywhere).
- **ES modules** replace `window.PG`. Layout: `src/core` (engine, flags, leaderboard — no DOM), `src/sports`,
  `src/audio`, `src/themes`, `src/ui` (split into boot / start screen / play flow / rendering / animation / mobile).
- **Lazy sport data**: `src/sports/index.ts` is a catalog of `import()` loaders; each sport is its own chunk. *(Since ADR 21 the data comes from the API instead; only each sport's config is a chunk.)*
  The sport picker shows a short blurb instead of player counts so it doesn't need every sport's data.
- **No UI framework.** The UI is a few screens plus hand-tuned animation; a framework adds weight without simplifying
  that. Revisit (Preact) if menus/settings/profiles multiply.
- Tools run with `tsx`; browser tests run against the built site served by `vite preview`.
- Game code is type-checked strictly; tests use a relaxed config (they're mostly DOM code evaluated in the page).

## Consequences
- `npm install` is required to develop; opening `index.html` from disk no longer works (module scripts need a server).
- The engine can be imported by a future server for authoritative scoring.
- File paths in ADRs 3, 7, 9, 10, 11 and 13 moved from `js/…` to `src/…`; the decisions themselves are unchanged.
