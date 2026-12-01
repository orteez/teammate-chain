/*
 * Football theme: turf field with yard lines and an end zone, a spiraling football,
 * and a kick cut-scene — the ball sails from the SNAP button through the uprights
 * (doinks off an upright on a wrong guess). Styles live in css/themes/football.css.
 */
import './football.css';
import { arc, frame, reducedMotion, registerTheme, run, type ShotContext } from './themes';
const HALF = 20; // flying ball box is 40x40

const BALL = `<svg viewBox="0 0 60 36" aria-hidden="true">
  <ellipse cx="30" cy="18" rx="28" ry="16" fill="#8a4a1f" stroke="#3b1d08" stroke-width="1.6"/>
  <ellipse cx="24" cy="11.5" rx="14" ry="5" fill="#c9824c" opacity=".35"/>
  <path d="M9.5 6.5c3.2 6.5 3.2 16.5 0 23M50.5 6.5c-3.2 6.5-3.2 16.5 0 23" stroke="#f3ece0" stroke-width="2.4" fill="none"/>
  <path d="M20 18h20" stroke="#f3ece0" stroke-width="2" stroke-linecap="round"/>
  <path d="M23 15v6M27 15v6M31 15v6M35 15v6M39 15.5v5" stroke="#f3ece0" stroke-width="1.6" stroke-linecap="round"/>
</svg>`;

// Goalpost: uprights at x=22 and x=98, crossbar at y=70. Target gap centre ≈ (60, 34).
const POSTS = `<svg viewBox="0 0 120 132" aria-hidden="true">
  <g class="fb-posts" stroke-linecap="round">
    <path class="fb-up fb-up-l" d="M22 2 V70" />
    <path class="fb-up fb-up-r" d="M98 2 V70" />
    <path class="fb-bar" d="M22 70 H98" />
    <path class="fb-neck" d="M60 70 V132" />
  </g>
  <path d="M20 2 l-4 -2 M100 2 l4 -2" stroke="#ff4d2e" stroke-width="3" />
</svg>`;

const FIELD = `<div class="fb-field" aria-hidden="true">
  <div class="fb-turf"></div>
  <div class="fb-endzone"><span>END ZONE</span></div>
  <svg class="fb-marks" viewBox="0 0 500 400" preserveAspectRatio="none">
    <path class="side" d="M30 0 V400 M470 0 V400" />
    <path class="goal" d="M30 70 H470" />
    ${Array.from({ length: 16 }, (_, i) => `<path class="hash" d="M190 ${80 + i * 20} h14 M296 ${80 + i * 20} h14" />`).join('')}
  </svg>
  <div class="fb-far-posts">${POSTS}</div>
</div>`;

interface Scene { wrap: HTMLDivElement; token: number; posts: HTMLElement; ball: HTMLElement; }
let scene: Scene | null = null;

function ensureScene(stage: HTMLElement): Scene {
  if (scene && scene.wrap.parentElement === stage) return scene;
  const wrap = document.createElement('div');
  wrap.className = 'fb-scene';
  wrap.innerHTML = `<div class="fb-goal">${POSTS}</div><div class="fb-shot-ball">${BALL}</div>`;
  stage.appendChild(wrap);
  scene = { wrap, posts: wrap.children[0] as HTMLElement, ball: wrap.children[1] as HTMLElement, token: 0 };
  return scene!;
}

const spiral = (base = -28) => (t: number) => base + Math.sin(t * 34) * 7; // tight spiral wobble
const endOverEnd = (turns = 2.5) => (t: number) => -360 * turns * t;

