/** Game flow (start → levels → reveal → game over), the clock loop, and answer input. */
import { sound } from '../audio/sound';
import { countPlay } from '../core/api';
import { COMPLETE_BONUS_PER_LIFE, DIFFICULTIES, GAME_LENGTH, Game, seededRng, type GuessResult } from '../core/engine';
import { LEADERBOARD_SIZE } from '../core/leaderboard';
import { CLOCKS, playerKey } from '../core/shared';
import type { MissReason, Player } from '../types';
import { countUp, flipText } from './anim';
import { $, esc, pick, restartAnim, sleep, store } from './dom';
import { labels, sfx, shotCtx, tierColor } from './presentation';
import {
  buildShotClock, bumpScore, feedback, floatPoints, hideResult, overlay, renderChain, renderControls, renderHud,
  renderLevel, renderTeams, renderTimer, resetScore, setLivePoints, setShotClock, setViolation, show, showResult,
} from './render';
import { dailyRecord, leaveCustom, onDailyStart, renderBoard, renderStart } from './start';
import { boardId, dailyKey, game, sport, state, type DailyRecord } from './state';

let rafId = 0;
let lastTs = 0;
let lastWholeSecond: number | null = null;
let pendingNext: (() => void) | null = null; // resolver for the reveal pause
let activeSuggestion = 0;

// ---------- reveal pause ----------
/** Shows NEXT with a draining bar. Resolves on timeout, tap, or Enter. */
function waitNext(ms: number): Promise<void> {
  const btn = $('btn-next');
  const bar = $('next-bar');
  $('btn-shoot').hidden = true;
  btn.hidden = false;
  bar.style.setProperty('--dur', ms + 'ms');
  restartAnim(bar, 'run');
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(t);
      pendingNext = null;
      btn.hidden = true;
      $('btn-shoot').hidden = false;
      resolve();
    };
    const t = setTimeout(done, ms);
    pendingNext = done;
  });
}
const skipReveal = () => pendingNext?.();

// ---------- clock loop ----------
function loop(ts: number) {
  const dt = lastTs ? Math.min(0.25, (ts - lastTs) / 1000) : 0;
  lastTs = ts;
  const g = state.game;
  if (g?.current && !state.busy) {
    const expired = g.tick(dt);
    const whole = Math.ceil(g.current.timeLeft);
    if (whole !== lastWholeSecond && whole <= 5 && whole > 0) sfx.tick();
    lastWholeSecond = whole;
    renderTimer();
    if (expired) onMiss('timeout');
  }
  rafId = requestAnimationFrame(loop);
}

// ---------- flow ----------
/** Build the game for what was picked: an era game, today's daily, or a custom game. Null = can't start. */
function newGame(): { g: Game; anchor: ReturnType<Game['start']> } | null {
  const play = state.play;
  if (play.kind === 'daily') {
    if (dailyRecord(play.day)?.started) return null; // one shot a day
    // Same seed for everyone: same anchor, same order of mystery players.
    const g = new Game(sport(), { mode: 'daily', rng: seededRng(`daily:${state.sportId}:${play.day}`), length: GAME_LENGTH, difficulty: 'default' });
    const rec: DailyRecord = { started: true };
    store.set(dailyKey(state.sportId, play.day), rec);
    return { g, anchor: g.start() };
  }
  if (play.kind === 'custom') {
    const c = play.game;
    const byKey = new Map(sport().players.map((p) => [playerKey(p), p]));
    const anchor = byKey.get(c.anchor);
    const pool = c.pool.map((k) => byKey.get(k)?.id).filter((id): id is number => id != null);
    if (!anchor || !pool.length) {
      state.notice = "This custom game uses players that aren't in our data anymore.";
      leaveCustom();
      return null;
    }
    const g = new Game(sport(), { mode: 'custom', lives: c.lives, timeScale: (CLOCKS[c.clock] || CLOCKS.normal).scale, pool, length: null, difficulty: c.difficulty || 'default' });
    countPlay(c.code);
    return { g, anchor: g.start(anchor) };
  }
  const g = new Game(sport(), { mode: state.modeId, length: state.length === 'unlimited' ? null : GAME_LENGTH, difficulty: state.difficulty });
  return { g, anchor: g.start() };
}

