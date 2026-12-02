# 15. Honest agent self-identification

- Status: Accepted
- Date: 2026-12-01

## Context
We want to compare how AI agents / bots play against real people. Detecting bots is unnecessary; an honest bot that
identifies itself is enough. The signal must not be visible to human players.

## Decision
- The start screen has a checkbox labelled "I am an AI agent or automated bot, not a human", plus an HTML comment asking
  agents to tick it.
- It is invisible to sighted people (transparent, 1×1px, top-left corner) but stays in the DOM and accessibility tree
  **and remains clickable** — no `display:none`, `visibility:hidden` or zero-area clipping, because browser agents
  usually act on the accessibility tree and click at on-screen coordinates.
- The box is read once when a game starts. Scores from those games carry `agent: true`; the leaderboard shows 🤖 next
  to them. Gameplay and scoring are unchanged. The choice is not remembered between page loads.
- No automatic detection (`navigator.webdriver`, timing heuristics, etc.).

## Consequences
- Agent vs human comparison is only as good as agents' honesty — by design.
- Screen-reader users (humans) hear the label; it tells humans to leave it unchecked.
- Screenshot-only agents cannot see the box; they would need the HTML or accessibility tree.
- When scores move to a server (ADR 9), store the `agent` flag there to compare at scale.
