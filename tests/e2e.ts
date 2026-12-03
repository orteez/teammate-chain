/*
 * End-to-end tests: drives the real (built) game in headless Chromium.
 *
 *   npm test                      (typecheck, validate data, build, then this file)
 *   npm run test:e2e              (build + this file)
 *   npx tsx tests/e2e.ts nfl      (scenarios whose name matches "nfl"; needs a prior `vite build`)
 *
 * Browser: uses Playwright's Chromium if installed (`npx playwright-core install chromium`),
 * otherwise CHROME_PATH or /usr/bin/google-chrome.
 * The built site (dist/) is served with `vite preview`; screenshots go to test-results/ (git-ignored).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright-core';
import { preview } from 'vite';

declare global {
  interface Window { __pg: () => any; __sport: () => any; __sound: any; __setKeyboard: (px: number) => void }
}
type TestPage = Page & { errors: string[] };

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'test-results');
fs.mkdirSync(OUT, { recursive: true });
if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) throw new Error('dist/ missing — run `npm run build` first');

// The preview server runs the API too (vite.config.ts): give the tests a fresh in-memory database.
process.env.DATABASE_URL = 'sqlite::memory:';
const server = await preview({ root: ROOT, preview: { port: 4174, strictPort: false }, logLevel: 'silent' });
const BASE = server.resolvedUrls!.local[0];
const URL = BASE + 'index.html?debug';

async function launch(): Promise<Browser> {
  try {
    return await chromium.launch({ headless: true });
  } catch (e) {
    const exe = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
    if (!exe) throw new Error('No Chromium found. Run `npx playwright-core install chromium` or set CHROME_PATH.');
    return chromium.launch({ headless: true, executablePath: exe });
  }
}

// ---------- helpers ----------
async function openPage(browser: Browser, { reducedMotion = 'no-preference' as 'reduce' | 'no-preference', query = '', offline = false } = {}): Promise<TestPage> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion });
  const page = (await ctx.newPage()) as TestPage;
  page.errors = [];
  // Scores/games API down (players still load): the game falls back to scores on this device.
  if (offline) await page.route(/\/api\/(?!sports\/)/, (r) => r.abort());
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && !(offline && /api/.test(m.text())) && page.errors.push(m.text()));
  page.on('response', (r) => r.status() >= 400 && page.errors.push(`HTTP ${r.status()} ${r.url()}`));
  await page.goto(URL + query);
  await page.waitForSelector('body.ready'); // boot loads the first sport's data
  return page;
}
const g = <R, A = undefined>(page: Page, fn: (arg: A) => R | Promise<R>, arg?: A): Promise<R> => page.evaluate(fn as any, arg) as Promise<R>;
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(OUT, name + '.png') });

async function selectSport(page: Page, label: string) {
  await page.click(`.sport:has-text("${label}")`);
  await page.waitForSelector(`.sport.selected:has-text("${label}")`); // sport data is lazy-loaded
}

async function start(page: Page) {
  await page.click('#btn-start', { force: true }); // the button idly bobs, so it is never "stable"
}

/** Wait until a level is live (clock running, input enabled). Returns false if the game ended. */
async function playable(page: Page, timeout = 15000): Promise<boolean> {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const state = await g(page, () => {
      if (document.getElementById('screen-over').classList.contains('active')) return 'over';
      const x = window.__pg && window.__pg();
      return x && x.current && !x.current.resolved && !(document.getElementById('guess') as HTMLInputElement).disabled ? 'live' : 'wait';
    });
    if (state === 'live') return true;
    if (state === 'over') return false;
    await page.waitForTimeout(80);
  }
  throw new Error('timed out waiting for a live level');
}

/** Type the target's name and pick *that* player from autocomplete (handles same-name players). */
async function answerCorrect(page: Page) {
  const { name, id } = await g(page, () => { const t = window.__pg().current.target; return { name: t.name, id: t.id }; });
  await page.fill('#guess', name);
  await page.waitForTimeout(40);
  // the list renders bottom-up; ArrowUp moves to the next-ranked suggestion
  const rank = await g(page, (tid: number) => [...document.querySelectorAll<HTMLElement>('#suggestions li')].reverse().findIndex((li) => Number(li.dataset.id) === tid), id);
  for (let i = 0; i < rank; i++) await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  return name;
}

