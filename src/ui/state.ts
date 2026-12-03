/** Mutable UI state shared across the UI modules. */
import type { Difficulty, Game, Length } from '../core/engine';
import type { Flags } from '../core/flags';
import type { Leaderboard } from '../core/leaderboard';
import { eraBoardId, type CustomGame } from '../core/shared';
import { ARENA, type Theme } from '../themes/themes';
import type { Sport } from '../types';

/** What the next game is: an era game, today's daily, or a player-made custom game. */
export type Play = { kind: 'era' } | { kind: 'daily'; day: string } | { kind: 'custom'; game: CustomGame };

export const state = {
  sportId: 'nba',
  modeId: 'modern',
  /** 6 players or unlimited (era games). */
  length: 'classic' as Length,
  /** Default (years + position) or hardcore (team names only). */
  difficulty: 'default' as Difficulty,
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
  /** The server API is reachable (online leaderboards, daily boards shared by everyone, custom games). */
  online: false,
  play: { kind: 'era' } as Play,
  /** What the game in progress is (fixed at start: the start screen may change `play` meanwhile). */
  gamePlay: { kind: 'era' } as Play,
  /** One-off message on the start screen (e.g. a broken custom-game link). */
  notice: '',
};

/** The loaded sport (always set after boot). */
export const sport = (): Sport => state.sport!;
/** The game in progress (set once a game has started). */
export const game = (): Game => state.game!;
export function boardId(play: Play = state.play): string {
  if (play.kind === 'daily') return `daily:${state.sportId}:${play.day}`;
  if (play.kind === 'custom') return `custom:${play.game.code}`;
  return eraBoardId(state.sportId, state.modeId, state.length, state.difficulty);
}

/** Today's daily result in this browser (one attempt per sport per day). */
export interface DailyRecord {
  started: boolean;
  score?: number;
  level?: number;
  correct?: number;
  rank?: number | null;
  total?: number;
  grid?: string;
}
export const dailyKey = (sportId: string, day: string) => `daily:${sportId}:${day}`;
