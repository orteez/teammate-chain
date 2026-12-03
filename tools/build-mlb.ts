/*
 * Builds data/sports/mlb.json (loaded into the database by the server) from the Lahman Baseball Database CSVs in data/raw/mlb/
 * (download them with tools/fetch-mlb.sh).
 *
 *   npx tsx tools/build-mlb.ts      (or: npm run data:mlb)
 *
 * - Every AL/NL player-season since 1901 (19th-century and Negro League seasons are left out).
 * - Team codes are Baseball-Reference's (NYY, LAD, BRO, SLB…); Tampa Bay's TBD/TBR are merged.
 * - Teammates = same team in at least one season; a player traded mid-season is on both rosters.
 * - Fame (All-Star picks, MVP / Cy Young votes, Hall of Fame, major awards, games) ranks players
 *   within their own era into tiers 1-4. tools/curated/mlb.txt adds floors and nicknames.
 */
import path from 'node:path';
import { DEFUNCT, ROOT, assignTiers, loadCurated, nameKey, readCSV, toStints, writeSportData, type Colors, type OutPlayer, type Season } from './lib';

const RAW = path.join(ROOT, 'data', 'raw', 'mlb');
const load = (f: string) => readCSV(path.join(RAW, f));
const FIRST_YEAR = 1901;
const LEAGUES = new Set(['AL', 'NL']);
const MERGE: Record<string, string> = { TBD: 'TBR' };

const COLORS: Record<string, Colors> = {
  ARI: ['#A71930', '#E3D4AD'], ATL: ['#13274F', '#CE1141'], MLN: ['#13274F', '#CE1141'], BSN: ['#13274F', '#CE1141'],
  BAL: ['#DF4601', '#000'], SLB: ['#5C2A12', '#F26722'], MLA: ['#4a4a4a', '#e8e8e8'], BLA: ['#4a4a4a', '#F26722'],
  BOS: ['#BD3039', '#fff'], CHC: ['#0E3386', '#fff'], CHW: ['#27251F', '#C4CED4'], CIN: ['#C6011F', '#fff'],
  CLE: ['#00385D', '#E50022'], COL: ['#33006F', '#C4CED4'], DET: ['#0C2340', '#FA4616'], HOU: ['#002D62', '#EB6E1F'],
  KCR: ['#004687', '#BD9B60'], LAA: ['#BA0021', '#fff'], ANA: ['#BA0021', '#fff'], CAL: ['#003263', '#BA0021'],
  LAD: ['#005A9C', '#fff'], BRO: ['#005A9C', '#fff'], MIA: ['#00A3E0', '#000'], FLA: ['#00A3A7', '#000'],
  MIL: ['#12284B', '#FFC52F'], SEP: ['#0C2C56', '#FFC52F'], MIN: ['#002B5C', '#D31145'], WSH: ['#002B5C', '#D31145'],
  NYM: ['#002D72', '#FF5910'], NYY: ['#0C2340', '#fff'], OAK: ['#003831', '#EFB21E'], ATH: ['#003831', '#EFB21E'],
  KCA: ['#003831', '#EFB21E'], PHA: ['#003831', '#fff'], PHI: ['#E81828', '#fff'], PIT: ['#27251F', '#FDB827'],
  SDP: ['#2F241D', '#FFC425'], SEA: ['#0C2C56', '#005C5C'], SFG: ['#FD5A1E', '#27251F'], NYG: ['#FD5A1E', '#27251F'],
  STL: ['#C41E3A', '#fff'], TBR: ['#092C5C', '#8FBCE6'], TEX: ['#003278', '#C0111F'], WSA: ['#003278', '#C0111F'],
  TOR: ['#134A8E', '#fff'], WSN: ['#AB0003', '#fff'], MON: ['#003087', '#E4002B'],
};

