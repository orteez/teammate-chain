/** Start screen: sport picker (feature-flagged, lazily loaded), era modes, leaderboard preview. */
import { DEFAULT_SPEED_TIERS, Game, MODES } from '../core/engine';
import { LEADERBOARD_SIZE, type LeaderboardEntry } from '../core/leaderboard';
import { CATALOG, loadSport, metaFor, type SportMeta } from '../sports';
import { $, esc, store } from './dom';
import { applyTheme, labels } from './presentation';
import { boardId, sport, state } from './state';

/** Sports shown in the picker = feature-flagged on. Playable = has data. */
export const visibleSports = () => CATALOG.filter((m) => state.flags.sportEnabled(m.id));
const playable = (m: SportMeta | undefined) => !!m && !m.comingSoon;

/** Which sport to open with: the saved one if still enabled + playable, else the first that is. */
export function initialSportId(): string {
  const saved = store.get('sport', 'nba');
  if (playable(metaFor(saved)) && state.flags.sportEnabled(saved)) return saved;
  return (visibleSports().find(playable) || CATALOG[0]).id;
}

// Only the latest pick applies: until its data arrives, sportId and sport both stay on the
// old sport, so a game started (or a mode cached) mid-load never mixes two sports.
let latestPick = 0;
export async function selectSport(id: string) {
  const pick = ++latestPick;
  let data;
  try {
    data = await loadSport(id);
  } catch (e) {
    console.error(e); // keep the current sport; tapping the button again retries
    return;
  }
  if (pick !== latestPick) return;
  state.sportId = id;
  store.set('sport', id);
  state.sport = data;
  renderStart();
}

// Era modes need a few anchors to be playable; cache per sport (NBA has 5k players).
const modeCache: Record<string, Record<string, boolean>> = {};
function availableModes(): Record<string, boolean> {
  if (!modeCache[state.sportId]) {
    const probe = new Game(sport());
    modeCache[state.sportId] = Object.fromEntries(MODES.map((m) => [m.id, probe.modeAvailable(m)]));
  }
  return modeCache[state.sportId];
}

export function renderStart() {
  const wrap = $('sport-picker');
  wrap.innerHTML = '';
  const sports = visibleSports();
  wrap.hidden = sports.length <= 1; // nothing to choose
  for (const m of sports) {
    const b = document.createElement('button');
    b.className = 'sport' + (m.id === state.sportId ? ' selected' : '');
    b.disabled = !playable(m);
    b.innerHTML = `<span class="emoji">${m.emoji}</span>${m.name}<small>${esc(m.blurb)}</small>`;
    b.onclick = () => selectSport(m.id);
    wrap.appendChild(b);
  }
  applyTheme();
  const L = labels();
  $('btn-start').textContent = L.start;
  $('btn-shoot').textContent = L.shoot;
  $('howto-tiers').innerHTML = (sport().speedTiers || DEFAULT_SPEED_TIERS).map((t) => `<b>${esc(t.name)}</b>`).join(' → ');

  const avail = availableModes();
  if (!avail[state.modeId]) state.modeId = (MODES.find((m) => avail[m.id]) || MODES[0]).id;
  const modes = $('mode-picker');
  modes.innerHTML = '';
  for (const m of MODES) {
    const b = document.createElement('button');
    b.className = 'mode' + (m.id === state.modeId ? ' selected' : '');
    b.disabled = !avail[m.id];
    b.innerHTML = `<b>${m.name}</b><span>${m.label}</span><small>${b.disabled ? `Not enough ${esc(sport().name)} data yet` : `${m.difficulty} · x${m.mult} pts`}</small>`;
    b.onclick = () => { state.modeId = m.id; store.set('mode', m.id); renderStart(); };
    modes.appendChild(b);
  }
  renderBoard('start-board', 5);
  renderFlagNote();
}

function renderFlagNote() {
  const note = $('flag-note');
  const o = Object.entries(state.flags.overrides);
  note.hidden = !o.length;
  if (o.length) note.innerHTML = `Test flags on: ${o.map(([k, v]) => `${v ? '+' : '−'}${esc(k)}`).join(', ')} · <a href="?flags=reset">reset</a>`;
}

export async function renderBoard(elId: string, limit = LEADERBOARD_SIZE, highlight: LeaderboardEntry | null = null) {
  const entries = await state.leaderboard.list(boardId(), limit);
  const el = $(elId);
  const mode = MODES.find((m) => m.id === state.modeId)!;
  const title = `<h4>${esc(sport().emoji + ' ' + sport().name)} · ${esc(mode.name)} leaderboard</h4>`;
  if (!entries.length) {
    el.innerHTML = title + '<div class="empty">No scores yet — be the first.</div>';
    return;
  }
  el.innerHTML =
    title +
    '<table>' +
    entries
      .map(
        (e, i) => `<tr class="${highlight && e.date === highlight.date && e.score === highlight.score ? 'me' : ''}">
        <td class="rank">${i + 1}</td><td>${esc(e.name)}${e.agent ? '<span class="agent-badge" title="AI agent / bot" aria-label="AI agent">🤖</span>' : ''}${e.anchor ? `<small class="anchor"> · ${esc(e.anchor)}</small>` : ''}</td>
        <td class="meta">Lvl ${e.level}</td><td class="score">${e.score.toLocaleString()}</td></tr>`
      )
      .join('') +
    '</table>';
}
