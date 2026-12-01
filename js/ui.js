(function () {
  const PG = window.PG;
  const $ = (id) => document.getElementById(id);
  const store = {
    get(k, d) { try { const v = localStorage.getItem('pg:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('pg:' + k, JSON.stringify(v)); } catch {} },
  };
  const reducedMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  // Sports shown in the picker = feature-flagged on (js/flags.js). Playable = has data.
  const visibleSports = () => Object.values(PG.SPORTS).filter((s) => PG.flags.sportEnabled(s.id));
  const playable = (s) => s && !s.comingSoon && s.players.length > 0;
  let sportId = store.get('sport', 'nba');
  if (!playable(PG.SPORTS[sportId]) || !PG.flags.sportEnabled(sportId)) sportId = (visibleSports().find(playable) || PG.SPORTS.nba).id;
  let modeId = store.get('mode', 'modern');
  if (!PG.MODES.some((m) => m.id === modeId)) modeId = 'modern';
  let game = null;
  let rafId = null;
  let lastTs = 0;
  let busy = false; // true between levels: clock paused, input locked
  let activeSuggestion = 0;
  let muted = store.get('muted', false);
  let shownScore = 0; // what the HUD currently displays (animates toward game.score)
  let pendingNext = null; // resolver for the reveal pause

  const sport = () => PG.SPORTS[sportId];
  const mode = () => PG.MODES.find((m) => m.id === modeId);
  const boardId = () => `${sportId}:${modeId}`;
  const tierColor = (tier) => (tier && tier.color) || (tier && tier.id ? `var(--t-${tier.id}, var(--good))` : 'var(--good)');
  // Sport vocabulary (basketball words live in the NBA data file, not here).
  const labels = () => Object.assign({ start: '▶ PLAY', shoot: 'GO', wrong: 'MISS' }, sport().labels || {});
  // Era modes need a few anchors to be playable; cache per sport (NBA has 5k players).
  const modeCache = {};
  function availableModes() {
    if (!modeCache[sportId]) {
      const probe = new PG.Game(sport());
      modeCache[sportId] = Object.fromEntries(PG.MODES.map((m) => [m.id, probe.modeAvailable(m)]));
    }
    return modeCache[sportId];
  }

  // ---------- sound (js/sound.js: synthesized basketball kit) ----------
  const snd = PG.sound;
  snd.muted = muted;
  // Game moments -> sound names come from the sport's theme (see js/themes/themes.js).
  const moment = (m) => snd.play((sport().sounds || {})[m] || theme.sounds[m] || m);
  const sfx = {
    tier: (tier) => moment('tier:' + tier.id),
    brick: () => moment('brick'),
    soft: () => snd.play('blip'),
    tick: () => snd.play('clockBeep'),
    timeout: () => moment('timeout'),
    turnover: () => moment('turnover'),
    count: () => moment('countdown'),
    go: () => moment('tipOff'),
    flip: () => snd.play('tick'),
    stageUp: () => moment('stageUp'),
    gameOver: () => moment('gameOver'),
    newBest: () => moment('newBest'),
  };

  // ---------- theme ----------
  let theme = PG.themeFor(null);
  function applyTheme() {
    const next = PG.themeFor(sport());
    if (next === theme && document.body.classList.contains(next.bodyClass)) return;
    theme.unmount();
    document.body.classList.remove(theme.bodyClass);
    theme = next;
    document.body.classList.add(theme.bodyClass);
    theme.mount();
  }
  const shotCtx = (onContact) => ({ stage: document.querySelector('.court'), from: $('btn-shoot').getBoundingClientRect(), onContact });

  // ---------- animation helpers ----------
  function restartAnim(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

  /** Count a number up (or down) into an element, then slam it. */
  function countUp(el, from, to, ms = 900) {
    return new Promise((resolve) => {
      if (reducedMotion || from === to) { el.textContent = to.toLocaleString(); resolve(); return; }
      const t0 = performance.now();
      let lastTick = 0;
      const step = (now) => {
        const k = Math.min(1, (now - t0) / ms);
        const eased = 1 - Math.pow(1 - k, 3);
        el.textContent = Math.round(from + (to - from) * eased).toLocaleString();
        if (now - lastTick > 70 && k < 1) { sfx.flip(); lastTick = now; }
        if (k < 1) requestAnimationFrame(step);
        else { restartAnim(el, 'slam'); resolve(); }
      };
      requestAnimationFrame(step);
    });
  }

  /** Split-flap reveal: each letter cycles random glyphs, then settles left to right. */
  function flipText(el, text, cls = '') {
    el.className = 'mystery-name' + (cls ? ' ' + cls : '');
    if (reducedMotion) { el.textContent = text; return Promise.resolve(); }
    // Letters are grouped per word so names wrap between words, never mid-word.
    el.innerHTML = text.split(' ').map((w) => `<span class="word">${[...w].map(() => '<span class="ch">&nbsp;</span>').join('')}</span>`).join('<span class="gap"> </span>');
    const spans = [...el.querySelectorAll('.ch')];
    text = text.replace(/ /g, '');
    const glyphs = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#';
    return Promise.all(spans.map((span, i) => new Promise((resolve) => {
      const ch = text[i];
      let n = 0;
      const cycles = 3 + Math.floor(i * 0.6);
      const iv = setInterval(() => {
        if (n++ < cycles) {
          span.textContent = pick(glyphs);
          restartAnim(span, 'flip');
          if (i % 3 === 0) sfx.flip();
        } else {
          clearInterval(iv);
          span.textContent = ch;
          span.classList.remove('flip');
          span.classList.add('set');
          resolve();
        }
      }, 45);
    })));
  }

  /** Reveal pause: shows NEXT with a draining bar. Resolves on timeout, tap, or Enter. */
  function waitNext(ms) {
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
  const skipReveal = () => pendingNext && pendingNext();

  // ---------- screens ----------
  function show(name) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === 'screen-' + name));
  }

  function renderSportPicker() {
    const wrap = $('sport-picker');
    wrap.innerHTML = '';
    const sports = visibleSports();
    wrap.hidden = sports.length <= 1; // nothing to choose
    for (const s of sports) {
      const b = document.createElement('button');
      b.className = 'sport' + (s.id === sportId ? ' selected' : '');
      b.disabled = !playable(s);
      b.innerHTML = `<span class="emoji">${s.emoji}</span>${s.name}<small>${b.disabled ? 'Coming soon' : s.players.length.toLocaleString() + ' players'}</small>`;
      b.onclick = () => { sportId = s.id; store.set('sport', sportId); renderSportPicker(); };
      wrap.appendChild(b);
    }
    applyTheme();
    const L = labels();
    $('btn-start').textContent = L.start;
    $('btn-shoot').textContent = L.shoot;
    $('howto-tiers').innerHTML = (sport().speedTiers || PG.DEFAULT_SPEED_TIERS).map((t) => `<b>${esc(t.name)}</b>`).join(' → ');
    const avail = availableModes();
    if (!avail[modeId]) modeId = PG.MODES.find((m) => avail[m.id]).id;
    const modes = $('mode-picker');
    modes.innerHTML = '';
    for (const m of PG.MODES) {
      const b = document.createElement('button');
      b.className = 'mode' + (m.id === modeId ? ' selected' : '');
      b.disabled = !avail[m.id];
      b.innerHTML = `<b>${m.name}</b><span>${m.label}</span><small>${b.disabled ? `Not enough ${esc(sport().name)} data yet` : `${m.difficulty} · x${m.mult} pts`}</small>`;
      b.onclick = () => { modeId = m.id; store.set('mode', modeId); renderSportPicker(); };
      modes.appendChild(b);
    }
    renderBoard('start-board', 5);
    renderFlagNote();
  }

  function renderFlagNote() {
    const note = $('flag-note');
    const o = Object.entries(PG.flags.overrides);
    note.hidden = !o.length;
    if (o.length) note.innerHTML = `Test flags on: ${o.map(([k, v]) => `${v ? '+' : '−'}${esc(k)}`).join(', ')} · <a href="?flags=reset">reset</a>`;
  }

  async function renderBoard(elId, limit = PG.LEADERBOARD_SIZE, highlight = null) {
    const entries = await PG.leaderboard.list(boardId(), limit);
    const el = $(elId);
    const title = `<h4>${esc(sport().emoji + ' ' + sport().name)} · ${esc(mode().name)} leaderboard</h4>`;
    if (!entries.length) { el.innerHTML = title + '<div class="empty">No scores yet — be the first.</div>'; return; }
    el.innerHTML = title + '<table>' + entries.map((e, i) =>
      `<tr class="${highlight && e.date === highlight.date && e.score === highlight.score ? 'me' : ''}">
        <td class="rank">${i + 1}</td><td>${esc(e.name)}${e.anchor ? `<small class="anchor"> · ${esc(e.anchor)}</small>` : ''}</td>
        <td class="meta">Lvl ${e.level}</td><td class="score">${e.score.toLocaleString()}</td></tr>`
    ).join('') + '</table>';
  }

  // ---------- HUD ----------
  function renderHud() {
    $('hud-level').textContent = Math.max(1, game.level);
    $('hud-stage').textContent = PG.stageFor(Math.max(1, game.level)).name;
    $('hud-stage').title = `${game.mode.name} era`;
    const combo = 1 + Math.min(game.streak, 10) * 0.1;
    $('hud-combo').textContent = 'x' + combo.toFixed(1);
    $('hud-combo').parentElement.classList.toggle('hot', combo >= 1.3);
    const lives = $('hud-lives');
    if (lives.children.length !== PG.LIVES) lives.innerHTML = '<i class="life"></i>'.repeat(PG.LIVES);
    [...lives.children].forEach((el, i) => {
      const lost = i >= game.lives;
      if (lost && !el.classList.contains('lost')) restartAnim(el, 'pop');
      el.classList.toggle('lost', lost);
    });
  }

  async function bumpScore() {
    const from = shownScore;
    shownScore = game.score;
    await countUp($('hud-score'), from, shownScore, 800);
  }

  function renderChain() {
    const el = $('chain');
    const n = game.chain.length;
    el.innerHTML = game.chain
      .map((e, i) => `<span class="chain-item ${e.result}${i === n - 1 && i > 0 ? ' new' : ''}">${i ? '' : '⭐ '}${esc(e.player.name)}</span>` + (i ? '' : '<span class="chain-arrow">|</span>'))
      .join('');
    el.scrollLeft = el.scrollWidth;
  }

  // ---------- jumbotron ----------
  function teamChip(st, { showYears, shared }, i = 0) {
    const s = sport();
    const year = st.to;
    const [bg, fg] = s.teamColors ? s.teamColors(st.team, year) : (s.teams[st.team]?.colors || ['#333', '#fff']);
    const isShared = shared && shared.some((sp) => sp.team === st.team && sp.from <= st.to && sp.to >= st.from);
    const enter = i * 70;
    return `<div class="team${isShared ? ' shared' : ''}" style="background:${bg};color:${fg};animation-delay:${enter}ms,${enter + 400 + (i % 3) * 600}ms">
      <span class="abbr">${st.team}</span>
      <span class="tname">${esc(s.teamName(st.team, showYears ? year : undefined))}</span>
      ${showYears ? `<span class="yrs">${s.seasonSpan(st.from, st.to)}</span>` : ''}
    </div>`;
  }

  function renderTeams(stints, opts) {
    $('teams').innerHTML = stints.map((st, i) => teamChip(st, opts, i)).join('');
  }

  function hideResult() { $('result').hidden = true; $('card').className = 'jumbotron'; }

  function showResult({ tierName, color, name, pts, line, alt }) {
    const r = $('result');
    r.style.setProperty('--tier', color);
    r.innerHTML = `<div class="r-tier${tierName.length > 12 ? ' long' : ''}">${esc(tierName)}</div>
      <div class="r-name">“${esc(name)}”</div>
      ${pts != null ? `<div class="r-pts">+${pts.toLocaleString()} PTS</div>` : ''}
      <div class="r-line">${esc(line)}</div>
      ${alt ? `<div class="r-alt">${esc(alt)}</div>` : ''}`;
    r.hidden = false;
  }

  async function renderAnchor(anchor) {
    hideResult();
    $('link-line').innerHTML = `Your player — every level played with them`;
    $('mystery-meta').textContent = [sport().positions?.[anchor.pos] || anchor.pos, `${game.totalLevels} notable teammates`].filter(Boolean).join(' · ');
    renderTeams(anchor.stints, { showYears: true });
    $('live-points').textContent = '—';
    $('potential').innerHTML = '';
    setShotClock(1);
    await flipText($('mystery-name'), anchor.name);
  }

  function setViolation(on) {
    $('shotclock').classList.toggle('violation', on);
    $('ring').classList.toggle('violation', on);
    if (on) {
      $('sc-marker').style.top = '100%';
      $('ring-fg').style.strokeDashoffset = '119.38';
      $('ring-text').textContent = '0';
      for (const z of $('sc-zones').children) { z.classList.remove('active'); z.classList.add('passed'); }
    }
  }

  function renderLevel() {
    const c = game.current;
    const s = sport();
    hideResult();
    setViolation(false);
    $('link-line').innerHTML = `Played with <b>${esc(c.link.name)}</b>`;
    const nm = $('mystery-name');
    nm.className = 'mystery-name';
    nm.textContent = c.showInitials ? game.initials(c.target) : '???';
    const meta = [];
    if (c.showPos) meta.push(s.positions?.[c.target.pos] || c.target.pos);
    meta.push(`${c.stints.length} stint${c.stints.length > 1 ? 's' : ''}`);
    if (!c.stage.ordered) meta.push('order shuffled');
    $('mystery-meta').textContent = meta.join(' · ');
    // Early levels outline the team(s) they shared with the anchor.
    renderTeams(c.stints, { showYears: c.showYears, shared: c.stage.years ? c.shared : null });
    renderHints();
  }

  function renderHints() {
    const avail = game ? game.availableHints() : [];
    document.querySelectorAll('[data-hint]').forEach((b) => { b.disabled = !avail.includes(b.dataset.hint) || busy; });
    $('btn-skip').disabled = busy;
    $('guess').disabled = busy;
    $('btn-shoot').disabled = busy;
  }

  // ---------- shot clock + ring ----------
  function buildShotClock() {
    const tiers = game.speedTiers();
    let upper = 1;
    $('sc-zones').innerHTML = tiers.map((t) => {
      const h = upper - t.min;
      upper = t.min;
      return `<div class="sc-zone" data-id="${t.id}" style="flex:${h};--zc:${tierColor(t)}"><span>${esc(t.name)}</span></div>`;
    }).join('');
  }

  function setShotClock(speed, timeLeft) {
    const tier = game.speedTierFor(speed);
    const color = tierColor(tier);
    $('sc-marker').style.top = ((1 - speed) * 100).toFixed(2) + '%';
    $('sc-marker').style.setProperty('--mc', color);
    let passed = true;
    for (const z of $('sc-zones').children) {
      const active = z.dataset.id === tier.id;
      if (active) passed = false;
      z.classList.toggle('active', active);
      z.classList.toggle('passed', passed && !active);
    }
    const ring = $('ring');
    ring.style.setProperty('--rc', color);
    $('ring-fg').style.strokeDashoffset = (119.38 * (1 - speed)).toFixed(2);
    if (timeLeft != null) $('ring-text').textContent = Math.ceil(timeLeft);
    ring.classList.toggle('low', timeLeft != null && timeLeft <= 5 && timeLeft > 0);
  }

  function renderTimer() {
    const c = game.current;
    if (!c) return;
    if (c.timeLeft <= 0) return setViolation(true);
    setShotClock(c.timeLeft / c.timeLimit, c.timeLeft);
    if (!c.resolved) {
      const p = game.pointsFor(c);
      $('live-points').textContent = p.points.toLocaleString();
      $('live-points').style.color = tierColor(p.tier);
      const mods = [];
      if (p.comboMult > 1) mods.push(`combo x${p.comboMult.toFixed(1)}`);
      if (p.hintMult < 1) mods.push(`hints x${p.hintMult.toFixed(2)}`);
      $('potential').innerHTML = `Level max <b>${p.max.toLocaleString()}</b>${mods.length ? '<br>' + mods.join(' · ') : ''}`;
    }
  }

  function feedback(text, cls) {
    const f = $('feedback');
    f.textContent = text;
    f.className = 'feedback ' + (cls || '');
  }

  function overlay(html, ms) {
    const o = $('overlay');
    o.innerHTML = `<div class="big-text">${html}</div>`;
    o.classList.add('show');
    return sleep(ms).then(() => o.classList.remove('show'));
  }

  function floatPoints(points, color) {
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

  // ---------- loop ----------
  let lastWholeSecond = null;
  function loop(ts) {
    const dt = lastTs ? Math.min(0.25, (ts - lastTs) / 1000) : 0;
    lastTs = ts;
    if (game && game.current && !busy) {
      const expired = game.tick(dt);
      const whole = Math.ceil(game.current.timeLeft);
      if (whole !== lastWholeSecond && whole <= 5 && whole > 0) sfx.tick();
      lastWholeSecond = whole;
      renderTimer();
      if (expired) onMiss('timeout');
    }
    rafId = requestAnimationFrame(loop);
  }

  // ---------- flow ----------
  async function startGame() {
    snd.unlock(); // still inside the click: iOS only allows audio to start from a user gesture
    game = new PG.Game(sport(), { mode: modeId });
    shownScore = 0;
    $('hud-score').textContent = '0';
    const anchor = game.start();
    show('game');
    busy = true;
    buildShotClock();
    renderHud(); renderChain(); renderHints();
    feedback(`Every level is someone who played with ${anchor.name}.`, 'info');
    $('guess').value = ''; hideSuggestions();
    if (!rafId) { lastTs = 0; rafId = requestAnimationFrame(loop); }
    await renderAnchor(anchor);
    await sleep(1600);
    for (const n of ['3', '2', '1']) { sfx.count(); await overlay(theme.countdownHTML(n), 520); }
    sfx.go();
    advance();
  }

  async function advance() {
    const c = game.nextLevel();
    if (!c) return endGame();
    lastWholeSecond = null;
    renderHud(); renderChain(); renderLevel(); renderTimer();
    feedback('');
    $('guess').value = ''; hideSuggestions();
    if (c.stage.minLevel === c.level && c.level > 1) {
      busy = true; renderHints();
      sfx.stageUp();
      await overlay(`${c.stage.name.toUpperCase()}<span class="sub">Level ${c.level} · ${c.stage.time}s clock</span>`, 1400);
    }
    busy = false;
    renderHints();
    $('guess').focus();
  }

  async function onCorrect(res) {
    busy = true;
    renderHints();
    hideSuggestions();
    const c = game.current;
    const color = tierColor(res.tier);
    // 1. freeze the clock and flash the zone the answer landed in
    const zone = $('sc-zones').querySelector(`[data-id="${res.tier.id}"]`);
    if (zone) restartAnim(zone, 'landed');
    feedback('');
    // shot cut-scene (theme): sound fires when the ball reaches the rim
    $('card').classList.add('shooting');
    await theme.shot(res.tier.id, shotCtx(() => sfx.tier(res.tier)));
    $('card').classList.remove('shooting');
    $('card').classList.add('correct');
    // 2. split-flap the name in
    renderTeams(res.player.stints, { showYears: true });
    await flipText($('mystery-name'), res.player.name, 'good');
    // 3. slam the tier banner, count points into the score
    showResult({
      tierName: res.tier.name,
      color,
      name: res.player.name,
      pts: res.points,
      line: pick(res.tier.lines || ['']),
      alt: res.alt ? `Also fits — we were thinking ${c.target.name}` : '',
    });
    floatPoints(res.points, color);
    $('live-points').textContent = '+' + res.points.toLocaleString();
    renderHud(); renderChain();
    bumpScore();
    // 4. pause on the moment; tap / Enter skips
    await waitNext(res.alt ? 3200 : 2400);
    advance();
  }

  async function onMiss(reason) {
    if (busy) return;
    busy = true;
    const r = game.miss(reason);
    if (!r) return;
    renderHints();
    hideSuggestions();
    // No shot gets off on a violation/turnover: freeze the clock, buzz, flash red.
    if (reason === 'timeout') { sfx.timeout(); setViolation(true); } else sfx.turnover();
    $('card').classList.add('missed');
    $('live-points').textContent = '0';
    $('live-points').style.color = 'var(--bad)';
    $('potential').innerHTML = '';
    renderHud(); renderChain();
    renderTeams(r.player.stints, { showYears: true });
    await flipText($('mystery-name'), r.player.name, 'bad');
    showResult({ tierName: r.outcome.name, color: 'var(--bad)', name: r.player.name, pts: null, line: pick(r.outcome.lines) });
    feedback(r.over ? 'Out of lives.' : `${r.lives} ${r.lives === 1 ? 'life' : 'lives'} left`, 'bad');
    await waitNext(2600);
    if (r.over) endGame(); else advance();
  }

  async function endGame() {
    busy = true;
    show('over');
    sfx.gameOver();
    const final = { score: game.score, level: Math.max(0, game.level), streak: game.bestStreak };
    const top = await PG.leaderboard.list(boardId(), 1);
    const isBest = final.score > 0 && (!top.length || final.score > top[0].score);
    $('over-title').textContent = game.completed ? 'ROSTER COMPLETE' : 'FINAL';
    $('new-best').classList.remove('show');
    const correct = game.chain.filter((e) => e.result === 'correct').length;
    $('final-stats').innerHTML = [
      [final.level, 'Level reached'],
      [correct, 'Correct'],
      [final.streak, 'Best streak'],
      [`${game.mode.name}`, PG.stageFor(Math.max(1, final.level)).name],
    ].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
    $('final-chain').innerHTML = game.chain.map((e) => `<span class="chain-item ${e.result}">${esc(e.player.name)}${e.points ? ` +${e.points.toLocaleString()}` : ''}</span>`).join('');
    $('over-note').innerHTML = game.completed
      ? `You named all ${game.totalLevels} of ${esc(game.anchor.name)}'s notable teammates. +${Math.round(game.lives * PG.COMPLETE_BONUS_PER_LIFE * game.mode.mult).toLocaleString()} bonus for ${game.lives} ${game.lives > 1 ? 'lives' : 'life'} left.`
      : `${esc(game.anchor.name)}'s teammates — you found ${correct} of ${game.totalLevels}`;

    const form = $('submit-score');
    form.classList.remove('show');
    renderBoard('over-board');
    await countUp($('final-score'), 0, final.score, Math.min(1800, 500 + final.score / 40));
    $('new-best').classList.toggle('show', isBest);
    if (isBest) sfx.newBest();

    const qualifies = await PG.leaderboard.qualifies(boardId(), final.score);
    form.classList.toggle('show', qualifies);
    if (qualifies) {
      const input = $('player-name');
      input.value = store.get('name', '');
      input.focus(); input.select();
      form.onsubmit = async (e) => {
        e.preventDefault();
        const name = input.value.trim() || 'Anonymous';
        store.set('name', name);
        const entry = { name, ...final, anchor: game.anchor.name, date: new Date().toISOString() };
        form.onsubmit = (ev) => ev.preventDefault(); // one submission per game
        await PG.leaderboard.submit(boardId(), entry);
        form.classList.remove('show');
        renderBoard('over-board', PG.LEADERBOARD_SIZE, entry);
      };
    }
  }

  // ---------- input / autocomplete ----------
  function hideSuggestions() { $('suggestions').innerHTML = ''; activeSuggestion = 0; }

  function renderSuggestions() {
    const q = $('guess').value;
    const list = game && !busy ? game.suggest(q) : [];
    const ul = $('suggestions');
    if (!list.length || q.trim().length < 2) return hideSuggestions();
    activeSuggestion = Math.min(activeSuggestion, list.length - 1);
    const inChain = new Set(game.chain.map((e) => e.player.id));
    // Suggestions open upward from the dock, so the best match sits closest to the thumb.
    ul.innerHTML = list.map((s, i) =>
      `<li data-id="${s.player.id}" data-name="${esc(s.player.name)}" class="${i === activeSuggestion ? 'active' : ''}">${esc(s.label)}${inChain.has(s.player.id) ? '<span class="used">already used</span>' : ''}</li>`
    ).reverse().join('');
  }

  function suggestionItems() {
    // DOM order is reversed (best match at the bottom); return in rank order.
    return [...$('suggestions').querySelectorAll('li')].reverse();
  }

  function submit(text, playerId) {
    if (!game || busy || (!text.trim() && playerId == null)) return;
    const res = game.guess(text, playerId);
    const input = $('guess');
    if (res.result === 'correct') { input.value = ''; return onCorrect(res); }
    if (res.result === 'unknown') {
      sfx.soft();
      feedback(`“${text}” isn't in the ${sport().name} files — check the spelling (no penalty)`, 'info');
      return;
    }
    if (res.result === 'used') { sfx.soft(); feedback(`${res.player.name} is already on your board`, 'info'); input.value = ''; hideSuggestions(); return; }
    if (res.result === 'wrong') {
      theme.shot('brick', shotCtx(() => sfx.brick()));
      feedback(`${labels().wrong} — not ${res.player.name}  −${res.penalty}s`, 'brick');
      restartAnim(input, 'wrong');
      restartAnim($('card'), 'rim-shake');
      restartAnim($('sc-marker'), 'jolt');
      input.value = ''; hideSuggestions(); renderHud(); renderTimer();
    }
  }

  function submitCurrent() {
    const items = suggestionItems();
    const li = items[activeSuggestion];
    if (li) submit(li.dataset.name, Number(li.dataset.id)); else submit($('guess').value);
  }

  function bind() {
    const input = $('guess');
    input.addEventListener('input', () => { activeSuggestion = 0; input.classList.remove('wrong'); renderSuggestions(); });
    input.addEventListener('keydown', (e) => {
      const n = suggestionItems().length;
      // Visual list is bottom-up, so ArrowUp moves to the next-ranked match.
      if (e.key === 'ArrowUp' && n) { e.preventDefault(); activeSuggestion = (activeSuggestion + 1) % n; renderSuggestions(); }
      else if (e.key === 'ArrowDown' && n) { e.preventDefault(); activeSuggestion = (activeSuggestion - 1 + n) % n; renderSuggestions(); }
      else if (e.key === 'Tab' && n) { e.preventDefault(); input.value = suggestionItems()[activeSuggestion].dataset.name; renderSuggestions(); }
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
      const li = e.target.closest('li');
      if (li) { e.preventDefault(); submit(li.dataset.name, Number(li.dataset.id)); input.focus(); }
    });
    document.querySelectorAll('[data-hint]').forEach((b) =>
      b.addEventListener('click', () => {
        if (busy) return;
        if (game.useHint(b.dataset.hint)) { renderLevel(); renderTimer(); feedback('Hint used — 25% fewer points this level', 'info'); }
        input.focus();
      })
    );
    $('btn-skip').onclick = () => onMiss('skip');
    $('btn-start').onclick = startGame;
    $('btn-again').onclick = startGame;
    $('btn-menu').onclick = () => { renderSportPicker(); show('start'); };
    $('btn-mute').textContent = muted ? '🔇' : '🔊';
    $('btn-mute').onclick = () => { muted = !muted; snd.muted = muted; store.set('muted', muted); $('btn-mute').textContent = muted ? '🔇' : '🔊'; };
  }

  // ---------- mobile: audio unlock + on-screen keyboard ----------
  function unlockAudioOnFirstGesture() {
    const unlock = () => snd.unlock();
    for (const ev of ['pointerdown', 'touchend', 'keydown']) document.addEventListener(ev, unlock, { once: true, capture: true });
  }

  /**
   * iOS Safari keeps position:fixed elements anchored to the layout viewport, i.e. *behind* the
   * on-screen keyboard. visualViewport reports the visible area, so lift the dock by the difference
   * (--kb) and switch to a compact layout while the keyboard is up.
   */
  function trackKeyboard() {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      document.documentElement.style.setProperty('--kb', inset + 'px');
      document.body.classList.toggle('kb-open', inset > 80);
    };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    update();
  }

  bind();
  unlockAudioOnFirstGesture();
  trackKeyboard();
  renderSportPicker();
  if (/[?&]debug\b/.test(location.search)) window.__pg = () => game; // for automated tests
})();
