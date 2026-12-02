/** Game flow (start → levels → reveal → game over), the clock loop, and answer input. */
import { sound } from '../audio/sound';
import { COMPLETE_BONUS_PER_LIFE, Game, stageFor, type GuessResult, type Hint } from '../core/engine';
import { LEADERBOARD_SIZE } from '../core/leaderboard';
import type { MissReason, Player } from '../types';
import { countUp, flipText } from './anim';
import { $, esc, pick, restartAnim, sleep, store } from './dom';
import { labels, sfx, shotCtx, tierColor } from './presentation';
import {
  buildShotClock, bumpScore, feedback, floatPoints, hideResult, overlay, renderChain, renderHints, renderHud,
  renderLevel, renderTeams, renderTimer, resetScore, setLivePoints, setShotClock, setViolation, show, showResult,
} from './render';
import { renderBoard, renderStart } from './start';
import { boardId, game, sport, state } from './state';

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
export async function startGame() {
  sound.unlock(); // still inside the click: iOS only allows audio to start from a user gesture
  state.isAgent = $<HTMLInputElement>('is-agent').checked; // read once per game
  const g = (state.game = new Game(sport(), { mode: state.modeId }));
  resetScore();
  const anchor = g.start();
  show('game');
  state.busy = true;
  buildShotClock();
  renderHud();
  renderChain();
  renderHints();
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

async function renderAnchor(anchor: Player) {
  hideResult();
  $('link-line').innerHTML = `Your player — every level played with them`;
  $('mystery-meta').textContent = [sport().positions?.[anchor.pos] || anchor.pos, `${game().totalLevels} notable teammates`].filter(Boolean).join(' · ');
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
  renderHud(); renderChain(); renderLevel(); renderTimer();
  feedback('');
  $<HTMLInputElement>('guess').value = '';
  hideSuggestions();
  if (c.stage.minLevel === c.level && c.level > 1) {
    state.busy = true;
    renderHints();
    sfx.stageUp();
    await overlay(`${c.stage.name.toUpperCase()}<span class="sub">Level ${c.level} · ${c.stage.time}s clock</span>`, 1400);
  }
  state.busy = false;
  renderHints();
  $('guess').focus();
}

async function onCorrect(res: Extract<GuessResult, { result: 'correct' }>) {
  state.busy = true;
  renderHints();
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
  renderHints();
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
  const final = { score: g.score, level: Math.max(0, g.level), streak: g.bestStreak };
  const top = await state.leaderboard.list(boardId(), 1);
  const isBest = final.score > 0 && (!top.length || final.score > top[0].score);
  $('over-title').textContent = g.completed ? 'ROSTER COMPLETE' : 'FINAL';
  $('new-best').classList.remove('show');
  const correct = g.chain.filter((e) => e.result === 'correct').length;
  $('final-stats').innerHTML = (
    [
      [final.level, 'Level reached'],
      [correct, 'Correct'],
      [final.streak, 'Best streak'],
      [g.mode.name, stageFor(Math.max(1, final.level)).name],
    ] as [string | number, string][]
  ).map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
  $('final-chain').innerHTML = g.chain.map((e) => `<span class="chain-item ${e.result}">${esc(e.player.name)}${e.points ? ` +${e.points.toLocaleString()}` : ''}</span>`).join('');
  $('over-note').innerHTML = g.completed
    ? `You named all ${g.totalLevels} of ${esc(g.anchor.name)}'s notable teammates. +${Math.round(g.lives * COMPLETE_BONUS_PER_LIFE * g.mode.mult).toLocaleString()} bonus for ${g.lives} ${g.lives > 1 ? 'lives' : 'life'} left.`
    : `${esc(g.anchor.name)}'s teammates — you found ${correct} of ${g.totalLevels}`;

  const form = $<HTMLFormElement>('submit-score');
  form.classList.remove('show');
  renderBoard('over-board');
  await countUp($('final-score'), 0, final.score, Math.min(1800, 500 + final.score / 40), sfx.flip);
  $('new-best').classList.toggle('show', isBest);
  if (isBest) sfx.newBest();

  const qualifies = await state.leaderboard.qualifies(boardId(), final.score);
  form.classList.toggle('show', qualifies);
  if (qualifies) {
    const input = $<HTMLInputElement>('player-name');
    input.value = store.get('name', '');
    // Focus only with a real keyboard: on phones it would pop the on-screen keyboard over the exits.
    if (matchMedia('(pointer: fine)').matches) {
      input.focus();
      input.select();
    }
    form.onsubmit = async (e) => {
      e.preventDefault();
      const name = input.value.trim() || 'Anonymous';
      store.set('name', name);
      const entry = { name, ...final, anchor: g.anchor.name, agent: state.isAgent || undefined, date: new Date().toISOString() };
      form.onsubmit = (ev) => ev.preventDefault(); // one submission per game
      await state.leaderboard.submit(boardId(), entry);
      form.classList.remove('show');
      renderBoard('over-board', LEADERBOARD_SIZE, entry);
    };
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
  document.querySelectorAll<HTMLButtonElement>('[data-hint]').forEach((b) =>
    b.addEventListener('click', () => {
      if (state.busy || !state.game) return;
      if (state.game.useHint(b.dataset.hint as Hint)) { renderLevel(); renderTimer(); feedback('Hint used — 25% fewer points this level', 'info'); }
      input.focus();
    })
  );
  $('btn-skip').onclick = () => onMiss('skip');
  $('btn-start').onclick = startGame;
  $('btn-again').onclick = startGame;
  $('btn-menu').onclick = () => { renderStart(); show('start'); };
  const mute = $('btn-mute');
  const paintMute = () => { mute.textContent = state.muted ? '🔇' : '🔊'; };
  paintMute();
  mute.onclick = () => { state.muted = sound.muted = !state.muted; store.set('muted', state.muted); paintMute(); };
}
