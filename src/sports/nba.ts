/*
 * NBA: every NBA/BAA player since 1946-47. Players and teams are built by tools/build-nba.ts (Basketball-Reference
 * data), stored in the database and served by the API; this file holds the sport's vocabulary.
 * Season keys = the year the season ends (2016 = 2015-16).
 */
import { defineSport } from './registry';

export default defineSport({
  id: 'nba',
  name: 'NBA',
  emoji: '🏀',
  theme: 'basketball',
  labels: { start: '▶ TIP OFF', shoot: 'SHOOT', wrong: 'BRICK' },
  positions: {
    G: 'Guard', F: 'Forward', C: 'Center', 'G-F': 'Guard / Forward', 'F-G': 'Forward / Guard',
    'F-C': 'Forward / Center', 'C-F': 'Center / Forward',
  },
  seasonSpan: (from, to) => `${from - 1}–${to}`,
});
