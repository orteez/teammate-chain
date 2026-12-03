/*
 * "Make your own game": pick a sport and a starting player, choose which of their teammates can come up,
 * set lives and clock, then save it on the server and share the link (?g=<code>).
 */
import { createGame } from '../core/api';
import { DIFFICULTIES, Game, MAX_MYSTERY_TIER, type Difficulty } from '../core/engine';
import { CLOCKS, POOL_MAX, POOL_MIN, TITLE_MAX, playerKey, type Clock } from '../core/shared';
import type { Player } from '../types';
import { $, esc, store } from './dom';
import { share } from './play';
import { renderTeams, show } from './render';
import { playable, renderSeg, renderStart, selectSport, visibleSports } from './start';
import { sport, state } from './state';

const LIVES_OPTIONS = [1, 3, 5];

const draft = {
  anchor: null as Player | null,
  teammates: [] as Player[],
  selected: new Set<number>(),
  lives: 3,
  clock: 'normal' as Clock,
  difficulty: 'default' as Difficulty,
  filter: '',
  active: 0,
};

let probe: Game | null = null;
const getProbe = () => (probe && probe.sport === sport() ? probe : (probe = new Game(sport())));

export function openCreate() {
  $('create-form').hidden = false;
  $('create-done').hidden = true;
  $<HTMLInputElement>('create-creator').value = store.get('name', '');
  renderCreate();
  show('create');
  $('create-anchor').focus();
}

function renderCreate() {
  const wrap = $('create-sports');
  wrap.innerHTML = '';
  for (const m of visibleSports().filter(playable)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sport' + (m.id === state.sportId ? ' selected' : '');
    b.innerHTML = `<span class="emoji">${m.emoji}</span>${m.name}`;
    b.onclick = () => selectSport(m.id, () => { resetAnchor(); renderCreate(); });
    wrap.appendChild(b);
  }
  wrap.hidden = wrap.children.length <= 1;
  renderAnchor();
  renderPool();
  renderSeg('create-lives', LIVES_OPTIONS.map((n) => [String(n), `${n} ${n === 1 ? 'life' : 'lives'}`]), String(draft.lives), (v) => { draft.lives = Number(v); });
  renderSeg('create-clock', (Object.keys(CLOCKS) as Clock[]).map((k) => [k, `${CLOCKS[k].label}<small>${CLOCKS[k].note}</small>`]), draft.clock, (v) => { draft.clock = v as Clock; });
  renderSeg('create-clues', Object.values(DIFFICULTIES).map((d) => [d.id, `${d.name}<small>${d.note}</small>`]), draft.difficulty, (v) => { draft.difficulty = v as Difficulty; });
}

// ---------- anchor ----------
function resetAnchor() {
  draft.anchor = null;
  draft.teammates = [];
  draft.selected.clear();
  $<HTMLInputElement>('create-anchor').value = '';
  $('create-suggest').innerHTML = '';
}

function renderSuggest() {
  const q = $<HTMLInputElement>('create-anchor').value;
  const list = q.trim().length >= 2 ? getProbe().suggest(q, 8) : [];
  draft.active = Math.min(draft.active, Math.max(0, list.length - 1));
  $('create-suggest').innerHTML = list
    .map((s, i) => {
      const n = getProbe().teammatesOf(s.player.id).size;
      return `<li role="option" data-id="${s.player.id}" class="${i === draft.active ? 'active' : ''}">${esc(s.label)}<small>${n} teammates</small></li>`;
    })
    .join('');
}

function pickAnchor(id: number) {
  const g = getProbe();
  const p = sport().players[id];
  draft.anchor = p;
  // Best known first: tier, then most seasons shared.
  const tm = g.teammatesOf(p.id);
  draft.teammates = [...tm.keys()]
    .map((i) => sport().players[i])
    .sort((a, b) => a.tier - b.tier || tm.get(b.id)!.length - tm.get(a.id)!.length || a.name.localeCompare(b.name));
  selectPreset('notable');
  $<HTMLInputElement>('create-anchor').value = '';
  $('create-suggest').innerHTML = '';
  $<HTMLInputElement>('create-title').placeholder = `${p.name}'s teammates`;
  renderAnchor();
  renderPool();
}

function renderAnchor() {
  const card = $('create-anchor-card');
  const p = draft.anchor;
  card.hidden = !p;
  $('create-rest').hidden = !p;
  if (!p) return;
  const [a, b] = [p.stints[0].from, p.stints[p.stints.length - 1].to];
  card.innerHTML = `<div class="ac-name">${esc(p.name)}</div><div class="ac-meta">${esc(sport().positions?.[p.pos] || p.pos)} · ${esc(sport().seasonSpan(a, b))} · ${draft.teammates.length} teammates</div><div class="teams" id="create-teams"></div><button type="button" class="chip-btn" id="create-change">Change player</button>`;
  renderTeams(p.stints, { showYears: true }, $('create-teams'));
  $('create-change').onclick = () => { resetAnchor(); renderAnchor(); $('create-anchor').focus(); };
}

// ---------- teammate pool ----------
function selectPreset(kind: string) {
  draft.selected.clear();
  const tiers = kind === 'stars' ? 2 : kind === 'notable' ? MAX_MYSTERY_TIER : kind === 'all' ? 4 : 0;
  for (const p of draft.teammates) if (p.tier <= tiers && draft.selected.size < POOL_MAX) draft.selected.add(p.id);
  // Too few stars? Top up with the best-known players.
  if (kind === 'stars') for (const p of draft.teammates) if (draft.selected.size < Math.min(10, draft.teammates.length)) draft.selected.add(p.id);
}

