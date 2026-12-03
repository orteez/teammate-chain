/* Data access: every query the API makes. Backend-neutral (Kysely), see db.ts. */
import { randomInt } from 'node:crypto';
import type { CustomGame } from '../src/core/shared';
import type { Db } from './db';

export interface ScoreRow {
  id: number;
  name: string;
  score: number;
  level: number;
  streak: number;
  correct: number;
  anchor?: string;
  agent?: boolean;
  date: string;
}

export interface NewScore {
  name: string;
  score: number;
  level: number;
  streak: number;
  correct: number;
  anchor: string | null;
  agent: boolean;
  clientId: string | null;
}

const toEntry = (r: { id: number; name: string; score: number; level: number; streak: number; correct: number; anchor: string | null; agent: number; created_at: string }): ScoreRow => ({
  id: Number(r.id),
  name: r.name,
  score: Number(r.score),
  level: Number(r.level),
  streak: Number(r.streak),
  correct: Number(r.correct),
  anchor: r.anchor ?? undefined,
  agent: Number(r.agent) === 1 || undefined,
  date: r.created_at,
});

export class Store {
  constructor(readonly db: Db) {}

  async topScores(board: string, limit: number): Promise<ScoreRow[]> {
    const rows = await this.db
      .selectFrom('scores')
      .select(['id', 'name', 'score', 'level', 'streak', 'correct', 'anchor', 'agent', 'created_at'])
      .where('board', '=', board)
      .orderBy('score', 'desc')
      .orderBy('correct', 'desc')
      .orderBy('created_at', 'asc')
      .orderBy('id', 'asc')
      .limit(limit)
      .execute();
    return rows.map(toEntry);
  }

  /** Rank = 1 + entries with a higher score (ties share a rank). */
  async rankOf(board: string, score: number): Promise<{ rank: number; total: number }> {
    const r = await this.db
      .selectFrom('scores')
      .select((eb) => [eb.fn.countAll<string | number>().as('total'), eb.fn.sum<string | number | null>(eb.case().when('score', '>', score).then(1).else(0).end()).as('above')])
      .where('board', '=', board)
      .executeTakeFirstOrThrow();
    return { rank: Number(r.above ?? 0) + 1, total: Number(r.total) };
  }

  async hasEntry(board: string, clientId: string): Promise<boolean> {
    const r = await this.db.selectFrom('scores').select('id').where('board', '=', board).where('client_id', '=', clientId).executeTakeFirst();
    return !!r;
  }

  async addScore(board: string, s: NewScore): Promise<number> {
    const r = await this.db
      .insertInto('scores')
      .values({ board, name: s.name, score: s.score, level: s.level, streak: s.streak, correct: s.correct, anchor: s.anchor, agent: s.agent ? 1 : 0, client_id: s.clientId, created_at: new Date().toISOString() })
      .returning('id')
      .executeTakeFirstOrThrow();
    return Number(r.id);
  }

  async createGame(g: Omit<CustomGame, 'code' | 'createdAt' | 'plays'>): Promise<CustomGame> {
    const { sport, title, creator, ...config } = g;
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = newCode();
      const createdAt = new Date().toISOString();
      try {
        await this.db.insertInto('games').values({ code, sport, title, creator, config: JSON.stringify(config), created_at: createdAt }).execute();
        return { ...g, code, createdAt, plays: 0 };
      } catch (e) {
        if (attempt === 4 || !/unique|duplicate/i.test(String((e as Error).message))) throw e;
      }
    }
    throw new Error('unreachable');
  }

  async getGame(code: string): Promise<CustomGame | null> {
    const r = await this.db.selectFrom('games').selectAll().where('code', '=', code).executeTakeFirst();
    if (!r) return null;
    return { ...JSON.parse(r.config), code: r.code, sport: r.sport, title: r.title, creator: r.creator, createdAt: r.created_at, plays: Number(r.plays) };
  }

  async countPlay(code: string) {
    await this.db.updateTable('games').set((eb) => ({ plays: eb('plays', '+', 1) })).where('code', '=', code).execute();
  }
}

// Short share codes, no look-alike characters (0/o, 1/l/i).
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export function newCode(len = 8): string {
  let s = '';
  for (let i = 0; i < len; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return s;
}
