# 1. Record architecture decisions

- Status: Accepted
- Date: 2026-12-01

## Context
The game grew quickly through many design changes (chain → single anchor, hand-made → generated data, generic → themed UI).
The reasons behind those choices live only in chat history.

## Decision
Keep Architecture Decision Records in `docs/adr/`, one numbered Markdown file per decision, using
Status / Context / Decision / Consequences. Superseded ADRs stay in place and link to their replacement.

## Consequences
- New contributors (human or AI) can see *why* the code is shaped the way it is.
- Any change that reverses an ADR should add a new ADR that supersedes it.
