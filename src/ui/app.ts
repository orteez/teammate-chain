/** Boot: flags, leaderboard, saved prefs, first sport load, event wiring. */
import { sound } from '../audio/sound';
import { MODES } from '../core/engine';
import { loadFlags } from '../core/flags';
import { LocalLeaderboard } from '../core/leaderboard';
import { loadSport } from '../sports';
import { store } from './dom';
import { trackKeyboard, unlockAudioOnFirstGesture } from './mobile';
import { bindPlay } from './play';
import { initialSportId, renderStart } from './start';
import { state } from './state';

export async function startApp() {
  state.flags = loadFlags();
  state.leaderboard = new LocalLeaderboard();
  state.muted = sound.muted = store.get('muted', false);
  const savedMode = store.get('mode', 'modern');
  state.modeId = MODES.some((m) => m.id === savedMode) ? savedMode : 'modern';
  state.sportId = initialSportId();
  try {
    state.sport = await loadSport(state.sportId);
  } catch (e) {
    console.error(e);
    const btn = document.getElementById('btn-start')!;
    btn.textContent = "Couldn't load — tap to retry";
    btn.dataset.retry = '';
    btn.onclick = () => location.reload();
    return;
  }

  bindPlay();
  unlockAudioOnFirstGesture();
  trackKeyboard();
  renderStart();
  document.body.classList.add('ready');

  // Hooks for automated tests (?debug).
  if (/[?&]debug\b/.test(location.search)) Object.assign(window, { __pg: () => state.game, __sound: sound, __state: state });
}
