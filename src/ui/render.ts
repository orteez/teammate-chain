/** Rendering for the play screen: HUD, player strip, jumbotron, shot clock, timer, overlays. */
import { LIVES, stageFor } from '../core/engine';
import type { Stint } from '../types';
import { countUp } from './anim';
import { $, esc, restartAnim, setDigits, sleep } from './dom';
import { sfx, tierColor } from './presentation';
import { game, sport, state } from './state';

export function show(name: 'start' | 'game' | 'over') {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === 'screen-' + name));
}

// ---------- HUD ----------
export function renderHud() {
  const g = game();
  $('hud-level').textContent = String(Math.max(1, g.level));
  $('hud-stage').textContent = stageFor(Math.max(1, g.level)).name;
  $('hud-stage').title = `${g.mode.name} era`;
  const combo = 1 + Math.min(g.streak, 10) * 0.1;
  $('hud-combo').textContent = 'x' + combo.toFixed(1);
  $('hud-combo').parentElement!.classList.toggle('hot', combo >= 1.3);
  const lives = $('hud-lives');
  if (lives.children.length !== LIVES) lives.innerHTML = '<i class="life"></i>'.repeat(LIVES);
  [...lives.children].forEach((el, i) => {
    const lost = i >= g.lives;
    if (lost && !el.classList.contains('lost')) restartAnim(el, 'pop');
    el.classList.toggle('lost', lost);
  });
}

let shownScore = 0; // what the HUD displays (animates toward the engine score)
export function resetScore() {
  shownScore = 0;
  setDigits($('hud-score'), '0');
}
export async function bumpScore() {
  const from = shownScore;
  shownScore = game().score;
  await countUp($('hud-score'), from, shownScore, 800, sfx.flip);
}

export function renderChain() {
  const el = $('chain');
  const chain = game().chain;
  el.innerHTML = chain
    .map((e, i) => `<span class="chain-item ${e.result}${i === chain.length - 1 && i > 0 ? ' new' : ''}">${i ? '' : '⭐ '}${esc(e.player.name)}</span>` + (i ? '' : '<span class="chain-arrow">|</span>'))
    .join('');
  el.scrollLeft = el.scrollWidth;
}

// ---------- jumbotron ----------
// `ordered` (default true) means stints are in career order, so arrows show the moves.
interface ChipOpts { showYears: boolean; shared?: Stint[] | null; ordered?: boolean }

function teamChip(st: Stint, { showYears, shared }: ChipOpts, i = 0) {
  const s = sport();
  const [bg, fg] = s.teamColors(st.team, st.to);
  const isShared = shared?.some((sp) => sp.team === st.team && sp.from <= st.to && sp.to >= st.from);
  const enter = i * 70;
  return `<div class="team${isShared ? ' shared' : ''}" style="background:${bg};color:${fg};animation-delay:${enter}ms,${enter + 400 + (i % 3) * 600}ms">
    <span class="abbr">${st.team}</span>
    <span class="tname">${esc(s.teamName(st.team, showYears ? st.to : undefined))}</span>
    ${showYears ? `<span class="yrs">${s.seasonSpan(st.from, st.to)}</span>` : ''}
  </div>`;
}

export function renderTeams(stints: Stint[], opts: ChipOpts) {
  const ordered = opts.ordered ?? true;
  const el = $('teams');
  // The arrow trails the chip it leaves from, so when the row wraps (mostly on
  // phones) a line ends with "TEAM →" and every line starts flush left.
  const last = stints.length - 1;
  el.innerHTML = stints
    .map((st, i) => {
      const chip = teamChip(st, opts, i);
      if (!ordered || i === last) return `<div class="stint">${chip}</div>`;
      return `<div class="stint">${chip}<span class="team-arrow" aria-hidden="true" style="animation-delay:${(i + 1) * 70}ms">→</span></div>`;
    })
    .join('');
}

export function hideResult() {
  $('result').hidden = true;
  $('card').className = 'jumbotron';
}

export function showResult(r: { tierName: string; color: string; name: string; pts: number | null; line: string; alt?: string }) {
  const el = $('result');
  el.style.setProperty('--tier', r.color);
  el.innerHTML = `<div class="r-tier${r.tierName.length > 12 ? ' long' : ''}">${esc(r.tierName)}</div>
    <div class="r-name">“${esc(r.name)}”</div>
    ${r.pts != null ? `<div class="r-pts">+${r.pts.toLocaleString()} PTS</div>` : ''}
    <div class="r-line">${esc(r.line)}</div>
    ${r.alt ? `<div class="r-alt">${esc(r.alt)}</div>` : ''}`;
  el.hidden = false;
}

