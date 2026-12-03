/** Start screen: sport picker (feature-flagged, lazily loaded), daily game, era modes, custom-game banner, leaderboards. */
import { DAILY_MODE, DEFAULT_SPEED_TIERS, DIFFICULTIES, GAME_LENGTH, Game, LENGTHS, MODES, dayKey, type Difficulty, type Length } from '../core/engine';
import { LEADERBOARD_SIZE, type LeaderboardEntry } from '../core/leaderboard';
import { CLOCKS } from '../core/shared';
import { CATALOG, loadSport, metaFor, type SportMeta } from '../sports';
import { $, esc, store } from './dom';
import { applyTheme, labels } from './presentation';
import { boardId, dailyKey, sport, state, type DailyRecord, type Play } from './state';

/** Sports shown in the picker = feature-flagged on. Playable = has data. */
export const visibleSports = () => CATALOG.filter((m) => state.flags.sportEnabled(m.id));
export const playable = (m: SportMeta | undefined) => !!m && !m.comingSoon;

/** Which sport to open with: the saved one if still enabled + playable, else the first that is. */
export function initialSportId(): string {
  const saved = store.get('sport', 'nba');
  if (playable(metaFor(saved)) && state.flags.sportEnabled(saved)) return saved;
  return (visibleSports().find(playable) || CATALOG[0]).id;
}

// Only the latest pick applies: until its data arrives, sportId and sport both stay on the
// old sport, so a game started (or a mode cached) mid-load never mixes two sports.
let latestPick = 0;
export async function selectSport(id: string, after: () => void = renderStart) {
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
  after();
}

// Era modes need a few anchors to be playable; cache per sport (NBA has 5k players).
const modeCache: Record<string, Record<string, boolean>> = {};
function availableModes(): Record<string, boolean> {
  if (!modeCache[state.sportId]) {
    const probe = new Game(sport());
    modeCache[state.sportId] = Object.fromEntries([...MODES, DAILY_MODE].map((m) => [m.id, probe.modeAvailable(m)]));
  }
  return modeCache[state.sportId];
}

/** Leave a custom game (drops ?g= from the URL) and go back to the regular start screen. */
export function leaveCustom() {
  state.play = { kind: 'era' };
  const url = new URL(location.href);
  url.searchParams.delete('g');
  history.replaceState(null, '', url);
  renderStart();
}

export function renderStart() {
  const custom = state.play.kind === 'custom' ? state.play.game : null;
  const wrap = $('sport-picker');
  wrap.innerHTML = '';
  const sports = visibleSports();
  wrap.hidden = sports.length <= 1 || !!custom; // nothing to choose, or locked to the custom game's sport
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

  renderCustomBanner();
  $('daily-card').hidden = !!custom;
  $('mode-label').hidden = !!custom;
  $('mode-picker').hidden = !!custom;
  $('game-options').hidden = !!custom;
  $('btn-create').hidden = !state.online || !!custom;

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
  renderSeg('length-picker', Object.values(LENGTHS).map((l) => [l.id, `${l.name}<small>${l.note}</small>`]), state.length, (v) => { state.length = v as Length; store.set('length', v); renderStart(); });
  renderSeg('clue-picker', Object.values(DIFFICULTIES).map((d) => [d.id, `${d.name}<small>${d.note}</small>`]), state.difficulty, (v) => { state.difficulty = v as Difficulty; store.set('difficulty', v); renderStart(); });
  if (!custom) renderDaily();
  renderBoard('start-board', 5, null, custom ? state.play : { kind: 'era' });
  renderFlagNote();
}

function renderCustomBanner() {
  const el = $('custom-banner');
  const custom = state.play.kind === 'custom' ? state.play.game : null;
  if (state.notice) {
    el.hidden = false;
    el.className = 'custom-banner error';
    el.innerHTML = `${esc(state.notice)} <button class="chip-btn" id="notice-ok">OK</button>`;
    $('notice-ok').onclick = () => { state.notice = ''; renderStart(); };
    return;
  }
  el.hidden = !custom;
  el.className = 'custom-banner';
  if (!custom) return;
  const anchorName = custom.anchor.split('|')[0];
  const clock = CLOCKS[custom.clock] || CLOCKS.normal;
  el.innerHTML = `<div class="cb-kicker">🎯 CUSTOM GAME · ${esc(sport().emoji)} ${esc(sport().name)}</div>
    <div class="cb-title">${esc(custom.title)}</div>
    <div class="cb-meta">by ${esc(custom.creator)} · name <b>${esc(anchorName)}</b>'s teammates</div>
    <div class="cb-rules"><span>${custom.pool.length} players</span><span>${custom.lives} ${custom.lives === 1 ? 'life' : 'lives'}</span><span>${esc(clock.label)} clock</span><span>${DIFFICULTIES[custom.difficulty || 'default'].name} clues</span>${custom.plays ? `<span>played ${custom.plays.toLocaleString()}×</span>` : ''}</div>
    <button class="chip-btn" id="leave-custom">Leave · play the regular game</button>`;
  $('leave-custom').onclick = leaveCustom;
}

/** A row of toggle buttons (one picked). */
export function renderSeg(id: string, options: [string, string][], current: string, onPick: (v: string) => void) {
  const el = $(id);
  el.innerHTML = options
    .map(([v, label]) => `<button type="button" role="radio" aria-checked="${v === current}" class="${v === current ? 'on' : ''}" data-v="${esc(v)}">${label}</button>`)
    .join('');
  el.onclick = (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b || b.dataset.v === current) return;
    current = b.dataset.v!;
    el.querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
    onPick(current);
  };
}