const TIER_LABEL = ['', 'Icon', 'Star', 'Notable', 'Deep cut'];

function renderPool() {
  if (!draft.anchor) return;
  const q = draft.filter.toLowerCase();
  const shown = draft.teammates.filter((p) => !q || p.name.toLowerCase().includes(q)).slice(0, 600);
  const tm = getProbe().teammatesOf(draft.anchor.id);
  $('create-pool').innerHTML = shown
    .map((p) => {
      const years = tm.get(p.id)!.map((l) => l.year);
      const span = sport().seasonSpan(Math.min(...years), Math.max(...years));
      return `<li><label><input type="checkbox" data-id="${p.id}" ${draft.selected.has(p.id) ? 'checked' : ''} /><span class="pn">${esc(p.name)}</span><small class="tier t${p.tier}">${TIER_LABEL[p.tier]}</small><small class="yrs">${esc(span)}</small></label></li>`;
    })
    .join('') + (shown.length < draft.teammates.filter((p) => !q || p.name.toLowerCase().includes(q)).length ? '<li class="more">Filter to see more…</li>' : '');
  renderCount();
}

function renderCount() {
  const n = draft.selected.size;
  $('create-count').textContent = `${n} picked`;
  $('create-count').className = n < POOL_MIN || n > POOL_MAX ? 'bad' : '';
  $<HTMLButtonElement>('create-submit').disabled = n < POOL_MIN || n > POOL_MAX;
}

// ---------- submit ----------
async function submit() {
  const err = $('create-error');
  err.textContent = '';
  const a = draft.anchor;
  if (!a) return;
  const btn = $<HTMLButtonElement>('create-submit');
  btn.disabled = true;
  const creator = $<HTMLInputElement>('create-creator').value.trim();
  if (creator) store.set('name', creator);
  const ids = draft.teammates.filter((p) => draft.selected.has(p.id)); // keep best-known-first order
  try {
    const game = await createGame({
      sport: state.sportId,
      title: $<HTMLInputElement>('create-title').value.trim().slice(0, TITLE_MAX),
      creator,
      anchor: playerKey(a),
      pool: ids.map(playerKey),
      lives: draft.lives,
      clock: draft.clock,
      difficulty: draft.difficulty,
    });
    const url = `${location.origin}${location.pathname.replace(/index\.html$/, '')}?g=${game.code}`;
    $('create-form').hidden = true;
    $('create-done').hidden = false;
    $('create-done-text').innerHTML = `<b>${esc(game.title)}</b> · ${game.pool.length} players · code <code>${esc(game.code)}</code>`;
    $<HTMLInputElement>('create-link').value = url;
    $('create-copy').onclick = async () => {
      $<HTMLInputElement>('create-link').select();
      try { await navigator.clipboard.writeText(url); $('create-copy').textContent = 'Copied!'; } catch { document.execCommand?.('copy'); }
    };
    $('create-share').onclick = async () => { $('create-copy').textContent = (await share(`Can you name ${a.name}'s teammates? "${game.title}" on Teammate Chain`, url)) ? 'Copied!' : 'Copy'; };
    $('create-play').onclick = () => {
      history.replaceState(null, '', `?g=${game.code}`);
      state.play = { kind: 'custom', game };
      renderStart();
      show('start');
    };
  } catch (e) {
    err.textContent = (e as Error).message || "Couldn't save the game.";
  } finally {
    btn.disabled = false;
    renderCount();
  }
}

export function bindCreate() {
  $('btn-create').onclick = openCreate;
  $('create-back').onclick = () => { renderStart(); show('start'); };
  $('create-another').onclick = () => { resetAnchor(); openCreate(); };
  const input = $<HTMLInputElement>('create-anchor');
  input.addEventListener('input', () => { draft.active = 0; renderSuggest(); });
  input.addEventListener('keydown', (e) => {
    const items = $('create-suggest').querySelectorAll('li');
    if (e.key === 'ArrowDown' && items.length) { e.preventDefault(); draft.active = (draft.active + 1) % items.length; renderSuggest(); }
    else if (e.key === 'ArrowUp' && items.length) { e.preventDefault(); draft.active = (draft.active - 1 + items.length) % items.length; renderSuggest(); }
    else if (e.key === 'Enter' && items[draft.active]) { e.preventDefault(); pickAnchor(Number((items[draft.active] as HTMLElement).dataset.id)); }
  });
  $('create-suggest').addEventListener('mousedown', (e) => {
    const li = (e.target as HTMLElement).closest('li');
    if (li) { e.preventDefault(); pickAnchor(Number(li.dataset.id)); }
  });
  $('create-pool').addEventListener('change', (e) => {
    const cb = e.target as HTMLInputElement;
    const id = Number(cb.dataset.id);
    if (cb.checked) draft.selected.add(id); else draft.selected.delete(id);
    renderCount();
  });
  document.querySelectorAll<HTMLButtonElement>('[data-select]').forEach((b) => (b.onclick = () => { selectPreset(b.dataset.select!); renderPool(); }));
  $('create-filter').addEventListener('input', (e) => { draft.filter = (e.target as HTMLInputElement).value; renderPool(); });
  $('create-submit').onclick = submit;
}
