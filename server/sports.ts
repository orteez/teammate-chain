/*
 * Sport data in the database (ADR 21).
 *
 * tools/build-<id>.ts writes data/sports/<id>.json (in the Docker build, or locally with `npm run data`).
 * On startup the server imports each file whose version differs from what the database holds, replacing that
 * sport's players in one transaction. GET /api/sports/:id serves it back to the browser.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { SportData } from '../src/types';
import type { Db } from './db';

export const SPORTS_DIR = process.env.SPORTS_DIR || 'data/sports';

interface SportFile extends SportData {
  source?: string[];
}

const BATCH = 500;

/** Import data/sports/*.json into the database where the version changed. Returns what was imported. */
export async function importSports(db: Db, dir = SPORTS_DIR): Promise<string[]> {
  if (!fs.existsSync(dir)) {
    console.warn(`No sport data in ${dir} (run \`npm run data\`). Sports already in the database are still served.`);
    return [];
  }
  const done: string[] = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const data = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as SportFile;
    if (!/^[a-z]{2,4}$/.test(data.id) || !Array.isArray(data.players)) throw new Error(`${file}: not a sport data file`);
    const have = await db.selectFrom('sports').select('version').where('id', '=', data.id).executeTakeFirst();
    if (have?.version === data.version) continue;
    const t0 = Date.now();
    await db.transaction().execute(async (tx) => {
      await tx.deleteFrom('players').where('sport', '=', data.id).execute();
      await tx.deleteFrom('sports').where('id', '=', data.id).execute();
      const rows = data.players.map((line, idx) => {
        const [name, pos, tier, stints, aliases] = line.split('|');
        return { sport: data.id, idx, name, pos: pos || '', tier: Number(tier) || 3, stints, aliases: aliases || '' };
      });
      for (let i = 0; i < rows.length; i += BATCH) await tx.insertInto('players').values(rows.slice(i, i + BATCH)).execute();
      await tx
        .insertInto('sports')
        .values({ id: data.id, version: data.version, teams: JSON.stringify(data.teams), source: (data.source || []).join('\n'), imported_at: new Date().toISOString() })
        .execute();
    });
    console.log(`Loaded ${data.id} data ${data.version} into the database: ${data.players.length} players (${Date.now() - t0} ms)`);
    done.push(data.id);
  }
  return done;
}

/** Reads sport data back out of the database, cached in memory per version (the JSON is ~1-2 MB). */
export class SportStore {
  private cache = new Map<string, { version: string; body: string }>();
  constructor(private db: Db) {}

  async version(id: string): Promise<string | null> {
    const row = await this.db.selectFrom('sports').select('version').where('id', '=', id).executeTakeFirst();
    return row?.version ?? null;
  }

  /** The sport as JSON text (SportData), or null if it isn't loaded. */
  async json(id: string): Promise<{ version: string; body: string } | null> {
    const version = await this.version(id);
    if (!version) return null;
    const hit = this.cache.get(id);
    if (hit?.version === version) return hit;
    const sport = await this.db.selectFrom('sports').select(['teams']).where('id', '=', id).executeTakeFirstOrThrow();
    const players = await this.db
      .selectFrom('players')
      .select(['name', 'pos', 'tier', 'stints', 'aliases'])
      .where('sport', '=', id)
      .orderBy('idx')
      .execute();
    const data: SportData = {
      id,
      version,
      teams: JSON.parse(sport.teams),
      players: players.map((p) => `${p.name}|${p.pos}|${p.tier}|${p.stints}${p.aliases ? `|${p.aliases}` : ''}`),
    };
    const entry = { version, body: JSON.stringify(data) };
    this.cache.set(id, entry);
    return entry;
  }
}
