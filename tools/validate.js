// Usage: node tools/validate.js [sportId]
// Checks sport data integrity and simulates games for every era mode.
const path = require('path');
const js = (f) => path.join(__dirname, '..', 'js', f);
const PG = require(js('sports/registry.js'));
for (const s of ['nba', 'nfl', 'mlb', 'nhl']) require(js(`sports/${s}.js`));
require(js('engine.js'));

let failed = false;
const fail = (m) => { failed = true; console.log('  ✗', m); };
const ids = process.argv[2] ? [process.argv[2]] : Object.keys(PG.SPORTS);

for (const id of ids) {
  const sport = PG.SPORTS[id];
  console.log(`\n${sport.emoji} ${sport.name}: ${sport.players.length} players${sport.comingSoon ? ' (coming soon)' : ''}`);
  if (sport.comingSoon || !sport.players.length) continue;

  const t0 = Date.now();
  const idx = PG.buildIndex(sport);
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
  const lonely = sport.players.filter((p) => idx.teammates[p.id].size === 0);
  if (lonely.length) console.log(`  note: ${lonely.length} players with no teammates in data (e.g. ${lonely.slice(0, 3).map((p) => p.name).join(', ')})`);

  for (const mode of PG.MODES) {
    const probe = new PG.Game(sport, { mode: mode.id });
    const anchors = probe.anchorsFor();
    if (!probe.modeAvailable()) { console.log(`  ${mode.name.padEnd(10)}   — unavailable (${anchors.length} anchors in this era)`); continue; }
    if (anchors.length < 10) console.log(`  note: ${mode.id} has only ${anchors.length} anchors`);
    const RUNS = 100, CAP = 60;
    const lens = [];
    for (let r = 0; r < RUNS; r++) {
      const g = new PG.Game(sport, { mode: mode.id });
      const anchor = g.start();
      if (!mode.test(PG.careerMid(anchor))) fail(`${mode.id}: anchor ${anchor.name} outside era`);
      while (g.level < CAP && g.nextLevel()) {
        const t = g.current.target;
        if (!idx.teammates[anchor.id].has(t.id)) fail(`${t.name} is not a teammate of ${anchor.name}`);
        if (t.tier > PG.MAX_MYSTERY_TIER) fail(`deep cut ${t.name} used as mystery player`);
        // Typed name and autocomplete pick (by id) must both work.
        const res = r % 2 ? g.guess(t.name) : g.guess('', t.id);
        if (res.result !== 'correct') { fail(`guess failed: ${t.name} (${res.result})`); break; }
      }
      lens.push(g.totalLevels);
    }
    lens.sort((a, b) => a - b);
    const ex = anchors.slice().sort((a, b) => a.tier - b.tier).slice(0, 4).map((p) => p.name).join(', ');
    console.log(`  ${mode.name.padEnd(10)} ${String(anchors.length).padStart(3)} anchors, notable teammates min ${lens[0]} / median ${lens[lens.length >> 1]} / max ${lens[lens.length - 1]}  e.g. ${ex}`);
  }

  if (!PG.MODES.some((m) => new PG.Game(sport, { mode: m.id }).modeAvailable())) fail('no era mode is playable');
  for (const tier of sport.speedTiers || []) if (!(sport.sounds || {})['tier:' + tier.id]) console.log(`  note: no sound mapped for tier ${tier.id}`);

  for (const p of sport.players)
    for (const a of p.aliases) {
      const found = idx.byName.get(PG.normalize(a)) || [];
      if (!found.includes(p)) fail(`alias "${a}" does not resolve to ${p.name}`);
    }
}
console.log(failed ? '\nFAILED' : '\nOK');
process.exit(failed ? 1 : 0);
