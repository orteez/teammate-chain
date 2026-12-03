/** Boot: flags, leaderboard, saved prefs, first sport load, event wiring. */
import { sound } from '../audio/sound';
import { MODES, isDifficulty, isLength } from '../core/engine';
import { loadFlags } from '../core/flags';
import { ApiLeaderboard, apiAvailable, fetchGame } from '../core/api';
import { LocalLeaderboard } from '../core/leaderboard';
import { loadSport, metaFor } from '../sports';
import { bindCreate } from './create';
import { store } from './dom';
import { trackKeyboard, unlockAudioOnFirstGesture } from './mobile';
import { bindPlay } from './play';
import { initialSportId, playable, renderStart } from './start';
import { state } from './state';

export async function startApp() {
  state.flags = loadFlags();
  // With the server: shared leaderboards, daily boards and custom games. Without (static hosting): local scores.
  state.online = await apiAvailable();
  state.leaderboard = state.online ? new ApiLeaderboard() : new LocalLeaderboard();
  state.muted = sound.muted = store.get('muted', false);
  const savedMode = store.get('mode', 'modern');
  state.modeId = MODES.some((m) => m.id === savedMode) ? savedMode : 'modern';
  state.sportId = initialSportId();
  const savedLength = store.get('length', 'classic');
  state.length = isLength(savedLength) ? savedLength : 'classic';
  const savedDifficulty = store.get('difficulty', 'default');
  state.difficulty = isDifficulty(savedDifficulty) ? savedDifficulty : 'default';

  // A shared custom game: ?g=<code>
  const code = new URLSearchParams(location.search).get('g');
  if (code) {
    if (!state.online) state.notice = "Custom games need the game server, which isn't reachable right now.";
    else
      try {
        const game = await fetchGame(code);
        if (!playable(metaFor(game.sport))) throw new Error('unknown sport');
        state.play = { kind: 'custom', game };
        state.sportId = game.sport;
      } catch {
        state.notice = `Couldn't find the custom game "${code}". Check the link?`;
      }
  }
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
  bindCreate();
  unlockAudioOnFirstGesture();
  trackKeyboard();
  renderStart();
  document.body.classList.add('ready');

  // Hooks for automated tests (?debug).
  if (/[?&]debug\b/.test(location.search)) Object.assign(window, { __pg: () => state.game, __sport: () => state.sport, __sound: sound, __state: state });
}
