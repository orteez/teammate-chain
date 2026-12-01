/*
 * NHL data — coming soon.
 * Fill in teams + rawPlayers (same format as nba.js) and remove comingSoon.
 * Season keys: use whatever year the season is "named" by, consistently.
 *   NFL/MLB: calendar season (2023).   NHL: year the season ends (2016 = 2015-16).
 * Example player line:  "Full Name|POS|TIER|TEAM:2015-2019,TEAM:2020|Alias"
 */
(function (root) {
  root.PG.registerSport({
    id: 'nhl',
    name: 'NHL',
    emoji: '🏒',
    comingSoon: true,
    theme: 'hockey', // falls back to the plain arena until js/themes/hockey.js exists
    teams: {},
    rawPlayers: [],
  });
})(typeof window !== 'undefined' ? window : globalThis);
