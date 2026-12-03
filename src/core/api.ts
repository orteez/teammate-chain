/*
 * Browser client for the server API (server/app.ts): the online leaderboard and custom games.
 * The app checks /api/health at boot and falls back to LocalLeaderboard when there is no server.
 */
import type { CustomGame, CustomGameConfig } from './shared';
import { LEADERBOARD_SIZE, isDailyBoard, type Leaderboard, type LeaderboardEntry, type SubmitResult } from './leaderboard';

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit & { json?: unknown; timeout?: number }): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), init?.timeout ?? 8000);
  try {
    const res = await fetch('api/' + path, {
      ...init,
      signal: ctl.signal,
      headers: init?.json !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}

/** Is the API there? (Static hosting has no server: then the game keeps scores locally.) */
export async function apiAvailable(): Promise<boolean> {
  try {
    const r = await call<{ ok: boolean }>('health', { timeout: 2500 });
    return r.ok === true;
  } catch {
    return false;
  }
}

/** Anonymous id for this browser: lets the server allow one daily score per player. */
export function clientId(): string {
  const KEY = 'pg:client';
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return 'anon-' + Math.random().toString(36).slice(2, 12);
  }
}

const enc = encodeURIComponent;

export class ApiLeaderboard implements Leaderboard {
  readonly online = true;

  async list(id: string, limit = LEADERBOARD_SIZE): Promise<LeaderboardEntry[]> {
    const r = await call<{ entries: LeaderboardEntry[] }>(`boards/${enc(id)}/scores?limit=${limit}`);
    return r.entries;
  }

  async qualifies(id: string, score: number): Promise<boolean> {
    if (isDailyBoard(id)) return score >= 0;
    if (score <= 0) return false;
    const e = await this.list(id, LEADERBOARD_SIZE);
    return e.length < LEADERBOARD_SIZE || score > e[e.length - 1].score;
  }

  async submit(id: string, entry: Partial<LeaderboardEntry> & { score: number }): Promise<SubmitResult> {
    const r = await call<{ id: number; rank: number; total: number; entries: (LeaderboardEntry & { id: number })[] }>(`boards/${enc(id)}/scores`, {
      method: 'POST',
      json: { ...entry, clientId: clientId(), limit: LEADERBOARD_SIZE },
    });
    return { rank: r.rank, total: r.total, entries: r.entries, entry: r.entries.find((e) => e.id === r.id) };
  }
}

export const createGame = (g: CustomGameConfig & { sport: string; title: string; creator: string }) =>
  call<CustomGame>('games', { method: 'POST', json: g });

export const fetchGame = (code: string) => call<CustomGame>(`games/${enc(code)}`);

export const countPlay = (code: string) => call<{ plays: number }>(`games/${enc(code)}/plays`, { method: 'POST' }).catch(() => null);
