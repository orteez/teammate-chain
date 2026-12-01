/** Entry for sounds.html: audition every synthesized sound. */
import './styles.css';
import { sound } from './audio/sound';

const groups: Record<string, [string, string][]> = {
  'NBA (by shot-clock tier)': [['swish', 'Swish'], ['fastbreak', 'Fast break'], ['jumper', 'Jumper'], ['buzzerBeater', 'Buzzer beater']],
  Misses: [['brick', 'Brick (rim clank + groan)'], ['timeout', 'Shot clock violation (buzzer)'], ['turnover', 'Turnover (whistle)']],
  NFL: [['touchdown', 'Touchdown'], ['firstDown', 'First down'], ['fieldGoal', 'Field goal'], ['hailMary', 'Hail Mary'], ['incomplete', 'Incomplete'], ['delayOfGame', 'Delay of game'], ['hut', 'Hut!']],
  MLB: [['homeRun', 'Home run'], ['double', 'Double'], ['single', 'Single'], ['walkOff', 'Walk-off'], ['strike', 'Strike'], ['batCrack', 'Bat crack'], ['mittPop', 'Mitt pop']],
  'Game flow': [['countdown', 'Countdown dribble'], ['tipOff', 'Tip-off whistle'], ['stageUp', 'New stage'], ['gameOver', 'Final horn'], ['newBest', 'New best (crowd)']],
  UI: [['tick', 'Scoreboard tick'], ['clockBeep', 'Last-5s beep'], ['blip', 'Soft blip']],
};

const root = document.getElementById('groups')!;
for (const [title, items] of Object.entries(groups)) {
  root.insertAdjacentHTML('beforeend', `<h2>${title}</h2><div class="grid">${items.map(([id, label]) => `<button class="btn primary" data-s="${id}">${label}</button>`).join('')}</div>`);
}
root.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-s]');
  if (b) { sound.unlock(); sound.play(b.dataset.s!); }
});
Object.assign(window, { __sound: sound }); // for tests
