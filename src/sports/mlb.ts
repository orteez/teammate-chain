/*
 * MLB: every AL/NL player since 1901. The data (teams + players) is generated into
 * mlb-data.ts by tools/build-mlb.ts from the Lahman Baseball Database; this file holds the sport's vocabulary.
 * Season keys = calendar year.
 */
import { defineSport } from './registry';
import { rawPlayers, teams } from './mlb-data';

export default defineSport({
  id: 'mlb',
  name: 'MLB',
  emoji: '⚾',
  theme: 'baseball',
  teams,
  rawPlayers,
  positions: { P: 'Pitcher', C: 'Catcher', '1B': 'First base', '2B': 'Second base', '3B': 'Third base', SS: 'Shortstop', OF: 'Outfield', DH: 'Designated hitter' },
  labels: { start: '▶ PLAY BALL', shoot: 'SWING', wrong: 'STRIKE' },
  speedTiers: [
    { id: 'homerun', name: 'HOME RUN', min: 0.8, color: '#39ff88', lines: ['Going, going, gone!', 'See ya!', 'Upper deck.'] },
    { id: 'double', name: 'DOUBLE', min: 0.55, color: '#3de0ff', lines: ['Into the gap.', 'Stand-up double.'] },
    { id: 'single', name: 'SINGLE', min: 0.25, color: '#ffb320', lines: ['Base knock.', 'Found a hole.'] },
    { id: 'walkoff', name: 'WALK-OFF', min: 0, color: '#ff4d6d', lines: ['Mob scene at home plate!', 'Last-second heroics.'] },
  ],
  missOutcomes: {
    timeout: { name: 'PITCH CLOCK VIOLATION', lines: ['Automatic strike.', 'The clock got you.'] },
    skip: { name: 'CAUGHT LOOKING', lines: ['Strike three, called.', 'Took it right down the middle.'] },
  },
  sounds: {
    'tier:homerun': 'homeRun', 'tier:double': 'double', 'tier:single': 'single', 'tier:walkoff': 'walkOff',
    brick: 'strike', timeout: 'timeout', turnover: 'strike', countdown: 'mittPop', tipOff: 'batCrack',
  },
});