export async function startGame() {
  sound.unlock(); // still inside the click: iOS only allows audio to start from a user gesture
  state.isAgent = $<HTMLInputElement>('is-agent').checked; // read once per game
  const made = newGame();
  if (!made) {
    if (state.play.kind === 'daily') state.play = { kind: 'era' };
    return renderStart();
  }
  const { g, anchor } = made;
  state.game = g;
  state.gamePlay = state.play;
  resetScore();
  show('game');
  state.busy = true;
  buildShotClock();
  renderHud();
  renderChain();
  renderControls();
  feedback(`Every level is someone who played with ${anchor.name}.`, 'info');
  $<HTMLInputElement>('guess').value = '';
  hideSuggestions();
  if (!rafId) { lastTs = 0; rafId = requestAnimationFrame(loop); }
  await renderAnchor(anchor);
  await sleep(1600);
  for (const n of ['3', '2', '1']) { sfx.count(); await overlay(state.theme.countdownHTML(n), 520); }
  sfx.go();
  advance();
}

async function renderAnchor(anchor: Player, next = false) {
  hideResult();
  const g = game();
  $('link-line').innerHTML = next ? 'New player — the next levels played with them' : `Your player — every level played with them`;
  const goal = g.unlimited ? `${g.mysteryPool().filter((p) => !g.used.has(p.id)).length} teammates to go` : `name ${g.totalLevels} teammates`;
  $('mystery-meta').textContent = [sport().positions?.[anchor.pos] || anchor.pos, goal].filter(Boolean).join(' · ');
  renderTeams(anchor.stints, { showYears: true });
  setLivePoints('—');
  $('potential').innerHTML = '';
  setShotClock(1);
  await flipText($('mystery-name'), anchor.name, '', sfx.flip);
}

async function advance() {
  const c = game().nextLevel();
  if (!c) return endGame();
  lastWholeSecond = null;
  if (c.newAnchor) {
    // Unlimited: the last anchor ran out of teammates; introduce the next one before the level starts.
    state.busy = true;
    renderControls();
    renderHud(); renderChain();
    feedback(`${c.link.name}: every level now played with them.`, 'info');
    sfx.stageUp();
    await overlay(`NEW PLAYER<span class="sub">${esc(c.link.name)}</span>`, 1400);
    await renderAnchor(c.link, true);
    await sleep(1400);
  }
  renderHud(); renderChain(); renderLevel(); renderTimer();
  feedback('');
  $<HTMLInputElement>('guess').value = '';
  hideSuggestions();
  if (c.stage.minLevel === c.level && c.level > 1) {
    state.busy = true;
    renderControls();
    sfx.stageUp();
    await overlay(`${c.stage.name.toUpperCase()}<span class="sub">Level ${c.level} · ${c.stage.time}s clock</span>`, 1400);
  }
  state.busy = false;
  renderControls();
  $('guess').focus();
}

async function onCorrect(res: Extract<GuessResult, { result: 'correct' }>) {
  state.busy = true;
  renderControls();
  hideSuggestions();
  const c = game().current!;
  const color = tierColor(res.tier);
  // 1. flash the zone the answer landed in
  const zone = $('sc-zones').querySelector(`[data-id="${res.tier.id}"]`);
  if (zone) restartAnim(zone, 'landed');
  feedback('');
  // 2. shot cut-scene (theme); the tier sound fires on contact
  $('card').classList.add('shooting');
  await state.theme.shot(res.tier.id, shotCtx(() => sfx.tier(res.tier)));
  $('card').classList.remove('shooting');
  $('card').classList.add('correct');
  // 3. split-flap the name in
  renderTeams(res.player.stints, { showYears: true });
  await flipText($('mystery-name'), res.player.name, 'good', sfx.flip);
  // 4. slam the tier banner, count points into the score
  showResult({
    tierName: res.tier.name,
    color,
    name: res.player.name,
    pts: res.points,
    line: pick(res.tier.lines.length ? res.tier.lines : ['']),
    alt: res.alt ? `Also fits — we were thinking ${c.target.name}` : '',
  });
  floatPoints(res.points, color);
  setLivePoints('+' + res.points.toLocaleString());
  renderHud();
  renderChain();
  bumpScore();
  // 5. pause on the moment; tap / Enter skips
  await waitNext(res.alt ? 3200 : 2400);
  advance();
}

