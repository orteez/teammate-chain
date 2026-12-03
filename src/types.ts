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

/** What a sport file passes to defineSport(). */
export interface SportDef {
  id: string;
  name: string;
  emoji: string;
  theme?: string;
  comingSoon?: boolean;
  teams: Record<string, Team>;
  /** "Full Name|POS|TIER|TEAM:from-to,TEAM:from-to|alias;alias" */
  rawPlayers: string[];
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

export interface Sport extends Omit<SportDef, 'rawPlayers' | 'seasonSpan' | 'teamName' | 'teamColors'> {
  players: Player[];
  seasonSpan: (from: number, to: number) => string;
  teamName: (code: string, year?: number) => string;
  teamColors: (code: string, year?: number) => Colors;
}
