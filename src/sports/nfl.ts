/*
 * NFL: every NFL/AFL/AAFC player since 1920. The data (teams + players) is generated into
 * nfl-data.ts by tools/build-nfl.ts from nflverse rosters; this file holds the sport's vocabulary.
 * Season keys = the season's year (2023 = the 2023 season).
 */
import { defineSport } from './registry';
import { rawPlayers, teams } from './nfl-data';

export default defineSport({
  id: 'nfl',
  name: 'NFL',
  emoji: '🏈',
  theme: 'football',
  teams,
  rawPlayers,
  positions: {
    QB: 'Quarterback', RB: 'Running back', FB: 'Fullback', WR: 'Wide receiver', TE: 'Tight end', OL: 'Offensive line', DL: 'Defensive line',
    LB: 'Linebacker', CB: 'Cornerback', S: 'Safety', DB: 'Defensive back', K: 'Kicker', P: 'Punter', LS: 'Long snapper',
  },
  labels: { start: '▶ KICKOFF', shoot: 'SNAP', wrong: 'INCOMPLETE' },
  speedTiers: [
    { id: 'touchdown', name: 'TOUCHDOWN', min: 0.8, color: '#39ff88', lines: ['Six on the board.', 'Took it to the house.', 'Spike it!'] },
    { id: 'firstdown', name: 'FIRST DOWN', min: 0.55, color: '#3de0ff', lines: ['Move the chains.', 'Fresh set of downs.'] },
    { id: 'fieldgoal', name: 'FIELD GOAL', min: 0.25, color: '#ffb320', lines: ['Right down the middle.', "It's good!"] },
    { id: 'hailmary', name: 'HAIL MARY', min: 0, color: '#ff4d6d', lines: ['Caught it in traffic!', 'Answered prayers.'] },
  ],
  missOutcomes: {
    timeout: { name: 'DELAY OF GAME', lines: ['Play clock hit zero.', 'Five-yard penalty.'] },
    skip: { name: 'FUMBLE', lines: ['Coughed it up.', 'Ball on the turf.'] },
  },
  sounds: {
    'tier:touchdown': 'touchdown', 'tier:firstdown': 'firstDown', 'tier:fieldgoal': 'fieldGoal', 'tier:hailmary': 'hailMary',
    brick: 'incomplete', timeout: 'delayOfGame', turnover: 'turnover', countdown: 'hut', tipOff: 'tipOff',
  },
});