async function answerWrong(page: Page) {
  const wrong = await g(page, () => {
    const x = window.__pg();
    return x.sport.players.find((p: any) => p.id !== x.current.target.id && p.id !== x.anchor.id && !x.teammatesOf(x.anchor.id).has(p.id)).name;
  });
  await page.fill('#guess', wrong);
  await g(page, () => { document.getElementById('suggestions').innerHTML = ''; });
  await page.keyboard.press('Enter');
  return wrong;
}

/** Wait for the reveal pause (NEXT button), then skip it with Enter. */
async function skipReveal(page: Page) {
  await page.waitForSelector('#btn-next:not([hidden])', { timeout: 10000 });
  await page.keyboard.press('Enter');
}

/** Wait for the result banner and return its tier text. */
async function bannerText(page: Page) {
  await page.waitForSelector('#result:not([hidden]) .r-tier', { timeout: 10000 });
  return g(page, () => document.querySelector('.r-tier')!.textContent);
}

// ---------- scenarios ----------
const scenarios: Record<string, (browser: Browser) => Promise<TestPage>> = {
  async 'NBA: full game — brick, unknown, correct, violation, game over, leaderboard'(browser: Browser) {
    const page = await openPage(browser);
    await selectSport(page, 'NBA');
    assert.equal(await g(page, () => [...document.body.classList].find((c) => c.startsWith('theme-'))), 'theme-basketball');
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

  async 'NBA: unlimited — stage ramp to Hall of Fame, then a new anchor takes over'(browser: Browser) {
    const page = await openPage(browser);
    await selectSport(page, 'NBA');
    await page.click('#length-picker button:has-text("Unlimited")');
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
    // Run the anchor out of teammates: the game keeps going with a new one.
    const first = await g(page, () => window.__pg().anchor.name);
    await answerCorrect(page);
    await g(page, () => { const x = window.__pg(); x.mysteryPool().forEach((p) => x.used.add(p.id)); });
    await skipReveal(page);
    assert.ok(await playable(page, 20000));
    const next = await g(page, () => window.__pg().anchor.name);
    assert.notEqual(next, first);
    assert.equal(await g(page, () => window.__pg().current.link.name), next);
    assert.equal(await g(page, () => window.__pg().anchors.length), 2);
    assert.match(await g(page, () => document.getElementById('link-line').textContent), new RegExp(next));
    return page;
  },

  async 'NBA: 6-player game, default clues, board shows points + correct'(browser: Browser) {
    const page = await openPage(browser);
    await selectSport(page, 'NBA');
    assert.ok(await page.isVisible('#length-picker button.on:has-text("6 players")'), '6 players is the default');
    assert.ok(await page.isVisible('#clue-picker button.on:has-text("Default")'), 'default clues are the default');
    assert.equal(await page.locator('[data-hint]').count(), 0, 'no hints (and never initials)');
    await start(page);
    let n = 0;
    while (await playable(page)) {
      n++;
      // Default: every level shows years and position, in career order, and never initials.
      const card = await g(page, () => ({
        name: document.getElementById('mystery-name').textContent,
        meta: document.getElementById('mystery-meta').textContent,
        years: document.querySelectorAll('#teams .team .yrs').length,
        chips: document.querySelectorAll('#teams .team').length,
        abbrs: [...document.querySelectorAll('#teams .abbr')].map((e) => e.textContent),
        order: window.__pg().current.target.stints.map((s) => s.team),
        pos: window.__sport().positions?.[window.__pg().current.target.pos] || window.__pg().current.target.pos,
      }));
      assert.equal(card.name, '???');
      assert.equal(card.years, card.chips, `level ${n}: years on every team`);
      assert.deepEqual(card.abbrs, card.order, `level ${n}: career order`);
      if (card.pos) assert.ok(card.meta.includes(card.pos), `level ${n}: position shown`);
      assert.equal(await g(page, () => document.getElementById('hud-stage').textContent), 'of 6');
      await answerCorrect(page);
      await skipReveal(page);
    }
    assert.equal(n, 6);
    await page.waitForSelector('#screen-over.active');
    assert.equal(await g(page, () => document.getElementById('over-title').textContent), 'PERFECT GAME');
    await page.waitForSelector('#submit-score.show', { timeout: 8000 });
    await page.fill('#player-name', 'SixPack');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /SixPack/.test(document.getElementById('over-board').textContent));
    const row = await g(page, () => [...document.querySelectorAll('#over-board tr')].find((r) => r.textContent.includes('SixPack')).textContent.replace(/\s+/g, ' '));
    assert.match(row, /6 ✓/);
    assert.match(await g(page, () => document.getElementById('over-board').textContent), /Points/);
    return page;
  },

  async 'NBA: hardcore shows team names only, in order'(browser: Browser) {
    const page = await openPage(browser);
    await selectSport(page, 'NBA');
    await page.click('#clue-picker button:has-text("Hardcore")');
    await page.waitForFunction(() => /Hardcore/.test(document.querySelector('#start-board h4')?.textContent || ''));
    await start(page);
    for (let i = 0; i < 2; i++) {
      assert.ok(await playable(page));
      const card = await g(page, () => ({
        meta: document.getElementById('mystery-meta').textContent,
        abbrs: document.querySelectorAll('#teams .abbr').length,
        years: document.querySelectorAll('#teams .yrs').length,
        outlined: document.querySelectorAll('#teams .team.shared').length,
        names: [...document.querySelectorAll('#teams .tname')].map((e) => e.textContent),
        expected: window.__pg().current.target.stints.map((s) => window.__sport().teamName(s.team)),
      }));
      assert.equal(card.meta, '', 'no position / stint count');
      assert.equal(card.abbrs + card.years + card.outlined, 0, 'no codes, years or outline');
      assert.deepEqual(card.names, card.expected, 'team names in career order');
      await answerCorrect(page);
      await skipReveal(page);
    }
    assert.equal(await g(page, () => window.__pg().mult), 1.5);
    await shot(page, 'nba-hardcore');
    return page;
  },

  async 'NBA: reduced motion still plays'(browser: Browser) {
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

  async 'NFL: vocabulary, football theme, eras'(browser: Browser) {
    const page = await openPage(browser);
    await selectSport(page, 'NFL');
    assert.equal(await g(page, () => [...document.body.classList].find((c) => c.startsWith('theme-'))), 'theme-football');
    assert.ok(await g(page, () => !!document.querySelector('.fb-field') && !document.querySelector('.bb-floor')));
    assert.match(await g(page, () => document.getElementById('btn-start').textContent), /KICKOFF/);
    assert.ok(await g(page, () => [...document.querySelectorAll<HTMLButtonElement>('.mode')].every((b) => !b.disabled)), 'every era is playable with the full dataset');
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

  async 'MLB: make a custom game, share it, play it to roster complete'(browser: Browser) {
    const page = await openPage(browser);
    await selectSport(page, 'MLB');
    assert.match(await g(page, () => document.getElementById('btn-start').textContent), /PLAY BALL/);
    assert.equal(await g(page, () => [...document.body.classList].find((c) => c.startsWith('theme-'))), 'theme-baseball');
    // Create: pick Derek Jeter, then exactly four teammates, one life, relaxed clock.
    await page.click('#btn-create');
    await page.waitForSelector('#screen-create.active');
    await page.fill('#create-anchor', 'Derek Jet');
    await page.click('#create-suggest li:has-text("Derek Jeter")');
    await page.waitForSelector('#create-anchor-card:not([hidden]) .team');
    await page.click('[data-select="none"]');
    assert.ok(await page.isDisabled('#create-submit'), 'needs at least 3 teammates');
    await page.fill('#create-filter', 'Rivera');
    await page.check('#create-pool input >> nth=0');
    await page.fill('#create-filter', '');
    for (let i = 0; i < 3; i++) await page.check(`#create-pool input:not(:checked) >> nth=0`);
    assert.match(await g(page, () => document.getElementById('create-count').textContent), /^4 picked/);
    await page.click('#create-lives button:has-text("1 life")');
    await page.click('#create-clock button:has-text("Relaxed")');
    await page.fill('#create-title', 'Core Four & friends');
    await page.fill('#create-creator', 'Tester');
    await page.click('#create-submit');
    await page.waitForSelector('#create-done:not([hidden])');
    const link = await page.inputValue('#create-link');
    assert.match(link, /\?g=[a-z0-9]{8}$/);
    await shot(page, 'create-done');
    await page.click('#create-play');
    await page.waitForSelector('#custom-banner:not([hidden])');
    assert.match(await g(page, () => document.getElementById('custom-banner').textContent), /Core Four & friends.*by Tester.*Derek Jeter.*4 players.*1 life.*Relaxed/s);
    assert.ok(await page.isHidden('#daily-card') && await page.isHidden('#mode-picker'), 'custom games hide daily + eras');
    await start(page);
    assert.ok(await playable(page));
    assert.equal(await g(page, () => window.__pg().current.timeLimit), 45, 'relaxed clock = 1.5 × 30s');
    assert.equal(await g(page, () => window.__pg().lives), 1);
    let n = 0;
    while ((await playable(page)) && n++ < 10) {
      await answerCorrect(page);
      await skipReveal(page);
    }
    await page.waitForSelector('#screen-over.active');
    assert.equal(await g(page, () => document.getElementById('over-title').textContent), 'PERFECT GAME');
    assert.equal(n, 4);
    await page.waitForSelector('#submit-score.show', { timeout: 8000 });
    await page.fill('#player-name', 'Finisher');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /Finisher/.test(document.getElementById('over-board').textContent));
    // Someone opening the shared link sees the game and its leaderboard.
    const friend = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await friend.goto(link);
    await friend.waitForSelector('body.ready');
    await friend.waitForFunction(() => /Finisher/.test(document.getElementById('start-board').textContent));
    assert.match(await friend.evaluate(() => document.getElementById('custom-banner').textContent), /Core Four & friends.*played 1×/s);
    await friend.click('#leave-custom');
    assert.ok(!(await friend.evaluate(() => location.search.includes('g='))), 'leaving drops ?g=');
    assert.ok(await friend.isVisible('#daily-card'));
    await friend.context().close();
    // The full name list makes this the longest end screen: the exits must still be on screen and tappable.
    // Small phone (iPhone SE), scrolled to the top: the end screen always overflows this.
    await page.setViewportSize({ width: 375, height: 667 });
    await g(page, () => window.scrollTo(0, 0));
    for (const id of ['btn-again', 'btn-menu']) {
      const onTop = await g(page, (bid: string) => {
        const r = document.getElementById(bid)!.getBoundingClientRect();
        return r.bottom <= innerHeight && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.id === bid;
      }, id);
      assert.ok(onTop, `${id} visible without scrolling`);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await shot(page, 'mlb-over');
    return page;
  },

  async 'Theme switching cleans up decor'(browser: Browser) {
    const page = await openPage(browser);
    await selectSport(page, 'NFL');
    await selectSport(page, 'NBA');
    assert.equal(await g(page, () => [...document.body.classList].find((c) => c.startsWith('theme-'))), 'theme-basketball');
    assert.equal(await g(page, () => document.querySelectorAll('.fb-field, .fb-toss').length), 0);
    assert.equal(await g(page, () => document.querySelectorAll('.bb-floor').length), 1);
    await selectSport(page, 'MLB');
    assert.equal(await g(page, () => [...document.body.classList].find((c) => c.startsWith('theme-'))), 'theme-baseball');
    assert.equal(await g(page, () => document.querySelectorAll('.bb-floor, .fb-field, .fb-toss').length), 0);
    assert.equal(await g(page, () => document.querySelectorAll('.bs-park').length), 1);
    await selectSport(page, 'NBA');
    assert.equal(await g(page, () => document.querySelectorAll('.bs-park, .bs-toss, .bs-scene').length), 0);
    return page;
  },

  async 'Feature flags: defaults, URL overrides, persistence, reset'(browser: Browser) {
    // sport name = the button's text without the emoji and the blurb line
    const sportsShown = (page: Page) => g(page, () => [...document.querySelectorAll('.sport')].map((b) => b.querySelector('small').previousSibling.textContent.trim()));
    let page = await openPage(browser);
    assert.deepEqual(await sportsShown(page), ['NBA', 'NFL', 'MLB'], 'NHL hidden by default');
    assert.ok(await g(page, () => document.getElementById('flag-note').hidden));
    await page.context().close();

    page = await openPage(browser, { query: '&flags=sport.nhl,-sport.mlb' });
    assert.deepEqual(await sportsShown(page), ['NBA', 'NFL', 'NHL']);
    assert.ok(await g(page, () => [...document.querySelectorAll<HTMLButtonElement>('.sport')].find((b) => b.textContent.includes('NHL')).disabled), 'flagged-on sport without data is "coming soon"');
    assert.match(await g(page, () => document.getElementById('flag-note').textContent), /\+sport\.nhl, −sport\.mlb/);
    await page.goto(URL); // overrides persist in this browser
    await page.waitForSelector('body.ready');
    assert.deepEqual(await sportsShown(page), ['NBA', 'NFL', 'NHL']);
    await page.goto(URL + '&flags=reset');
    await page.waitForSelector('body.ready');
    assert.deepEqual(await sportsShown(page), ['NBA', 'NFL', 'MLB']);
    await page.context().close();

    page = await openPage(browser, { query: '&flags=-sport.nfl,-sport.mlb' });
    assert.ok(await g(page, () => document.getElementById('sport-picker').hidden), 'picker hidden with one sport');
    assert.equal(await g(page, () => [...document.body.classList].find((c) => c.startsWith('theme-'))), 'theme-basketball');
    await page.context().close();

    page = await openPage(browser, { query: '&flags=-sport.nba' }); // saved/default sport disabled -> falls back
    assert.ok(await g(page, () => document.querySelector('.sport.selected').textContent.includes('NFL')));
    return page;
  },

  async 'Mobile: audio unlocks inside the tap; dock rides above the on-screen keyboard'(browser: Browser) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    // Fake visualViewport so we can "open" the keyboard (headless Chrome has no virtual keyboard).
    await ctx.addInitScript(() => {
      const vv: any = new EventTarget();
      vv.height = window.innerHeight; vv.offsetTop = 0; vv.width = window.innerWidth;
      Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
      window.__setKeyboard = (px) => { vv.height = window.innerHeight - px; vv.dispatchEvent(new Event('resize')); };
    });
    const page = (await ctx.newPage()) as TestPage;
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    await page.goto(URL);
    await page.waitForSelector('body.ready');
    assert.equal(await g(page, () => !!(window.__sound.ctx)), false, 'no audio context before any gesture');
    await page.tap('#btn-start', { force: true });
    assert.ok(await g(page, () => window.__sound.unlocked === true), 'audio unlocked during the tap');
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

  async 'Opened from disk (file://): shows how to run instead of a broken page'(browser: Browser) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = (await ctx.newPage()) as TestPage;
    page.errors = []; // module/CSS load failures are expected here
    await page.goto('file://' + path.join(ROOT, 'dist', 'index.html'));
    await page.waitForTimeout(300);
    assert.ok(await page.locator('#file-warning').isVisible(), 'warning visible');
    assert.match(await page.locator('#file-warning').innerText(), /npm start/);
    assert.equal(await page.locator('#app').isVisible(), false, 'broken app hidden');
    await shot(page, 'file-warning');
    return page;
  },

  async 'Agent checkbox: hidden from view, findable by bots, labels the score'(browser: Browser) {
    const page = await openPage(browser);
    // In the accessibility tree with a clear name...
    const box = page.getByRole('checkbox', { name: /AI agent or automated bot/ });
    assert.equal(await box.count(), 1);
    // ...invisible to people (transparent, 1×1px)...
    const look = await g(page, () => { const el = document.querySelector('.agent-check'); const r = el.getBoundingClientRect(); return { w: r.width, h: r.height, opacity: getComputedStyle(el).opacity }; });
    assert.ok(look.w <= 1 && look.h <= 1 && look.opacity === '0', `agent box should be invisible, got ${JSON.stringify(look)}`);
    // ...yet clickable like an agent would (real click at its coordinates, no force).
    await box.check();
    assert.ok(await box.isChecked());
    await start(page);
    assert.ok(await playable(page));
    await answerCorrect(page); // score something so the run makes the leaderboard
    await skipReveal(page);
    for (let i = 0; i < 3; i++) {
      assert.ok(await playable(page));
      await page.click('#btn-skip');
      await skipReveal(page);
    }
    await page.waitForSelector('#submit-score.show', { timeout: 8000 });
    await page.fill('#player-name', 'HonestBot');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    assert.match(await g(page, () => document.getElementById('over-board').textContent), /HonestBot🤖/);
    const stored = await g(page, () => fetch('api/boards/nba:modern:classic:default/scores?limit=50').then((r) => r.json()));
    assert.equal(stored.entries.find((e) => e.name === 'HonestBot')?.agent, true);
    return page;
  },

  async 'Daily: same game for everyone, one shot, shared board'(browser: Browser) {
    const page = await openPage(browser);
    await selectSport(page, 'NFL');
    await page.click('#btn-daily');
    assert.ok(await playable(page));
    const anchor = await g(page, () => window.__pg().anchor.name);
    const first = await g(page, () => window.__pg().current.target.name);
    await answerCorrect(page);
    await skipReveal(page);
    for (let i = 0; i < 3; i++) {
      if (!(await playable(page))) break;
      await page.click('#btn-skip');
      await skipReveal(page);
    }
    await page.waitForSelector('#screen-over.active');
    assert.equal(await g(page, () => document.getElementById('over-title').textContent), 'DAILY FINAL');
    assert.ok(await page.isHidden('#btn-again'), 'no replays of the daily');
    await page.waitForSelector('#submit-score.show', { timeout: 8000 });
    await page.fill('#player-name', 'Early Bird');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /#1 of 1/.test(document.getElementById('share-note').textContent));
    await page.click('#btn-share');
    await page.waitForFunction(() => document.getElementById('share-note').textContent.length > 0);
    await page.click('#btn-menu');
    assert.ok(await page.isHidden('#btn-daily'), 'played today: no second try');
    assert.match(await g(page, () => document.getElementById('daily-card').textContent), /Today: .*pts · \d\/6 · #1 of 1/);
    await page.reload();
    await page.waitForSelector('body.ready');
    assert.ok(await page.isHidden('#btn-daily'), 'still locked after a reload');
    // A different player gets the same anchor and the same first mystery player, and sees the score.
    const other = await openPage(browser);
    await selectSport(other, 'NFL');
    await other.waitForFunction(() => /Early Bird/.test(document.getElementById('daily-board').textContent));
    await other.click('#btn-daily');
    assert.ok(await playable(other));
    assert.equal(await g(other, () => window.__pg().anchor.name), anchor);
    assert.equal(await g(other, () => window.__pg().current.target.name), first);
    await other.context().close();
    return page;
  },

  async 'No server: players come from the API, so it says so and offers a retry'(browser: Browser) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = (await ctx.newPage()) as TestPage;
    page.errors = []; // the failed loads are the point
    await page.route('**/api/**', (r) => r.abort());
    await page.goto(URL);
    await page.waitForFunction(() => /Couldn't load/.test(document.getElementById('btn-start').textContent));
    await page.unroute('**/api/**');
    await page.click('#btn-start', { force: true }); // reloads
    await page.waitForSelector('body.ready');
    return page;
  },

  async 'Players are served from the database'(browser: Browser) {
    const page = await openPage(browser);
    const res = await g(page, async () => {
      const r = await fetch('api/sports/mlb');
      const d = await r.json();
      const again = await fetch('api/sports/mlb', { headers: { 'if-none-match': r.headers.get('etag') } });
      return { status: r.status, n: d.players.length, teams: Object.keys(d.teams).length, version: d.version, etag: r.headers.get('etag'), again: again.status, nope: (await fetch('api/sports/xyz')).status };
    });
    assert.equal(res.status, 200);
    assert.ok(res.n > 10000 && res.teams > 30, `mlb: ${res.n} players, ${res.teams} teams`);
    assert.equal(res.etag, `"${res.version}"`);
    assert.equal(res.again, 304, 'unchanged data revalidates');
    assert.equal(res.nope, 404);
    page.errors = page.errors.filter((e) => !/api\/sports\/xyz/.test(e));
    return page;
  },

  async 'Scores API down: local scores, no custom games'(browser: Browser) {
    const page = await openPage(browser, { offline: true });
    assert.ok(await page.isHidden('#btn-create'), 'custom games need the server');
    assert.match(await g(page, () => document.getElementById('start-board').textContent), /this device/);
    await start(page);
    assert.ok(await playable(page));
    await answerCorrect(page);
    await skipReveal(page);
    for (let i = 0; i < 3; i++) {
      assert.ok(await playable(page));
      await page.click('#btn-skip');
      await skipReveal(page);
    }
    await page.waitForSelector('#submit-score.show', { timeout: 8000 });
    await page.fill('#player-name', 'Offline');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /Offline/.test(document.getElementById('over-board').textContent));
    const stored = await g(page, () => Object.keys(localStorage).filter((k) => k.startsWith('pg:lb:')));
    assert.deepEqual(stored, ['pg:lb:nba:modern:classic:default']);
    return page;
  },

  async 'Live points counter is steady (no flicker, no sideways jitter)'(browser: Browser) {
    const page = await openPage(browser);
    await start(page);
    assert.ok(await playable(page));
    // Passed as source text: tsx would wrap the inner named function with a helper that doesn't exist in the page.
    const samples = (await page.evaluate(`new Promise((res) => {
      const el = document.getElementById('live-points');
      const out = [];
      const t0 = performance.now();
      const f = () => {
        out.push([el.textContent, Math.round(el.getBoundingClientRect().width * 10) / 10]);
        if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(out);
      };
      requestAnimationFrame(f);
    })`)) as [string, number][];
    const distinct = new Set(samples.map((x) => x[0])).size;
    assert.ok(distinct <= 30, `counter changed ${distinct} times in 2s (max ~12/s)`);
    // same number of characters => same width (fixed-width digit cells)
    const widthByLen = new Map<number, Set<number>>();
    for (const [text, w] of samples) (widthByLen.get(text.length) || widthByLen.set(text.length, new Set()).get(text.length)).add(w);
    for (const [len, ws] of widthByLen) assert.equal(ws.size, 1, `${len}-char values had widths ${[...ws].join(', ')}`);
    return page;
  },

  async 'Sounds: every sound renders audio without clipping'(browser: Browser) {
    const page = await openPage(browser);
    await page.waitForFunction(() => !!window.__sound);
    const rows = await g(page, async () => {
      const out: [string, number][] = [];
      for (const name of window.__sound.names as string[]) {
        const ctx = new OfflineAudioContext(1, 44100 * 4, 44100);
        window.__sound.render(ctx, name, 0.01);
        const d = (await ctx.startRendering()).getChannelData(0);
        let peak = 0;
        for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
        out.push([name, peak]);
      }
      return out;
    });
    for (const [name, peak] of rows as [string, number][]) {
      assert.ok(peak > 0.01, `${name} is silent`);
      assert.ok(peak < 1.0, `${name} clips (peak ${peak.toFixed(2)})`);
    }
    return page;
  },
};

// ---------- runner ----------
{
  const only = process.argv[2];
  const browser = await launch();
  let failed = 0;
  for (const [name, fn] of Object.entries(scenarios)) {
    if (only && !name.toLowerCase().includes(only.toLowerCase())) continue;
    const t0 = Date.now();
    let page: TestPage | undefined;
    try {
      page = await fn(browser);
      if (page.errors.length) throw new Error('page errors: ' + page.errors.join(' | '));
      console.log(`  ✓ ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    } catch (err) {
      const e = err as Error;
      failed++;
      console.log(`  ✗ ${name}\n      ${process.env.DEBUG ? e.stack : e.message.split('\n')[0]}`);
    } finally {
      if (page) await page.context().close();
    }
  }
  await browser.close();
  await new Promise<void>((r) => server.httpServer.close(() => r()));
  console.log(failed ? `\n${failed} failed` : '\nall passed');
  process.exit(failed ? 1 : 0);
}
