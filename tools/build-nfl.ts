/*
 * Builds data/sports/nfl.json (loaded into the database by the server) from nflverse season rosters in data/raw/nfl/
 * (download them with tools/fetch-nfl.sh).
 *
 *   npx tsx tools/build-nfl.ts      (or: npm run data:nfl)
 *
 * - Every NFL, AFL and AAFC season roster since 1920 (nflverse lists each player once per season,
 *   on the team he finished with; practice squad and cut players are left out).
 * - nflverse reuses some codes for different franchises (STL, BAL, HOU, LA…) and has alternate
 *   codes for 2002-2015 (ARZ, BLT, CLV, HST, SL): FRANCHISES maps each to one readable code per team.
 * - Fame (Pro Bowls, All-Pro, Hall of Fame, career AV for players drafted since 1980; seasons played
 *   for everyone; position weight) ranks players within their own era into tiers 1-4.
 *   tools/curated/nfl.txt adds floors and nicknames; tools/curated/nfl-hof.txt lists Hall of Famers.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DEFUNCT, ROOT, assignTiers, loadCurated, nameKey, readCSV, toStints, writeSportData, type Colors, type OutPlayer, type Season } from './lib';

const RAW = path.join(ROOT, 'data', 'raw', 'nfl');

// [source code, from, to, code, name, colors?] — first match wins.
type F = [string, number, number, string, string, Colors?];
const FRANCHISES: F[] = [
  // current franchises
  ['ARI', 1994, 2100, 'ARI', 'Arizona Cardinals', ['#97233F', '#fff']], ['ARZ', 0, 2100, 'ARI', 'Arizona Cardinals'],
  ['PHO', 0, 2100, 'PHO', 'Phoenix Cardinals', ['#97233F', '#fff']],
  ['STL', 1960, 1987, 'SLC', 'St. Louis Cardinals', ['#97233F', '#fff']],
  ['CHC', 0, 2100, 'CHC', 'Chicago Cardinals', ['#97233F', '#fff']],
  ['ATL', 0, 2100, 'ATL', 'Atlanta Falcons', ['#A71930', '#fff']],
  ['BAL', 1996, 2100, 'BAL', 'Baltimore Ravens', ['#241773', '#fff']], ['BLT', 0, 2100, 'BAL', 'Baltimore Ravens'],
  ['BAL', 1953, 1983, 'BLC', 'Baltimore Colts', ['#002C5F', '#fff']],
  ['BAL', 1947, 1950, 'BCL', 'Baltimore Colts (1947–50)', ['#2E5A3A', '#C9A227']],
  ['BUF', 1960, 2100, 'BUF', 'Buffalo Bills', ['#00338D', '#fff']],
  ['BUF', 1946, 1949, 'BBA', 'Buffalo Bills (AAFC)'], ['BUF', 1920, 1929, 'BAA', 'Buffalo All-Americans'],
  ['CAR', 0, 2100, 'CAR', 'Carolina Panthers', ['#0085CA', '#101820']],
  ['CHB', 0, 2100, 'CHI', 'Chicago Bears'], ['CHI', 0, 2100, 'CHI', 'Chicago Bears', ['#0B162A', '#C83803']],
  ['CHS', 0, 2100, 'CHS', 'Chicago Staleys', ['#0B162A', '#C83803']], ['DEC', 0, 2100, 'DEC', 'Decatur Staleys', ['#0B162A', '#C83803']],
  ['CIN', 1968, 2100, 'CIN', 'Cincinnati Bengals', ['#FB4F14', '#000']], ['CIN', 1933, 1934, 'CRE', 'Cincinnati Reds'], ['CIN', 1921, 1921, 'CCE', 'Cincinnati Celts'],
  ['CLE', 1946, 2100, 'CLE', 'Cleveland Browns', ['#311D00', '#FF3C00']], ['CLV', 0, 2100, 'CLE', 'Cleveland Browns'],
  ['CLE', 1937, 1945, 'CRA', 'Cleveland Rams', ['#003594', '#FFD100']], ['CLE', 1920, 1936, 'CLI', 'Cleveland Indians / Bulldogs'],
  ['DAL', 1963, 2100, 'DAL', 'Dallas Cowboys', ['#003594', '#fff']], ['COW', 0, 2100, 'DAL', 'Dallas Cowboys'],
  ['DAL', 1952, 1952, 'DTX', 'Dallas Texans (1952)'], ['TEX', 0, 2100, 'DTX', 'Dallas Texans', ['#E31837', '#FFB81C']],
  ['DEN', 0, 2100, 'DEN', 'Denver Broncos', ['#FB4F14', '#002244']],
  ['DET', 1934, 2100, 'DET', 'Detroit Lions', ['#0076B6', '#fff']], ['DET', 1928, 1928, 'DWO', 'Detroit Wolverines'],
  ['DET', 1925, 1926, 'DPA', 'Detroit Panthers'], ['DET', 1920, 1921, 'DHE', 'Detroit Heralds / Tigers'],
  ['GB', 0, 2100, 'GB', 'Green Bay Packers', ['#203731', '#FFB612']],
  ['HOU', 2002, 2100, 'HOU', 'Houston Texans', ['#03202F', '#A71930']], ['HST', 0, 2100, 'HOU', 'Houston Texans'],
  ['HOU', 1960, 1996, 'HOI', 'Houston Oilers', ['#4B92DB', '#C8102E']],
  ['IND', 0, 2100, 'IND', 'Indianapolis Colts', ['#002C5F', '#fff']],
  ['JAX', 0, 2100, 'JAX', 'Jacksonville Jaguars', ['#006778', '#D7A22A']],
  ['KC', 1963, 2100, 'KC', 'Kansas City Chiefs', ['#E31837', '#FFB81C']], ['KC', 1924, 1926, 'KCB', 'Kansas City Blues / Cowboys'],
  ['LV', 0, 2100, 'LV', 'Las Vegas Raiders', ['#000', '#A5ACAF']],
  ['OAK', 0, 2100, 'OAK', 'Oakland Raiders', ['#000', '#A5ACAF']], ['RAI', 0, 2100, 'RAI', 'Los Angeles Raiders', ['#000', '#A5ACAF']],
  ['LAC', 0, 2100, 'LAC', 'Los Angeles Chargers', ['#0080C6', '#FFC20E']], ['CHR', 1960, 1960, 'LAC', 'Los Angeles Chargers'],
  ['SD', 0, 2100, 'SD', 'San Diego Chargers', ['#002A5E', '#FFC20E']],
  ['LA', 1950, 2100, 'LAR', 'Los Angeles Rams', ['#003594', '#FFD100']], ['RAM', 0, 2100, 'LAR', 'Los Angeles Rams'],
  ['STL', 1995, 2015, 'STL', 'St. Louis Rams', ['#002244', '#B3995D']], ['SL', 0, 2100, 'STL', 'St. Louis Rams'],
  ['LA', 1926, 1926, 'LAB', 'Los Angeles Buccaneers'], ['DON', 0, 2100, 'LAD', 'Los Angeles Dons'],
  ['MIA', 1966, 2100, 'MIA', 'Miami Dolphins', ['#008E97', '#fff']], ['MIA', 1946, 1946, 'MSH', 'Miami Seahawks'],
  ['MIN', 1961, 2100, 'MIN', 'Minnesota Vikings', ['#4F2683', '#FFC62F']], ['MIN', 1920, 1930, 'MMA', 'Minneapolis Marines / Red Jackets'],
  ['NE', 0, 2100, 'NE', 'New England Patriots', ['#002244', '#C60C30']], ['BOS', 1960, 1970, 'BOP', 'Boston Patriots', ['#002244', '#C60C30']],
  ['BOS', 1944, 1948, 'BYA', 'Boston Yanks'], ['BOS', 1932, 1936, 'BRE', 'Boston Braves / Redskins', ['#5A1414', '#FFB612']],
  ['BOS', 1929, 1929, 'BBU', 'Boston Bulldogs'],
  ['NO', 0, 2100, 'NO', 'New Orleans Saints', ['#101820', '#D3BC8D']],
  ['NY', 1921, 1921, 'NYB', 'New York Brickley Giants'], ['NY', 0, 2100, 'NYG', 'New York Giants'],
  ['NYG', 0, 2100, 'NYG', 'New York Giants', ['#0B2265', '#fff']],
  ['NYJ', 0, 2100, 'NYJ', 'New York Jets', ['#125740', '#fff']], ['NYT', 0, 2100, 'NYT', 'New York Titans', ['#002244', '#B3995D']],
  ['NYY', 0, 2100, 'NYY', 'New York Yankees / Yanks'], ['NYB', 0, 2100, 'NBD', 'New York Bulldogs'],
  ['PHI', 0, 2100, 'PHI', 'Philadelphia Eagles', ['#004C54', '#fff']],
  ['PIT', 0, 2100, 'PIT', 'Pittsburgh Steelers', ['#101820', '#FFB612']],
  ['P-P', 0, 2100, 'PPS', 'Phil-Pitt Steagles', ['#004C54', '#FFB612']], ['C-P', 0, 2100, 'CPT', 'Card-Pitt', ['#97233F', '#FFB612']],
  ['SEA', 0, 2100, 'SEA', 'Seattle Seahawks', ['#002244', '#69BE28']],
  ['SF', 0, 2100, 'SF', 'San Francisco 49ers', ['#AA0000', '#B3995D']],
  ['TB', 0, 2100, 'TB', 'Tampa Bay Buccaneers', ['#D50A0A', '#fff']],
  ['TEN', 0, 2100, 'TEN', 'Tennessee Titans', ['#0C2340', '#4B92DB']],
  ['WAS', 1937, 2100, 'WAS', 'Washington Commanders', ['#5A1414', '#FFB612']], ['WAS', 1921, 1921, 'WSE', 'Washington Senators'],
  // early & short-lived teams
  ['STL', 1923, 1923, 'SLA', 'St. Louis All-Stars'], ['STL', 1934, 1934, 'SLG', 'St. Louis Gunners'],
  ['BRK', 1946, 1948, 'BDA', 'Brooklyn Dodgers (AAFC)'], ['BRK', 1930, 1944, 'BKD', 'Brooklyn Dodgers / Tigers'], ['BRK', 1926, 1926, 'BKL', 'Brooklyn Lions'],
  ['CHR', 0, 2100, 'CHR', 'Chicago Rockets'], ['CHH', 0, 2100, 'CHH', 'Chicago Hornets'], ['CHT', 0, 2100, 'CHT', 'Chicago Tigers'],
  ['AKR', 0, 2100, 'AKR', 'Akron Pros'], ['CAN', 0, 2100, 'CAN', 'Canton Bulldogs'], ['COL', 0, 2100, 'COL', 'Columbus Panhandles / Tigers'],
  ['DAY', 0, 2100, 'DAY', 'Dayton Triangles'], ['DUL', 0, 2100, 'DUL', 'Duluth Kelleys / Eskimos'], ['ECG', 0, 2100, 'ECG', 'Evansville Crimson Giants'],
  ['FYJ', 0, 2100, 'FYJ', 'Frankford Yellow Jackets'], ['HAM', 0, 2100, 'HAM', 'Hammond Pros'], ['HAR', 0, 2100, 'HAR', 'Hartford Blues'],
  ['KEN', 0, 2100, 'KEN', 'Kenosha Maroons'], ['LOU', 0, 2100, 'LOU', 'Louisville Brecks / Colonels'], ['MIL', 0, 2100, 'MIL', 'Milwaukee Badgers'],
  ['MUN', 0, 2100, 'MUN', 'Muncie Flyers'], ['NEW', 0, 2100, 'NEW', 'Newark Tornadoes'], ['OOR', 0, 2100, 'OOR', 'Oorang Indians'],
  ['ORG', 0, 2100, 'ORG', 'Orange Tornadoes'], ['POR', 0, 2100, 'POR', 'Portsmouth Spartans'], ['POT', 0, 2100, 'POT', 'Pottsville Maroons'],
  ['PRO', 0, 2100, 'PRO', 'Providence Steam Roller'], ['RAC', 0, 2100, 'RAC', 'Racine Legion / Tornadoes'], ['RI', 0, 2100, 'RI', 'Rock Island Independents'],
  ['ROC', 0, 2100, 'ROC', 'Rochester Jeffersons'], ['SI', 0, 2100, 'SI', 'Staten Island Stapletons'], ['TOL', 0, 2100, 'TOL', 'Toledo Maroons'],
  ['TON', 0, 2100, 'TON', 'Tonawanda Kardex'],
];
// Renames within one code (shown when years are on screen).
const RENAMES: Record<string, [number, number, string][]> = {
  WAS: [[1937, 2019, 'Washington Redskins'], [2020, 2021, 'Washington Football Team'], [2022, 2100, 'Washington Commanders']],
  TEN: [[1997, 1998, 'Tennessee Oilers'], [1999, 2100, 'Tennessee Titans']],
  NYY: [[1926, 1928, 'New York Yankees'], [1946, 1949, 'New York Yankees (AAFC)'], [1950, 1951, 'New York Yanks']],
};

function franchise(src: string, year: number): F {
  const f = FRANCHISES.find(([s, a, b]) => s === src && year >= a && year <= b);
  if (!f) throw new Error(`No franchise mapping for ${src} ${year}`);
  return f;
}

// Practice squad, cut, unsigned: on the list but not on the team that season.
const SKIP_STATUS = new Set(['DEV', 'CUT', 'UFA', 'RFA', 'EXE', 'NWT']);
const POS_GROUP: Record<string, string> = {
  QB: 'QB', RB: 'RB', HB: 'RB', FB: 'FB', WR: 'WR', TE: 'TE', T: 'OL', OT: 'OL', G: 'OL', OG: 'OL', C: 'OL', OL: 'OL', LS: 'LS',
  DE: 'DL', DT: 'DL', NT: 'DL', DL: 'DL', LB: 'LB', ILB: 'LB', OLB: 'LB', MLB: 'LB', CB: 'CB', S: 'S', SS: 'S', FS: 'S', SAF: 'S', DB: 'DB',
  K: 'K', P: 'P', PK: 'K',
};
const POS_WEIGHT: Record<string, number> = { QB: 1.7, RB: 1.35, WR: 1.35, TE: 1.2, LB: 1, DL: 1, CB: 1, S: 1, DB: 1, FB: 0.8, OL: 0.7, K: 0.6, P: 0.5, LS: 0.3 };

// ---------- players ----------
interface P extends OutPlayer {
  key: string; seasons: Season[]; posCount: Record<string, number>; gsis: Set<string>;
  probowls: number; allpro: number; hof: boolean; av: number; mid: number; fame: number;
}
const players = new Map<string, P>();
const teams: Record<string, { name: string; from: number; to: number; colors: Colors; names?: [number, number, string][] }> = {};
const files = fs.readdirSync(RAW).filter((f) => /^roster_\d{4}\.csv$/.test(f)).sort();
if (!files.length) throw new Error('No rosters in data/raw/nfl — run tools/fetch-nfl.sh first');

for (const f of files) {
  for (const r of readCSV(path.join(RAW, f))) {
    if (SKIP_STATUS.has(r.status) || !r.full_name) continue;
    const year = Number(r.season);
    const [, , , code, name, colors] = franchise(r.team, year);
    const t = (teams[code] ||= { name, from: year, to: year, colors: colors || DEFUNCT });
    if (colors && t.colors === DEFUNCT) t.colors = colors;
    t.from = Math.min(t.from, year);
    t.to = Math.max(t.to, year);
    const nk = nameKey(r.full_name);
    const key = r.birth_date ? `${nk}:${r.birth_date}` : r.gsis_id ? `gsis:${r.gsis_id}` : `${nk}:${code}:${year}`;
    let p = players.get(key);
    if (!p) {
      p = { key, name: r.full_name.trim(), pos: '', tier: 4, stints: [], seasons: [], posCount: {}, gsis: new Set(), probowls: 0, allpro: 0, hof: false, av: 0, mid: 0, fame: 0 };
      players.set(key, p);
    }
    if (p.seasons.some((s) => s.season === year && s.team === code)) continue;
    p.name = r.full_name.trim(); // latest spelling wins
    p.seasons.push({ team: code, season: year, order: 0 });
    if (r.gsis_id) p.gsis.add(r.gsis_id);
    const pos = POS_GROUP[r.position] || POS_GROUP[r.depth_chart_position];
    if (pos) p.posCount[pos] = (p.posCount[pos] || 0) + 1;
  }
}
for (const [code, names] of Object.entries(RENAMES)) {
  const t = teams[code];
  if (t) t.names = names.filter(([a, b]) => b >= t.from && a <= t.to).map(([a, b, n]) => [Math.max(a, t.from), Math.min(b, t.to), n]);
}

// ---------- fame ----------
const byGsis = new Map<string, P>();
for (const p of players.values()) for (const g of p.gsis) byGsis.set(g, p);
for (const r of readCSV(path.join(RAW, 'draft_picks.csv'))) {
  const p = r.gsis_id && byGsis.get(r.gsis_id);
  if (!p) continue;
  p.probowls = Math.max(p.probowls, Number(r.probowls) || 0);
  p.allpro = Math.max(p.allpro, Number(r.allpro) || 0);
  p.av = Math.max(p.av, Number(r.w_av) || Number(r.car_av) || 0);
  if (r.hof === 'TRUE') p.hof = true;
}
const byName = new Map<string, P[]>();
for (const p of players.values()) {
  const k = nameKey(p.name);
  if (!byName.has(k)) byName.set(k, []);
  byName.get(k)!.push(p);
}
const careerOf = (p: P) => [Math.min(...p.seasons.map((s) => s.season)), Math.max(...p.seasons.map((s) => s.season))];
for (const line of fs.readFileSync(path.join(ROOT, 'tools', 'curated', 'nfl-hof.txt'), 'utf8').split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue;
  const [name, first] = line.split('|');
  const cands = byName.get(nameKey(name)) || [];
  const fy = Number(first);
  const hit = cands.length === 1 ? cands[0] : cands.find((p) => { const [a, b] = careerOf(p); return fy >= a - 1 && fy <= b + 1; });
  if (hit) hit.hof = true;
}

const curated = loadCurated('nfl');
const NICKNAMES: Record<string, string[]> = {
  'Lawrence Taylor': ['LT'], 'LaDainian Tomlinson': ['LT'], 'Walter Payton': ['Sweetness'], 'Jerome Bettis': ['The Bus'],
  'Deion Sanders': ['Prime Time', 'Neon Deion'], 'Joe Namath': ['Broadway Joe'], 'Brian Bosworth': ['The Boz'],
  'Barry Sanders': [], 'Calvin Johnson': ['Megatron'], 'Ed Jones': ['Too Tall Jones'], 'Mean Joe Greene': [], 'Joe Greene': ['Mean Joe Greene'],
  'Dick Lane': ['Night Train Lane'], 'Elroy Hirsch': ['Crazylegs Hirsch'], 'Ken Stabler': ['The Snake'], 'William Perry': ['The Refrigerator', 'Fridge'],
  'Terrell Owens': ['T.O.', 'TO'], 'Chad Johnson': ['Chad Ochocinco', 'Ochocinco'], 'Rob Gronkowski': ['Gronk'],
  'Odell Beckham': ['OBJ', 'Odell Beckham Jr.'], 'Patrick Mahomes': ['Patrick Mahomes II'], 'Marvin Harrison': ['Marvin Harrison Sr.'],
};

for (const p of players.values()) {
  p.stints = toStints(p.seasons);
  const seasons = new Set(p.seasons.map((s) => s.season)).size;
  p.mid = Math.round((p.stints[0].from + p.stints[p.stints.length - 1].to) / 2);
  p.pos = Object.entries(p.posCount).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  const w = POS_WEIGHT[p.pos] ?? 1;
  p.fame = (p.probowls * 3 + p.allpro * 5 + (p.hof ? 15 : 0) + p.av / 8 + seasons * 0.8) * w;
  const c = curated.get(nameKey(p.name));
  p.aliases = [...(NICKNAMES[p.name] || []), ...(c?.aliases || [])];
}

const all = [...players.values()];
// NFL rosters are big (45-53 a team), so the tiers are tighter than in the NBA.
assignTiers(all, [0.025, 0.08, 0.25], (p, tier) => {
  if (p.hof || p.allpro >= 2 || p.probowls >= 6) tier = Math.min(tier, 1);
  else if (p.probowls >= 2 || p.allpro >= 1) tier = Math.min(tier, 2);
  const c = curated.get(nameKey(p.name));
  if (c && p.stints[p.stints.length - 1].to >= 2000) tier = Math.min(tier, c.tier);
  return tier;
});

const lastSeason = Math.max(...all.map((p) => p.stints[p.stints.length - 1].to));
writeSportData('nfl', [
  'Source: nflverse season rosters and draft picks, https://github.com/nflverse/nflverse-data — CC BY 4.0.',
  `Every NFL/AFL/AAFC player 1920–${lastSeason}. Season keys = the season's year. One-season deep cuts (tier 4) are left out.`,
  'Each player is listed with the team he finished each season on (mid-season trades are not split).',
], teams, all);
