/*
 * Baseball theme: a ballpark diamond under the lights (outfield grass, infield dirt, bases,
 * mound), a spinning ball, and a hit cut-scene — the ball comes off the SWING button toward an
 * outfield wall drawn over the jumbotron. Home Run clears the wall, Double caroms off it,
 * Single drops in front, Walk-off clears it and sets off fireworks. A wrong guess is a pitch
 * popping into the catcher's mitt (STRIKE). Styles live in src/themes/baseball.css.
 */
import './baseball.css';
import { arc, frame, reducedMotion, registerTheme, run, type ShotContext } from './themes';

const HALF = 15; // flying ball box is 30x30

const BALL = `<svg viewBox="0 0 40 40" aria-hidden="true">
  <circle cx="20" cy="20" r="18.5" fill="#f6f1e6" stroke="#8d8577" stroke-width="1.2"/>
  <circle cx="14" cy="13" r="9" fill="#fff" opacity=".55"/>
  <path d="M9 5.5c5 4.5 6.5 9.5 6.5 14.5S14 30 9 34.5M31 5.5c-5 4.5-6.5 9.5-6.5 14.5S26 30 31 34.5" fill="none" stroke="#d2343a" stroke-width="1.4"/>
  <path d="M10.5 9l3-1.5M12.5 13l3-1M13.5 17.5h3.2M13.5 22.5h3.2M12.5 27l3 1M10.5 31l3 1.5
           M29.5 9l-3-1.5M27.5 13l-3-1M26.5 17.5h-3.2M26.5 22.5h-3.2M27.5 27l-3 1M29.5 31l-3 1.5"
        stroke="#d2343a" stroke-width="1.1" stroke-linecap="round"/>
</svg>`;

// Outfield wall: padded wall with a yellow home-run line, a distance marker and a light tower glow.
// Wall top (home-run line) at y=30, wall spans x 4..156. Target "over the wall" ≈ (80, 8).
const WALL = `<svg viewBox="0 0 160 70" aria-hidden="true">
  <path class="bs-wall-face" d="M4 30 Q80 18 156 30 V64 Q80 52 4 64 Z"/>
  <path class="bs-wall-pad" d="M4 30 Q80 18 156 30" />
  <path d="M60 25.5 v34 M100 25.5 v34" stroke="rgba(255,255,255,.12)" stroke-width="1"/>
  <text x="80" y="47" text-anchor="middle" class="bs-wall-mark">400</text>
</svg>`;

const MITT = `<svg viewBox="0 0 60 60" aria-hidden="true">
  <path d="M10 34c-4-12 2-26 16-29 12-2 24 5 26 17 2 10-1 20-10 26-8 5-20 6-27 1-3-3-4-9-5-15z" fill="#8b4a1c" stroke="#3d1d07" stroke-width="2"/>
  <circle cx="31" cy="27" r="11" fill="#6a3511" stroke="#3d1d07" stroke-width="1.5"/>
  <path d="M15 17c5 3 9 3 14 1M44 14c-2 5-2 9 1 13M14 44c4-2 9-2 13 1" stroke="#e8c58f" stroke-width="1.6" fill="none" stroke-linecap="round"/>
</svg>`;

const DIAMOND = `<div class="bs-park" aria-hidden="true">
  <div class="bs-grass"></div>
  <svg class="bs-marks" viewBox="0 0 500 400" preserveAspectRatio="none">
    <path class="bs-dirt" d="M250 392 L120 262 Q250 118 380 262 Z" />
    <path class="bs-infield-grass" d="M250 352 L170 272 L250 192 L330 272 Z" />
    <path class="bs-foul" d="M250 392 L-40 102 M250 392 L540 102" />
    <circle class="bs-mound" cx="250" cy="278" r="16" />
    <rect class="bs-rubber" x="244" y="276" width="12" height="3" />
    <path class="bs-base" d="M250 386 l7 -5 v-6 h-14 v6 z" />
    <rect class="bs-base" x="324" y="266" width="12" height="12" transform="rotate(45 330 272)" />
    <rect class="bs-base" x="244" y="186" width="12" height="12" transform="rotate(45 250 192)" />
    <rect class="bs-base" x="164" y="266" width="12" height="12" transform="rotate(45 170 272)" />
  </svg>
  <div class="bs-far-wall">${WALL}</div>
</div>`;

