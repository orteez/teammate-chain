/*
 * Rules shared by the browser and the server (no DOM, no Node APIs):
 * leaderboard ids, custom-game configs and their validation.
 */
import type { Player } from '../types';
import { CUSTOM_MODE, DAILY_MODE, DIFFICULTIES, GAME_LENGTH, LIVES, MAX_LIVES, MODES, isDifficulty, type Difficulty, type Length, type Mode } from './engine';

export const SPORT_IDS = ['nba', 'nfl', 'mlb', 'nhl'] as const;
export const NAME_MAX = 16;

/**
 * Leaderboard ids:
 *   "<sport>:<era>:<length>:<difficulty>"   all-time boards        nba:modern:classic:default, nfl:alltime:unlimited:hardcore
 *   "daily:<sport>:<day>"                   one per sport per day  daily:nba:2026-12-02   (6 players, default clues)
 *   "custom:<code>"                         one per custom game    custom:k7x2mq9d
 * `maxLevel` is the most levels such a game can have (null = no limit), for the server's score check.
 */
export type Board =
  | { kind: 'era'; sport: string; mode: Mode; length: Length; difficulty: Difficulty; mult: number; maxLevel: number | null }
  | { kind: 'daily'; sport: string; day: string; mode: Mode; mult: number; maxLevel: number }
  | { kind: 'custom'; code: string; mode: Mode };

export const eraBoardId = (sport: string, mode: string, length: Length, difficulty: Difficulty) => `${sport}:${mode}:${length}:${difficulty}`;

export function parseBoard(id: string): Board | null {
  let m = /^([a-z]{2,4}):([a-z]+):(classic|unlimited):([a-z]+)$/.exec(id);
  if (m && (SPORT_IDS as readonly string[]).includes(m[1])) {
    const mode = MODES.find((x) => x.id === m![2]);
    const length = m[3] as Length;
    const difficulty = m[4];
    if (!mode || !isDifficulty(difficulty)) return null;
    return { kind: 'era', sport: m[1], mode, length, difficulty, mult: mode.mult * DIFFICULTIES[difficulty].mult, maxLevel: length === 'classic' ? GAME_LENGTH : null };
  }
  m = /^daily:([a-z]{2,4}):(\d{4}-\d{2}-\d{2})$/.exec(id);
  if (m && (SPORT_IDS as readonly string[]).includes(m[1])) return { kind: 'daily', sport: m[1], day: m[2], mode: DAILY_MODE, mult: DAILY_MODE.mult, maxLevel: GAME_LENGTH };
  m = /^custom:([a-z0-9]{6,12})$/.exec(id);
  if (m) return { kind: 'custom', code: m[1], mode: CUSTOM_MODE };
  return null;
}

// ---------- custom games ----------
export const CLOCKS = {
  relaxed: { label: 'Relaxed', note: '1.5× time', scale: 1.5 },
  normal: { label: 'Normal', note: 'Standard clock', scale: 1 },
  blitz: { label: 'Blitz', note: '0.6× time', scale: 0.6 },
} as const;
export type Clock = keyof typeof CLOCKS;

export interface CustomGameConfig {
  /** playerKey() of the anchor */
  anchor: string;
  /** playerKey()s of the teammates that can come up */
  pool: string[];
  lives: number;
  clock: Clock;
  /** Clues shown (older games without it are 'default'). */
  difficulty?: Difficulty;
}

export interface CustomGame extends CustomGameConfig {
  code: string;
  sport: string;
  title: string;
  creator: string;
  createdAt: string;
  plays: number;
}

export const POOL_MIN = 3;
export const POOL_MAX = 400;
export const TITLE_MAX = 60;

/**
 * A stable reference to a player that survives regenerating the data (ids are array indexes and shift):
 * name plus where and when the career started.
 */
export const playerKey = (p: Player) => `${p.name}|${p.stints[0].team}:${p.stints[0].from}`;

/** Trim, drop control characters, cap length. */
export function cleanText(s: unknown, max: number): string {
  return String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

type Ok<T> = { ok: true; value: T };
type Err = { ok: false; error: string };

export function validateCustomGame(input: any): Ok<Omit<CustomGame, 'code' | 'createdAt' | 'plays'>> | Err {
  if (!input || typeof input !== 'object') return { ok: false, error: 'Expected a JSON object' };
  const sport = String(input.sport);
  if (!(SPORT_IDS as readonly string[]).includes(sport)) return { ok: false, error: 'Unknown sport' };
  const key = (k: unknown) => typeof k === 'string' && k.length > 3 && k.length <= 100 && k.includes('|');
  if (!key(input.anchor)) return { ok: false, error: 'Pick a starting player' };
  if (!Array.isArray(input.pool) || !input.pool.every(key)) return { ok: false, error: 'Bad teammate list' };
  const pool = [...new Set(input.pool as string[])].filter((k) => k !== input.anchor);
  if (pool.length < POOL_MIN) return { ok: false, error: `Pick at least ${POOL_MIN} teammates` };
  if (pool.length > POOL_MAX) return { ok: false, error: `Pick at most ${POOL_MAX} teammates` };
  const lives = Number(input.lives ?? LIVES);
  if (!Number.isInteger(lives) || lives < 1 || lives > MAX_LIVES) return { ok: false, error: `Lives must be 1–${MAX_LIVES}` };
  const clock = String(input.clock ?? 'normal') as Clock;
  if (!(clock in CLOCKS)) return { ok: false, error: 'Unknown clock setting' };
  const difficulty = input.difficulty ?? 'default';
  if (!isDifficulty(difficulty)) return { ok: false, error: 'Unknown difficulty' };
  const creator = cleanText(input.creator, NAME_MAX) || 'Anonymous';
  const title = cleanText(input.title, TITLE_MAX) || `${String(input.anchor).split('|')[0]}'s teammates`;
  return { ok: true, value: { sport, title, creator, anchor: input.anchor, pool, lives, clock, difficulty } };
}
