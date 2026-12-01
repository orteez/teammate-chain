#!/usr/bin/env node
/*
 * End-to-end tests: drives the real game in headless Chromium.
 *
 *   npm test              (validate data, then this file)
 *   node tests/e2e.js     (just this file)
 *
 * Browser: uses Playwright's Chromium if installed (`npx playwright-core install chromium`),
 * otherwise CHROME_PATH or /usr/bin/google-chrome.
 * Screenshots of each scenario go to test-results/ (git-ignored).
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');
const { chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'test-results');
const URL = 'file://' + path.join(ROOT, 'index.html') + '?debug';
fs.mkdirSync(OUT, { recursive: true });

async function launch() {
  try {
    return await chromium.launch({ headless: true });
  } catch (e) {
    const exe = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
    if (!exe) throw new Error('No Chromium found. Run `npx playwright-core install chromium` or set CHROME_PATH.');
    return chromium.launch({ headless: true, executablePath: exe });
  }
}

// ---------- helpers ----------
async function openPage(browser, { reducedMotion = 'no-preference', query = '' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
  await page.goto(URL + query);
  return page;
}
const g = (page, fn, arg) => page.evaluate(fn, arg);
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') });

async function selectSport(page, label) {
  await page.click(`.sport:has-text("${label}")`);
  await page.waitForTimeout(200);
}

async function start(page) {
  await page.click('#btn-start', { force: true }); // the button idly bobs, so it is never "stable"
}

/** Wait until a level is live (clock running, input enabled). Returns false if the game ended. */
async function playable(page, timeout = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const state = await g(page, () => {
      if (document.getElementById('screen-over').classList.contains('active')) return 'over';
      const x = window.__pg && window.__pg();
      return x && x.current && !x.current.resolved && !document.getElementById('guess').disabled ? 'live' : 'wait';
    });
    if (state === 'live') return true;
    if (state === 'over') return false;
    await page.waitForTimeout(80);
  }
  throw new Error('timed out waiting for a live level');
}

/** Type the target's name and pick *that* player from autocomplete (handles same-name players). */
async function answerCorrect(page) {
  const { name, id } = await g(page, () => { const t = window.__pg().current.target; return { name: t.name, id: t.id }; });
  await page.fill('#guess', name);
  await page.waitForTimeout(40);
  // the list renders bottom-up; ArrowUp moves to the next-ranked suggestion
  const rank = await g(page, (tid) => [...document.querySelectorAll('#suggestions li')].reverse().findIndex((li) => Number(li.dataset.id) === tid), id);
  for (let i = 0; i < rank; i++) await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  return name;
}

async function answerWrong(page) {
  const wrong = await g(page, () => {
    const x = window.__pg();
    return x.sport.players.find((p) => p.id !== x.current.target.id && p.id !== x.anchor.id && !x.teammatesOf(x.anchor.id).has(p.id)).name;
  });
  await page.fill('#guess', wrong);
  await g(page, () => { document.getElementById('suggestions').innerHTML = ''; });
  await page.keyboard.press('Enter');
  return wrong;
}

/** Wait for the reveal pause (NEXT button), then skip it with Enter. */
async function skipReveal(page) {
  await page.waitForSelector('#btn-next:not([hidden])', { timeout: 10000 });
  await page.keyboard.press('Enter');
}

/** Wait for the result banner and return its tier text. */
async function bannerText(page) {
  await page.waitForSelector('#result:not([hidden]) .r-tier', { timeout: 10000 });
  return g(page, () => document.querySelector('.r-tier').textContent);
}

