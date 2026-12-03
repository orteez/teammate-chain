/*
 * NHL — coming soon. To add it: write tools/build-nhl.ts (output data/sports/nhl.json via writeSportData in
 * tools/lib.ts, same player line format as the others), then remove comingSoon here and in src/sports/index.ts.
 * Season keys: the year the season ends (2016 = 2015-16).
 */
import { defineSport } from './registry';

export default defineSport({
  id: 'nhl',
  name: 'NHL',
  emoji: '🏒',
  comingSoon: true,
  theme: 'hockey', // falls back to the plain arena until src/themes/hockey.ts exists
});