async function onMiss(reason: MissReason) {
  if (state.busy) return;
  state.busy = true;
  const r = game().miss(reason);
  if (!r) return;
  renderControls();
  hideSuggestions();
  // No shot gets off on a violation/turnover: freeze the clock, buzz, flash red.
  if (reason === 'timeout') { sfx.timeout(); setViolation(true); } else sfx.turnover();
  $('card').classList.add('missed');
  setLivePoints('0');
  $('live-points').style.color = 'var(--bad)';
  $('potential').innerHTML = '';
  renderHud();
  renderChain();
  renderTeams(r.player.stints, { showYears: true });
  await flipText($('mystery-name'), r.player.name, 'bad', sfx.flip);
  showResult({ tierName: r.outcome.name, color: 'var(--bad)', name: r.player.name, pts: null, line: pick(r.outcome.lines) });
  feedback(r.over ? 'Out of lives.' : `${r.lives} ${r.lives === 1 ? 'life' : 'lives'} left`, 'bad');
  await waitNext(2600);
  if (r.over) endGame(); else advance();
}

async function endGame() {
  const g = game();
  state.busy = true;
  show('over');
  sfx.gameOver();
  const correct = g.chain.filter((e) => e.result === 'correct').length;
  const final = { score: g.score, level: Math.max(0, g.level), streak: g.bestStreak, correct };
  const play = state.gamePlay;
  const board = boardId(play);
  // Fetch the current best in the background: everything on screen is filled in before any await.
  const topP = state.leaderboard.list(board, 1).catch(() => []);
  $('over-title').textContent = g.completed ? (correct === g.totalLevels ? 'PERFECT GAME' : 'GAME COMPLETE') : play.kind === 'daily' ? 'DAILY FINAL' : 'FINAL';
  $('btn-again').hidden = play.kind === 'daily'; // one shot a day
  const share = $('btn-share');
  share.hidden = play.kind === 'era' || !state.online && play.kind === 'custom';
  share.textContent = play.kind === 'daily' ? 'SHARE RESULT' : 'SHARE THIS GAME';
  share.className = play.kind === 'daily' ? 'btn primary big' : 'btn ghost';
  share.onclick = () => shareResult(g);
  $('share-note').textContent = '';
  if (play.kind === 'daily') {
    store.set(dailyKey(state.sportId, play.day), { started: true, score: final.score, level: final.level, correct, grid: resultGrid(g) } satisfies DailyRecord);
  }
  $('new-best').classList.remove('show');
  $('final-stats').innerHTML = (
    [
      [g.unlimited ? correct : `${correct}/${g.totalLevels}`, 'Correct'],
      [final.level, 'Level reached'],
      [final.streak, 'Best streak'],
      [play.kind === 'era' ? g.mode.name : play.kind === 'daily' ? 'Daily' : 'Custom', `${g.unlimited ? 'Unlimited' : `${g.totalLevels} players`} · ${DIFFICULTIES[g.difficulty].name}`],
    ] as [string | number, string][]
  ).map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
  $('final-chain').innerHTML = g.chain.map((e) => `<span class="chain-item ${e.result}">${esc(e.player.name)}${e.points ? ` +${e.points.toLocaleString()}` : ''}</span>`).join('');
  const who = g.anchors.map((a) => esc(a.name)).join(', ');
  $('over-note').innerHTML = g.completed
    ? `You named ${correct} of ${g.totalLevels} of ${who}'s teammates. +${Math.round(g.lives * COMPLETE_BONUS_PER_LIFE * g.mult).toLocaleString()} bonus for ${g.lives} ${g.lives > 1 ? 'lives' : 'life'} left.`
    : g.unlimited
      ? `Unlimited run: ${correct} teammates named (${who})`
      : `${who}'s teammates — you named ${correct} of ${g.totalLevels}`;

  const form = $<HTMLFormElement>('submit-score');
  form.classList.remove('show');
  renderBoard('over-board', LEADERBOARD_SIZE, null, play);
  await countUp($('final-score'), 0, final.score, Math.min(1800, 500 + final.score / 40), sfx.flip);
  const top = await topP;
  const isBest = final.score > 0 && (!top.length || final.score > top[0].score);
  $('new-best').classList.toggle('show', isBest);
  if (isBest) sfx.newBest();

  const qualifies = await state.leaderboard.qualifies(board, final.score).catch(() => false);
  form.classList.toggle('show', qualifies);
  if (qualifies) {
    const input = $<HTMLInputElement>('player-name');
    input.value = store.get('name', '');
    // Focus only with a real keyboard: on phones it would pop the on-screen keyboard over the exits.
    if (matchMedia('(pointer: fine)').matches) {
      input.focus();
      input.select();
    }
    $('submit-label').textContent = play.kind === 'daily' ? "Post your score to today's board" : 'You made the leaderboard! Enter your name';
    form.onsubmit = async (e) => {
      e.preventDefault();
      const name = input.value.trim() || 'Anonymous';
      store.set('name', name);
      const entry = { name, ...final, anchor: g.anchor.name, agent: state.isAgent || undefined, date: new Date().toISOString() };
      form.onsubmit = (ev) => ev.preventDefault(); // one submission per game
      try {
        const res = await state.leaderboard.submit(board, entry);
        form.classList.remove('show');
        if (res.rank) $('share-note').textContent = `You're #${res.rank}${res.total ? ` of ${res.total.toLocaleString()}` : ''} on this board.`;
        if (play.kind === 'daily') {
          const rec = dailyRecord(play.day);
          if (rec) store.set(dailyKey(state.sportId, play.day), { ...rec, rank: res.rank, total: res.total } satisfies DailyRecord);
        }
        renderBoard('over-board', LEADERBOARD_SIZE, res.entry || entry, play);
      } catch (err) {
        $('share-note').textContent = `Couldn't save your score: ${(err as Error).message}`;
        form.classList.remove('show');
      }
    };
  }
}

