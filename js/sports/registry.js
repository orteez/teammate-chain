/*
 * Sport registry. Every sport file calls PG.registerSport({...}).
 *
 * Player line format (one string per player):
 *   "Full Name|POS|TIER|TEAM:from-to,TEAM:from-to|alias1;alias2"
 *
 *   TIER   1 = superstar, 2 = well-known starter, 3 = role player / deep cut
 *   from/to are season keys (for NBA/NHL: the year the season ENDS, e.g. 2016 = 2015-16;
 *   for NFL/MLB: the calendar season). A single year can be written as "TEAM:2019".
 *   Two players are teammates if they share a TEAM in at least one season key.
 */
(function (root) {
  const PG = (root.PG = root.PG || {});
  const SPORTS = (PG.SPORTS = PG.SPORTS || {});

  function parseStints(str) {
    return str.split(',').map((s) => {
      const [team, yrs] = s.trim().split(':');
      const [a, b] = yrs.split('-').map(Number);
      return { team: team.trim(), from: a, to: b || a };
    });
  }

  function parsePlayer(line, id) {
    const [name, pos, tier, stints, aliases] = line.split('|');
    return {
      id,
      name: name.trim(),
      pos: (pos || '').trim(),
      tier: Number(tier) || 3,
      stints: parseStints(stints),
      aliases: aliases ? aliases.split(';').map((a) => a.trim()).filter(Boolean) : [],
    };
  }

  PG.registerSport = function registerSport(def) {
    const players = (def.rawPlayers || []).map(parsePlayer);
    SPORTS[def.id] = Object.assign(
      {
        // Default season display: plain years.
        seasonSpan: (from, to) => (from === to ? `${from}` : `${from}–${to}`),
        teamName: (code) => (def.teams[code] ? def.teams[code].name : code),
      },
      def,
      { players }
    );
    return SPORTS[def.id];
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = PG;
})(typeof window !== 'undefined' ? window : globalThis);
