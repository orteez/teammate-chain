/*
 * Database connection (see ADR 16). One schema, two backends, picked by DATABASE_URL:
 *
 *   DATABASE_URL=postgres://user:pass@host:5432/db   -> Postgres (node-postgres pool)
 *   DATABASE_URL=sqlite:data/app.db                  -> SQLite file (Node's built-in node:sqlite)
 *   DATABASE_URL=sqlite::memory:                     -> SQLite in memory (tests)
 *   unset                                            -> sqlite:data/app.db
 *
 * All queries go through Kysely, so the app code is the same on both.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Kysely, PostgresDialect, SqliteDialect, type Generated, type SqliteDatabase } from 'kysely';
import pg from 'pg';
import { migrate } from './migrations';

export interface ScoresTable {
  id: Generated<number>;
  board: string;
  name: string;
  score: number;
  level: number;
  streak: number;
  /** Players named correctly. */
  correct: number;
  anchor: string | null;
  /** 1 = self-identified AI agent run (ADR 15). Integers, not booleans, so both backends agree. */
  agent: number;
  /** Anonymous per-browser id; one entry per board per client on daily boards. */
  client_id: string | null;
  /** ISO 8601 text (sorts the same on both backends). */
  created_at: string;
}

export interface GamesTable {
  code: string;
  sport: string;
  title: string;
  creator: string;
  /** JSON: CustomGameConfig */
  config: string;
  created_at: string;
  plays: Generated<number>;
}

/** One row per sport: which data version is loaded, and its teams. */
export interface SportsTable {
  id: string;
  /** Content hash from the data build (tools/lib.ts writeSportData). */
  version: string;
  /** JSON: Record<code, Team> */
  teams: string;
  source: string;
  imported_at: string;
}

export interface PlayersTable {
  sport: string;
  /** Position in the sport's list = the player id the client uses. */
  idx: number;
  name: string;
  pos: string;
  tier: number;
  /** "TEAM:from-to,TEAM:year" */
  stints: string;
  /** "alias;alias" */
  aliases: string;
}

export interface Schema {
  scores: ScoresTable;
  games: GamesTable;
  sports: SportsTable;
  players: PlayersTable;
}

export type Db = Kysely<Schema> & { kind: 'sqlite' | 'postgres' };

/** node:sqlite speaks a slightly different API than better-sqlite3, which Kysely's SqliteDialect expects. */
function nodeSqlite(file: string): SqliteDatabase {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA busy_timeout = 5000');
  return {
    close: () => db.close(),
    prepare(sql) {
      const st = db.prepare(sql);
      type Param = null | number | bigint | string | Uint8Array;
      const args = (p: ReadonlyArray<unknown>) => p.map((v) => (typeof v === 'boolean' ? Number(v) : v)) as Param[];
      return {
        // Statements that return rows have result columns (SELECT, or anything with RETURNING).
        reader: (st as unknown as { columns(): unknown[] }).columns().length > 0,
        all: (p) => st.all(...args(p)),
        run: (p) => st.run(...args(p)),
        iterate: (p) => (st as unknown as { iterate(...a: Param[]): IterableIterator<unknown> }).iterate(...args(p)),
      };
    },
  };
}

export function describeUrl(url: string): string {
  return /^postgres(ql)?:/.test(url) ? url.replace(/\/\/[^@/]*@/, '//***@') : url;
}

export async function openDb(url = process.env.DATABASE_URL || 'sqlite:data/app.db'): Promise<Db> {
  let db: Kysely<Schema>;
  let kind: Db['kind'];
  if (/^postgres(ql)?:/.test(url)) {
    kind = 'postgres';
    db = new Kysely<Schema>({ dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: url, max: 10 }) }) });
  } else {
    kind = 'sqlite';
    const file = url.replace(/^sqlite:/, '') || 'data/app.db';
    db = new Kysely<Schema>({ dialect: new SqliteDialect({ database: nodeSqlite(file) }) });
  }
  await migrate(db, kind);
  return Object.assign(db, { kind });
}