// ---------- sharing ----------
/** 🟩 correct, 🟥 missed — one square per level. */
function resultGrid(g: Game): string {
  const cells = g.chain.filter((e) => e.result !== 'anchor').map((e) => (e.result === 'correct' ? '🟩' : '🟥'));
  return cells.length > 30 ? cells.slice(0, 30).join('') + '…' : cells.join('');
}

const siteUrl = () => location.origin + location.pathname.replace(/index\.html$/, '');

async function shareResult(g: Game) {
  const play = state.gamePlay;
  let text: string;
  let url: string;
  if (play.kind === 'custom') {
    url = `${siteUrl()}?g=${play.game.code}`;
    text = `I scored ${g.score.toLocaleString()} on "${play.game.title}" (${sport().name} Teammate Chain). Can you beat it?`;
  } else {
    const rec = play.kind === 'daily' ? dailyRecord(play.day) : null;
    url = siteUrl();
    text = `Teammate Chain ${sport().emoji} ${sport().name} Daily ${play.kind === 'daily' ? play.day : ''}\n${g.score.toLocaleString()} pts · ${g.chain.filter((e) => e.result === 'correct').length}/${g.totalLevels} correct${rec?.rank ? ` · #${rec.rank}${rec.total ? `/${rec.total}` : ''}` : ''}\n${resultGrid(g)}`;
  }
  $('share-note').textContent = await share(text, url);
}

