/*
 * Theme registry. A theme dresses up a sport: background, idle decorations,
 * the "score" cut-scene and which sounds play for each moment.
 *
 * A sport opts in with `theme: '<id>'` in PG.registerSport. Themes are optional —
 * anything a theme leaves out falls back to the plain arena theme below.
 *
 * Theme interface (all optional):
 *   id, name
 *   bodyClass                       CSS class put on <body> (style it in css/themes/<id>.css)
 *   mount() / unmount()             add/remove decorative DOM (floor, mascots, …)
 *   countdownHTML(n)                markup for each 3-2-1 beat
 *   shot(kind, ctx) -> Promise      score cut-scene. kind: a speed-tier id ('swish',
 *                                   'fastbreak', 'jumper', 'buzzer'), or 'brick' / 'airball'.
 *                                   ctx = { stage: Element, from: DOMRect, onContact(kind) }
 *                                   Call ctx.onContact at the moment of impact so sounds sync.
 *   sounds: { [moment]: soundName } map of game moments -> PG.sound names
 *     moments: tier:<id>, brick, timeout, turnover, countdown, tipOff, stageUp, gameOver, newBest
 */
(function (root) {
  const PG = (root.PG = root.PG || {});
  const THEMES = (PG.THEMES = PG.THEMES || {});

  const reduced = () => root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const ARENA = {
    id: 'arena',
    name: 'Arena',
    bodyClass: 'theme-arena',
    mount() {},
    unmount() {},
    countdownHTML: (n) => n,
    shot(kind, ctx) {
      ctx.onContact && ctx.onContact(kind);
      return Promise.resolve();
    },
    sounds: {
      'tier:swish': 'swish', 'tier:fastbreak': 'fastbreak', 'tier:jumper': 'jumper', 'tier:buzzer': 'buzzerBeater',
      // timeout = shot-clock buzzer (no shot gets off)
      brick: 'brick', timeout: 'timeout', turnover: 'turnover', countdown: 'countdown', tipOff: 'tipOff',
      stageUp: 'stageUp', gameOver: 'gameOver', newBest: 'newBest',
    },
  };
  THEMES.arena = ARENA;

  PG.registerTheme = function (def) {
    THEMES[def.id] = Object.assign({}, ARENA, def, { sounds: Object.assign({}, ARENA.sounds, def.sounds || {}) });
    return THEMES[def.id];
  };

  PG.themeFor = function (sport) {
    return (sport && THEMES[sport.theme]) || ARENA;
  };

  PG.reducedMotion = reduced;

  // Shared helpers for cut-scenes (used by basketball, football, …).
  const lerp = (a, b, t) => a + (b - a) * t;
  /** One keyframe placing a ball (half-size `half` px) centred at x,y. */
  const frame = (x, y, rot, scale, opacity = 1, half = 17) => ({ transform: `translate(${x - half}px, ${y - half}px) rotate(${rot}deg) scale(${scale})`, opacity });
  /** Keyframes along a parabola from (sx,sy) to (ex,ey), peaking h px above the straight line. */
  function arc(sx, sy, ex, ey, h, { n = 26, s0 = 1, s1 = 0.62, r0 = 0, r1 = -540, half = 17, rotFn = null } = {}) {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const rot = rotFn ? rotFn(t) : lerp(r0, r1, t);
      out.push(frame(lerp(sx, ex, t), lerp(sy, ey, t) - h * 4 * t * (1 - t), rot, lerp(s0, s1, t), 1, half));
    }
    return out;
  }
  const run = (el, frames, opts) => el.animate(frames, Object.assign({ fill: 'forwards', easing: 'linear' }, opts)).finished.catch(() => {});
  PG.themeKit = { lerp, frame, arc, run };
})(typeof window !== 'undefined' ? window : globalThis);
