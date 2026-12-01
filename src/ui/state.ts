/** Mutable UI state shared across the UI modules. */
import type { Game } from '../core/engine';
import type { Flags } from '../core/flags';
import type { Leaderboard } from '../core/leaderboard';
import { ARENA, type Theme } from '../themes/themes';
import type { Sport } from '../types';

export const state = {
  sportId: 'nba',
  modeId: 'modern',
  sport: null as Sport | null,
  game: null as Game | null,
  theme: ARENA as Theme,
  /** true between levels: clock paused, input locked */
  busy: false,
  muted: false,
  /** The player ticked the hidden "I am an AI agent" box (honest self-identification, no detection). */
  isAgent: false,
  flags: null as unknown as Flags,
  leaderboard: null as unknown as Leaderboard,
};

/** The loaded sport (always set after boot). */
export const sport = (): Sport => state.sport!;
/** The game in progress (set once a game has started). */
export const game = (): Game => state.game!;
export const boardId = () => `${state.sportId}:${state.modeId}`;