// ---------- teams ----------
const teamRows = load('Teams.csv').filter((r) => LEAGUES.has(r.lgID) && Number(r.yearID) >= FIRST_YEAR);
const codeOf = new Map<string, string>(); // "teamID:year" -> code
const teams: Record<string, { name: string; from: number; to: number; colors: Colors; names?: [number, number, string][] }> = {};
for (const r of teamRows.sort((a, b) => Number(a.yearID) - Number(b.yearID))) {
  const y = Number(r.yearID);
  const code = MERGE[r.teamIDBR] || r.teamIDBR;
  codeOf.set(`${r.teamID}:${y}`, code);
  const t = (teams[code] ||= { name: r.name, from: y, to: y, colors: COLORS[code] || DEFUNCT, names: [] });
  t.to = y;
  t.name = r.name;
  const last = t.names![t.names!.length - 1];
  if (last && last[2] === r.name) last[1] = y;
  else t.names!.push([y, y, r.name]);
}
for (const t of Object.values(teams)) if (t.names!.length < 2) delete t.names;

// ---------- players ----------
interface P extends OutPlayer {
  id: string; seasons: Season[]; games: number; posGames: Record<string, number>;
  allStar: number; mvp: number; cy: number; awards: number; hof: boolean; hits: number; hr: number; wins: number; saves: number; so: number;
  mid: number; fame: number;
}
const people = new Map(load('People.csv').map((r) => [r.playerID, r]));
const players = new Map<string, P>();
const POS = ['p', 'c', '1b', '2b', '3b', 'ss', 'of', 'dh'] as const;

// In-season order comes from the stint numbers in Batting/Pitching.
const stintOrder = new Map<string, number>();
for (const r of [...load('Batting.csv'), ...load('Pitching.csv')]) {
  const k = `${r.playerID}:${r.yearID}:${r.teamID}`;
  const s = Number(r.stint) || 1;
  if (!stintOrder.has(k) || s < stintOrder.get(k)!) stintOrder.set(k, s);
}
for (const r of load('Appearances.csv')) {
  const y = Number(r.yearID);
  if (y < FIRST_YEAR || !LEAGUES.has(r.lgID)) continue;
  const code = codeOf.get(`${r.teamID}:${y}`);
  if (!code) throw new Error(`Unknown team ${r.teamID} ${y}`);
  let p = players.get(r.playerID);
  if (!p) {
    const info = people.get(r.playerID);
    const name = info ? `${info.nameFirst} ${info.nameLast}`.trim() : r.playerID;
    p = { id: r.playerID, name, pos: '', tier: 4, stints: [], seasons: [], games: 0, posGames: {}, allStar: 0, mvp: 0, cy: 0, awards: 0, hof: false, hits: 0, hr: 0, wins: 0, saves: 0, so: 0, mid: 0, fame: 0 };
    players.set(r.playerID, p);
  }
  p.seasons.push({ team: code, season: y, order: stintOrder.get(`${r.playerID}:${y}:${r.teamID}`) ?? 9 });
  p.games += Number(r.G_all) || 0;
  for (const k of POS) p.posGames[k] = (p.posGames[k] || 0) + (Number(r['G_' + k]) || 0);
}
for (const r of load('Batting.csv')) {
  const p = players.get(r.playerID);
  if (p && Number(r.yearID) >= FIRST_YEAR) { p.hits += Number(r.H) || 0; p.hr += Number(r.HR) || 0; }
}
for (const r of load('Pitching.csv')) {
  const p = players.get(r.playerID);
  if (p && Number(r.yearID) >= FIRST_YEAR) { p.wins += Number(r.W) || 0; p.saves += Number(r.SV) || 0; p.so += Number(r.SO) || 0; }
}
for (const r of load('AllstarFull.csv')) { const p = players.get(r.playerID); if (p) p.allStar++; }
for (const r of load('AwardsSharePlayers.csv')) {
  const p = players.get(r.playerID);
  const share = Number(r.pointsWon) / (Number(r.pointsMax) || 1);
  if (!p || !share) continue;
  if (r.awardID === 'MVP') p.mvp += share;
  else if (r.awardID === 'Cy Young') p.cy += share;
}
const MAJOR = new Set(['Most Valuable Player', 'Cy Young Award', 'Rookie of the Year', 'World Series MVP', 'Gold Glove', 'Silver Slugger', 'Triple Crown', 'Pitching Triple Crown']);
for (const r of load('AwardsPlayers.csv')) {
  const p = players.get(r.playerID);
  if (p && MAJOR.has(r.awardID)) p.awards += r.awardID === 'Most Valuable Player' || r.awardID === 'Cy Young Award' ? 4 : r.awardID.includes('Triple Crown') ? 3 : 1;
}
for (const r of load('HallOfFame.csv')) {
  const p = players.get(r.playerID);
  if (p && r.inducted === 'Y' && r.category === 'Player') p.hof = true;
}