export function renderLevel() {
  const g = game();
  const c = g.current!;
  const s = sport();
  liveShown = -1; // first frame of a level always paints
  hideResult();
  setViolation(false);
  $('link-line').innerHTML = `Played with <b>${esc(c.link.name)}</b>`;
  const nm = $('mystery-name');
  nm.className = 'mystery-name';
  nm.textContent = c.showInitials ? g.initials(c.target) : '???';
  const meta: string[] = [];
  if (c.showPos) meta.push(s.positions?.[c.target.pos] || c.target.pos);
  meta.push(`${c.stints.length} stint${c.stints.length > 1 ? 's' : ''}`);
  if (!c.stage.ordered) meta.push('order shuffled');
  $('mystery-meta').textContent = meta.join(' · ');
  // Early levels outline the team(s) they shared with the anchor.
  renderTeams(c.stints, { showYears: c.showYears, shared: c.stage.years ? c.shared : null, ordered: c.stage.ordered });
  renderHints();
}

export function renderHints() {
  const avail = state.game ? state.game.availableHints() : [];
  document.querySelectorAll<HTMLButtonElement>('[data-hint]').forEach((b) => {
    b.disabled = !avail.includes(b.dataset.hint as never) || state.busy;
  });
  $<HTMLButtonElement>('btn-skip').disabled = state.busy;
  $<HTMLInputElement>('guess').disabled = state.busy;
  $<HTMLButtonElement>('btn-shoot').disabled = state.busy;
}

// ---------- shot clock (gauge + seconds riding on its marker) ----------
export function buildShotClock() {
  let upper = 1;
  $('sc-zones').innerHTML = game()
    .speedTiers()
    .map((t) => {
      const h = upper - t.min;
      upper = t.min;
      return `<div class="sc-zone" data-id="${t.id}" style="flex:${h};--zc:${tierColor(t)}"><span>${esc(t.name)}</span></div>`;
    })
    .join('');
}

export function setShotClock(speed: number, timeLeft?: number) {
  const tier = game().speedTierFor(speed);
  const color = tierColor(tier);
  const marker = $('sc-marker');
  marker.style.setProperty('--p', ((1 - speed) * 100).toFixed(2) + '%');
  marker.style.setProperty('--mc', color);
  let passed = true;
  for (const z of $('sc-zones').children as HTMLCollectionOf<HTMLElement>) {
    const active = z.dataset.id === tier.id;
    if (active) passed = false;
    z.classList.toggle('active', active);
    z.classList.toggle('passed', passed && !active);
  }
  $('sc-time').textContent = timeLeft != null ? String(Math.ceil(timeLeft)) : '';
  $('shotclock').classList.toggle('low', timeLeft != null && timeLeft <= 5 && timeLeft > 0);
}

/** Violation look: no shot, clock frozen red at zero. */
export function setViolation(on: boolean) {
  $('shotclock').classList.toggle('violation', on);
  if (on) {
    $('shotclock').classList.remove('low');
    $('sc-marker').style.setProperty('--p', '100%');
    $('sc-time').textContent = '0';
    for (const z of $('sc-zones').children) { z.classList.remove('active'); z.classList.add('passed'); }
  }
}

// The live counter drains every frame; show it in steps of 10, at most ~12 updates/s, so it reads as a
// steady countdown instead of flicker. The awarded points stay exact (the reveal shows them).
const LIVE_STEP = 10;
const LIVE_MIN_MS = 80;
let liveShown = -1;
let liveShownAt = 0;

/** Set the live points readout (text or number) immediately, bypassing the throttle. */
export function setLivePoints(text: string) {
  liveShown = -1;
  setDigits($('live-points'), text);
}

export function renderTimer() {
  const g = game();
  const c = g.current;
  if (!c) return;
  if (c.timeLeft <= 0) return setViolation(true);
  setShotClock(c.timeLeft / c.timeLimit, c.timeLeft);
  if (!c.resolved) {
    const p = g.pointsFor(c);
    const shown = Math.floor(p.points / LIVE_STEP) * LIVE_STEP;
    const now = performance.now();
    if (shown !== liveShown && (liveShown < 0 || now - liveShownAt >= LIVE_MIN_MS)) {
      setDigits($('live-points'), shown.toLocaleString());
      liveShown = shown;
      liveShownAt = now;
    }
    $('live-points').style.color = tierColor(p.tier);
    const mods: string[] = [];
    if (p.comboMult > 1) mods.push(`combo x${p.comboMult.toFixed(1)}`);
    if (p.hintMult < 1) mods.push(`hints x${p.hintMult.toFixed(2)}`);
    $('potential').innerHTML = `Level max <b>${p.max.toLocaleString()}</b>${mods.length ? '<br>' + mods.join(' · ') : ''}`;
  }
}

// ---------- feedback / overlays ----------
export function feedback(text: string, cls = '') {
  const f = $('feedback');
  f.textContent = text;
  f.className = 'feedback ' + cls;
}

export function overlay(html: string, ms: number) {
  const o = $('overlay');
  o.innerHTML = `<div class="big-text">${html}</div>`;
  o.classList.add('show');
  return sleep(ms).then(() => o.classList.remove('show'));
}

export function floatPoints(points: number, color: string) {
  const rect = $('hud-score').getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'float-points';
  el.style.setProperty('--tier', color);
  el.style.left = Math.max(70, rect.left + rect.width / 2) + 'px'; // keep it on-screen
  el.style.top = rect.bottom + 4 + 'px';
  el.textContent = `+${points.toLocaleString()}`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1200);
}
