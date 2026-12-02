# 2. Static, build-free web app

- Status: Superseded by [ADR 14](0014-typescript-and-vite.md)
- Date: 2026-12-01

## Context
The game is a single-player browser game. We want it to open by double-clicking `index.html`, host anywhere static
(GitHub Pages, Netlify), and stay easy to change without a toolchain.

## Decision
- Plain HTML/CSS/JavaScript. No framework, bundler, or npm dependencies for the game itself.
- Classic `<script>` tags (not ES modules, which are blocked on `file://`) sharing one global namespace, `window.PG`.
- Each file is wrapped in an IIFE and also exports via `module.exports` when present, so pure logic (`engine.js`,
  sport data) runs under Node for tooling and tests.
- Load order in `index.html` matters: registry → sport data → engine → sound → themes → leaderboard → UI.

## Consequences
- Zero install to play or develop; hosting is copying files.
- No type checking or tree-shaking. The NBA data file (~270 KB) is shipped whole.
- Node tooling (`tools/`) may use npm packages (e.g. Playwright for tests) without affecting the game.