interface Scene { wrap: HTMLDivElement; token: number; wall: HTMLElement; ball: HTMLElement; mitt: HTMLElement; burst: HTMLElement }
let scene: Scene | null = null;

function ensureScene(stage: HTMLElement): Scene {
  if (scene && scene.wrap.parentElement === stage) return scene;
  const wrap = document.createElement('div');
  wrap.className = 'bs-scene';
  wrap.innerHTML = `<div class="bs-wall">${WALL}</div><div class="bs-burst"></div><div class="bs-mitt">${MITT}</div><div class="bs-shot-ball">${BALL}</div>`;
  stage.appendChild(wrap);
  const [wall, burst, mitt, ball] = [...wrap.children] as HTMLElement[];
  scene = { wrap, wall, burst, mitt, ball, token: 0 };
  return scene;
}

const spin = (turns: number) => (t: number) => -360 * turns * t;

/** Fireworks over the wall for a walk-off: a few rings of sparks. */
function fireworks(sc: Scene, cx: number, cy: number) {
  sc.burst.innerHTML = '';
  const colors = ['#ffd21f', '#ff4d6d', '#3de0ff', '#39ff88'];
  for (let b = 0; b < 3; b++) {
    const bx = cx + (b - 1) * 46, by = cy - 18 - (b % 2) * 16;
    for (let i = 0; i < 12; i++) {
      const s = document.createElement('i');
      const a = (i / 12) * Math.PI * 2;
      s.style.color = s.style.background = colors[(b + i) % colors.length];
      sc.burst.appendChild(s);
      run(s, [
        { transform: `translate(${bx}px, ${by}px) scale(1)`, opacity: 1 },
        { transform: `translate(${bx + Math.cos(a) * 34}px, ${by + Math.sin(a) * 34}px) scale(.4)`, opacity: 0 },
      ], { duration: 700, delay: b * 140, easing: 'cubic-bezier(.2,.7,.4,1)' });
    }
  }
}