// ---------- daily ----------
export const dailyRecord = (day = dayKey()): DailyRecord | null => store.get<DailyRecord | null>(dailyKey(state.sportId, day), null);

function msUntilTomorrow() {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - now.getTime();
}
const fmtDay = (day: string) => new Date(day + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

let dailyStart: (() => void) | null = null;
/** play.ts registers how to start a game (avoids a circular import). */
export const onDailyStart = (fn: () => void) => { dailyStart = fn; };

function renderDaily() {
  const el = $('daily-card');
  const day = dayKey();
  if (!availableModes().daily) {
    el.hidden = true;
    return;
  }
  const rec = dailyRecord(day);
  const h = Math.floor(msUntilTomorrow() / 3_600_000);
  const m = Math.floor((msUntilTomorrow() % 3_600_000) / 60_000);
  let body: string;
  if (rec?.score != null) {
    body = `<div class="daily-done">Today: <b>${rec.score.toLocaleString()}</b> pts${rec.correct != null ? ` · <b>${rec.correct}/${GAME_LENGTH}</b>` : ''}${rec.rank ? ` · <b>#${rec.rank}</b>${rec.total ? ` of ${rec.total.toLocaleString()}` : ''}` : ''}</div>
      <div class="daily-next">Next daily in ${h}h ${m}m</div>`;
  } else if (rec?.started) {
    body = `<div class="daily-done">You started today's game — it's one shot a day.</div><div class="daily-next">Next daily in ${h}h ${m}m</div>`;
  } else {
    body = `<button class="btn primary daily-btn" id="btn-daily">▶ PLAY TODAY'S GAME</button>
      <div class="daily-next">Same player for everyone · ${GAME_LENGTH} players · default clues · one shot · ${h}h ${m}m left</div>`;
  }
  el.innerHTML = `<div class="daily-head"><b>📅 DAILY CHALLENGE</b><span>${esc(fmtDay(day))}</span></div>${body}<div class="daily-board" id="daily-board"></div>`;
  const btn = document.getElementById('btn-daily');
  if (btn) btn.onclick = () => { state.play = { kind: 'daily', day }; dailyStart?.(); };
  renderBoard('daily-board', 3, null, { kind: 'daily', day }, true);
}

// ---------- leaderboards ----------
function boardTitle(play: Play): string {
  const s = sport();
  if (play.kind === 'daily') return `${s.emoji} ${s.name} · Daily · ${fmtDay(play.day)}`;
  if (play.kind === 'custom') return `🎯 ${play.game.title}`;
  const mode = MODES.find((m) => m.id === state.modeId)!;
  return `${s.emoji} ${s.name} · ${mode.name} · ${LENGTHS[state.length].name} · ${DIFFICULTIES[state.difficulty].name}`;
}

const sameEntry = (a: LeaderboardEntry, b: LeaderboardEntry | null) =>
  !!b && ((a as { id?: number }).id != null ? (a as { id?: number }).id === (b as { id?: number }).id : a.date === b.date && a.score === b.score);

export async function renderBoard(elId: string, limit = LEADERBOARD_SIZE, highlight: LeaderboardEntry | null = null, play: Play = state.play, compact = false) {
  const el = document.getElementById(elId);
  if (!el) return;
  const id = boardId(play);
  let entries: LeaderboardEntry[];
  try {
    entries = await state.leaderboard.list(id, limit);
  } catch (e) {
    console.error(e);
    el.innerHTML = `<h4>${esc(boardTitle(play))}</h4><div class="empty">Leaderboard unavailable right now.</div>`;
    return;
  }
  if (boardId(play) !== id) return; // sport changed while loading
  const where = state.leaderboard.online ? '' : ' <small class="local">(this device)</small>';
  const title = compact ? '' : `<h4>${esc(boardTitle(play))}${where}</h4>`;
  if (!entries.length) {
    el.innerHTML = title + `<div class="empty">${play.kind === 'daily' ? 'No scores yet today.' : 'No scores yet — be the first.'}</div>`;
    return;
  }
  el.innerHTML =
    title +
    (compact ? '<table>' : '<table><thead><tr><th></th><th>Player</th><th class="meta">Correct</th><th class="score">Points</th></tr></thead>') +
    entries
      .map(
        (e, i) => `<tr class="${sameEntry(e, highlight) ? 'me' : ''}">
        <td class="rank">${i + 1}</td><td>${esc(e.name)}${e.agent ? '<span class="agent-badge" title="AI agent / bot" aria-label="AI agent">🤖</span>' : ''}${e.anchor && play.kind === 'era' ? `<small class="anchor"> · ${esc(e.anchor)}</small>` : ''}</td>
        <td class="meta" title="Players named">${e.correct ?? '–'} ✓</td><td class="score">${e.score.toLocaleString()}</td></tr>`
      )
      .join('') +
    '</table>';
}

function renderFlagNote() {
  const note = $('flag-note');
  const o = Object.entries(state.flags.overrides);
  note.hidden = !o.length;
  if (o.length) note.innerHTML = `Test flags on: ${o.map(([k, v]) => `${v ? '+' : '−'}${esc(k)}`).join(', ')} · <a href="?flags=reset">reset</a>`;
}
