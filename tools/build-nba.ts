/*
 * Builds src/sports/nba.ts from the Basketball-Reference CSVs in data/raw/
 * (download them with tools/fetch-nba.sh).
 *
 *   npx tsx tools/build-nba.ts      (or: npm run data:nba)
 *
 * - Every NBA + BAA player-season since 1946-47 (ABA excluded).
 * - Teammates = same team in at least one season.
 * - Fame score (All-Star, All-NBA, MVP voting, HOF, win shares, games) ranks
 *   players *within their own era*, giving each player a tier 1-4:
 *     1 = icon, 2 = star, 3 = solid rotation player, 4 = deep cut
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

type Row = Record<string, string>;
type Colors = [string, string];

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW = path.join(ROOT, 'data', 'raw');
const OUT = path.join(ROOT, 'src', 'sports', 'nba.ts');
const LEAGUES = new Set(['NBA', 'BAA']);

// ---------- CSV ----------
function parseCSV(text: string): Row[] {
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
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}
const load = (f: string) => parseCSV(fs.readFileSync(path.join(RAW, f), 'utf8'));

// ---------- team colors (Basketball-Reference codes) ----------
const COLORS: Record<string, Colors> = {
  ATL: ['#E03A3E', '#fff'], STL: ['#C8102E', '#fff'], MLH: ['#00205B', '#fff'], TRI: ['#1D428A', '#fff'],
  BOS: ['#007A33', '#fff'],
  BRK: ['#111', '#fff'], NJN: ['#002A60', '#fff'], NYN: ['#002A60', '#E31837'],
  CHO: ['#1D1160', '#00A7B5'], CHA: ['#F26532', '#fff'], CHH: ['#00788C', '#fff'],
  CHI: ['#CE1141', '#fff'],
  CLE: ['#860038', '#FDBB30'],
  DAL: ['#00538C', '#fff'],
  DEN: ['#0E2240', '#FEC524'], DNN: ['#6B3A2A', '#fff'],
  DET: ['#C8102E', '#fff'], FTW: ['#1D428A', '#fff'],
  GSW: ['#1D428A', '#FFC72C'], SFW: ['#1D428A', '#FFC72C'], PHW: ['#1D428A', '#fff'],
  HOU: ['#CE1141', '#fff'], SDR: ['#0B6E4F', '#fff'],
  IND: ['#002D62', '#FDBB30'], INO: ['#5B3A1A', '#fff'], INJ: ['#2E4A7D', '#fff'],
  LAC: ['#C8102E', '#fff'], SDC: ['#0075BE', '#F4AF23'], BUF: ['#1D428A', '#FF8200'],
  LAL: ['#552583', '#FDB927'], MNL: ['#0C2340', '#FDB927'],
  MEM: ['#5D76A9', '#fff'], VAN: ['#00B2A9', '#fff'],
  MIA: ['#98002E', '#F9A01B'],
  MIL: ['#00471B', '#EEE1C6'],
  MIN: ['#0C2340', '#78BE20'],
  NOP: ['#0C2340', '#C8102E'], NOH: ['#0093B2', '#fff'], NOK: ['#0093B2', '#F9A01B'],
  NYK: ['#006BB6', '#F58426'],
  OKC: ['#007AC1', '#fff'], SEA: ['#00653A', '#FFC200'],
  ORL: ['#0077C0', '#fff'],
  PHI: ['#006BB6', '#fff'], SYR: ['#3C2A6B', '#fff'],
  PHO: ['#1D1160', '#E56020'],
  POR: ['#E03A3E', '#fff'],
  SAC: ['#5A2D81', '#fff'], KCK: ['#5A2D81', '#fff'], KCO: ['#5A2D81', '#fff'], CIN: ['#002B5C', '#fff'], ROC: ['#002B5C', '#fff'],
  SAS: ['#1a1a1a', '#C4CED4'],
  TOR: ['#CE1141', '#fff'],
  UTA: ['#002B5C', '#F9A01B'], NOJ: ['#4B2A7B', '#FFD100'],
  WAS: ['#002B5C', '#E31837'], WSB: ['#002B5C', '#E31837'], CAP: ['#002B5C', '#E31837'], BAL: ['#E31837', '#fff'], CHZ: ['#E31837', '#fff'], CHP: ['#E31837', '#fff'],
};
const DEFUNCT: Colors = ['#4a4a4a', '#e8e8e8']; // AND, BLB, CHS, CLR, DTF, PIT, PRO, SHE, STB, TRH, WAT, WSC

// A few nicknames people actually type. Keyed by Basketball-Reference player_id.
const ALIASES: Record<string, string[]> = {
  jamesle01: ['King James'], onealsh01: ['Shaq'], duranke01: ['KD'], paulch01: ['CP3'],
  gilgesh01: ['SGA'], townska01: ['KAT'], wembavi01: ['Wemby'], anthoca01: ['Melo'],
  iversal01: ['AI'], garneke01: ['KG'], jordami01: ['MJ'], johnsma02: ['Magic Johnson'],
  abdulka01: ['Lew Alcindor', 'Kareem'], hardaan01: ['Penny Hardaway'], artesro01: ['Ron Artest'],
  kanteen01: ['Enes Kanter'], olajuha01: ['Hakeem Olajuwon', 'Akeem Olajuwon'], mcgratr01: ['T-Mac'],
  malonka01: ['The Mailman'], erving01: ['Dr. J'], ervinju01: ['Dr. J'], chambwi01: ['Wilt', 'The Stilt'],
  antetgi01: ['Giannis', 'Greek Freak'],
};

// ---------- load ----------
const totals = load('Player Totals.csv').filter((r) => LEAGUES.has(r.lg));
const advanced = load('Advanced.csv').filter((r) => LEAGUES.has(r.lg));
const career = new Map(load('Player Career Info.csv').map((r) => [r.player_id, r]));
const allStar = load('All-Star Selections.csv').filter((r) => LEAGUES.has(r.lg));
const eos = load('End of Season Teams.csv').filter((r) => r.type === 'All-NBA' || r.type === 'All-BAA');
const awards = load('Player Award Shares.csv').filter((r) => r.award === 'nba mvp');
const abbrev = load('Team Abbrev.csv').filter((r) => LEAGUES.has(r.lg));

const isMulti = (team: string) => /^\dTM$/.test(team) || team === 'TOT';

// ---------- teams ----------
const teams: Record<string, { name: string; from: number; to: number; colors?: Colors }> = {};
for (const r of abbrev) {
  const s = Number(r.season);
  const t = (teams[r.abbreviation] = teams[r.abbreviation] || { name: r.team, from: s, to: s });
  if (s >= t.to) { t.to = s; t.name = r.team.replace(/\*$/, ''); }
  t.from = Math.min(t.from, s);
}
for (const code in teams) teams[code].colors = COLORS[code] || DEFUNCT;

// ---------- players ----------
interface P {
  id: string; name: string; seasons: { team: string; season: number; order: number }[];
  games: number; ws: number; allStar: number; allNba: number; mvp: number;
  hof?: boolean; pos?: string; stints: { team: string; from: number; to: number }[];
  mid: number; fame: number; tier: number;
}
const players = new Map<string, P>();
for (const r of totals) {
  if (isMulti(r.team)) continue;
  if (!teams[r.team]) throw new Error(`Unknown team ${r.team} (${r.player} ${r.season})`);
  let p = players.get(r.player_id);
  if (!p) {
    p = { id: r.player_id, name: r.player.replace(/\*$/, ''), seasons: [], games: 0, ws: 0, allStar: 0, allNba: 0, mvp: 0, stints: [], mid: 0, fame: 0, tier: 4 };
    players.set(r.player_id, p);
  }
  p.seasons.push({ team: r.team, season: Number(r.season), order: p.seasons.length });
  p.games += Number(r.g) || 0;
}
for (const r of advanced) {
  if (isMulti(r.team)) continue;
  const p = players.get(r.player_id);
  if (p) p.ws += Number(r.ws) || 0;
}
for (const r of allStar) { const p = players.get(r.player_id); if (p) p.allStar++; }
for (const r of eos) { const p = players.get(r.player_id); if (p) p.allNba++; }
for (const r of awards) { const p = players.get(r.player_id); if (p) p.mvp += Number(r.share) || 0; }

for (const p of players.values()) {
  const info: Row = career.get(p.id) || {};
  p.hof = info.hof === 'TRUE';
  p.pos = info.pos && info.pos !== 'NA' ? info.pos : '';
  // The CSV lists seasons newest-first, but teams *within* a season in the order played.
  p.seasons.sort((a, b) => a.season - b.season || a.order - b.order);
  // Merge consecutive seasons with the same team into stints.
  p.stints = [];
  for (const { team, season } of p.seasons) {
    const last = p.stints[p.stints.length - 1];
    if (last && last.team === team && (season === last.to || season === last.to + 1)) last.to = season;
    else p.stints.push({ team, from: season, to: season });
  }
  const first = p.stints[0].from, lastS = p.stints[p.stints.length - 1].to;
  p.mid = Math.round((first + lastS) / 2);
  p.fame = p.allStar * 3 + p.allNba * 4 + p.mvp * 10 + (p.hof ? 12 : 0) + Math.max(0, p.ws) / 6 + p.games / 250;
}

// Tier within era, so 1950s stars are "famous" relative to their peers.
const eraOf = (mid: number) => (mid < 1960 ? 1950 : Math.floor(mid / 10) * 10);
const byEra: Record<number, P[]> = {};
for (const p of players.values()) (byEra[eraOf(p.mid)] = byEra[eraOf(p.mid)] || []).push(p);
for (const list of Object.values(byEra)) {
  list.sort((a, b) => b.fame - a.fame);
  list.forEach((p, i) => {
    const pct = i / list.length;
    // Absolute guardrails: multiple-time All-Stars are never deep cuts, nobodies are never icons.
    let tier = pct < 0.04 ? 1 : pct < 0.14 ? 2 : pct < 0.4 ? 3 : 4;
    if (p.allStar + p.allNba >= 6 || p.hof || p.mvp >= 1) tier = Math.min(tier, 1);
    else if (p.allStar >= 2) tier = Math.min(tier, 2);
    if (tier === 1 && p.allStar === 0 && p.allNba === 0 && !p.hof) tier = 2;
    p.tier = tier;
  });
}

// ---------- write ----------
const clean = (s: string) => s.replace(/[|,;:"\\]/g, '');
const lines = [...players.values()]
  .sort((a, b) => a.stints[0].from - b.stints[0].from || a.name.localeCompare(b.name))
  .map((p) => {
    const stints = p.stints.map((s) => `${s.team}:${s.from === s.to ? s.from : `${s.from}-${s.to}`}`).join(',');
    const aliases = (ALIASES[p.id] || []).map(clean).join(';');
    return JSON.stringify(`${clean(p.name)}|${p.pos}|${p.tier}|${stints}${aliases ? '|' + aliases : ''}`);
  });

const lastSeason = Math.max(...[...players.values()].map((p) => p.stints[p.stints.length - 1].to));
const out = `/*
 * GENERATED by tools/build-nba.ts — do not edit by hand.
 * Source: Basketball-Reference data via github.com/sumitrodatta/bball-reference-datasets
 * Every NBA/BAA player 1946-47 through ${lastSeason - 1}-${String(lastSeason).slice(-2)} (${lines.length} players).
 * Season keys = the year the season ends (2016 = 2015-16).
 */
import type { Team } from '../types';
import { defineSport } from './registry';

const teams: Record<string, Team> = ${JSON.stringify(teams)};

const rawPlayers = [
${lines.join(',\n')}
];

export default defineSport({
  id: 'nba',
  name: 'NBA',
  emoji: '🏀',
  theme: 'basketball',
  labels: { start: '▶ TIP OFF', shoot: 'SHOOT', wrong: 'BRICK' },
  teams,
  rawPlayers,
  positions: {
    G: 'Guard', F: 'Forward', C: 'Center', 'G-F': 'Guard / Forward', 'F-G': 'Forward / Guard',
    'F-C': 'Forward / Center', 'C-F': 'Center / Forward',
  },
  seasonSpan: (from, to) => \`\${from - 1}–\${to}\`,
});
`;
fs.writeFileSync(OUT, out);

const tierCounts = [1, 2, 3, 4].map((t) => [...players.values()].filter((p) => p.tier === t).length);
console.log(`Wrote ${path.relative(ROOT, OUT)}: ${lines.length} players, ${Object.keys(teams).length} teams, ${(out.length / 1024).toFixed(0)} KB`);
console.log(`Tiers 1-4: ${tierCounts.join(' / ')}`);
