/* Helpers shared by the data builders (tools/build-*.ts). */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type Row = Record<string, string>;
export type Colors = [string, string];

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFUNCT: Colors = ['#4a4a4a', '#e8e8e8'];

export function parseCSV(text: string): Row[] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); // BOM
  const rows: string[][] = [];
  let row: string[] = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else q = false;
      } else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [header, ...body] = rows;
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

export const readCSV = (file: string): Row[] => {
  if (!fs.existsSync(file)) throw new Error(`Missing ${path.relative(ROOT, file)} — run the matching tools/fetch-*.sh first`);
  return parseCSV(fs.readFileSync(file, 'utf8'));
};

export interface Season { team: string; season: number; order: number }
export interface StintOut { team: string; from: number; to: number }

/** Sort seasons (keeping in-season order) and merge consecutive seasons on one team into stints. */
export function toStints(seasons: Season[]): StintOut[] {
  seasons.sort((a, b) => a.season - b.season || a.order - b.order);
  const stints: StintOut[] = [];
  for (const { team, season } of seasons) {
    const last = stints[stints.length - 1];
    if (last && last.team === team && (season === last.to || season === last.to + 1)) last.to = season;
    else stints.push({ team, from: season, to: season });
  }
  return stints;
}

/**
 * Tier within era, so 1950s stars are "famous" relative to their peers.
 * `cuts` are the percentile bounds for tiers 1-3; `adjust` applies absolute guardrails.
 */
export function assignTiers<P extends { mid: number; fame: number; tier: number }>(
  players: P[],
  cuts: [number, number, number],
  adjust: (p: P, tier: number) => number = (_, t) => t
) {
  const eraOf = (mid: number) => (mid < 1960 ? Math.floor(mid / 20) * 20 : Math.floor(mid / 10) * 10);
  const byEra = new Map<number, P[]>();
  for (const p of players) {
    const e = eraOf(p.mid);
    if (!byEra.has(e)) byEra.set(e, []);
    byEra.get(e)!.push(p);
  }
  for (const list of byEra.values()) {
    list.sort((a, b) => b.fame - a.fame);
    list.forEach((p, i) => {
      const pct = i / list.length;
      p.tier = adjust(p, pct < cuts[0] ? 1 : pct < cuts[1] ? 2 : pct < cuts[2] ? 3 : 4);
    });
  }
}

/** tools/curated/<sport>.txt: "Full Name|max tier|alias;alias" — fame floors and nicknames. */
export function loadCurated(sport: string): Map<string, { tier: number; aliases: string[] }> {
  const file = path.join(ROOT, 'tools', 'curated', `${sport}.txt`);
  const out = new Map<string, { tier: number; aliases: string[] }>();
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    const [name, tier, aliases] = line.split('|');
    out.set(nameKey(name), { tier: Number(tier) || 3, aliases: aliases ? aliases.split(';').map((a) => a.trim()).filter(Boolean) : [] });
  }
  return out;
}

/** Loose name key for matching curated names to source data ("Ronald Acuña Jr." = "Ronald Acuna"). */
export const nameKey = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, '').replace(/[^a-z]/g, '');

const clean = (s: string) => s.replace(/[|,;:"\\]/g, '').trim();

export interface OutPlayer { name: string; pos: string; tier: number; stints: StintOut[]; aliases?: string[] }

export function playerLine(p: OutPlayer): string {
  const stints = p.stints.map((s) => `${s.team}:${s.from === s.to ? s.from : `${s.from}-${s.to}`}`).join(',');
  const aliases = [...new Set((p.aliases || []).map(clean))].filter((a) => a && a !== p.name).join(';');
  return `${clean(p.name)}|${p.pos}|${p.tier}|${stints}${aliases ? '|' + aliases : ''}`;
}

export interface SportDataFile {
  id: string;
  /** Content hash: the server re-imports a sport only when this changes. */
  version: string;
  builtAt: string;
  source: string[];
  teams: Record<string, unknown>;
  /** "Full Name|POS|TIER|TEAM:from-to,…|alias;alias" */
  players: string[];
}

export const SPORTS_DIR = path.join(ROOT, 'data', 'sports');

/**
 * Write data/sports/<id>.json (git-ignored). The server loads it into the database on startup
 * (server/sports.ts) and serves it at /api/sports/<id>.
 */
export function writeSportData(id: string, source: string[], teams: Record<string, unknown>, everyone: OutPlayer[], { trim = true } = {}) {
  // One-season deep cuts can never be mystery players and nobody types them: leave them out to keep the download small.
  const players = trim ? everyone.filter((p) => p.tier < 4 || p.stints.some((s) => s.to > s.from) || new Set(p.stints.map((s) => s.from)).size > 1) : everyone;
  const sorted = players.slice().sort((a, b) => a.stints[0].from - b.stints[0].from || a.name.localeCompare(b.name));
  const lines = sorted.map(playerLine);
  const version = createHash('sha256').update(JSON.stringify([teams, lines])).digest('hex').slice(0, 12);
  const data: SportDataFile = { id, version, builtAt: new Date().toISOString(), source, teams, players: lines };
  fs.mkdirSync(SPORTS_DIR, { recursive: true });
  const out = path.join(SPORTS_DIR, `${id}.json`);
  const text = JSON.stringify(data);
  fs.writeFileSync(out, text);
  const tierCounts = [1, 2, 3, 4].map((t) => players.filter((p) => p.tier === t).length);
  const left = everyone.length - players.length;
  console.log(`Wrote ${path.relative(ROOT, out)} (version ${version}): ${players.length} players${left ? ` (${left} one-season deep cuts left out)` : ''}, ${Object.keys(teams).length} teams, ${(text.length / 1024).toFixed(0)} KB`);
  console.log(`Tiers 1-4: ${tierCounts.join(' / ')}`);
}
