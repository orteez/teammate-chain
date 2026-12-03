/*
 * Checks sport data integrity (data/sports/*.json, from tools/build-*.ts) and simulates games for every era mode.
 *   npx tsx tools/validate.ts [sportId]      (or: npm run validate)
 */
import fs from 'node:fs';
import path from 'node:path';
import { MAX_MYSTERY_TIER, MODES, Game, buildIndex, careerMid, normalize } from '../src/core/engine';
import { CATALOG, loadSport, setSportDataSource } from '../src/sports';
import { SPORTS_DIR } from './lib';

setSportDataSource(async (id) => {
  const file = path.join(SPORTS_DIR, `${id}.json`);
  if (!fs.existsSync(file)) throw new Error(`${path.relative(process.cwd(), file)} is missing: run \`npm run data:${id}\` (or \`npm run data\` for every sport)`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
});

let failed = false;
const fail = (m: string) => { failed = true; console.log('  ✗', m); };
const only = process.argv[2];
if (only && !CATALOG.some((m) => m.id === only)) {
  console.log(`Unknown sport "${only}". Known: ${CATALOG.map((m) => m.id).join(', ')}`);
  process.exit(1);
}

for (const meta of CATALOG) {
  if (only && meta.id !== only) continue;
  const sport = await loadSport(meta.id);
  console.log(`\n${sport.emoji} ${sport.name}: ${sport.players.length} players${sport.comingSoon ? ' (coming soon)' : ''}`);
  if (sport.comingSoon || !sport.players.length) continue;

  const t0 = Date.now();
  const idx = buildIndex(sport);
  console.log(`  index built in ${Date.now() - t0} ms`);

  for (const p of sport.players) {
    for (const st of p.stints) {
      if (!sport.teams[st.team]) fail(`${p.name}: unknown team ${st.team}`);
      if (!(st.from <= st.to)) fail(`${p.name}: bad years ${st.team}:${st.from}-${st.to}`);
    }
    if (![1, 2, 3, 4].includes(p.tier)) fail(`${p.name}: bad tier ${p.tier}`);
  }
  const shared = [...idx.byName.values()].filter((a) => a.length > 1).length;
  console.log(`  ${shared} names shared by more than one player (disambiguated by years in autocomplete)`);
  // From the rosters, not idx.teammates(): that caches every player's teammate map (gigabytes for the NFL).
  const lonely = sport.players.filter((p) => p.stints.every((st) => {
    for (let y = st.from; y <= st.to; y++) if ((idx.rosters.get(`${st.team}:${y}`)?.length ?? 0) > 1) return false;
    return true;
  }));
  if (lonely.length) console.log(`  note: ${lonely.length} players with no teammates in data (e.g. ${lonely.slice(0, 3).map((p) => p.name).join(', ')})`);

  for (const mode of MODES) {
    const probe = new Game(sport, { mode: mode.id });
    const anchors = probe.anchorsFor();
    if (!probe.modeAvailable()) { console.log(`  ${mode.name.padEnd(10)}   — unavailable (${anchors.length} anchors in this era)`); continue; }
    if (anchors.length < 10) console.log(`  note: ${mode.id} has only ${anchors.length} anchors`);
    const RUNS = 100, CAP = 60;
    const lens: number[] = [];
    for (let r = 0; r < RUNS; r++) {
      const g = new Game(sport, { mode: mode.id });
      const anchor = g.start();
      if (!mode.test(careerMid(anchor))) fail(`${mode.id}: anchor ${anchor.name} outside era`);
      while (g.level < CAP && g.nextLevel()) {
        const t = g.current!.target;
        if (!idx.teammates(anchor.id).has(t.id)) fail(`${t.name} is not a teammate of ${anchor.name}`);
        if (t.tier > MAX_MYSTERY_TIER) fail(`deep cut ${t.name} used as mystery player`);
        // Typed name and autocomplete pick (by id) must both work.
        const res = r % 2 ? g.guess(t.name) : g.guess('', t.id);
        if (res.result !== 'correct') { fail(`guess failed: ${t.name} (${res.result})`); break; }
      }
      if (g.level > 6 || (g.level < 6 && !g.completed)) fail(`${mode.id}: classic game ended at level ${g.level}`);
      lens.push(g.notableTeammates(anchor.id).length);
    }
    lens.sort((a, b) => a - b);
    const ex = anchors.slice().sort((a, b) => a.tier - b.tier).slice(0, 4).map((p) => p.name).join(', ');
    console.log(`  ${mode.name.padEnd(10)} ${String(anchors.length).padStart(3)} anchors, notable teammates min ${lens[0]} / median ${lens[lens.length >> 1]} / max ${lens[lens.length - 1]}  e.g. ${ex}`);
  }

  if (!MODES.some((m) => new Game(sport, { mode: m.id }).modeAvailable())) fail('no era mode is playable');
  // Unlimited hardcore: long runs hand over to new anchors and every guess (by name) still resolves.
  for (let r = 0; r < 5; r++) {
    const g = new Game(sport, { mode: 'alltime', length: null, difficulty: 'hardcore' });
    g.start();
    while (g.level < 400 && g.nextLevel()) {
      const res = g.guess(g.current!.target.name);
      if (res.result !== 'correct') { fail(`unlimited guess failed: ${g.current!.target.name} (${res.result})`); break; }
    }
    if (g.level < 400 && !g.completed) fail('unlimited run stopped early');
    if (r === 0) console.log(`  Unlimited  400 levels, ${g.anchors.length} anchors`);
  }
  // Autocomplete: a surname typed alone must surface current notable players, not only names starting with it.
  const SURNAME_CHECKS: Record<string, [string, string][]> = {
    nba: [['White', 'Derrick White'], ['Davis', 'Anthony Davis']],
    nfl: [['Brady', 'Tom Brady'], ['Mahomes', 'Patrick Mahomes'], ['Rice', 'Jerry Rice']],
    mlb: [['Judge', 'Aaron Judge'], ['Ohtani', 'Shohei Ohtani'], ['Ruth', 'Babe Ruth']],
  };
  for (const [q, name] of SURNAME_CHECKS[meta.id] || []) {
    const shown = new Game(sport).suggest(q).map((s) => s.player.name);
    if (!shown.includes(name)) fail(`autocomplete "${q}" does not show ${name} (shows ${shown.join(', ')})`);
  }
  for (const tier of sport.speedTiers || []) if (!sport.sounds?.['tier:' + tier.id]) console.log(`  note: no sound mapped for tier ${tier.id}`);
  for (const p of sport.players)
    for (const a of p.aliases) if (!(idx.byName.get(normalize(a)) || []).includes(p)) fail(`alias "${a}" does not resolve to ${p.name}`);
}
console.log(failed ? '\nFAILED' : '\nOK');
process.exit(failed ? 1 : 0);