async function shot(kind: string, ctx: ShotContext) {
  if (reducedMotion()) { ctx.onContact && ctx.onContact(kind); return; }
  const sc = ensureScene(ctx.stage);
  const token = ++sc.token;
  [sc.ball, sc.wrap, sc.posts].forEach((el) => el.getAnimations().forEach((a: Animation) => a.cancel()));
  sc.posts.classList.remove('good', 'doink');

  const sr = ctx.stage.getBoundingClientRect();
  const jumbo = ctx.stage.querySelector('.jumbotron') || ctx.stage;
  const jr = jumbo.getBoundingClientRect();
  const W = Math.min(132, jr.width * 0.4);
  const s = W / 120;
  const px = jr.left - sr.left + jr.width / 2 - W / 2;
  const py = jr.top - sr.top + 14;
  Object.assign(sc.posts.style, { width: W + 'px', left: px + 'px', top: py + 'px' });
  const gap = { x: px + 60 * s, y: py + 34 * s };
  const leftUpright = { x: px + 22 * s, y: py + 40 * s };

  const from = ctx.from;
  const sx = from ? from.left + from.width / 2 - sr.left : gap.x;
  const sy = from ? from.top - sr.top : sr.height + 40;
  const dist = Math.hypot(gap.x - sx, gap.y - sy);

  sc.wrap.style.display = 'block';
  run(sc.wrap, [{ opacity: 0 }, { opacity: 1 }], { duration: 160 });

  const styles: Record<string, { h: number; dur: number; rot: (t: number) => number }> = {
    touchdown: { h: 0.55, dur: 760, rot: spiral() },
    firstdown: { h: 0.3, dur: 560, rot: spiral(-20) },
    fieldgoal: { h: 0.5, dur: 820, rot: endOverEnd(2.5) },
    hailmary: { h: 0.95, dur: 1050, rot: spiral(-35) },
    brick: { h: 0.45, dur: 700, rot: endOverEnd(2) },
  };
  const st = styles[kind] || styles.fieldgoal;
  const end = kind === 'brick' ? leftUpright : gap;
  const h = Math.max(70, dist * st.h);

  await run(sc.ball, arc(sx, sy, end.x, end.y, h, { half: HALF, s0: 1, s1: 0.55, rotFn: st.rot }), { duration: st.dur });
  if (token !== sc.token) return;
  ctx.onContact && ctx.onContact(kind);
  const lastRot = st.rot(1);

  if (kind === 'brick') {
    sc.posts.classList.add('doink');
    run(sc.posts, [{ transform: 'rotate(0)' }, { transform: 'rotate(-2.5deg)' }, { transform: 'rotate(1.5deg)' }, { transform: 'rotate(0)' }], { duration: 380, easing: 'ease-out' });
    await run(sc.ball, [
      frame(end.x, end.y, lastRot, 0.55, 1, HALF),
      frame(end.x - 34 * s, end.y - 18, lastRot - 160, 0.6, 1, HALF),
      frame(end.x - 70 * s, end.y + 160, lastRot - 420, 0.7, 0, HALF),
    ], { duration: 640, easing: 'cubic-bezier(.3,.5,.6,1)' });
  } else {
    sc.posts.classList.add('good');
    // carries on through the uprights, away from us
    await run(sc.ball, [
      frame(end.x, end.y, lastRot, 0.55, 1, HALF),
      frame(end.x, end.y - 26 * s, lastRot - (st.rot === styles.fieldgoal.rot ? 140 : 4), 0.3, 0.9, HALF),
      frame(end.x, end.y - 34 * s, lastRot, 0.16, 0, HALF),
    ], { duration: 420, easing: 'ease-out' });
  }
  if (token !== sc.token) return;
  await run(sc.wrap, [{ opacity: 1 }, { opacity: 0 }], { duration: 220 });
  if (token === sc.token) sc.wrap.style.display = 'none';
}

export default registerTheme({
  id: 'football',
  name: 'Gridiron',
  bodyClass: 'theme-football',
  mount() {
    const arena = document.querySelector('.arena');
    if (arena && !arena.querySelector('.fb-field')) arena.insertAdjacentHTML('afterbegin', FIELD);
    const logo = document.querySelector('#screen-start .logo');
    if (logo && !document.querySelector('.fb-toss.idle')) {
      logo.insertAdjacentHTML('afterend', `<div class="fb-toss idle" aria-hidden="true"><div class="fb-ball">${BALL}</div><div class="fb-shadow"></div></div>`);
    }
  },
  unmount() {
    document.querySelectorAll('.fb-field, .fb-toss.idle, .fb-scene').forEach((el) => el.remove());
    scene = null;
  },
  countdownHTML: (n) => `<div class="fb-count"><span>${n}</span><div class="fb-toss once"><div class="fb-ball">${BALL}</div><div class="fb-shadow"></div></div></div>`,
  shot,
});