const curated = loadCurated('mlb');
const NICKNAMES: Record<string, string[]> = {
  ruthba01: ['Babe Ruth', 'The Bambino'], gehrilo01: ['The Iron Horse'], dimagjo01: ['Joltin Joe'], mayswi01: ['Say Hey Kid'],
  aaronha01: ['Hammerin Hank'], cobbty01: ['The Georgia Peach'], musiast01: ['Stan the Man'], mantlmi01: ['The Mick'],
  griffke02: ['Ken Griffey Jr', 'The Kid'], ripkeca01: ['Cal Ripken Jr', 'Iron Man'], jacksre01: ['Mr. October'],
  thomafr04: ['The Big Hurt'], ortizda01: ['Big Papi'], johnsra05: ['The Big Unit'], clemero02: ['The Rocket'],
  gwynnto01: ['Mr. Padre'], henderi01: ['Rickey'], rosepe01: ['Charlie Hustle'], berrayo01: ['Yogi'],
};

for (const p of players.values()) {
  p.stints = toStints(p.seasons);
  p.mid = Math.round((p.stints[0].from + p.stints[p.stints.length - 1].to) / 2);
  // Main position by games played there; mostly-pitchers are P, two-way players keep their bat.
  const best = Object.entries(p.posGames).sort((a, b) => b[1] - a[1])[0];
  p.pos = best && best[1] > 0 ? best[0].toUpperCase() : '';
  p.fame = p.allStar * 3 + p.mvp * 12 + p.cy * 10 + p.awards + (p.hof ? 15 : 0) + p.games / 300 + p.hits / 600 + p.hr / 100 + p.wins / 40 + p.saves / 80 + p.so / 600;
  const c = curated.get(nameKey(p.name));
  p.aliases = [...(NICKNAMES[p.id] || []), ...(c?.aliases || [])];
  const given = people.get(p.id);
  // "Ken Griffey" Jr. / Sr. are told apart by years; Lahman's given names help with "Jr." players.
  if (given?.nameGiven && / Jr\.?$/.test(given.nameGiven) && !/Jr\.?$/.test(p.name)) p.aliases.push(`${p.name} Jr.`);
}

const all = [...players.values()];
assignTiers(all, [0.04, 0.13, 0.38], (p, tier) => {
  if (p.hof || p.mvp >= 1 || p.allStar >= 6) tier = Math.min(tier, 1);
  else if (p.allStar >= 2) tier = Math.min(tier, 2);
  if (tier === 1 && p.allStar === 0 && !p.hof && p.mvp < 0.5 && p.cy < 0.5 && p.mid >= 1933) tier = 2;
  const c = curated.get(nameKey(p.name));
  // Curated floors apply to modern players only, so a namesake from 1910 isn't promoted.
  if (c && p.stints[p.stints.length - 1].to >= 2000) tier = Math.min(tier, c.tier);
  return tier;
});

const lastSeason = Math.max(...all.map((p) => p.stints[p.stints.length - 1].to));
writeSportData('mlb', [
  'Source: Lahman Baseball Database (SABR), https://sabr.org/lahman-database/ — CC BY-SA 3.0.',
  `Every AL/NL player ${FIRST_YEAR}–${lastSeason}. Season keys = calendar year. One-season deep cuts (tier 4) are left out.`,
], teams, all);