/** Native share sheet when there is one, else copy to the clipboard. Returns a status line. */
export async function share(text: string, url: string): Promise<string> {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ text, url });
      return '';
    } catch {
      /* cancelled: fall through to copy */
    }
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`);
    return 'Copied to clipboard.';
  } catch {
    return url;
  }
}

// ---------- input / autocomplete ----------
function hideSuggestions() {
  $('suggestions').innerHTML = '';
  activeSuggestion = 0;
}

function renderSuggestions() {
  const q = $<HTMLInputElement>('guess').value;
  const g = state.game;
  const list = g && !state.busy ? g.suggest(q) : [];
  if (!g || !list.length || q.trim().length < 2) return hideSuggestions();
  activeSuggestion = Math.min(activeSuggestion, list.length - 1);
  const inChain = new Set(g.chain.map((e) => e.player.id));
  // Suggestions open upward from the dock, so the best match sits closest to the thumb.
  $('suggestions').innerHTML = list
    .map((s, i) => `<li data-id="${s.player.id}" data-name="${esc(s.player.name)}" class="${i === activeSuggestion ? 'active' : ''}">${esc(s.label)}${inChain.has(s.player.id) ? '<span class="used">already used</span>' : ''}</li>`)
    .reverse()
    .join('');
}

/** DOM order is reversed (best match at the bottom); return in rank order. */
const suggestionItems = () => [...$('suggestions').querySelectorAll<HTMLLIElement>('li')].reverse();

function submit(text: string, playerId?: number) {
  if (!state.game || state.busy || (!text.trim() && playerId == null)) return;
  const res = state.game.guess(text, playerId);
  const input = $<HTMLInputElement>('guess');
  switch (res.result) {
    case 'correct':
      input.value = '';
      onCorrect(res);
      return;
    case 'unknown':
      sfx.soft();
      feedback(`“${text}” isn't in the ${sport().name} files — check the spelling (no penalty)`, 'info');
      return;
    case 'used':
      sfx.soft();
      feedback(`${res.player.name} is already on your board`, 'info');
      input.value = '';
      hideSuggestions();
      return;
    case 'wrong':
      state.theme.shot('brick', shotCtx(() => sfx.brick()));
      feedback(`${labels().wrong} — not ${res.player.name}  −${res.penalty}s`, 'brick');
      restartAnim($('dock-bar'), 'wrong');
      restartAnim($('card'), 'rim-shake');
      restartAnim($('sc-marker'), 'jolt');
      input.value = '';
      hideSuggestions();
      renderHud();
      renderTimer();
  }
}

function submitCurrent() {
  const li = suggestionItems()[activeSuggestion];
  if (li) submit(li.dataset.name!, Number(li.dataset.id));
  else submit($<HTMLInputElement>('guess').value);
}

export function bindPlay() {
  const input = $<HTMLInputElement>('guess');
  input.addEventListener('input', () => { activeSuggestion = 0; $('dock-bar').classList.remove('wrong'); renderSuggestions(); });
  input.addEventListener('keydown', (e) => {
    const n = suggestionItems().length;
    // Visual list is bottom-up, so ArrowUp moves to the next-ranked match.
    if (e.key === 'ArrowUp' && n) { e.preventDefault(); activeSuggestion = (activeSuggestion + 1) % n; renderSuggestions(); }
    else if (e.key === 'ArrowDown' && n) { e.preventDefault(); activeSuggestion = (activeSuggestion - 1 + n) % n; renderSuggestions(); }
    else if (e.key === 'Tab' && n) { e.preventDefault(); input.value = suggestionItems()[activeSuggestion].dataset.name!; renderSuggestions(); }
    else if (e.key === 'Enter') { e.preventDefault(); submitCurrent(); }
    else if (e.key === 'Escape') hideSuggestions();
  });
  // Enter / Space skips the reveal pause from anywhere — except the keypress that submitted the
  // answer: with reduced motion the reveal is ready before that same Enter finishes bubbling.
  document.addEventListener('keydown', (e) => {
    if (pendingNext && e.target !== input && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); skipReveal(); }
  });
  $('btn-next').onclick = skipReveal;
  $('btn-shoot').onclick = () => { submitCurrent(); input.focus(); };
  $('suggestions').addEventListener('mousedown', (e) => {
    const li = (e.target as HTMLElement).closest('li');
    if (li) { e.preventDefault(); submit(li.dataset.name!, Number(li.dataset.id)); input.focus(); }
  });
  $('btn-skip').onclick = () => onMiss('skip');
  $('btn-start').onclick = startGame;
  $('btn-again').onclick = startGame;
  $('btn-menu').onclick = () => {
    if (state.play.kind === 'daily') state.play = { kind: 'era' };
    renderStart();
    show('start');
  };
  onDailyStart(startGame);
  const mute = $('btn-mute');
  const paintMute = () => { mute.textContent = state.muted ? '🔇' : '🔊'; };
  paintMute();
  mute.onclick = () => { state.muted = sound.muted = !state.muted; store.set('muted', state.muted); paintMute(); };
}