// ---------- scenarios ----------
const scenarios = {
  async 'NBA: full game — brick, unknown, correct, violation, game over, leaderboard'(browser) {
    const page = await openPage(browser);
    await selectSport(page, 'NBA');
    assert.equal(await g(page, () => document.body.className), 'theme-basketball');
    assert.match(await g(page, () => document.getElementById('btn-start').textContent), /TIP OFF/);
    await start(page);
    assert.ok(await playable(page));
    await shot(page, 'nba-level');

    const wrong = await answerWrong(page);
    await page.waitForTimeout(120);
    assert.match(await g(page, () => document.getElementById('feedback').textContent), new RegExp(`BRICK — not ${wrong}`));
    assert.equal(await g(page, () => window.__pg().streak), 0);

    await page.fill('#guess', 'Zzyzx Qwerty');
    await page.keyboard.press('Enter');
    assert.match(await g(page, () => document.getElementById('feedback').textContent), /no penalty/);

    // correct via autocomplete (submits by player id)
    const name = await g(page, () => window.__pg().current.target.name);
    await page.fill('#guess', name);
    await page.waitForTimeout(80);
    assert.ok((await g(page, () => document.querySelectorAll('#suggestions li').length)) > 0, 'autocomplete shows suggestions');
    await page.keyboard.press('Enter');
    assert.ok(['SWISH', 'FAST BREAK', 'JUMPER', 'BUZZER BEATER'].includes(await bannerText(page)));
    await shot(page, 'nba-reveal');
    const engineScore = await g(page, () => window.__pg().score);
    assert.ok(engineScore > 0);
    await page.waitForFunction(() => document.getElementById('hud-score').textContent.replace(/,/g, '') === String(window.__pg().score), null, { timeout: 4000 })
      .catch(() => assert.fail('HUD count-up did not land on the engine score'));
    await skipReveal(page);

    // shot clock violation: no shot, red frozen clock, life lost
    assert.ok(await playable(page));
    await g(page, () => { window.__pg().current.timeLeft = 0.15; });
    assert.equal(await bannerText(page), 'SHOT CLOCK VIOLATION');
    await shot(page, 'nba-violation');
    assert.ok(await g(page, () => document.getElementById('shotclock').classList.contains('violation')));
    assert.equal(await g(page, () => document.getElementById('live-points').textContent), '0');
    assert.equal(await g(page, () => window.__pg().lives), 2);
    assert.equal(await g(page, () => document.querySelectorAll('.life.lost').length), 1);
    await skipReveal(page);

    // two skips -> game over
    for (let i = 0; i < 2; i++) {
      assert.ok(await playable(page));
      await page.click('#btn-skip');
      await skipReveal(page);
    }
    await page.waitForSelector('#screen-over.active');
    await page.waitForSelector('#submit-score.show', { timeout: 6000 }).catch(() => assert.fail('leaderboard form did not appear'));
    assert.equal(await g(page, () => document.getElementById('final-score').textContent.replace(/,/g, '')), String(await g(page, () => window.__pg().score)));
    await page.fill('#player-name', 'Tester');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    assert.match(await g(page, () => document.getElementById('over-board').textContent), /Tester/);
    await shot(page, 'nba-over');
    return page;
  },

  async 'NBA: stage ramp to Hall of Fame'(browser) {
    const page = await openPage(browser);
    await selectSport(page, 'NBA');
    await start(page);
    for (let i = 0; i < 13; i++) {
      assert.ok(await playable(page));
      await answerCorrect(page);
      await skipReveal(page);
    }
    assert.ok(await playable(page));
    assert.equal(await g(page, () => document.getElementById('hud-stage').textContent), 'Hall of Fame');
    assert.equal(await g(page, () => window.__pg().streak), 13);
    await shot(page, 'nba-hof');
    return page;
  },

  async 'NBA: reduced motion still plays'(browser) {
    const page = await openPage(browser, { reducedMotion: 'reduce' });
    await selectSport(page, 'NBA');
    await start(page);
    for (let i = 0; i < 3; i++) {
      assert.ok(await playable(page));
      await answerCorrect(page);
      await skipReveal(page);
    }
    assert.equal(await g(page, () => window.__pg().streak), 3);
    return page;
  },

  async 'NFL: vocabulary, football theme, eras'(browser) {
    const page = await openPage(browser);
    await selectSport(page, 'NFL');
    assert.equal(await g(page, () => document.body.className), 'theme-football');
    assert.ok(await g(page, () => !!document.querySelector('.fb-field') && !document.querySelector('.bb-floor')));
    assert.match(await g(page, () => document.getElementById('btn-start').textContent), /KICKOFF/);
    assert.ok(await g(page, () => [...document.querySelectorAll('.mode')].find((b) => b.textContent.includes('Vintage')).disabled), 'empty eras disabled');
    await start(page);
    assert.ok(await playable(page));
    await answerWrong(page);
    await page.waitForTimeout(120);
    assert.match(await g(page, () => document.getElementById('feedback').textContent), /^INCOMPLETE/);
    await answerCorrect(page);
    assert.ok(['TOUCHDOWN', 'FIRST DOWN', 'FIELD GOAL', 'HAIL MARY'].includes(await bannerText(page)));
    await shot(page, 'nfl-reveal');
    await skipReveal(page);
    assert.ok(await playable(page));
    await g(page, () => { window.__pg().current.timeLeft = 0.15; });
    assert.equal(await bannerText(page), 'DELAY OF GAME');
    return page;
  },

  async 'MLB: vocabulary and a full run to roster complete'(browser) {
    const page = await openPage(browser);
    await selectSport(page, 'MLB');
    assert.match(await g(page, () => document.getElementById('btn-start').textContent), /PLAY BALL/);
    await start(page);
    let n = 0;
    while ((await playable(page)) && n++ < 40) {
      await answerCorrect(page);
      await skipReveal(page);
    }
    await page.waitForSelector('#screen-over.active');
    assert.equal(await g(page, () => document.getElementById('over-title').textContent), 'ROSTER COMPLETE');
    await shot(page, 'mlb-over');
    return page;
  },

  async 'Theme switching cleans up decor'(browser) {
    const page = await openPage(browser);
    await selectSport(page, 'NFL');
    await selectSport(page, 'NBA');
    assert.equal(await g(page, () => document.body.className), 'theme-basketball');
    assert.equal(await g(page, () => document.querySelectorAll('.fb-field, .fb-toss').length), 0);
    assert.equal(await g(page, () => document.querySelectorAll('.bb-floor').length), 1);
    await selectSport(page, 'MLB');
    assert.equal(await g(page, () => document.body.className), 'theme-arena');
    assert.equal(await g(page, () => document.querySelectorAll('.bb-floor, .fb-field').length), 0);
    return page;
  },

  async 'Feature flags: defaults, URL overrides, persistence, reset'(browser) {
    const sportsShown = (page) => g(page, () => [...document.querySelectorAll('.sport')].map((b) => b.textContent.replace(/[\d,]+ players|Coming soon/g, '').replace(/[^A-Z]/g, '')));
    let page = await openPage(browser);
    assert.deepEqual(await sportsShown(page), ['NBA', 'NFL', 'MLB'], 'NHL hidden by default');
    assert.ok(await g(page, () => document.getElementById('flag-note').hidden));
    await page.context().close();

    page = await openPage(browser, { query: '&flags=sport.nhl,-sport.mlb' });
    assert.deepEqual(await sportsShown(page), ['NBA', 'NFL', 'NHL']);
    assert.ok(await g(page, () => [...document.querySelectorAll('.sport')].find((b) => b.textContent.includes('NHL')).disabled), 'flagged-on sport without data is "coming soon"');
    assert.match(await g(page, () => document.getElementById('flag-note').textContent), /\+sport\.nhl, −sport\.mlb/);
    await page.goto(URL); // overrides persist in this browser
    assert.deepEqual(await sportsShown(page), ['NBA', 'NFL', 'NHL']);
    await page.goto(URL + '&flags=reset');
    assert.deepEqual(await sportsShown(page), ['NBA', 'NFL', 'MLB']);
    await page.context().close();

    page = await openPage(browser, { query: '&flags=-sport.nfl,-sport.mlb' });
    assert.ok(await g(page, () => document.getElementById('sport-picker').hidden), 'picker hidden with one sport');
    assert.equal(await g(page, () => document.body.className), 'theme-basketball');
    await page.context().close();

    page = await openPage(browser, { query: '&flags=-sport.nba' }); // saved/default sport disabled -> falls back
    assert.ok(await g(page, () => document.querySelector('.sport.selected').textContent.includes('NFL')));
    return page;
  },

  async 'Mobile: audio unlocks inside the tap; dock rides above the on-screen keyboard'(browser) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    // Fake visualViewport so we can "open" the keyboard (headless Chrome has no virtual keyboard).
    await ctx.addInitScript(() => {
      const vv = new EventTarget();
      vv.height = window.innerHeight; vv.offsetTop = 0; vv.width = window.innerWidth;
      Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
      window.__setKeyboard = (px) => { vv.height = window.innerHeight - px; vv.dispatchEvent(new Event('resize')); };
    });
    const page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    await page.goto(URL);
    assert.equal(await g(page, () => !!(PG.sound.ctx)), false, 'no audio context before any gesture');
    await page.tap('#btn-start', { force: true });
    assert.ok(await g(page, () => PG.sound.unlocked === true), 'audio unlocked during the tap');
    assert.ok(await playable(page));
    const dockBottom = () => g(page, () => Math.round(document.querySelector('.dock').getBoundingClientRect().bottom));
    assert.equal(await dockBottom(), 844);
    await g(page, () => window.__setKeyboard(336));
    await page.waitForTimeout(50);
    assert.equal(await dockBottom(), 844 - 336, 'dock sits on top of the keyboard');
    assert.ok(await g(page, () => document.body.classList.contains('kb-open')));
    const visible = await g(page, () => { const r = document.getElementById('card').getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight - 336 - 60; });
    assert.ok(visible, 'jumbotron fits above the keyboard + dock');
    await shot(page, 'mobile-keyboard');
    await g(page, () => window.__setKeyboard(0));
    await page.waitForTimeout(50);
    assert.equal(await dockBottom(), 844);
    return page;
  },

  async 'Sounds: every sound renders audio without clipping'(browser) {
    const page = await openPage(browser);
    const rows = await g(page, async () => {
      const out = [];
      for (const name of PG.sound.names) {
        const ctx = new OfflineAudioContext(1, 44100 * 4, 44100);
        PG.sound.render(ctx, name, 0.01);
        const d = (await ctx.startRendering()).getChannelData(0);
        let peak = 0;
        for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
        out.push([name, peak]);
      }
      return out;
    });
    for (const [name, peak] of rows) {
      assert.ok(peak > 0.01, `${name} is silent`);
      assert.ok(peak < 1.0, `${name} clips (peak ${peak.toFixed(2)})`);
    }
    return page;
  },
};

// ---------- runner ----------
(async () => {
  const only = process.argv[2];
  const browser = await launch();
  let failed = 0;
  for (const [name, fn] of Object.entries(scenarios)) {
    if (only && !name.toLowerCase().includes(only.toLowerCase())) continue;
    const t0 = Date.now();
    let page;
    try {
      page = await fn(browser);
      if (page.errors.length) throw new Error('page errors: ' + page.errors.join(' | '));
      console.log(`  ✓ ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    } catch (e) {
      failed++;
      console.log(`  ✗ ${name}\n      ${process.env.DEBUG ? e.stack : e.message.split('\n')[0]}`);
    } finally {
      if (page) await page.context().close();
    }
  }
  await browser.close();
  console.log(failed ? `\n${failed} failed` : '\nall passed');
  process.exit(failed ? 1 : 0);
})();
