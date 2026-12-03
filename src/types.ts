/** Shared types for sports data, the engine and themes. */

export interface Stint {
  team: string;
  /** Season keys (NBA/NHL: year the season ends; NFL/MLB: calendar year). */
  from: number;
  to: number;
}

export interface Player {
  id: number;
  name: string;
  pos: string;
  /** 1 icon · 2 star · 3 rotation player · 4 deep cut */
  tier: number;
  stints: Stint[];
  aliases: string[];
}

export type Colors = [bg: string, fg: string];

export interface Team {
  /** Latest name (used when no year is on screen). */
  name: string;
  colors: Colors;
  from?: number;
  to?: number;
  /** Earlier names by season, e.g. [[1937, 2019, 'Washington Redskins'], …]. */
  names?: [from: number, to: number, name: string][];
}

export interface SpeedTier {
  id: string;
  name: string;
  /** Minimum speed (time left / time limit) to land in this tier. */
  min: number;
  color?: string;
  lines: string[];
}

export interface MissOutcome {
  name: string;
  lines: string[];
}

export type MissReason = 'timeout' | 'skip';

export interface SportLabels {
  start: string;
  shoot: string;
  wrong: string;
}

/** A sport's hand-written config (src/sports/<id>.ts): vocabulary, theme, display helpers. */
export interface SportConfig {
  id: string;
  name: string;
  emoji: string;
  theme?: string;
  comingSoon?: boolean;
  positions?: Record<string, string>;
  labels?: Partial<SportLabels>;
  speedTiers?: SpeedTier[];
  missOutcomes?: Partial<Record<MissReason, MissOutcome>>;
  /** Game moment -> sound name overrides (see audio/sound.ts). */
  sounds?: Record<string, string>;
  /** Minimum notable teammates for an anchor (small datasets lower it). */
  minTeammates?: number;
  seasonSpan?: (from: number, to: number) => string;
  teamName?: (code: string, year?: number) => string;
  teamColors?: (code: string, year?: number) => Colors;
}

/**
 * A sport's generated data (teams + players): built by tools/build-<id>.ts, stored in the database,
 * served by GET /api/sports/<id>.
 */
export interface SportData {
  id: string;
  version: string;
  teams: Record<string, Team>;
  /** "Full Name|POS|TIER|TEAM:from-to,TEAM:from-to|alias;alias" */
  players: string[];
}

export interface Sport extends Omit<SportConfig, 'seasonSpan' | 'teamName' | 'teamColors'> {
  teams: Record<string, Team>;
  /** Data version (changes when the data is rebuilt). */
  version: string;
  players: Player[];
  seasonSpan: (from: number, to: number) => string;
  teamName: (code: string, year?: number) => string;
  teamColors: (code: string, year?: number) => Colors;
}