async function shot(kind: string, ctx: ShotContext) {
  if (reducedMotion()) { ctx.onContact?.(kind); return; }
  const sc = ensureScene(ctx.stage);
  const token = ++sc.token;
  [sc.ball, sc.wrap, sc.wall, sc.mitt].forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
  sc.wall.classList.remove('gone', 'hit');
  sc.burst.innerHTML = '';

  const sr = ctx.stage.getBoundingClientRect();
  const jumbo = ctx.stage.querySelector('.jumbotron') || ctx.stage;
  const jr = jumbo.getBoundingClientRect();
  const W = Math.min(190, jr.width * 0.55);
  const s = W / 160;
  const wx = jr.left - sr.left + jr.width / 2 - W / 2;
  const wy = jr.top - sr.top + 18;
  Object.assign(sc.wall.style, { width: W + 'px', left: wx + 'px', top: wy + 'px' });
  const wallTop = { x: wx + 80 * s, y: wy + 24 * s }; // the home-run line, mid-wall
  const wallFace = { x: wx + 98 * s, y: wy + 42 * s };

  const from = ctx.from;
  const bx = from ? from.left + from.width / 2 - sr.left : wallTop.x;
  const by = from ? from.top - sr.top : sr.height + 40;

  sc.wrap.style.display = 'block';
  run(sc.wrap, [{ opacity: 0 }, { opacity: 1 }], { duration: 140 });

  if (kind === 'brick') {
    // STRIKE: a pitch from the wall area into the catcher's mitt beside the SWING button.
    const mx = bx - 34, my = by - 48;
    Object.assign(sc.mitt.style, { left: mx - 30 + 'px', top: my - 30 + 'px' });
    run(sc.mitt, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 160, easing: 'ease-out' });
    await run(sc.ball, arc(wallTop.x, wallTop.y + 30, mx, my, 22, { half: HALF, s0: 0.35, s1: 1, rotFn: spin(3) }), { duration: 430 });
    if (token !== sc.token) return;
    ctx.onContact?.(kind);
    run(sc.ball, [frame(mx, my, 0, 1, 1, HALF), frame(mx, my + 2, 0, 0.9, 0, HALF)], { duration: 240 });
    await run(sc.mitt, [{ transform: 'scale(1)' }, { transform: 'scale(1.12) rotate(-6deg)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
  } else {
    const styles: Record<string, { h: number; dur: number; turns: number }> = {
      // arc height as a fraction of the flight distance; kept low enough to stay on a phone screen
      homerun: { h: 0.26, dur: 820, turns: 4 },
      walkoff: { h: 0.34, dur: 980, turns: 5 },
      double: { h: 0.14, dur: 600, turns: 3 },
      single: { h: 0.08, dur: 520, turns: 2 },
    };
    const st = styles[kind] || styles.single;
    const clears = kind === 'homerun' || kind === 'walkoff';
    // Single drops in front of the wall; double hits the face; homers reach the line and keep going.
    const end = clears ? wallTop : kind === 'double' ? wallFace : { x: wallFace.x - 30 * s, y: wy + 70 * s };
    const h = Math.max(36, Math.hypot(end.x - bx, end.y - by) * st.h);
    await run(sc.ball, arc(bx, by, end.x, end.y, h, { half: HALF, s0: 1, s1: 0.5, rotFn: spin(st.turns) }), { duration: st.dur });
    if (token !== sc.token) return;
    ctx.onContact?.(kind);
    const r = spin(st.turns)(1);
    if (clears) {
      sc.wall.classList.add('gone');
      if (kind === 'walkoff') fireworks(sc, wallTop.x, wallTop.y);
      await run(sc.ball, [frame(end.x, end.y, r, 0.5, 1, HALF), frame(end.x + 6 * s, end.y - 40 * s, r - 200, 0.22, 0, HALF)], { duration: 460, easing: 'ease-out' });
      if (kind === 'walkoff') await new Promise((res) => setTimeout(res, 260));
    } else if (kind === 'double') {
      sc.wall.classList.add('hit');
      await run(sc.ball, [
        frame(end.x, end.y, r, 0.5, 1, HALF),
        frame(end.x - 22 * s, end.y + 18 * s, r - 120, 0.58, 1, HALF),
        frame(end.x - 40 * s, end.y + 50 * s, r - 260, 0.66, 0, HALF),
      ], { duration: 520, easing: 'cubic-bezier(.3,.5,.6,1)' });
    } else {
      // one hop and roll
      await run(sc.ball, [
        frame(end.x, end.y, r, 0.5, 1, HALF),
        frame(end.x - 10 * s, end.y - 14 * s, r - 90, 0.52, 1, HALF),
        frame(end.x - 22 * s, end.y, r - 180, 0.54, 1, HALF),
        frame(end.x - 34 * s, end.y + 4 * s, r - 260, 0.56, 0, HALF),
      ], { duration: 520, easing: 'ease-out' });
    }
  }
  if (token !== sc.token) return;
  await run(sc.wrap, [{ opacity: 1 }, { opacity: 0 }], { duration: 220 });
  if (token === sc.token) sc.wrap.style.display = 'none';
}

export default registerTheme({
  id: 'baseball',
  name: 'Ballpark',
  bodyClass: 'theme-baseball',
  mount() {
    const arena = document.querySelector('.arena');
    if (arena && !arena.querySelector('.bs-park')) arena.insertAdjacentHTML('afterbegin', DIAMOND);
    const logo = document.querySelector('#screen-start .logo');
    if (logo && !document.querySelector('.bs-toss.idle')) {
      logo.insertAdjacentHTML('afterend', `<div class="bs-toss idle" aria-hidden="true"><div class="bs-ball">${BALL}</div><div class="bs-shadow"></div></div>`);
    }
  },
  unmount() {
    document.querySelectorAll('.bs-park, .bs-toss.idle, .bs-scene').forEach((el) => el.remove());
    scene = null;
  },
  countdownHTML: (n) => `<div class="bs-count"><span>${n}</span><div class="bs-toss once"><div class="bs-ball">${BALL}</div><div class="bs-shadow"></div></div></div>`,
  shot,
});
